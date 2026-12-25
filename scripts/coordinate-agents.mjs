import fs from "node:fs/promises";

const input = JSON.parse(await fs.readFile("data/matches.json", "utf8"));
let externalSports = { generated_at: null, team_results: [], cricket_match_summaries: [], nfl_reference: { status: "not_loaded" }, sources: {} };
try { externalSports = JSON.parse(await fs.readFile("data/external-sports-knowledge.json", "utf8")); } catch {}
let archiveResearch = { generated_at: null, coverage: {}, teams: {} };
try { archiveResearch = JSON.parse(await fs.readFile("data/archive-research.json", "utf8")); } catch {}
let archiveIntelligence = { generated_at: null, external_team_profiles: {}, external_cricket_matches: [], external_player_statistics: {} };
try { archiveIntelligence = JSON.parse(await fs.readFile("data/archive-intelligence.json", "utf8")); } catch {}
let prioritySourceVerification = { generated_at: null, matches: [] };
try { prioritySourceVerification = JSON.parse(await fs.readFile("data/priority-source-verification.json", "utf8")); } catch {}
let teamNewsVerification = { generated_at: null, entries: [], quota_blocked: false };
try { teamNewsVerification = JSON.parse(await fs.readFile("data/team-news-verification.json", "utf8")); } catch {}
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
const teamNewsStamp = Date.parse(teamNewsVerification.generated_at || "");
const teamNewsReportFresh = Number.isFinite(teamNewsStamp) &&
  now.getTime() - teamNewsStamp <= 8 * 60 * 60 * 1000 &&
  now.getTime() >= teamNewsStamp - 5 * 60 * 1000;
const teamNewsByMatch = new Map((teamNewsReportFresh && Array.isArray(teamNewsVerification.entries)
  ? teamNewsVerification.entries : []).map(item => [String(item.match_id), item]));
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
const DEEP_REVIEW_WINDOW_HOURS = 72;
// Seules les rencontres des 72 prochaines heures entrent dans l'analyse approfondie.
// Le calendrier général reste indépendant et conserve toutes les rencontres à venir.
const priorityQueue = canonicalMatches
  .map(match => ({ match, kickoff: Date.parse(match.kickoff_utc || match.date) }))
  .filter(item => sports.includes(item.match.sport) && Number.isFinite(item.kickoff) && item.kickoff >= now.getTime() && item.kickoff <= now.getTime() + DEEP_REVIEW_WINDOW_HOURS * 60 * 60 * 1000)
  .sort((a, b) => a.kickoff - b.kickoff);
const priorityById = new Map(priorityQueue.map((item, index) => [String(item.match.id), {
  rank: index + 1,
  hours_until_kickoff: Math.round((item.kickoff - now.getTime()) / 3600000 * 10) / 10
}]));

// Le coordinateur central agit comme cerveau d'orchestration : il attribue les missions,
// fixe leur ordre et conserve les dépendances. Les missions restent "queued" tant qu'un
// collecteur réel n'a pas fourni de preuves ; une affectation n'est jamais une analyse terminée.
const hasVerifiedBasketballAnalysis = match => Boolean(
  match?.sport === "basketball" &&
  match.basketball_analysis?.status === "available" &&
  Number(match.basketball_analysis.home?.sample_size) >= 5 &&
  Number(match.basketball_analysis.away?.sample_size) >= 5 &&
  Number.isFinite(Number(match.basketball_analysis.projection?.total_points))
);
const taskQueue = [];
// Une mission ne peut être terminée que si ses propres preuves existent ET
// si toutes ses dépendances sont déjà terminées dans ce même cycle.
const completedTaskIds = new Set();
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
    { agent: "independent-simulator", task: "simulate_independent_match_outcomes", depends_on: ["collect_team_form", "build_statistical_comparison"] },
    { agent: "team-news-verifier", task: "check_team_news_and_lineups", depends_on: [] },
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
            : stage.task === "check_team_news_and_lineups"
              ? (() => {
                  const news = teamNewsByMatch.get(matchId);
                  const checkedAt = Date.parse(news?.checked_at || "");
                  return news?.status === "checked" && Number.isFinite(checkedAt) &&
                    now.getTime() - checkedAt <= 8 * 60 * 60 * 1000 &&
                    now.getTime() >= checkedAt - 5 * 60 * 1000;
                })()
              : stage.task === "verify_sources_and_facts"
              ? sourceVerificationByMatch.get(matchId)?.status === "provenance_multi_source"
              : false;
    const taskId = `deep-${matchId}-${stage.task}`;
    const dependenciesReady = stage.depends_on.every(name =>
      completedTaskIds.has(`deep-${matchId}-${name}`)
    );
    const completed = evidenceReady && dependenciesReady;
    const verificationStatus = sourceVerificationByMatch.get(matchId)?.status || "insufficient_provenance";
    const teamNewsResult = teamNewsByMatch.get(matchId);
    const teamNewsHasReference = Boolean(teamNewsResult?.summary_url || teamNewsResult?.event_id);
    const teamNewsStatus = teamNewsResult?.status || "pending";
    const requiresDedicatedReview = stage.task === "check_team_news_and_lineups"
      ? (!teamNewsHasReference || ["review_required", "http_error", "network_error", "quota_blocked"].includes(teamNewsStatus))
      : stage.task === "verify_sources_and_facts" && verificationStatus !== "provenance_multi_source";
    if (completed) completedTaskIds.add(taskId);
    taskQueue.push({
      task_id: taskId,
      match_id: matchId,
      priority_rank: item.rank,
      kickoff: new Date(item.kickoff).toISOString(),
      hours_until_kickoff: Math.round((item.kickoff - now.getTime()) / 3600000 * 10) / 10,
      assigned_agent: stage.agent,
      task: stage.task,
      depends_on: stage.depends_on.map(name => `deep-${matchId}-${name}`),
      status: completed ? "completed" : requiresDedicatedReview ? "review_required" : "queued",
      blocked_reason: !requiresDedicatedReview ? null
        : stage.task === "check_team_news_and_lineups"
          ? teamNewsStatus === "quota_blocked"
            ? "ESPN a répondu HTTP 429; aucun nouvel appel automatique ne sera tenté."
            : teamNewsHasReference
              ? "Le résumé ESPN n'a pas pu être vérifié; les actualités et compositions restent inconnues."
              : "Aucune référence d'événement ESPN exploitable pour vérifier les actualités et compositions."
          : verificationStatus === "single_source_review"
            ? "Une seule source indépendante récente est disponible; un recoupement supplémentaire est nécessaire."
            : "La provenance des sources est absente, invalide ou trop ancienne pour une vérification fiable.",
      evidence_source: completed
        ? (stage.task === "simulate_independent_match_outcomes"
          ? "independent-simulator / historical sports data"
          : stage.task === "check_team_news_and_lineups"
            ? "ESPN event summary / " + (teamNewsResult?.summary_url || "")
            : stage.task === "verify_sources_and_facts"
              ? "priority-source-verification / " + (sourceVerificationByMatch.get(matchId)?.providers || []).join(", ")
              : (match.statistics?.source || "ESPN"))
        : null,
      completed_at: completed
        ? (stage.task === "simulate_independent_match_outcomes"
          ? (match.sport === "basketball" ? basketballSimulationLab.generated_at : simulationLab.generated_at)
          : stage.task === "check_team_news_and_lineups"
            ? teamNewsResult.checked_at
            : stage.task === "verify_sources_and_facts"
              ? prioritySourceVerification.generated_at
              : (match.statistics?.verified_at || generatedAt))
        : null,
      completion_rule: stage.task === "check_team_news_and_lineups"
        ? "Terminer après une réponse HTTP 200 datée du résumé ESPN; les champs absents restent inconnus et ne prouvent pas l'absence de blessure ou de composition."
        : stage.task === "verify_sources_and_facts"
          ? "Ne terminer qu'après contrôle des URL, identifiants, horodatages récents et de deux fournisseurs indépendants; cela valide la provenance, pas les compositions."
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
const archiveSummary = {
  generated_at: archiveResearch.generated_at || null,
  verified_finished: Number(archiveResearch.coverage?.verified_finished || 0),
  teams_profiled: Object.keys(archiveResearch.teams || {}).length,
  sports: archiveResearch.sports || {},
  sport_coverage: archiveResearch.sport_coverage || {},
  external_memory_generated_at: archiveIntelligence.generated_at || null,
  external_national_team_profiles: Object.keys(archiveIntelligence.external_team_profiles || {}).length,
  external_cricket_matches: (archiveIntelligence.external_cricket_matches || []).length,
  external_nfl_player_rows: Number(archiveIntelligence.external_player_statistics?.rows || 0)
};
for (const agent of (promptCatalog.agents || [])) {
  addMessage("source-data-hub", agent.id, "shared_external_sports_knowledge",
    null,
    "Banque commune disponible dans data/external-sports-knowledge.json et data/match-knowledge.json.external_sports. " +
    JSON.stringify(externalSummary) +
    " Règles : données historiques seulement; rapprocher équipe/sport/format/date avant usage; conserver licence, source et retrieved_at; ne jamais présenter comme composition ou statistique confirmée du match à venir. " +
    "Cricsheet fournit des résumés dérivés des livraisons récentes; EloCross couvre uniquement les sélections nationales; nflverse fournit des statistiques hebdomadaires de joueurs NFL, par match."
  );
  addMessage("archive-research-agent", agent.id, "shared_verified_archive_knowledge", null,
    "Mémoire historique interne : data/archive-research.json pour les résultats canoniques de clubs; data/archive-intelligence.json pour les profils nationaux séparés par sport/niveau, les références cricket et les statistiques NFL. Couverture : " + JSON.stringify(archiveSummary) +
    " Filtrer par sport, niveau, équipe, compétition et date; conserver source, URL, licence et taille d’échantillon. Ne jamais mélanger une sélection nationale avec un club ni assimiler l’historique à une composition actuelle.");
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
      `Pré-contrôle structurel uniquement (pas une analyse sportive approfondie). État : ${state}. Éléments à documenter : ${missingEvidence.length ? missingEvidence.join("; ") : "aucun champ critique détecté"}. ${priorityById.has(String(match.id)) ? "Une mission approfondie est affectée dans la file du coordinateur." : "Hors fenêtre d'analyse approfondie de 72 heures."}`);
  }
  addMessage(agent, "central-coordinator", "sport_summary", null,
    `Contrôle léger : ${reviewed} rencontres. Fiches nécessitant des données sportives supplémentaires : ${needsData}. Les ${priorityQueue.length} rencontres de la fenêtre d'analyse de 72 heures sont traitées par ordre de coup d'envoi.`);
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

const teamNewsRows = teamNewsReportFresh && Array.isArray(teamNewsVerification.entries) ? teamNewsVerification.entries : [];
const teamNewsChecked = teamNewsRows.filter(item => item.status === "checked").length;
const teamNewsPending = teamNewsRows.filter(item => item.status === "pending").length;
const teamNewsReview = teamNewsRows.filter(item => item.status === "review_required" || item.status === "http_error" || item.status === "network_error").length;
const teamNewsQuotaBlocked = Boolean(teamNewsVerification.quota_blocked);
addMessage("team-news-verifier", "central-coordinator", "team_news_check", null,
  `Contrôle des résumés ESPN : ${teamNewsChecked} rencontres vérifiées, ${teamNewsPending} en attente du prochain cycle limité, ${teamNewsReview} sans référence ou avec erreur${teamNewsQuotaBlocked ? "; appels suspendus après HTTP 429" : ""}. Les champs absents restent inconnus et ne sont pas interprétés comme une absence de blessure ou de composition.`);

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
  matches_requiring_sports_evidence: reports.filter(report => report.status === "insufficient_sports_data" || report.status === "partial_evidence").length,
  matches_requiring_metadata_correction: invalidFixtures,
  queued_deep_review_tasks: taskQueue.filter(task => task.status === "queued").length,
  completed_deep_review_tasks: taskQueue.filter(task => task.status === "completed").length,
  review_required_deep_review_tasks: taskQueue.filter(task => task.status === "review_required").length,
  deep_review_queue_size: priorityQueue.length,
  deep_review_limit: priorityQueue.length,
  deep_review_window_hours: DEEP_REVIEW_WINDOW_HOURS,
  rule: "Aucune recommandation de pari n'est publiée par le coordinateur sans statistiques sportives vérifiées, comparables et suffisamment récentes."
};
addMessage("central-coordinator", "expert-coupon-site", "daily_digest", null,
  `Bilan quotidien : ${matches.length} pré-contrôles structurels (pas des analyses approfondies). ${invalidFixtures} fiches avec anomalies de métadonnées. ${reports.filter(report => report.status === "insufficient_sports_data" || report.status === "partial_evidence").length} fiches nécessitent des preuves sportives supplémentaires. ${priorityQueue.length} rencontres prioritaires sur 72 heures, ${taskQueue.filter(task => task.status === "completed").length} missions de collecte/comparaison terminées avec preuves et ${taskQueue.filter(task => task.status === "queued").length} missions encore en attente. Aucune sélection automatique publiée.`);

const board = {
  schema_version: 1,
  generated_at: generatedAt,
  workflow: "daily-agent-coordination",
  communication: "Le coordinateur central est le cerveau d'orchestration : il priorise, affecte les missions, impose les dépendances et consolide les retours. Chaque cycle diffuse la banque externe partagée à tous les agents via shared_external_sports_knowledge. Les scripts exécutent des contrôles déterministes ; ils ne sont pas des agents LLM autonomes.",
  agents: promptCatalog.agents,
  agent_execution_mode: promptCatalog.execution_mode,
  shared_agent_rules: promptCatalog.shared_rules,
  messages,
  task_queue: taskQueue,
  orchestration: {
    brain: "central-coordinator",
    policy: "Rencontres des 72 prochaines heures uniquement, classées par prochain coup d'envoi.",
    pipeline: ["spécialiste du sport : collecte", "form-analyst : forme récente", "statistics-analyst : comparaison statistique", "independent-simulator : simulation autonome publiée avant débat", "team-news-verifier : actualités et compositions", "verification-agent : contrôle des preuves et confrontation", "central-coordinator : décision finale"],
    queued_tasks: taskQueue.filter(task => task.status === "queued").length,
    completed_tasks: taskQueue.filter(task => task.status === "completed").length,
    review_required_tasks: taskQueue.filter(task => task.status === "review_required").length,
    rule: "Une tâche ne peut être déclarée terminée sans résultat exploitable, source et date de vérification."
  },
  coordinator: decisions,
  sport_summaries: sportSummaries,
  duplicate_groups: duplicates,
  priority_queue: priorityQueue.map((item, index) => ({ rank: index + 1, match_id: item.match.id, sport: item.match.sport, home: item.match.home, away: item.match.away, date: new Date(item.kickoff).toISOString(), kickoff_utc: new Date(item.kickoff).toISOString() }))
};
await fs.writeFile("data/agent-board.json", JSON.stringify(board, null, 2) + "\n");
await fs.writeFile("data/agent-reports.json", JSON.stringify({
  generated_at: generatedAt,
  summary: decisions,
  sports: sportSummaries,
  priority_queue: board.priority_queue,
  matches: reports
}, null, 2) + "\n");
console.log(`Daily coordination completed: ${matches.length} fixtures, ${messages.length} agent messages, ${reports.length} match reviews.`);
