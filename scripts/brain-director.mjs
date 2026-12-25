import fs from "node:fs/promises";

const read = async (path, fallback = {}) => {
  try { return JSON.parse(await fs.readFile(path, "utf8")); }
  catch { return fallback; }
};
const [matchesData, board, health, registry, calendar, archive, simulation, archiveResearch, basketballSimulation] = await Promise.all([
  read("data/matches.json", { matches: [] }),
  read("data/agent-board.json", { agents: [], messages: [], task_queue: [], priority_queue: [] }),
  read("data/agent-health.json", { summary: {}, agents: [] }),
  read("data/source-registry.json", { sources: [] }),
  read("data/calendar.json", {}),
  read("data/archive/index.json", {}),
  read("data/simulation-lab.json", { predictions: [], generated_at: null }),
  read("data/archive-research.json", { coverage: {}, teams: {}, generated_at: null }),
  read("data/basketball-simulation-lab.json", { predictions: [], generated_at: null })
]);
const now = new Date();
const nowIso = now.toISOString();
const freshHours = (value, maxHours) => {
  const stamp = Date.parse(value || "");
  return Number.isFinite(stamp) && now.getTime() - stamp >= -5 * 60_000 && now.getTime() - stamp <= maxHours * 3_600_000;
};
const rawMatches = Array.isArray(matchesData.matches) ? matchesData.matches : [];
// Les ordres du cerveau central ciblent le calendrier canonique dédoublonné,
// jamais les lignes brutes de plusieurs fournisseurs.
const matches = Array.isArray(calendar.days)
  ? calendar.days.flatMap(day => Array.isArray(day.matches) ? day.matches : [])
  : rawMatches;
const priority = Array.isArray(board.priority_queue) ? board.priority_queue : [];
const priorityIds = new Set(priority.map(item => String(item.match_id ?? item.id ?? "")));
const upcoming = matches.filter(match => priorityIds.has(String(match.id)));
const summary = health.summary || {};
const healthAgents = new Map((health.agents || []).map(agent => [agent.id, agent]));
const missing = Array.isArray(summary.missing_sports) ? summary.missing_sports : [];
const activeSources = (registry.sources || []).filter(source => source.status === "active").length;
const orders = [];
const add = (agent, task, priorityLevel, reason, targets, executor, status, expected) => {
  orders.push({
    order_id: "brain-" + String(orders.length + 1).padStart(3, "0"),
    issued_at: nowIso, assigned_agent: agent, task, priority: priorityLevel, reason,
    target_match_ids: targets || [], executor: executor || null, status,
    expected_output: expected,
    completion_rule: "Ne marquer completed qu'après une sortie réellement produite, fraîche et vérifiable."
  });
};
const targetIds = upcoming.slice(0, 12).map(match => String(match.id));
const coordinatorFresh = freshHours(board.generated_at, 8);
add("central-coordinator", "prioritize_and_dispatch", "critical",
  "Construire la file selon les coups d'envoi, les lacunes de couverture et les risques.",
  targetIds, "scripts/coordinate-agents.mjs",
  coordinatorFresh && Array.isArray(board.task_queue) && Array.isArray(board.priority_queue) ? "completed" : "review_required",
  "File de missions horodatée, priorisée et avec dépendances.");
const calendarOk = freshHours(calendar.generated_at, 8) &&
  Number(calendar.scheduled_matches || 0) + Number(calendar.unscheduled_count || 0) === Number(calendar.total_matches || -1);
add("calendar-organizer", "publish_local_kickoff_calendar", "high",
  "Organiser toutes les rencontres par jour et heure Africa/Algiers.",
  [], "scripts/calendar-organizer.mjs", calendarOk ? "completed" : "review_required",
  "Calendrier local et rencontres sans horaire fiable isolées.");
const healthFresh = freshHours(health.generated_at, 8);
const anomalyCount = Number(summary.anomalies_detected || 0);
add("fixture-auditor", "audit_fixture_integrity", "high",
  "Contrôler les anomalies de fiches sans corriger par supposition.",
  targetIds, "scripts/quality-agents.mjs",
  healthFresh ? (anomalyCount ? "review_required" : "completed") : "queued",
  "Rapport d'anomalies avec gravité et références.");
for (const sport of ["football", "basketball"]) {
  const own = upcoming.filter(match => match.sport === sport);
  const hasEvidence = own.some(match =>
    (Array.isArray(match.recent_results) && match.recent_results.some(team => Array.isArray(team.results) && team.results.length)) ||
    Boolean(match.statistics?.verified_at) ||
    match.basketball_analysis?.status === "available"
  );
  const absent = missing.includes(sport);
  const task = absent ? "investigate_public_source_coverage" : "prepare_priority_match_dossiers";
  // The shared priority analyzer now collects and summarizes both football and basketball team schedules.
  const executor = ["football", "basketball"].includes(sport) ? "scripts/analyze-priority-matches.mjs" : null;
  const status = absent ? "queued" : (hasEvidence ? "review_required" : "queued");
  if (own.length || absent) add(sport + "-specialist", task, absent ? "critical" : "high",
    absent ? "Aucune rencontre de ce sport dans la base : identifier des sources publiques, gratuites et autorisées."
      : "Préparer un dossier sportif sourcé; les preuves existantes restent à vérifier.",
    own.slice(0, 8).map(match => String(match.id)), executor, status,
    "Dossier par rencontre avec URL, date, période et limites; aucune donnée estimée.");
}
const queuedDeep = Number(board.coordinator?.queued_deep_review_tasks || 0);
for (const [agent, task, reason] of [
  ["form-analyst", "compare_recent_form", "Comparer des périodes récentes et des échantillons comparables."],
  ["statistics-analyst", "build_statistical_comparison", "Comparer uniquement des statistiques sourcées."],
  ["team-news-verifier", "verify_team_news_and_lineups", "Vérifier les annonces officielles et compositions."],
  ["verification-agent", "verify_all_claims_and_sources", "Contrôler valeurs, URLs, dates et indépendance réelle des sources."]
]) add(agent, task, "high", reason, targetIds, null, queuedDeep ? "queued" : "review_required",
  "Compte rendu avec preuves, incertitudes et date de consultation.");
if (missing.length) add("coverage-agent", "close_missing_sport_gaps", "critical",
  "La couverture de certains sports est absente; rechercher des sources admissibles.",
  [], "scripts/quality-agents.mjs", "review_required",
  "Sports couverts, absents et sources candidates documentées.");
else add("coverage-agent", "monitor_sport_coverage", "normal",
  "Surveiller la présence du football et du basketball.", [], "scripts/quality-agents.mjs",
  healthFresh ? "completed" : "queued", "Synthèse de couverture multi-sports.");
add("source-provenance-agent", "catalogue_source_observations", "high",
  "Cataloguer les URLs observées sans les présenter comme des validations indépendantes.",
  [], "scripts/quality-agents.mjs",
  healthFresh ? "completed" : "queued", "Observations traçables avec domaine et horodatage.");
add("fixture-sanity-agent", "detect_stale_and_invalid_fixtures", "high",
  "Détecter statuts périmés, équipes génériques et incohérences.",
  targetIds, "scripts/quality-agents.mjs",
  healthFresh ? (anomalyCount ? "review_required" : "completed") : "queued",
  "Anomalies classées par gravité; aucune correction automatique.");
const simulationFresh = freshHours(simulation.generated_at, 8);
const basketballSimulationFresh = freshHours(basketballSimulation.generated_at, 8);
const simulationCount = (simulationFresh && Array.isArray(simulation.predictions) ? simulation.predictions.length : 0) +
  (basketballSimulationFresh && Array.isArray(basketballSimulation.predictions) ? basketballSimulation.predictions.length : 0);
add("independent-simulator", "simulate_independent_match_outcomes", "critical",
  "Produire des simulations autonomes football et basketball à partir des seules données sportives antérieures au coup d'envoi; transmettre ensuite les diagnostics aux autres agents pour vérification.",
  targetIds, "scripts/simulate-matches.mjs + scripts/simulate-basketball.mjs",
  simulationCount > 0 ? "completed" : "queued",
  "Simulation horodatée, probabilités par marché documenté, échantillon et sources; aucune entrée bookmaker.");
const archiveAt = archive.generated_at || summary.archive_generated_at;
add("archive-watch-agent", "check_archive_freshness", "normal",
  "Contrôler la fraîcheur de l'archive et les rencontres terminées.",
  [], "scripts/archive.mjs", freshHours(archiveAt, 36) ? "completed" : "review_required",
  "Index d'archive horodaté et cohérent.");
const archiveResearchFresh = freshHours(archiveResearch.generated_at, 36);
const confirmedArchiveScores = Number(archiveResearch.coverage?.verified_finished || archiveResearch.coverage?.confirmed_score_records || 0);
const archiveMemoryReady = archiveResearchFresh &&
  Number(archiveResearch.coverage?.archive_records_read || archiveResearch.coverage?.archive_entries || 0) > 0;
add("archive-research-agent", "study_and_index_verified_historical_archives", "high",
  "Étudier les archives terminées, extraire les résultats prouvés et préparer une mémoire historique réutilisable par le simulateur.",
  [], "scripts/archive-research-agent.mjs",
  archiveMemoryReady ? "completed" : "review_required",
  "Index interne horodaté par sport, équipe, compétition et confrontation. Scores confirmés avec provenance : " + confirmedArchiveScores + ".");
const counts = Object.fromEntries(["completed", "in_progress", "queued", "review_required"].map(status =>
  [status, orders.filter(order => order.status === status).length]));
const output = {
  schema_version: 2, generated_at: nowIso, brain: "expert-coupon-central-director-v2",
  execution_policy: "Orchestrateur déterministe : les statuts reflètent les sorties réellement disponibles. Les rôles sans exécuteur dédié restent en attente; aucune autonomie LLM n'est simulée.",
  decision_policy: [
    "Limiter les analyses approfondies aux rencontres des 72 prochaines heures; conserver le calendrier complet des rencontres à venir.",
    "Traiter les sports absents, anomalies et concentrations de fournisseurs.",
    "Ne pas compter deux domaines d'un même fournisseur comme deux sources indépendantes.",
    "Écarter une source en échec pour le cycle courant sans multiplier les tentatives.",
    "Désactiver toute API en quota épuisé ou à risque de facturation.",
    "Exiger URL, date et preuve avant validation d'une information.",
    "Ne jamais utiliser les cotes ou promotions des bookmakers comme variables prédictives."
  ],
  summary: {
    orders_issued: orders.length, ...counts, upcoming_fixtures_considered: upcoming.length,
    missing_sports: missing, anomalies_detected: anomalyCount,
    dominant_source_share_percent: Number(summary.top_source_share_percent || 0),
    active_registered_sources: activeSources
  },
  orders
};
board.brain_director = {
  name: output.brain, generated_at: nowIso,
  status: counts.queued || counts.review_required ? "attention_required" : "operational",
  summary: output.summary,
  next_cycle_policy: "À chaque cycle, recalculer la fenêtre glissante de 72 heures, actualiser les priorités et conserver les données historiques; le calendrier complet reste indépendant."
};
await fs.writeFile("data/brain-orders.json", JSON.stringify(output, null, 2) + "\n");
await fs.writeFile("data/agent-board.json", JSON.stringify(board, null, 2) + "\n");
console.log("Central brain v2:", counts.completed, "completed,", counts.queued, "queued,", counts.review_required, "requiring review.");
