import fs from "node:fs/promises";
import { summarizeTaskStatus } from "./agent-order-status.mjs";

const read = async (path, fallback = {}) => {
  try { return JSON.parse(await fs.readFile(path, "utf8")); }
  catch { return fallback; }
};
const [matchesData, board, health, registry, calendar, simulation, basketballSimulation, groqReview] = await Promise.all([
  read("data/matches.json", { matches: [] }),
  read("data/agent-board.json", { agents: [], messages: [], task_queue: [], priority_queue: [] }),
  read("data/agent-health.json", { summary: {}, agents: [] }),
  read("data/source-registry.json", { sources: [] }),
  read("data/calendar.json", {}),
  read("data/simulation-lab.json", { predictions: [], generated_at: null }),
  read("data/basketball-simulation-lab.json", { predictions: [], generated_at: null }),
  read("data/groq-review.json", { orders: [], generated_at: null, mode: "unavailable" })
]);
const now = new Date();
const nowIso = now.toISOString();
const freshHours = (value, maxHours) => {
  const stamp = Date.parse(value || "");
  return Number.isFinite(stamp) && now.getTime() - stamp >= -5 * 60_000 && now.getTime() - stamp <= maxHours * 3_600_000;
};
const rawMatches = Array.isArray(matchesData.matches) ? matchesData.matches : [];
// Le calendrier public est léger : réattacher les preuves détaillées par identifiant.
const rawMatchById = new Map(rawMatches.filter(match => match?.id != null).map(match => [String(match.id), match]));
const matches = Array.isArray(calendar.days)
  ? calendar.days.flatMap(day => Array.isArray(day.matches) ? day.matches : [])
    .map(calendarMatch => ({ ...(rawMatchById.get(String(calendarMatch.id)) || {}), ...calendarMatch }))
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
  healthFresh ? "completed" : "queued",
  "Rapport d'anomalies avec gravité et références.");
for (const sport of ["football", "basketball"]) {
  const own = upcoming.filter(match => match.sport === sport);
  const absent = missing.includes(sport);
  const task = absent ? "investigate_public_source_coverage" : "prepare_priority_match_dossiers";
  const executor = absent ? "scripts/quality-agents.mjs" : "scripts/analyze-priority-matches.mjs";
  const status = absent ? "queued" : summarizeTaskStatus(board.task_queue, "collect_team_form", sport + "-specialist");
  if (own.length || absent) add(sport + "-specialist", task, absent ? "critical" : "high",
    absent ? "Aucune rencontre de ce sport dans la base : identifier des sources publiques, gratuites et autorisées."
      : "Préparer un dossier sportif sourcé; les preuves existantes restent à vérifier.",
    own.slice(0, 8).map(match => String(match.id)), executor, status,
    "Dossier par rencontre avec URL, date, période et limites; aucune donnée estimée.");
}
for (const [agent, task, reason, executor] of [
  ["form-analyst", "compare_recent_form", "Comparer des périodes récentes et des échantillons comparables.", "scripts/analyze-priority-matches.mjs"],
  ["statistics-analyst", "build_statistical_comparison", "Comparer uniquement des statistiques sourcées.", "scripts/analyze-priority-matches.mjs"],
  ["verification-agent", "verify_sources_and_facts", "Contrôler les URL, identifiants, horodatages et fournisseurs indépendants.", "scripts/verify-priority-sources.mjs"]
]) add(agent, task, "high", reason, targetIds, executor,
  summarizeTaskStatus(board.task_queue, task, agent),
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
  healthFresh ? "completed" : "queued",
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
// Les agents ne lancent plus de missions de surveillance ou de recherche d'archives.
// Intégrer les missions Groq issues des rencontres les moins documentées.
const groqOrders = !groqReview.orders_integrated_at && Array.isArray(groqReview.orders) ? groqReview.orders : [];
for (const item of groqOrders) {
  if (!item || !item.match_id || !item.assigned_agent || !item.task) continue;
  orders.push({
    order_id: item.order_id || "groq-queued-" + String(orders.length + 1),
    issued_at: item.issued_at || groqReview.generated_at || nowIso,
    assigned_agent: item.assigned_agent,
    task: item.task,
    priority: item.priority === "critical" ? "critical" : "high",
    reason: item.reason || "Lacune de données identifiée par Groq.",
    target_match_ids: [String(item.match_id)],
    executor: "next coordination cycle",
    status: "queued",
    expected_output: item.expected_evidence || "Preuve sportive réelle, source URL et date de collecte.",
    completion_rule: "Validation uniquement après une collecte réelle, datée et vérifiable.",
    source: "Groq",
    next_cycle_dispatch: true
  });
}
if (groqOrders.length) {
  board.groq_coordination = {
    ...(board.groq_coordination || {}),
    status: "integrated_into_central_brain",
    integrated_at: nowIso,
    orders_integrated: groqOrders.length,
    priority: "least_documented_fixtures_first"
  };
}
const counts = Object.fromEntries(["completed", "in_progress", "queued", "review_required"].map(status =>
  [status, orders.filter(order => order.status === status).length]));
const output = {
  schema_version: 2, generated_at: nowIso, brain: "expert-coupon-central-director-v2",
  execution_policy: "Orchestration à dépendances non bloquantes : chaque rôle avance indépendamment sur ses propres preuves et peut proposer des sous-tâches utiles dans son domaine. Les transmissions coordonnent les travaux sans imposer d'ordre. Les scripts actuels restent déterministes; aucune autonomie LLM n'est simulée.",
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
    active_registered_sources: activeSources,
    groq_matches_reviewed: Number(groqReview.reviewed_match_count || 0),
    groq_orders_integrated: groqOrders.length
  },
  orders
};
board.brain_director = {
  name: output.brain, generated_at: nowIso,
  status: counts.queued || counts.review_required ? "attention_required" : "operational",
  summary: output.summary,
  next_cycle_policy: "À chaque cycle, recalculer la fenêtre glissante de 72 heures, actualiser les priorités et conserver les données historiques; le calendrier complet reste indépendant."
};
if (groqOrders.length) {
  groqReview.orders_integrated_at = nowIso;
  groqReview.orders_integrated_count = groqOrders.length;
  await fs.writeFile("data/groq-review.json", JSON.stringify(groqReview, null, 2) + "\n");
}
await fs.writeFile("data/brain-orders.json", JSON.stringify(output, null, 2) + "\n");
await fs.writeFile("data/agent-board.json", JSON.stringify(board, null, 2) + "\n");
console.log("Central brain v2:", counts.completed, "completed,", counts.queued, "queued,", counts.review_required, "requiring review.");
