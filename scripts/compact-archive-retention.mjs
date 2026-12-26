import fs from "node:fs/promises";

const archiveDir = "data/archive";
const indexPath = archiveDir + "/index.json";
const now = Date.now();
const DAY = 24 * 60 * 60 * 1000;
const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));

function compactProof(match) {
  const rows = Array.isArray(match.source_records) ? match.source_records : [];
  return rows.slice(0, 4).map(row => ({
    source: row.source || null,
    source_url: row.source_url || row.url || null,
    verified_at: row.verified_at || null,
    external_id: row.external_id || null,
    license: row.license || null
  }));
}

function compactResult(match, tier) {
  const result = {
    id: match.id || null,
    sport: match.sport || "unknown",
    competition: match.competition || null,
    date: match.date || null,
    home: match.home || null,
    away: match.away || null,
    status: match.status || "finished",
    archive_status: match.archive_status || "finished",
    match_is_finished: match.match_is_finished === true,
    home_score: match.home_score ?? null,
    away_score: match.away_score ?? null,
    score: match.score ? clone(match.score) : null,
    source: match.source || null,
    source_url: match.source_url || null,
    source_urls: Array.isArray(match.source_urls) ? match.source_urls.slice(0, 4) : [],
    source_records: compactProof(match),
    verified_at: match.verified_at || null,
    archived_at: match.archived_at || null,
    archive_retention_tier: tier
  };
  const results = Array.isArray(match.openligadb_results) ? match.openligadb_results : [];
  const essentialResults = results.filter(row =>
    /after90minutes|afterextratime|penaltyshootout|halftime/i.test(String(row.resultTypeKind || "")) ||
    /endresult|final result|full time|endergebnis|halbzeit|half.?time/i.test(String(row.resultName || ""))
  );
  if (essentialResults.length) result.openligadb_results = essentialResults.slice(-3).map(row => ({
    resultTypeKind: row.resultTypeKind || null,
    resultName: row.resultName || null,
    resultOrderID: row.resultOrderID ?? null,
    pointsTeam1: row.pointsTeam1 ?? null,
    pointsTeam2: row.pointsTeam2 ?? null
  }));
  const goals = Array.isArray(match.openligadb_goals) ? match.openligadb_goals : [];
  if (goals.length) result.openligadb_goals = goals.slice(0, 20).map(goal => ({
    goalGetterName: goal.goalGetterName || null,
    matchMinute: goal.matchMinute ?? null,
    scoreTeam1: goal.scoreTeam1 ?? null,
    scoreTeam2: goal.scoreTeam2 ?? null
  }));
  if (tier === "compact_15_90_days") {
    for (const key of ["statistics", "team_statistics", "match_statistics", "match_stats", "recent_results"]) {
      if (match[key] == null) continue;
      const value = clone(match[key]);
      if (Buffer.byteLength(JSON.stringify(value)) <= 12000) result[key] = value;
    }
  }
  return result;
}

let index = { generated_at: null, years: [] };
try { index = JSON.parse(await fs.readFile(indexPath, "utf8")); } catch {}
const retention = { full_detail_under_14_days: 0, compact_15_to_90_days: 0, result_summary_over_90_days: 0, unchanged_live_or_unconfirmed: 0, files_updated: 0 };
for (const item of (index.years || [])) {
  const file = String(item.file || "");
  if (!/^data\/archive\/matches-\d{4}\.json$/.test(file)) continue;
  let data;
  try { data = JSON.parse(await fs.readFile(file, "utf8")); } catch { continue; }
  if (!Array.isArray(data.matches)) continue;
  let changed = false;
  const matches = data.matches.map(match => {
    const confirmedFinished = match.archive_status === "finished" || match.status === "finished" || match.match_is_finished === true;
    const safelyArchivedUnconfirmed = match.archive_status === "past_result_unconfirmed";
    if (!confirmedFinished && !safelyArchivedUnconfirmed) {
      retention.unchanged_live_or_unconfirmed++;
      return match;
    }
    const stamp = Date.parse(match.date || "");
    if (!Number.isFinite(stamp) || stamp <= 0) {
      retention.unchanged_live_or_unconfirmed++;
      return match;
    }
    const ageDays = Math.max(0, (now - stamp) / DAY);
    const tier = ageDays <= 14 ? "full_detail_0_14_days"
      : ageDays <= 90 ? "compact_15_90_days" : "result_summary_90_plus_days";
    if (match.archive_retention_tier === tier) {
      if (tier === "full_detail_0_14_days") retention.full_detail_under_14_days++;
      else if (tier === "compact_15_90_days") retention.compact_15_to_90_days++;
      else retention.result_summary_over_90_days++;
      return match;
    }
    if (tier === "full_detail_0_14_days") {
      retention.full_detail_under_14_days++;
      return match;
    }
    changed = true;
    if (tier === "compact_15_90_days") retention.compact_15_to_90_days++;
    else retention.result_summary_over_90_days++;
    return compactResult(match, tier);
  });
  if (changed) {
    data.matches = matches;
    data.count = matches.length;
    data.updated_at = new Date().toISOString();
    await fs.writeFile(file, JSON.stringify(data) + "\n");
    retention.files_updated++;
  }
}
index.retention_policy = {
  generated_at: new Date().toISOString(),
  full_detail_days: 14,
  compact_statistics_days: 90,
  older_than_90_days: "Only verified result, teams, sport, date, competition and source proof remain; no match is deleted.",
  retention
};
await fs.writeFile(indexPath, JSON.stringify(index, null, 2) + "\n");
console.log("Archive retention:", JSON.stringify(retention));
