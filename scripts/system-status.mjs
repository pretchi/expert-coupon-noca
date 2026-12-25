import fs from "node:fs/promises";

const read = async (path, fallback = {}) => {
  try { return JSON.parse(await fs.readFile(path, "utf8")); }
  catch { return fallback; }
};
const [matchesData, board, health, registry, calendar, orders, archive, agentExecutions,
  thesportsdbStatus, openligadbStatus, tavilyStatus, openaiStatus, grokStatus, apiFootballAudit, basketballSimulationLab, prioritySourceVerification, teamNewsVerification] = await Promise.all([
  read("data/matches.json", { matches: [] }),
  read("data/agent-board.json", { agents: [], task_queue: [], priority_queue: [] }),
  read("data/agent-health.json", { summary: {}, agents: [] }),
  read("data/source-registry.json", { sources: [], candidate_sources: [], discovered_sources: [] }),
  read("data/calendar.json", {}),
  read("data/brain-orders.json", { orders: [], summary: {} }),
  read("data/archive/index.json", {}),
  read("data/agent-execution-errors.json", { executions: [] }),
  read("data/thesportsdb-status.json", {}),
  read("data/openligadb-status.json", {}),
  read("data/tavily-discovery-status.json", {}),
  read("data/openai-review-status.json", {}),
  read("data/grok-review-status.json", {}),
  read("data/api-football-audit.json", {}),
  read("data/basketball-simulation-lab.json", { predictions: [] }),
  read("data/priority-source-verification.json", { generated_at: null, summary: {} }),
  read("data/team-news-verification.json", { generated_at: null, summary: {}, quota_blocked: false })
]);
const archiveResearch = await read("data/archive-research.json", { generated_at: null, coverage: {}, teams: {} });
const [archiveStudy, archiveIntelligence] = await Promise.all([
  read("data/archive-study.json", { generated_at: null, external_reference_catalogue: {} }),
  read("data/archive-intelligence.json", { generated_at: null, external_team_profiles: {}, external_cricket_matches: [], external_player_statistics: {} })
]);
const knowledge = await read("data/match-knowledge.json", { stats: {}, sport_history: {} });
const basketballHistory = knowledge.sport_history?.basketball || { teams: {}, results: {} };
const now = new Date();
const nowIso = now.toISOString();
const ageHours = value => {
  const stamp = Date.parse(value || "");
  return Number.isFinite(stamp) ? Math.round((now.getTime() - stamp) / 3_600_000 * 10) / 10 : null;
};
const rawMatches = Array.isArray(matchesData.matches) ? matchesData.matches : [];
// The calendar is the canonical public fixture set after validation and deduplication.
// System-wide active counts must describe what users can actually see, not raw source rows.
const calendarMatches = Array.isArray(calendar.days)
  ? calendar.days.flatMap(day => Array.isArray(day.matches) ? day.matches : [])
  : [];
const matches = calendarMatches.length ? calendarMatches : rawMatches;
const healthSummary = health.summary || {};
const sportCounts = matches.reduce((counts, match) => {
  const sport = String(match.sport || "unknown");
  counts[sport] = (counts[sport] || 0) + 1;
  return counts;
}, {});
const missingSports = ["football", "basketball"].filter(sport => !Number(sportCounts[sport] || 0));
const sportCollectionDiagnostics = {
  additional_competitions_checked: Array.isArray(matchesData.additional_competitions_checked) ? matchesData.additional_competitions_checked : [],
  additional_sport_diagnostics: matchesData.additional_sport_diagnostics || {},
  cricket_series_checked: Number(matchesData.cricket_series_checked || 0),
  cricket_fixtures_collected: Number(matchesData.cricket_fixtures_collected || 0)
};
const missingSportDetails = missingSports.map(sport => sport + " : aucune rencontre source dans le cycle.").join(" | ");
const activeSources = (registry.sources || []).filter(source => source.status === "active");
const discoveredSources = registry.discovered_sources || [];
const pendingSources = discoveredSources.filter(source => source.status === "discovered_pending_review");
const apiRecord = (id, name, status, requestsMade, lastActivity) => ({
  id, name,
  state: status.blocked_until_manual_review ? "blocked_until_manual_review"
    : status.state || (status.api_key_configured ? "configured" : "not_configured"),
  requests_made: Number(requestsMade || 0),
  last_activity: lastActivity || null,
  blocked_until_manual_review: Boolean(status.blocked_until_manual_review)
});
const apiSources = [
  apiRecord("thesportsdb", "TheSportsDB", thesportsdbStatus, thesportsdbStatus.requests_made, thesportsdbStatus.last_attempt_at || thesportsdbStatus.completed_at),
  apiRecord("openligadb", "OpenLigaDB", openligadbStatus, openligadbStatus.requests_made, openligadbStatus.last_attempt_at || openligadbStatus.completed_at),
  apiRecord("tavily", "Tavily", tavilyStatus, tavilyStatus.requests_made, tavilyStatus.last_search_date || tavilyStatus.generated_at),
  apiRecord("openai", "OpenAI", openaiStatus, openaiStatus.last_attempt_date ? 1 : 0, openaiStatus.last_attempt_date || openaiStatus.last_success_date),
  apiRecord("grok", "xAI Grok", grokStatus, grokStatus.last_attempt_date ? 1 : 0, grokStatus.last_attempt_date || grokStatus.last_success_date),
  apiRecord("api-football", "API-Football", {
    blocked_until_manual_review: apiFootballAudit.status === "blocked_account_suspended",
    state: apiFootballAudit.status || "not_audited",
    api_key_configured: apiFootballAudit.status === "blocked_account_suspended"
  }, apiFootballAudit.requests_made, apiFootballAudit.audited_at)
];
const blockedApiSources = apiSources.filter(source => source.blocked_until_manual_review);
const waitingQuotaSources = apiSources.filter(source => source.state === "waiting_for_free_quota_confirmation");
const orderCounts = orders.summary || {};
const activeAnomalies = Array.isArray(health.anomalies)
  ? health.anomalies.filter(item => {
      const match = rawMatches.find(row => String(row.id) === String(item.match_id));
      return match && ["football", "basketball"].includes(String(match.sport || "").toLowerCase());
    })
  : null;
const anomalyRows = activeAnomalies
  || (Array.isArray(health.anomalies) ? health.anomalies : []);
const anomalyCount = anomalyRows.length
  ? new Set(anomalyRows.map(item => String(item.match_id))).size
  : Number(healthSummary.anomalies_detected || 0);
const highAnomalyCount = new Set(anomalyRows
  .filter(item => ["high", "critical"].includes(String(item.severity || "").toLowerCase()))
  .map(item => String(item.match_id))).size;
const executionRows = Array.isArray(agentExecutions.executions) ? agentExecutions.executions : [];
const failedExecutions = executionRows.filter(item => item.status === "failed");
const issues = [];
if (missingSports.length) issues.push({ severity: "high", code: "missing_sports", title: "Couverture sportive à compléter", detail: missingSportDetails });
if (anomalyCount) issues.push({
  severity: highAnomalyCount ? "high" : "normal",
  code: "data_anomalies",
  title: "Anomalies à vérifier",
  detail: anomalyCount + " anomalie(s) détectée(s), dont " + highAnomalyCount + " critique(s) ou élevée(s)."
});
if (failedExecutions.length) issues.push({ severity: "high", code: "agent_execution_failures", title: "Étapes agents en échec", detail: failedExecutions.length + " étape(s) isolée(s) : " + failedExecutions.map(item => item.agent_id).join(", ") + ". Les autres étapes ont continué." });
if (Number(healthSummary.top_source_share_percent || 0) >= 70) issues.push({ severity: "high", code: "source_concentration", title: "Source trop dominante", detail: healthSummary.top_source + " représente " + healthSummary.top_source_share_percent + "% des observations comptées." });
if (pendingSources.length) issues.push({ severity: "normal", code: "pending_sources", title: "Sources découvertes à examiner", detail: pendingSources.length + " domaine(s) en attente de revue des conditions et de la couverture." });
if (Number(orderCounts.queued || 0)) issues.push({ severity: "normal", code: "queued_missions", title: "Missions en attente", detail: orderCounts.queued + " ordre(s) non exécuté(s) par un agent dédié." });
const reviewRequiredMissions = Number(orderCounts.review_required || 0);
const queuedDeepReviewTasks = Number(board.coordinator?.queued_deep_review_tasks || 0);
const reviewRequiredDeepReviewTasks = Number(board.coordinator?.review_required_deep_review_tasks || 0);
if (reviewRequiredMissions || queuedDeepReviewTasks || reviewRequiredDeepReviewTasks) issues.push({
  severity: reviewRequiredMissions || reviewRequiredDeepReviewTasks ? "high" : "normal",
  code: "review_backlog",
  title: "Vérifications et analyses encore en attente",
  detail: reviewRequiredMissions + " mission(s) exigent une revue; " +
    reviewRequiredDeepReviewTasks + " tâche(s) nécessitent une revue dédiée; " +
    queuedDeepReviewTasks + " tâche(s) attendent encore des preuves exploitables."
});

if (teamNewsVerification.quota_blocked) issues.push({
  severity: "high",
  code: "team_news_source_quota_blocked",
  title: "Contrôle des actualités suspendu après HTTP 429",
  detail: "Le contrôle ESPN a reçu HTTP 429. Aucun nouvel appel automatique ne sera tenté."
});
const sourceConfirmation = calendar.source_confirmation_summary || {};
const singleSourceFixtures = Number(sourceConfirmation.single_source || 0);
const confirmedFixtures = Number(calendar.total_matches || 0);
if (confirmedFixtures && singleSourceFixtures / confirmedFixtures >= 0.9) issues.push({
  severity: "normal", code: "single_source_coverage", title: "Couverture majoritairement mono-source",
  detail: singleSourceFixtures + " rencontres sur " + confirmedFixtures + " reposent sur une seule source; renforcer les recoupements avant les analyses sensibles."
});
if (blockedApiSources.length) issues.push({ severity: "normal", code: "api_sources_blocked", title: "Sources API mises en sécurité", detail: blockedApiSources.map(source => source.name).join(", ") + " : réactivation après vérification manuelle uniquement." });
if (waitingQuotaSources.length) issues.push({ severity: "normal", code: "api_quota_unconfirmed", title: "Quotas API non confirmés", detail: waitingQuotaSources.map(source => source.name).join(", ") + " : aucun appel n'est autorisé avant confirmation de la gratuité et de l'absence de facturation." });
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
    verified_archived_results: Number(archiveResearch.coverage?.verified_finished || 0),
    archive_teams_profiled: Object.keys(archiveResearch.teams || {}).length,
    archive_research_age_hours: ageHours(archiveResearch.generated_at),
    source_observations: Number(healthSummary.source_observations_total || 0),
    source_observations_added_last_cycle: Number(healthSummary.source_observations_added || 0),
    anomalies_detected: anomalyCount, missing_sports: missingSports,
    sport_counts: sportCounts,
    sport_collection_diagnostics: sportCollectionDiagnostics, active_sources: activeSources.length,
    candidate_sources: (registry.candidate_sources || []).length,
    discovered_sources_pending_review: pendingSources.length,
    top_source: healthSummary.top_source || "Non déterminée",
    top_source_share_percent: Number(healthSummary.top_source_share_percent || 0),
    priority_fixtures: (board.priority_queue || []).length,
    queued_deep_review_tasks: Number(board.coordinator?.queued_deep_review_tasks || 0),
    review_required_deep_review_tasks: Number(board.coordinator?.review_required_deep_review_tasks || 0),
    priority_matches_multi_source_verified: Number(prioritySourceVerification.summary?.provenance_multi_source || 0),
    priority_matches_single_source_review: Number(prioritySourceVerification.summary?.single_source_review || 0),
    priority_matches_insufficient_provenance: Number(prioritySourceVerification.summary?.insufficient_provenance || 0),
    priority_team_news_checked: Number(teamNewsVerification.summary?.checked || 0),
    priority_team_news_pending: Number(teamNewsVerification.summary?.pending || 0),
    priority_team_news_review_required: Number(teamNewsVerification.summary?.review_required || 0),
    priority_team_news_quota_blocked: Boolean(teamNewsVerification.quota_blocked),
    api_sources_total: apiSources.length,
    api_sources_blocked: blockedApiSources.length,
    api_sources_waiting_for_quota: waitingQuotaSources.length,
    agent_steps_total: executionRows.length, agent_steps_failed: failedExecutions.length
  },
  archive_research: {
    agent_id: "archive-research-agent", generated_at: archiveResearch.generated_at || null,
    execution_mode: archiveResearch.execution_mode || "not_run",
    coverage: {
      ...(archiveResearch.coverage || {}),
      sport_coverage: archiveResearch.sport_coverage || {},
      teams_profiled: Object.keys(archiveResearch.teams || {}).length,
      head_to_head_pairs: Object.keys(archiveResearch.head_to_head || {}).length,
      competitions_indexed: Object.keys(archiveResearch.competitions || {}).length,
      retrieval_entries: Array.isArray(archiveResearch.retrieval_index) ? archiveResearch.retrieval_index.length : 0,
      scorers_indexed: Array.isArray(archiveResearch.scorers) ? archiveResearch.scorers.length : 0,
      external_team_profiles: Object.keys(archiveIntelligence.external_team_profiles || {}).length,
      external_cricket_matches: Array.isArray(archiveIntelligence.external_cricket_matches) ? archiveIntelligence.external_cricket_matches.length : 0,
      external_player_statistics_rows: Number(archiveIntelligence.external_player_statistics?.rows || 0),
      external_reference_records: Number(archiveStudy.external_reference_catalogue?.team_result_records || 0),
      basketball_historical_results: Object.keys(basketballHistory.results || {}).length,
      basketball_teams_profiled: Object.keys(basketballHistory.teams || {}).length,
      basketball_analyses_available: (basketballSimulationLab.predictions || []).filter(prediction => prediction.status === "available").length,
      archive_intelligence_generated_at: archiveIntelligence.generated_at || null
    },
    teams_profiled: Object.keys(archiveResearch.teams || {}).length,
    policy: "Only source-verified finished results feed historical analysis."
  },
  api_sources: apiSources,
  agent_execution: {
    generated_at: agentExecutions.generated_at || null,
    total: executionRows.length,
    failed: failedExecutions.length,
    executions: executionRows.slice(-30)
  },
  freshness: {
    matches_generated_at: matchesData.generated_at || null, matches_age_hours: generatedAge,
    health_generated_at: health.generated_at || null, health_age_hours: healthAge,
    calendar_generated_at: calendar.generated_at || null, calendar_age_hours: calendarAge,
    archive_research_generated_at: archiveResearch.generated_at || null
  },
  missions: {
    total: Number(orderCounts.orders_issued || 0),
    completed: Number(orderCounts.completed || 0), in_progress: Number(orderCounts.in_progress || 0),
    queued: Number(orderCounts.queued || 0), review_required: Number(orderCounts.review_required || 0)
  },
  agents, issues,
  recent_orders: (orders.orders || []).slice(0, 10).map(item => ({
    assigned_agent: item.assigned_agent || null, task: item.task || null,
    priority: item.priority || null, reason: item.reason || null, status: item.status || "queued"
  })),
  guardrails: [
    "Aucune cote ou promotion de bookmaker utilisée comme variable prédictive.",
    "Aucune donnée manquante inventée; incertitudes signalées.",
    "Une source en échec est écartée pour le cycle courant.",
    "Quota gratuit et absence de risque de facturation exigés avant activation d'une API.",
    "Les API bloquées après une erreur de quota nécessitent une vérification manuelle avant réactivation.",
    "Aucun secret API n'est exposé dans le tableau de bord.",
    "Une mission n'est terminée qu'après une sortie vérifiable."
  ]
};
await fs.writeFile("data/system-status.json", JSON.stringify(report, null, 2) + "\n");
console.log("System status:", report.overall_status, "|", matches.length, "fixtures |", agents.length, "agents |", issues.length, "issues.");
