import fs from "node:fs/promises";

const read = async (path, fallback = {}) => {
  try { return JSON.parse(await fs.readFile(path, "utf8")); }
  catch { return fallback; }
};
const [matchesData, board, health, registry, calendar, orders, archive] = await Promise.all([
  read("data/matches.json", { matches: [] }),
  read("data/agent-board.json", { agents: [], task_queue: [], priority_queue: [] }),
  read("data/agent-health.json", { summary: {}, agents: [] }),
  read("data/source-registry.json", { sources: [], candidate_sources: [], discovered_sources: [] }),
  read("data/calendar.json", {}),
  read("data/brain-orders.json", { orders: [], summary: {} }),
  read("data/archive/index.json", {})
]);
const now = new Date();
const nowIso = now.toISOString();
const ageHours = value => {
  const stamp = Date.parse(value || "");
  return Number.isFinite(stamp) ? Math.round((now.getTime() - stamp) / 3_600_000 * 10) / 10 : null;
};
const matches = Array.isArray(matchesData.matches) ? matchesData.matches : [];
const healthSummary = health.summary || {};
const sportCounts = health.sport_counts || {};
const missingSports = ["football", "basketball", "tennis", "cricket"].filter(sport => !Number(sportCounts[sport] || 0));
const activeSources = (registry.sources || []).filter(source => source.status === "active");
const discoveredSources = registry.discovered_sources || [];
const pendingSources = discoveredSources.filter(source => source.status === "discovered_pending_review");
const orderCounts = orders.summary || {};
const anomalyCount = Number(healthSummary.anomalies_detected || 0);
const issues = [];
if (missingSports.length) issues.push({ severity: "critical", code: "missing_sports", title: "Sports absents", detail: missingSports.join(", ") });
if (anomalyCount) issues.push({ severity: "high", code: "data_anomalies", title: "Anomalies à vérifier", detail: anomalyCount + " anomalie(s) détectée(s)." });
if (Number(healthSummary.top_source_share_percent || 0) >= 70) issues.push({ severity: "high", code: "source_concentration", title: "Source trop dominante", detail: healthSummary.top_source + " représente " + healthSummary.top_source_share_percent + "% des observations comptées." });
if (pendingSources.length) issues.push({ severity: "normal", code: "pending_sources", title: "Sources découvertes à examiner", detail: pendingSources.length + " domaine(s) en attente de revue des conditions et de la couverture." });
if (Number(orderCounts.queued || 0)) issues.push({ severity: "normal", code: "queued_missions", title: "Missions en attente", detail: orderCounts.queued + " ordre(s) non exécuté(s) par un agent dédié." });
const generatedAge = ageHours(matchesData.generated_at);
const healthAge = ageHours(health.generated_at);
const calendarAge = ageHours(calendar.generated_at);
const agents = (board.agents || []).map(agent => {
  const own = (orders.orders || []).filter(order => order.assigned_agent === agent.id);
  const statuses = own.map(order => order.status);
  const status = statuses.includes("queued") ? "queued"
    : statuses.includes("in_progress") ? "in_progress"
    : statuses.includes("review_required") ? "review_required"
    : statuses.includes("completed") ? "completed"
    : (health.agents || []).find(item => item.id === agent.id)?.status || "monitoring";
  return { id: agent.id, role: agent.role, status, orders: own.length };
});
const report = {
  schema_version: 1, generated_at: nowIso, timezone: "Africa/Algiers",
  overall_status: issues.some(issue => issue.severity === "critical" || issue.severity === "high") ? "attention_required" : "operational",
  automation: {
    collector: "scheduled_every_4_hours",
    coordinator: "runs_after_successful_collection",
    publication: "runs_after_successful_coordination",
    sequence: ["Collecte des rencontres", "Contrôle et coordination des agents", "Cerveau central et état général", "Publication GitHub Pages"],
    api_policy: "APIs facultatives uniquement avec quota gratuit confirmé; aucune facturation autorisée."
  },
  metrics: {
    matches_active: matches.length, matches_reviewed: Number(healthSummary.matches_reviewed || 0),
    archived_matches: Number(archive.total_archived || healthSummary.archive_total || 0),
    source_observations: Number(healthSummary.source_observations_total || 0),
    source_observations_added_last_cycle: Number(healthSummary.source_observations_added || 0),
    anomalies_detected: anomalyCount, missing_sports: missingSports,
    sport_counts: sportCounts, active_sources: activeSources.length,
    candidate_sources: (registry.candidate_sources || []).length,
    discovered_sources_pending_review: pendingSources.length,
    top_source: healthSummary.top_source || "Non déterminée",
    top_source_share_percent: Number(healthSummary.top_source_share_percent || 0),
    priority_fixtures: (board.priority_queue || []).length,
    queued_deep_review_tasks: Number(board.coordinator?.queued_deep_review_tasks || 0)
  },
  freshness: {
    matches_generated_at: matchesData.generated_at || null, matches_age_hours: generatedAge,
    health_generated_at: health.generated_at || null, health_age_hours: healthAge,
    calendar_generated_at: calendar.generated_at || null, calendar_age_hours: calendarAge
  },
  missions: {
    total: Number(orderCounts.orders_issued || 0),
    completed: Number(orderCounts.completed || 0), in_progress: Number(orderCounts.in_progress || 0),
    queued: Number(orderCounts.queued || 0), review_required: Number(orderCounts.review_required || 0)
  },
  agents, issues,
  guardrails: [
    "Aucune cote ou promotion de bookmaker utilisée comme variable prédictive.",
    "Aucune donnée manquante inventée; incertitudes signalées.",
    "Une source en échec est écartée pour le cycle courant.",
    "Quota gratuit et absence de risque de facturation exigés avant activation d'une API.",
    "Une mission n'est terminée qu'après une sortie vérifiable."
  ]
};
await fs.writeFile("data/system-status.json", JSON.stringify(report, null, 2) + "\n");
console.log("System status:", report.overall_status, "|", matches.length, "fixtures |", agents.length, "agents |", issues.length, "issues.");
