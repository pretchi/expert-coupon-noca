import fs from "node:fs/promises";

const input = JSON.parse(await fs.readFile("data/matches.json", "utf8"));
let groqReview = {};
try { groqReview = JSON.parse(await fs.readFile("data/groq-review.json", "utf8")); } catch {}
let externalSports = { generated_at: null, team_results: [], cricket_match_summaries: [], nfl_reference: { status: "not_loaded" }, sources: {} };
try { externalSports = JSON.parse(await fs.readFile("data/external-sports-knowledge.json", "utf8")); } catch {}
let prioritySourceVerification = { generated_at: null, matches: [] };
try { prioritySourceVerification = JSON.parse(await fs.readFile("data/priority-source-verification.json", "utf8")); } catch {}
const matches = Array.isArray(input.matches) ? input.matches : [];
let calendarData = {};
try { calendarData = JSON.parse(await fs.readFile("data/calendar.json", "utf8")); } catch {}
// Le calendrier public est volontairement léger et ne transporte pas les dossiers
// statistiques complets. Réattacher les preuves brutes par identifiant avant
// d'évaluer les missions, sans modifier l'ordre ni les horaires du calendrier.
const rawMatchById = new Map(matches.filter(match => match?.id != null).map(match => [String(match.id), match]));
const canonicalMatches = Array.isArray(calendarData.days)
  ? calendarData.days.flatMap(day => Array.isArray(day.matches) ? day.matches : [])
    .map(calendarMatch => ({ ...(rawMatchById.get(String(calendarMatch.id)) || {}), ...calendarMatch }))
  : matches;
const now = new Date();
const generatedAt = now.toISOString();
const sourceVerificationStamp = Date.parse(prioritySourceVerification.generated_at || "");
const sourceVerificationFresh = Number.isFinite(sourceVerificationStamp) &&
  now.getTime() - sourceVerificationStamp <= 8 * 60 * 60 * 1000 &&
  now.getTime() >= sourceVerificationStamp - 5 * 60 * 1000;
const sourceVerificationByMatch = new Map((sourceVerificationFresh && Array.isArray(prioritySourceVerification.matches)
  ? prioritySourceVerification.matches : []).map(item => [String(item.match_id), item]));
const sports = ["football", "basketball"];
const promptCatalog = JSON.parse(await fs.readFile("config/agent-prompts.json", "utf8"));
let simulationLab = { predictions: [], generated_at: null };
try { simulationLab = JSON.parse(await fs.readFile("data/simulation-lab.json", "utf8")); } catch {}
const simulationFresh = Number.isFinite(Date.parse(simulationLab.generated_at || "")) &&
  now.getTime() - Date.parse(simulationLab.generated_at) <= 8 * 60 * 60 * 1000 &&
  now.getTime() >= Date.parse(simulationLab.generated_at) - 5 * 60 * 1000;
const simulationByMatch = new Map((simulationLab.predictions || []).map(item => [String(item.match_id), item]));
let basketballSimulationLab = { predictions: [], generated_at: null };
try { basketballSimulationLab = JSON.parse(await fs.readFile("data/basketball-simulation-lab.json", "utf8")); } catch {}
const basketballSimulationFresh = Number.isFinite(Date.parse(basketballSimulationLab.generated_at || "")) &&
  now.getTime() - Date.parse(basketballSimulationLab.generated_at) <= 8 * 60 * 60 * 1000 &&
  now.getTime() >= Date.parse(basketballSimulationLab.generated_at) - 5 * 60 * 1000;
const basketballSimulationByMatch = new Map((basketballSimulationLab.predictions || []).map(item => [String(item.match_id), item]));
const simulationFor = match => match?.sport === "basketball"
  ? (basketballSimulationFresh ? basketballSimulationByMatch.get(String(match.id)) : null)
  : (simulationFresh ? simulationByMatch.get(String(match.id)) : null);
const messages = [];
const reports = [];
const DEEP_REVIEW_WINDOW_HOURS = 168;
// Les rencontres des 7 prochains jours entrent dans l'analyse approfondie pour récupérer la forme des équipes et alimenter les simulations.
// Le calendrier général reste indépendant et conserve toutes les rencontres à venir.
// Les agents travaillent sur toutes les nouvelles rencontres à venir; les fiches sans statistiques restent en collecte.
const priorityQueue = canonicalMatches
  .map(match => ({ match, kickoff: Date.parse(match.kickoff_utc || match.date) }))
  .filter(item => sports.includes(item.match.sport) &&
    Number.isFinite(item.kickoff) && item.kickoff >= now.getTime() &&
    item.kickoff <= now.getTime() + DEEP_REVIEW_WINDOW_HOURS * 60 * 60 * 1000)
  .sort((a, b) => a.kickoff - b.kickoff);
const priorityById = new Map(priorityQueue.map((item, index) => [String(item.match.id), {
  rank: index + 1,
  hours_until_kickoff: Math.round((item.kickoff - now.getTime()) / 3600000 * 10) / 10
}]));

// Le coordinateur fixe les objectifs et les priorités, pas un parcours obligatoire.
// Les dépendances sont des transmissions recommandées : chaque agent travaille dès que
// ses propres preuves sont disponibles, sans attendre les autres agents.
const hasVerifiedBasketballAnalysis = match => Boolean(
  match?.sport === "basketball" &&
  match.basketball_analysis?.status === "available" &&
  Number(match.basketball_analysis.home?.sample_size) >= 1 &&
  Number(match.basketball_analysis.away?.sample_size) >= 1 &&
  Number.isFinite(Number(match.basketball_analysis.projection?.total_points))
);
const taskQueue = [];
// L'état d'une mission dépend uniquement de ses propres preuves.
 // Les dépendances restent visibles pour les transmissions, jamais comme verrou d'exécution.
const specialistBySport = {
  football: "football-specialist",
  basketball: "basketball-specialist",
};
for (const item of priorityQueue) {
  const match = item.match;
  const matchId = String(match.id);
  const specialist = specialistBySport[match.sport] || "statistics-analyst";
  const stages = [
    { agent: specialist, task: "collect_team_form", depends_on: [] },
    { agent: "form-analyst", task: "compare_recent_form", depends_on: ["collect_team_form"] },
    { agent: "statistics-analyst", task: "build_statistical_comparison", depends_on: ["collect_team_form"] },
    // Le simulateur indépendant ne dépend d'aucune conclusion ni validation des autres agents.
    // Sa propre sortie vérifiée suffit pour marquer sa mission comme terminée.
    { agent: "independent-simulator", task: "simulate_independent_match_outcomes", depends_on: [] },
    { agent: "verification-agent", task: "verify_sources_and_facts", depends_on: ["compare_recent_form", "build_statistical_comparison", "simulate_independent_match_outcomes"] }
  ];
  for (let stageIndex = 0; stageIndex < stages.length; stageIndex++) {
    const stage = stages[stageIndex];
    const basketballEvidence = hasVerifiedBasketballAnalysis(match);
    const evidenceReady = stage.task === "collect_team_form"
      ? basketballEvidence || (Array.isArray(match.recent_results) && match.recent_results.some(team => Array.isArray(team.results) && team.results.length > 0))
      : stage.task === "compare_recent_form"
        ? basketballEvidence || (Array.isArray(match.recent_results) && match.recent_results.length === 2 && match.recent_results.every(team => Array.isArray(team.results) && team.results.length > 0))
        : stage.task === "build_statistical_comparison"
          ? basketballEvidence || Boolean(match.statistics && match.statistics.home?.sample_size > 0 && match.statistics.away?.sample_size > 0 && match.statistics.source && match.statistics.verified_at)
          : stage.task === "simulate_independent_match_outcomes"
            ? Boolean(simulationFor(match))
            : stage.task === "verify_sources_and_facts"
              ? ["provenance_multi_source", "single_source_review"].includes(sourceVerificationByMatch.get(matchId)?.status)
              : false;
    const taskId = `deep-${matchId}-${stage.task}`;
    const completed = evidenceReady;
    const verificationStatus = sourceVerificationByMatch.get(matchId)?.status || "insufficient_provenance";
    taskQueue.push({
      task_id: taskId,
      match_id: matchId,
      priority_rank: item.rank,
      kickoff: new Date(item.kickoff).toISOString(),
      hours_until_kickoff: Math.round((item.kickoff - now.getTime()) / 3600000 * 10) / 10,
      assigned_agent: stage.agent,
      task: stage.task,
      depends_on: stage.depends_on.map(name => `deep-${matchId}-${name}`),
      dependency_policy: "advisory_non_blocking",
      can_execute_independently: true,
      waiting_for_own_evidence: !evidenceReady,
      status: completed ? "completed" : "queued",
      verification_level: stage.task === "verify_sources_and_facts"
        ? (verificationStatus === "provenance_multi_source" ? "multi_source" :
          verificationStatus === "single_source_review" ? "provisional_single_source" : "insufficient")
        : null,
      blocked_reason: null,
      evidence_source: completed
        ? (stage.task === "simulate_independent_match_outcomes"
          ? "independent-simulator / historical sports data"
          : stage.task === "verify_sources_and_facts"
            ? "priority-source-verification / " + (sourceVerificationByMatch.get(matchId)?.providers || []).join(", ")
            : (match.statistics?.source || "ESPN"))
        : null,
      completed_at: completed
        ? (stage.task === "simulate_independent_match_outcomes"
          ? (match.sport === "basketball" ? basketballSimulationLab.generated_at : simulationLab.generated_at)
          : stage.task === "verify_sources_and_facts"
            ? prioritySourceVerification.generated_at
            : (match.statistics?.verified_at || generatedAt))
        : null,
      completion_rule: stage.task === "verify_sources_and_facts"
        ? "Un fournisseur indépendant récent suffit pour un contrôle provisoire de provenance; deux fournisseurs renforcent le niveau. Le statut mono-source reste visible et ne confirme pas les faits sportifs."
        : "Ne passer à completed qu'après collecte d'un résultat et de ses sources datées."
    });
  }
}

const addMessage = (from, to, type, matchId, content) => messages.push({
  id: `${messages.length + 1}`,
  from, to, type, match_id: matchId || null,
  created_at: generatedAt,
  content
});

// Convert evidence-backed task completions into explicit result handoffs.
// A dispatch/message alone is never counted as a result.
const matchById = new Map(canonicalMatches.map(match => [String(match.id), match]));
const agentResponses = taskQueue.filter(task => task.status === "completed" && task.match_id).map(task => {
  const match = matchById.get(String(task.match_id));
  if (!match) return null;
  const verification = sourceVerificationByMatch.get(String(task.match_id));
  const prediction = task.task === "simulate_independent_match_outcomes" ? simulationFor(match) : null;
  const recentTeams = Array.isArray(match.recent_results) ? match.recent_results : [];
  const stats = match.statistics || {};
  let resultSummary = "";
  let evidenceSource = task.evidence_source || null;
  if (task.task === "collect_team_form") {
    const counts = recentTeams.map(team => ({
      team: team.team || team.name || null,
      results: Array.isArray(team.results) ? team.results.length : 0,
      source: team.source || null,
      retrieved_at: team.retrieved_at || null
    }));
    resultSummary = JSON.stringify({ recent_form: counts, basketball_analysis: match.basketball_analysis?.status === "available" ? match.basketball_analysis : null });
  } else if (task.task === "compare_recent_form") {
    resultSummary = JSON.stringify({ teams_with_recent_results: recentTeams.length, samples: recentTeams.map(team => ({ team: team.team || team.name || null, count: Array.isArray(team.results) ? team.results.length : 0 })), source: recentTeams.map(team => team.source).filter(Boolean) });
  } else if (task.task === "build_statistical_comparison") {
    resultSummary = JSON.stringify({ home_sample_size: stats.home?.sample_size ?? match.basketball_analysis?.home?.sample_size ?? null, away_sample_size: stats.away?.sample_size ?? match.basketball_analysis?.away?.sample_size ?? null, source: stats.source || match.basketball_analysis?.evidence?.source || null, verified_at: stats.verified_at || match.basketball_analysis?.evidence?.retrieved_at || null });
  } else if (task.task === "simulate_independent_match_outcomes") {
    resultSummary = JSON.stringify(prediction ? { model: prediction.model || null, markets: prediction.markets || null, projection: prediction.projection || null, sample: prediction.evidence || prediction.sample || null } : {});
    evidenceSource = match.sport === "basketball" ? "data/basketball-simulation-lab.json" : "data/simulation-lab.json";
  } else if (task.task === "verify_sources_and_facts") {
    resultSummary = JSON.stringify({ status: verification?.status || "insufficient_provenance", providers: verification?.providers || [], checked_at: prioritySourceVerification.generated_at || null });
    evidenceSource = "data/priority-source-verification.json";
  }
  return {
    task_id: task.task_id,
    match_id: String(task.match_id),
    agent: task.assigned_agent,
    task: task.task,
    status: "result_available",
    result_summary: resultSummary,
    evidence_source: evidenceSource,
    evidence_verified_at: task.completed_at || null,
    verification_level: task.verification_level || (task.task === "verify_sources_and_facts" ? verification?.status || "insufficient" : "source-backed-not-independent-review")
  };
}).filter(Boolean);
for (const response of agentResponses) {
  addMessage(response.agent, "central-coordinator", "agent_result", response.match_id,
    JSON.stringify(response));
  addMessage(response.agent, "verification-agent", "agent_result_for_review", response.match_id,
    JSON.stringify(response));
}

// Importer une seule fois les ordres Groq du cycle précédent dans la file réelle des agents.
const pendingGroqOrders = !groqReview.orders_dispatched_at && Array.isArray(groqReview.orders)
  ? groqReview.orders : [];
const knownMatchIds = new Set(canonicalMatches.map(match => String(match.id)));
for (const order of pendingGroqOrders) {
  const matchId = String(order.match_id || "");
  if (!knownMatchIds.has(matchId) || !order.assigned_agent || !order.task) continue;
  taskQueue.push({
    task_id: order.order_id || `groq-${matchId}-${taskQueue.length + 1}`,
    match_id: matchId,
    priority_rank: 0,
    kickoff: order.kickoff || canonicalMatches.find(match => String(match.id) === matchId)?.date || null,
    assigned_agent: order.assigned_agent,
    task: order.task,
    depends_on: [],
    dependency_policy: "advisory_non_blocking",
    can_execute_independently: true,
    waiting_for_own_evidence: true,
    status: "queued",
    priority: order.priority || "high",
    source: "Groq",
    reason: order.reason || "Lacune de données détectée par Groq.",
    expected_evidence: order.expected_evidence || "Preuve sourcée, datée et vérifiable.",
    next_cycle_dispatch: true
  });
  addMessage("groq-central-coordinator", order.assigned_agent, "collect_missing_evidence", matchId,
    String(order.task) + " Motif : " + String(order.reason || "Lacune identifiée par Groq.") +
    " Preuve attendue : " + String(order.expected_evidence || "Source URL et date de collecte."));
}
if (pendingGroqOrders.length) {
  groqReview.orders_dispatched_at = generatedAt;
  groqReview.orders_dispatched_count = pendingGroqOrders.length;
}

// Broadcast the shared source bank to every agent on every coordination cycle.
// This is a data handoff, not a claim that an agent has independently analyzed it.
const externalSummary = {
  generated_at: externalSports.generated_at || null,
  national_team_results: (externalSports.team_results || []).length,
  cricket_ball_by_ball_matches: (externalSports.cricket_match_summaries || []).length,
  nfl_weekly_player_stat_rows: (externalSports.nfl_player_stats || []).length,
  nflverse_status: externalSports.nfl_reference?.status || "not_loaded",
  sources: externalSports.sources || {}
};
for (const agent of (promptCatalog.agents || [])) {
  if (agent.status === "paused") continue;
  addMessage("source-data-hub", agent.id, "shared_external_sports_knowledge",
    null,
    "Banque commune disponible dans data/external-sports-knowledge.json et data/match-knowledge.json.external_sports. " +
    JSON.stringify(externalSummary) +
    " Règles : données historiques seulement; rapprocher équipe/sport/format/date avant usage; conserver licence, source et retrieved_at; ne jamais présenter comme composition ou statistique confirmée du match à venir. " +
    "Cricsheet fournit des résumés dérivés des livraisons récentes; EloCross couvre uniquement les sélections nationales; nflverse fournit des statistiques hebdomadaires de joueurs NFL, par match."
  );
}

for (const item of priorityQueue) {
  const matchId = String(item.match.id);
  const prediction = simulationFor(item.match);
  if (!prediction) continue;
  const outcomes = (prediction.markets?.result_1x2 || []).map(value => `${value.selection}=${value.probability_percent}%`).join(", ");
  const basketballSummary = prediction.projection
    ? `Projection points : ${prediction.projection.home_points}–${prediction.projection.away_points}; total ${prediction.projection.total_points}; tendance ${prediction.projection.lean || "non précisée"}.`
    : "";
  const evidenceSummary = `Échantillon ${prediction.evidence?.home_recent_matches ?? prediction.sample?.home ?? 0}/${prediction.evidence?.away_recent_matches ?? prediction.sample?.away ?? 0}.`;
  const diagnosticSummary = item.match.sport === "basketball"
    ? basketballSummary
    : (outcomes || "marchés indisponibles");
  addMessage("independent-simulator", "statistics-analyst", "independent_simulation_handoff", matchId,
    `Diagnostic autonome publié avant confrontation : ${diagnosticSummary}. Modèle ${prediction.model}. Entrées bookmakers : non; prédictions d'autres agents : non. ${evidenceSummary} Vérifier les données et contester si une preuve sportive le justifie.`);
  addMessage("independent-simulator", "verification-agent", "simulation_for_independent_verification", matchId,
    `Vérifier les dates, sources, échantillons et calculs de la simulation ${prediction.model}. Les conclusions des autres agents ne sont pas des entrées du modèle.`);
  addMessage("independent-simulator", "central-coordinator", "simulation_ready", matchId,
    `Simulation indépendante disponible; éléments calculés : ${item.match.sport === "basketball" ? "projection de points et forme récente" : Object.keys(prediction.markets || {}).join(", ")}. Les indicateurs non documentés restent indisponibles.`);
}

function auditFixture(match) {
  const issues = [];
  if (!match.id) issues.push("Identifiant absent");
  if (!match.home || !match.away) issues.push("Équipe absente");
  if (!Number.isFinite(Date.parse(match.date))) issues.push("Date invalide");
  if (!match.competition) issues.push("Compétition absente");
  if ((!Array.isArray(match.sources) || !match.sources.length) && !match.source) issues.push("Source non tracée");
  if (!match.verified_at) issues.push("Date de vérification absente");
  if (match.home === match.away) issues.push("Équipes identiques");
  return issues;
}

for (const sport of sports) {
  const own = matches.filter(match => match.sport === sport);
  const agent = `${sport}-specialist`;
  let reviewed = 0;
  let needsData = 0;
  for (const match of own) {
    reviewed++;
    const issues = auditFixture(match);
    const hasBasketballAnalysis = hasVerifiedBasketballAnalysis(match);
    const hasRecentResults = hasBasketballAnalysis || (Array.isArray(match.recent_results) && match.recent_results.length === 2 &&
      match.recent_results.every(team => Array.isArray(team.results) && team.results.length > 0));
    const hasStats = hasBasketballAnalysis || Boolean(match.statistics && match.statistics.home?.sample_size > 0 &&
      match.statistics.away?.sample_size > 0) || Boolean(match.team_statistics || match.xg);
    const hasLineups = Boolean(match.lineups || match.confirmed_lineups);
    const missingEvidence = [];
    if (!hasRecentResults) missingEvidence.push("résultats récents des deux équipes");
    if (!hasStats) missingEvidence.push("statistiques comparables des équipes");
    if (!hasLineups) missingEvidence.push(sport === "basketball" ? "disponibilité des joueurs et rotations confirmées" : "compositions confirmées");
    if (issues.length) missingEvidence.push("correction des métadonnées : " + issues.join(", "));
    if (missingEvidence.length) needsData++;
    const state = issues.length ? "fixture_to_verify" : (hasStats || hasRecentResults ? "partial_evidence" : "insufficient_sports_data");
    const finding = {
      match_id: match.id,
      sport,
      deep_review_selected: priorityById.has(String(match.id)),
      priority_rank: priorityById.get(String(match.id))?.rank ?? null,
      hours_until_kickoff: Number.isFinite(Date.parse(match.date)) ? Math.round((Date.parse(match.date) - now.getTime()) / 3600000 * 10) / 10 : null,
      agent,
      status: state,
      source_count: new Set([...(Array.isArray(match.sources) ? match.sources : []), ...(match.source ? [match.source] : [])]).size,
      available_evidence: {
        recent_results: hasRecentResults,
        team_statistics: hasStats,
        confirmed_lineups: hasLineups,
        head_to_head: Boolean(match.head_to_head),
        sport_specific_analysis: hasBasketballAnalysis
      },
      missing_evidence: missingEvidence,
      betting_decision: "no_recommendation_without_verified_evidence"
    };
    reports.push(finding);
    addMessage(agent, "verification-agent", "light_screening", match.id,
      `Pré-contrôle structurel uniquement (pas une analyse sportive approfondie). État : ${state}. Éléments à documenter : ${missingEvidence.length ? missingEvidence.join("; ") : "aucun champ critique détecté"}. ${priorityById.has(String(match.id)) ? "Une mission approfondie est affectée dans la file du coordinateur." : "Hors fenêtre d'analyse approfondie de 48 heures."}`);
  }
  addMessage(agent, "central-coordinator", "sport_summary", null,
    `Contrôle léger : ${reviewed} rencontres. Fiches nécessitant des données sportives supplémentaires : ${needsData}. Les ${priorityQueue.length} rencontres de la fenêtre d'analyse de 48 heures sont traitées par ordre de coup d'envoi.`);
}

const duplicateGroups = new Map();
for (const match of matches) {
  const key = [match.sport, String(match.home || "").toLowerCase(), String(match.away || "").toLowerCase(),
    String(match.competition || "").toLowerCase(), String(match.date || "").slice(0, 16)].join("|");
  duplicateGroups.set(key, (duplicateGroups.get(key) || 0) + 1);
}
const duplicates = [...duplicateGroups].filter(([, count]) => count > 1).map(([key, count]) => ({ key, count }));
const invalidFixtures = matches.filter(match => auditFixture(match).length > 0).length;
const conflictFixtures = matches.filter(match => Array.isArray(match.source_records) && new Set(match.source_records.map(record => record.source)).size > 1).length;

addMessage("fixture-auditor", "central-coordinator", "quality_report", null,
  `Contrôle calendrier : ${matches.length} rencontres, ${invalidFixtures} fiches avec champs manquants, ${duplicates.length} groupes de doublons stricts, ${conflictFixtures} rencontres recoupées par plusieurs sources.`);
const sourceVerificationRows = sourceVerificationFresh && Array.isArray(prioritySourceVerification.matches)
  ? prioritySourceVerification.matches : [];
const sourceVerificationMulti = sourceVerificationRows.filter(item => item.status === "provenance_multi_source").length;
const sourceVerificationSingle = sourceVerificationRows.filter(item => item.status === "single_source_review").length;
const sourceVerificationMissing = sourceVerificationRows.filter(item => item.status === "insufficient_provenance").length;
addMessage("verification-agent", "central-coordinator", "cross_check", null,
  `Audit déterministe de provenance : ${sourceVerificationMulti} rencontres disposent d'au moins deux fournisseurs indépendants; ${sourceVerificationSingle} restent mono-source et ${sourceVerificationMissing} ont une provenance insuffisante. Contrôle limité aux URL, identifiants, dates et domaines; aucun contenu, blessure ou onze de départ n'est présumé vérifié.`);

const sportSummaries = Object.fromEntries(sports.map(sport => {
  const own = reports.filter(report => report.sport === sport);
  return [sport, {
    fixtures_reviewed: own.length,
    insufficient_evidence: own.filter(report => report.status === "insufficient_sports_data").length,
    partial_evidence: own.filter(report => report.status === "partial_evidence").length,
    fixture_to_verify: own.filter(report => report.status === "fixture_to_verify").length
  }];
}));

const decisions = {
  matches_reviewed: matches.length,
  fixture_quality_issues: invalidFixtures,
  strict_duplicate_groups: duplicates.length,
  multi_source_matches: conflictFixtures,
  recommendations_published: 0,
  simulation_predictions_available: canonicalMatches.filter(match => simulationFor(match)).length,
  simulation_results_transmitted: agentResponses.filter(item => item.task === "simulate_independent_match_outcomes").length,
  matches_requiring_sports_evidence: reports.filter(report => report.status === "insufficient_sports_data" || report.status === "partial_evidence").length,
  matches_requiring_metadata_correction: invalidFixtures,
  queued_deep_review_tasks: taskQueue.filter(task => task.status === "queued").length,
  completed_deep_review_tasks: taskQueue.filter(task => task.status === "completed").length,
  review_required_deep_review_tasks: taskQueue.filter(task => task.status === "review_required").length,
  deep_review_queue_size: priorityQueue.length,
  deep_review_limit: priorityQueue.length,
  deep_review_window_hours: DEEP_REVIEW_WINDOW_HOURS,
  rule: "Le coordinateur ne bloque jamais un diagnostic indépendant déjà calculé. Il est transmis immédiatement avec son niveau de confiance et ses limites; les vérifications des autres agents continuent séparément. Aucune sélection de pari automatique n'est publiée sans preuves sportives suffisantes."
};
addMessage("central-coordinator", "expert-coupon-site", "daily_digest", null,
  `Bilan quotidien : ${matches.length} pré-contrôles structurels (pas des analyses approfondies). ${invalidFixtures} fiches avec anomalies de métadonnées. ${reports.filter(report => report.status === "insufficient_sports_data" || report.status === "partial_evidence").length} fiches nécessitent des preuves sportives supplémentaires. ${priorityQueue.length} rencontres prioritaires sur 48 heures, ${taskQueue.filter(task => task.status === "completed").length} missions de collecte/comparaison terminées avec preuves et ${taskQueue.filter(task => task.status === "queued").length} missions encore en attente. Les diagnostics indépendants disponibles sont transmis sans attendre la vérification finale; aucune sélection de pari automatique n'est publiée.`);

const board = {
  schema_version: 1,
  generated_at: generatedAt,
  workflow: "daily-agent-coordination",
  communication: "Le coordinateur central fixe les objectifs, priorités et contrôles de preuve; les dépendances sont indicatives et ne bloquent jamais un agent disposant de ses propres données. Les agents peuvent choisir leur méthode, explorer des pistes pertinentes dans leur domaine et transmettre directement leurs découvertes. Chaque cycle diffuse la banque externe partagée. Les scripts actuels restent des exécuteurs déterministes, pas des agents LLM autonomes.",
  agents: promptCatalog.agents,
  agent_execution_mode: promptCatalog.execution_mode,
  shared_agent_rules: promptCatalog.shared_rules,
  messages,
  task_queue: taskQueue,
  agent_responses: agentResponses,
  orchestration: {
    result_handoffs: agentResponses.length,
    result_handoff_rule: "Seuls les résultats structurés issus de preuves datées sont transmis; un ordre envoyé ou un message de contact ne vaut jamais réponse.",
    brain: "central-coordinator",
    policy: "Rencontres des 48 prochaines heures uniquement, classées par prochain coup d'envoi.",
    pipeline: ["spécialiste du sport, form-analyst, statistics-analyst et independent-simulator : travaux indépendants et parallèles", "verification-agent : contrôle indépendant dès que des éléments sont disponibles", "central-coordinator : synthèse des rapports disponibles; les transmissions ne sont pas des verrous"],
    queued_tasks: taskQueue.filter(task => task.status === "queued").length,
    completed_tasks: taskQueue.filter(task => task.status === "completed").length,
    review_required_tasks: taskQueue.filter(task => task.status === "review_required").length,
    rule: "Une tâche ne peut être déclarée terminée sans résultat exploitable, source et date de vérification. Les dépendances sont informatives; aucun agent n'attend la fin d'un autre pour avancer sur ses propres preuves."
  },
  coordinator: decisions,
  sport_summaries: sportSummaries,
  duplicate_groups: duplicates,
  priority_queue: priorityQueue.map((item, index) => ({ rank: index + 1, match_id: item.match.id, sport: item.match.sport, home: item.match.home, away: item.match.away, date: new Date(item.kickoff).toISOString(), kickoff_utc: new Date(item.kickoff).toISOString() }))
};
await fs.writeFile("data/agent-board.json", JSON.stringify(board, null, 2) + "\n");
const responseSummary = {
  schema_version: 1,
  generated_at: generatedAt,
  summary: {
    results_transmitted: agentResponses.length,
    completed_tasks: taskQueue.filter(task => task.status === "completed").length,
    waiting_for_evidence: taskQueue.filter(task => task.status === "queued").length,
    verification_results: agentResponses.filter(item => item.task === "verify_sources_and_facts").length,
    simulation_results_transmitted: agentResponses.filter(item => item.task === "simulate_independent_match_outcomes").length
  },
  // Keep simulator results in the same public response feed as other agent evidence.
  latest_responses: agentResponses.slice(-500).reverse().map(item => {
    const match = matchById.get(String(item.match_id));
    return { ...item, match_label: match ? `${match.home || "?"} – ${match.away || "?"}` : item.match_id, sport: match?.sport || null };
  })
};
await fs.writeFile("data/agent-responses-summary.json", JSON.stringify(responseSummary, null, 2) + "\n");
if (pendingGroqOrders.length) await fs.writeFile("data/groq-review.json", JSON.stringify(groqReview, null, 2) + "\n");
await fs.writeFile("data/agent-reports.json", JSON.stringify({
  generated_at: generatedAt,
  summary: decisions,
  sports: sportSummaries,
  priority_queue: board.priority_queue,
  matches: reports
}, null, 2) + "\n");
console.log(`Daily coordination completed: ${matches.length} fixtures, ${messages.length} agent messages, ${reports.length} match reviews.`);
