import fs from "node:fs/promises";

const read = async (path, fallback) => {
  try { return JSON.parse(await fs.readFile(path, "utf8")); }
  catch { return fallback; }
};
const [archiveIndex, research, ledger] = await Promise.all([
  read("data/archive/index.json", { total_archived: 0, years: [] }),
  read("data/archive-research.json", { coverage: {}, sport_counts: {}, source_counts: {}, teams: {}, competitions: {}, head_to_head: {}, generated_at: null }),
  read("data/prediction-ledger.json", { pending: {}, settled: {}, summary: {} })
]);
const now = new Date().toISOString();
const isHttpUrl = value => { try { const url = new URL(String(value || "")); return url.protocol === "http:" || url.protocol === "https:"; } catch { return false; } };
const isHttpUrl = value => { try { const u = new URL(String(value || "")); return u.protocol === "http:" || u.protocol === "https:"; } catch { return false; } };
const sourceRows = Object.entries(research.source_counts || {}).sort((a, b) => b[1] - a[1]);
const totalSources = sourceRows.reduce((sum, [, count]) => sum + Number(count || 0), 0);
const sports = Object.entries(research.sport_counts || {}).map(([sport, stats]) => ({
  sport,
  archived_matches: Number(stats.archived_matches || 0),
  confirmed_results: Number(stats.confirmed_results || 0),
  result_coverage_percent: stats.archived_matches
    ? Math.round(stats.confirmed_results / stats.archived_matches * 1000) / 10 : null
}));
const missingScoreCoverage = Object.values(research.coverage || {}).length
  ? Number(research.coverage.finished_without_confirmed_score || 0) : 0;
const pendingCount = Object.keys(ledger.pending || {}).length;
const settledCount = Object.keys(ledger.settled || {}).length;
const report = {
  schema_version: 1,
  agent_id: "archive-research-agent",
  generated_at: now,
  execution_mode: "deterministic_archive_coverage_and_backtest_audit_not_autonomous_llm",
  archive_consistency: {
    index_generated_at: archiveIndex.generated_at || null,
    research_generated_at: research.generated_at || null,
    total_in_index: Number(archiveIndex.total_archived || 0),
    total_years: (archiveIndex.years || []).length,
    years: (archiveIndex.years || []).map(item => ({ year: item.year, count: item.count }))
  },
  coverage: {
    records_read: Number(research.coverage?.archive_records_read || 0),
    verified_finished: Number(research.coverage?.verified_finished || 0),
    confirmed_score_records: Number(research.coverage?.confirmed_score_records || 0),
    finished_without_confirmed_score: missingScoreCoverage,
    teams_profiled: Object.keys(research.teams || {}).length,
    competitions_indexed: Object.keys(research.competitions || {}).length,
    head_to_head_pairs: Object.keys(research.head_to_head || {}).length,
    records_with_goal_events: Number(research.coverage?.records_with_goal_events || 0),
    sports
  },
  source_coverage: {
    source_counts: Object.fromEntries(sourceRows),
    source_domains: sourceRows.length,
    dominant_source: sourceRows[0]?.[0] || null,
    dominant_source_share_percent: totalSources && sourceRows.length
      ? Math.round(sourceRows[0][1] / totalSources * 1000) / 10 : null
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
      : "Aucune prédiction réglée à ce cycle; aucune précision ni performance ne peut être revendiquée."
  },
  findings: [
    missingScoreCoverage > 0
      ? "Certaines rencontres archivées n'ont pas de score final exploitable; elles ne contribuent pas aux bilans W/D/L."
      : "Aucune rencontre terminée sans score final n'a été détectée dans l'échantillon étudié.",
    sports.some(item => item.confirmed_results === 0)
      ? "Au moins un sport ne possède pas encore de résultat final exploitable dans les archives."
      : "Chaque sport présent possède au moins un résultat final exploitable.",
    settledCount === 0
      ? "L'évaluation des prédictions reste en attente de résultats finaux vérifiés."
      : "Les indicateurs de performance reposent uniquement sur les prédictions réglées."
  ],
  policy: [
    "Ce rapport mesure la couverture et les lacunes; il ne fabrique aucune statistique.",
    "Les archives sans score final ne contribuent jamais aux bilans de résultats.",
    "La concentration des sources est signalée; plusieurs URL d'un même fournisseur ne sont pas des sources indépendantes.",
    "Aucun ajustement automatique du simulateur sans backtest chronologique suffisant."
  ]
};
await fs.writeFile("data/archive-study.json", JSON.stringify(report, null, 2) + "\n");

const intelligence = {
  schema_version: 2,
  agent_id: "archive-research-agent",
  generated_at: now,
  archive_generated_at: archiveIndex.generated_at || null,
  execution_mode: "deterministic_internal_archive_retrieval_index_not_autonomous_llm",
  policy: "Only explicitly finished archive matches with numeric final score and traceable source URL and verification timestamp. Historical reference only.",
  quality: research.coverage || {},
  coverage: report.coverage,
  sport_counts: research.sport_counts || {},
  source_counts: research.source_counts || {},
  teams: Object.fromEntries(Object.entries(research.teams || {}).map(([key, team]) => [key, {
    name: team.name,
    sport: (team.sports || []).length > 1 ? "multi-sport" : (team.sports || [])[0] || "unknown",
    sports: team.sports || [],
    competitions: team.competitions || [],
    archive_matches: Number(team.archive_matches || 0),
    archived_matches: Number(team.archive_matches || 0),
    confirmed_results: Number(team.confirmed_results || 0),
    verified_matches: Number(team.confirmed_results || 0),
    wins: Number(team.wins || 0),
    draws: Number(team.draws || 0),
    losses: Number(team.losses || 0),
    goals_for: Number(team.goals_for || 0),
    goals_against: Number(team.goals_against || 0),
    average_goals_for: team.average_goals_for ?? null,
    average_goals_against: team.average_goals_against ?? null,
    form_last_5: team.form_last_5 || "",
    form_last_10: (team.last_results || []).slice(0, 10).map(row => row.result).join(""),
    last_matches: (team.last_results || []).filter(row => isHttpUrl(row.source_url) && Number.isFinite(Date.parse(row.verified_at || "")) && Number.isFinite(Date.parse(row.date || "")) && Number.isFinite(Number(row.goals_for)) && Number.isFinite(Number(row.goals_against))).map(row => ({ event_id: row.event_id || "", date: row.date, sport: row.sport || team.sports?.[0] || "unknown", opponent: row.opponent, score_for: Number(row.goals_for), score_against: Number(row.goals_against), goals_for: Number(row.goals_for), goals_against: Number(row.goals_against), outcome: row.result, competition: row.competition || null, source: row.source || null, source_url: row.source_url, verified_at: row.verified_at, side: row.venue || null, license: row.license || null })),
    last_results: (team.last_results || []).filter(row =>
      isHttpUrl(row.source_url) &&
      Number.isFinite(Date.parse(row.verified_at || "")) &&
      Number.isFinite(Date.parse(row.date || "")) &&
      Number.isFinite(Number(row.goals_for)) && Number.isFinite(Number(row.goals_against))
    ).map(row => ({
      event_id: row.event_id || "",
      date: row.date,
      sport: row.sport || team.sports?.[0] || "unknown",
      opponent: row.opponent,
      goals_for: Number(row.goals_for),
      goals_against: Number(row.goals_against),
      result: row.result,
      competition: row.competition || null,
      source: row.source || null,
      source_url: row.source_url,
      verified_at: row.verified_at,
      venue: row.venue || null,
      license: row.license || null
    }))
  }])),
  competitions: research.competitions || {},
  head_to_head: research.head_to_head || {}
};
await fs.writeFile("data/archive-intelligence.json", JSON.stringify(intelligence, null, 2) + "\n");
console.log("Archive study audit completed:", JSON.stringify({
  verified_finished: report.coverage.verified_finished,
  confirmed_scores: report.coverage.confirmed_score_records,
  teams: report.coverage.teams_profiled,
  pending_predictions: pendingCount,
  settled_predictions: settledCount
}));
