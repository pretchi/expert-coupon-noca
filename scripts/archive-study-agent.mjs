import fs from "node:fs/promises";

// External historical datasets are catalogued separately from verified club archives and never enter predictions automatically.

const read = async (path, fallback) => {
  try { return JSON.parse(await fs.readFile(path, "utf8")); }
  catch { return fallback; }
};
const [index, research, ledger, external] = await Promise.all([
  read("data/archive/index.json", { generated_at: null, total_archived: 0, years: [] }),
  read("data/archive-research.json", { generated_at: null, coverage: {}, sports: {}, teams: {}, competitions: {}, head_to_head: {}, source_counts: {}, retrieval_index: [] }),
  read("data/prediction-ledger.json", { pending: {}, settled: {}, summary: {} }),
  read("data/external-sports-knowledge.json", { generated_at: null, team_results: [], cricket_match_summaries: [], nfl_player_stats: [], sources: {}, policy: null })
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
const rawSports = research.sport_coverage || research.sport_counts || research.sports || {};
const sports = Object.entries(rawSports).map(([sport, stats]) => {
  const archived = Number(typeof stats === "number" ? stats : (stats.archived_records ?? stats.archived_matches ?? 0));
  const verified = Number(typeof stats === "number" ? stats : (stats.verified_finished ?? stats.verified_finished_matches ?? stats.confirmed_results ?? 0));
  return {
    sport, archived_records: archived,
    explicitly_finished: Number(stats?.explicitly_finished || 0),
    verified_finished: verified,
    rejected_unconfirmed: Number(stats?.rejected_unconfirmed || 0),
    rejected_without_source: Number(stats?.rejected_without_source || 0),
    rejected_without_score: Number(stats?.rejected_without_score || 0),
    verified_coverage_percent: archived ? Math.round(verified / archived * 1000) / 10 : null
  };
});
const sourceRows = Object.entries(research.source_counts || {}).sort((a, b) => b[1] - a[1]);
const sourceTotal = sourceRows.reduce((sum, [, count]) => sum + Number(count || 0), 0);
const pendingCount = Object.keys(ledger.pending || {}).length;
const settledCount = Object.keys(ledger.settled || {}).length;
const validExternalRow = row => Number.isFinite(Date.parse(row?.date || "")) &&
  /^https?:\/\//i.test(row?.source_url || "") &&
  Number.isFinite(Date.parse(row?.retrieved_at || "")) &&
  Boolean(row?.license);
const externalTeamRows = (external.team_results || []).filter(validExternalRow);

const normalizeExternalTeam = value => String(value || "").normalize("NFKD").toLowerCase()
  .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const externalScoredRows = externalTeamRows.filter(row => {
  const home = Number(row.home_score), away = Number(row.away_score);
  if (!Number.isFinite(home) || !Number.isFinite(away) || home < 0 || away < 0) return false;
  if (!["home_win", "away_win", "draw"].includes(row.result)) return false;
  return row.result === "home_win" ? home > away : row.result === "away_win" ? away > home : home === away;
});
const externalTeamProfiles = {};
const scoreUnitForSport = sport => sport === "football" || sport === "handball" ? "goals"
  : sport === "basketball" || sport === "rugby" ? "points"
  : sport === "volleyball" ? "sets"
  : sport === "cricket" ? "outcome_only" : "sport_score";
const addExternalTeamResult = (row, side) => {
  const sport = row.sport || "unknown", level = row.level || "unknown";
  const name = side === "home" ? row.home : row.away;
  const opponent = side === "home" ? row.away : row.home;
  const outcomeOnly = sport === "cricket";
  const scoreFor = outcomeOnly ? null : Number(side === "home" ? row.home_score : row.away_score);
  const scoreAgainst = outcomeOnly ? null : Number(side === "home" ? row.away_score : row.home_score);
  const result = row.result === "draw" ? "D"
    : row.result === (side === "home" ? "home_win" : "away_win") ? "W" : "L";
  const key = [sport, level, normalizeExternalTeam(name)].join("|");
  const profile = externalTeamProfiles[key] || (externalTeamProfiles[key] = {
    name, sport, sports: [sport], level, matches: 0, wins: 0, draws: 0, losses: 0,
    score_for: 0, score_against: 0, score_unit: scoreUnitForSport(sport),
    competitions: [], sources: [], last_results: []
  });
  const eventId = [sport, level, row.date, normalizeExternalTeam(row.home), normalizeExternalTeam(row.away)].join("|");
  profile.matches++;
  if (result === "W") profile.wins++;
  else if (result === "D") profile.draws++;
  else profile.losses++;
  if (scoreFor !== null && scoreAgainst !== null) {
    profile.score_for += scoreFor;
    profile.score_against += scoreAgainst;
  }
  if (row.competition && !profile.competitions.includes(row.competition)) profile.competitions.push(row.competition);
  if (row.source && !profile.sources.includes(row.source)) profile.sources.push(row.source);
  profile.last_results.push({
    event_id: eventId, date: row.date, sport, level, competition: row.competition || null,
    team: name, opponent, venue: side, score_for: scoreFor, score_against: scoreAgainst,
    goals_for: sport === "football" || sport === "handball" ? scoreFor : null,
    goals_against: sport === "football" || sport === "handball" ? scoreAgainst : null,
    score_unit: scoreUnitForSport(sport), result, neutral: Boolean(row.neutral),
    source: row.source || "unknown", source_url: row.source_url,
    source_record_url: row.source_record_url || null, verified_at: row.retrieved_at,
    license: row.license
  });
};
for (const row of externalScoredRows) {
  addExternalTeamResult(row, "home");
  addExternalTeamResult(row, "away");
}
for (const profile of Object.values(externalTeamProfiles)) {
  profile.last_results.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  profile.last_results = profile.last_results.slice(0, 25);
  const outcomeOnly = profile.score_unit === "outcome_only";
  profile.average_score_for = !outcomeOnly && profile.matches ? Number((profile.score_for / profile.matches).toFixed(3)) : null;
  profile.average_score_against = !outcomeOnly && profile.matches ? Number((profile.score_against / profile.matches).toFixed(3)) : null;
  if (outcomeOnly) { profile.score_for = null; profile.score_against = null; }
  profile.form_last_5 = profile.last_results.slice(0, 5).map(row => row.result).join("");
}
const externalSportsCoverage = Object.fromEntries([...new Set(externalTeamRows.map(row => row.sport || "unknown"))].map(sport => {
  const rows = externalTeamRows.filter(row => row.sport === sport);
  return [sport, {
    records: rows.length,
    national_team_records: rows.filter(row => row.level === "national_team").length,
    first_date: rows.map(row => row.date).sort()[0] || null,
    last_date: rows.map(row => row.date).sort().at(-1) || null,
    sources: [...new Set(rows.map(row => row.source).filter(Boolean))],
    licenses: [...new Set(rows.map(row => row.license).filter(Boolean))]
  }];
}));
const cricketRows = (external.cricket_match_summaries || []).filter(row =>
  validExternalRow(row) && Array.isArray(row.teams) && row.teams.length === 2);
const nflSource = external.sources?.nflverse || {};
const externalReferenceCatalogue = {
  generated_at: external.generated_at || null,
  policy: "Références historiques externes séparées de l'archive canonique. Elles ne deviennent pas des résultats de club ni des scores finaux vérifiés sans contrôle d'identité, de date et de source.",
  team_result_records: externalTeamRows.length,
  verified_team_result_records: externalScoredRows.length,
  external_team_profiles: Object.keys(externalTeamProfiles).length,
  team_results_source_file: "data/external-sports-knowledge.json",
  sports: externalSportsCoverage,
  cricket: {
    verified_reference_matches: cricketRows.length,
    sources: [...new Set(cricketRows.map(row => row.source).filter(Boolean))],
    licenses: [...new Set(cricketRows.map(row => row.license).filter(Boolean))]
  },
  american_football_player_statistics: {
    rows: (external.nfl_player_stats || []).length,
    source: "nflverse",
    url: nflSource.url || null,
    license: nflSource.license || null,
    retrieved_at: nflSource.retrieved_at || null,
    scope: nflSource.scope || "player statistics; not match scores"
  },
  source_catalogue: external.sources || {}
};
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
    confirmed_score_records: Number(coverage.confirmed_score_records ?? coverage.verified_finished ?? 0),
    finished_without_confirmed_score: Number(coverage.rejected_without_score ?? coverage.finished_without_confirmed_score ?? 0),
    teams_profiled: Object.keys(teams).length,
    competitions_indexed: Object.keys(research.competitions || {}).length,
    head_to_head_pairs: Object.keys(research.head_to_head || {}).length,
    records_with_goal_events: Number(coverage.records_with_goal_events || 0),
    sports
  },
  external_reference_catalogue: externalReferenceCatalogue,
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
    Number(coverage.rejected_without_score ?? coverage.finished_without_confirmed_score ?? 0) > 0
      ? "Certaines rencontres terminées ne possèdent pas de score final prouvé; elles sont exclues des bilans."
      : "Aucune lacune de score final n'est signalée dans les rencontres terminées étudiées.",
    sports.some(item => item.verified_finished === 0)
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
    confirmed_score_records: Number(coverage.confirmed_score_records ?? coverage.verified_finished ?? 0),
    finished_without_confirmed_score: Number(coverage.finished_without_confirmed_score || 0),
    records_with_goal_events: Number(coverage.records_with_goal_events || 0)
  },
  coverage: report.coverage,
  sports: rawSports,
  source_counts: research.source_counts || {},
  teams: Object.fromEntries(Object.entries(teams).map(([key, team]) => [key, {
    ...team,
    last_results: (team.last_results || []).slice(0, 10),
    last_matches: (team.last_matches || []).slice(0, 10)
  }])),
  competitions: research.competitions || {},
  head_to_head: Object.fromEntries(Object.entries(research.head_to_head || {}).map(([key, pair]) => [key, {
    ...pair, matches: (pair.matches || []).slice(0, 10)
  }])),
  // This is a compact retrieval snapshot, not a second copy of the full archive.
  retrieval_index: (research.retrieval_index || []).slice(0, 5000),
  retrieval_index_policy: { maximum_records: 5000, full_history_preserved_in_year_archives: true },
  external_reference_catalogue: externalReferenceCatalogue,
  external_team_profiles: Object.fromEntries(Object.entries(externalTeamProfiles).map(([key, profile]) => [key, { ...profile, last_results: (profile.last_results || []).slice(0, 10) }])),
  external_cricket_matches: cricketRows.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,200).map(row => ({
    sport: "cricket", date: row.date, teams: row.teams, gender: row.gender || null,
    match_type: row.match_type || null, competition: row.competition || null,
    venue: row.venue || null, city: row.city || null, outcome: row.outcome || null,
    player_of_match: row.player_of_match || [], innings_count: row.innings_count || null,
    deliveries: row.deliveries || null, total_runs: row.total_runs || null, wickets: row.wickets || null,
    batting_players: Object.keys(row.batting || {}).length, bowling_players: Object.keys(row.bowling || {}).length,
    source: row.source || null, source_url: row.source_url, source_record_url: row.source_record_url || null,
    license: row.license, verified_at: row.retrieved_at, source_file: "data/external-sports-knowledge.json"
  })),
  external_player_statistics: {
    sport: "american_football", source_file: "data/external-sports-knowledge.json",
    rows: (external.nfl_player_stats || []).length,
    unique_players: new Set((external.nfl_player_stats || []).map(row => row.player_id || row.player_display_name).filter(Boolean)).size,
    seasons: [...new Set((external.nfl_player_stats || []).map(row => String(row.season || "")).filter(Boolean))].sort(),
    source: "nflverse", url: nflSource.url || null, license: nflSource.license || null,
    retrieved_at: nflSource.retrieved_at || null, scope: "player statistics; not match scores"
  }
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
