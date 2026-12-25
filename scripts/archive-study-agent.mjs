import fs from "node:fs/promises";

const read = async (path, fallback) => {
  try { return JSON.parse(await fs.readFile(path, "utf8")); }
  catch { return fallback; }
};
const [index, research, ledger] = await Promise.all([
  read("data/archive/index.json", { generated_at: null, total_archived: 0, years: [] }),
  read("data/archive-research.json", { generated_at: null, coverage: {}, sports: {}, teams: {}, competitions: {}, head_to_head: {}, source_counts: {}, retrieval_index: [] }),
  read("data/prediction-ledger.json", { pending: {}, settled: {}, summary: {} })
]);
const now = new Date().toISOString();
const rawCoverage = research.coverage || {};
const coverage = {
  ...rawCoverage,
  confirmed_score_records: Number(rawCoverage.confirmed_score_records ?? rawCoverage.verified_finished ?? 0),
  finished_without_confirmed_score: Number(rawCoverage.finished_without_confirmed_score ??
    (Number(rawCoverage.rejected_without_source || 0) + Number(rawCoverage.rejected_without_score || 0) + Number(rawCoverage.rejected_invalid_date || 0))),
  records_with_goal_events: Number(rawCoverage.records_with_goal_events ?? rawCoverage.matches_with_goal_events ?? 0)
};
const rawSports = research.sport_counts || Object.fromEntries(
  Object.entries(research.sports || {}).map(([sport, count]) => [sport, {
    archived_matches: Number(count || 0), confirmed_results: Number(count || 0)
  }])
);
const sports = Object.entries(rawSports).map(([sport, stats]) => {
  const archived = Number(typeof stats === "number" ? stats : stats.archived_matches || 0);
  const confirmed = Number(typeof stats === "number" ? stats : stats.confirmed_results || 0);
  return { sport, archived_matches: archived, confirmed_results: confirmed,
    result_coverage_percent: archived ? Math.round(confirmed / archived * 1000) / 10 : null };
});
const sourceRows = Object.entries(research.source_counts || {}).sort((a, b) => b[1] - a[1]);
const sourceTotal = sourceRows.reduce((sum, [, count]) => sum + Number(count || 0), 0);
const pendingCount = Object.keys(ledger.pending || {}).length;
const settledCount = Object.keys(ledger.settled || {}).length;
const validHistoricalResult = row => {
  const scoreFor = row.score_for ?? row.goals_for;
  const scoreAgainst = row.score_against ?? row.goals_against;
  return Number.isFinite(Date.parse(row.date || "")) &&
    Number.isFinite(Date.parse(row.verified_at || "")) &&
    /^https?:\/\//i.test(row.source_url || "") &&
    Number.isFinite(Number(scoreFor)) && Number.isFinite(Number(scoreAgainst)) &&
    ["W", "D", "L"].includes(row.result || row.outcome);
};
const teams = Object.fromEntries(Object.entries(research.teams || {}).map(([key, team]) => {
  const lastResults = (team.last_results || []).filter(validHistoricalResult).map(row => ({
    ...row,
    score_for: Number(row.score_for ?? row.goals_for),
    score_against: Number(row.score_against ?? row.goals_against),
    result: row.result || row.outcome
  }));
  const lastMatches = (team.last_matches || []).filter(validHistoricalResult).map(row => ({
    ...row,
    score_for: Number(row.score_for ?? row.goals_for),
    score_against: Number(row.score_against ?? row.goals_against),
    outcome: row.outcome || row.result
  }));
  return [key, {
    ...team,
    confirmed_results: Number(team.confirmed_results ?? team.archive_matches ?? 0),
    last_results: lastResults,
    last_matches: lastMatches
  }];
}));
const report = {
  schema_version: 1,
  agent_id: "archive-research-agent",
  generated_at: now,
  execution_mode: "deterministic_archive_coverage_and_prediction_audit_not_autonomous_llm",
  archive_consistency: {
    index_generated_at: index.generated_at || null,
    research_generated_at: research.generated_at || null,
    total_in_index: Number(index.total_archived || 0),
    total_years: (index.years || []).length,
    years: (index.years || []).map(item => ({ year: item.year, count: item.count }))
  },
  coverage: {
    records_read: Number(coverage.archive_records_read || 0),
    explicitly_finished: Number(coverage.explicitly_finished || 0),
    verified_finished: Number(coverage.verified_finished || 0),
    confirmed_score_records: Number(coverage.confirmed_score_records || 0),
    finished_without_confirmed_score: Number(coverage.finished_without_confirmed_score || 0),
    teams_profiled: Object.keys(teams).length,
    competitions_indexed: Object.keys(research.competitions || {}).length,
    head_to_head_pairs: Object.keys(research.head_to_head || {}).length,
    records_with_goal_events: Number(coverage.records_with_goal_events || 0),
    sports
  },
  source_coverage: {
    source_counts: Object.fromEntries(sourceRows),
    source_domains: sourceRows.length,
    dominant_source: sourceRows[0]?.[0] || null,
    dominant_source_share_percent: sourceTotal ? Math.round(sourceRows[0][1] / sourceTotal * 1000) / 10 : null
  },
  prediction_evaluation: {
    pending_predictions: pendingCount,
    settled_predictions: settledCount,
    accuracy_percent: ledger.summary?.accuracy_percent ?? null,
    mean_brier_score_1x2: ledger.summary?.mean_brier_score_1x2 ?? null,
    mean_log_loss: ledger.summary?.mean_log_loss ?? null,
    last_reconciliation_at: ledger.summary?.last_reconciliation_at || null,
    note: settledCount
      ? "Évaluation limitée aux prédictions rapprochées de scores finaux vérifiés."
      : "Aucune prédiction réglée à ce cycle; aucune performance ne peut être revendiquée."
  },
  findings: [
    Number(coverage.finished_without_confirmed_score || 0) > 0
      ? "Certaines rencontres terminées ne possèdent pas de score final prouvé; elles sont exclues des bilans."
      : "Aucune lacune de score final n'est signalée dans les rencontres terminées étudiées.",
    sports.some(item => item.confirmed_results === 0)
      ? "Au moins un sport ne possède pas encore de résultat final exploitable."
      : "Chaque sport présent dans cet index possède des résultats confirmés.",
    settledCount === 0
      ? "L'évaluation prédictive attend encore des résultats finaux vérifiés."
      : "Les indicateurs prédictifs utilisent uniquement les pronostics réglés sur scores vérifiés."
  ],
  policy: [
    "La mémoire historique est interne au fonctionnement d'Expert Coupon et n'est pas une rubrique de navigation.",
    "Seuls les résultats terminés avec score structuré, URL source et horodatage alimentent les historiques.",
    "Les archives sans score final confirmé ne contribuent jamais aux bilans W/D/L.",
    "Les statistiques absentes ne sont jamais déduites d'un score.",
    "Aucun ajustement automatique du simulateur sans backtest chronologique suffisant."
  ]
};
const intelligence = {
  schema_version: 2,
  agent_id: "archive-research-agent",
  generated_at: now,
  archive_generated_at: index.generated_at || null,
  execution_mode: "deterministic_internal_archive_retrieval_index_not_autonomous_llm",
  policy: report.policy,
  quality: {
    archive_records_read: Number(coverage.archive_records_read || 0),
    explicitly_finished: Number(coverage.explicitly_finished || 0),
    verified_finished: Number(coverage.verified_finished || 0),
    confirmed_score_records: Number(coverage.confirmed_score_records || 0),
    finished_without_confirmed_score: Number(coverage.finished_without_confirmed_score || 0),
    records_with_goal_events: Number(coverage.records_with_goal_events || 0)
  },
  coverage: report.coverage,
  sports: rawSports,
  source_counts: research.source_counts || {},
  teams,
  competitions: research.competitions || {},
  head_to_head: research.head_to_head || {},
  retrieval_index: research.retrieval_index || []
};
await fs.writeFile("data/archive-study.json", JSON.stringify(report, null, 2) + "\n");
await fs.writeFile("data/archive-intelligence.json", JSON.stringify(intelligence, null, 2) + "\n");
console.log("Internal archive agent completed:", JSON.stringify({
  archived_records_read: coverage.archive_records_read || 0,
  confirmed_scores: coverage.confirmed_score_records,
  teams: Object.keys(teams).length,
  head_to_head_pairs: Object.keys(intelligence.head_to_head).length,
  pending_predictions: pendingCount,
  settled_predictions: settledCount
}));
