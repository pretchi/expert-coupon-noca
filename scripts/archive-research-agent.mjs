import fs from "node:fs/promises";

const indexPath = "data/archive/index.json";
const outputPath = "data/archive-intelligence.json";
const now = new Date().toISOString();
const read = async (path, fallback) => {
  try { return JSON.parse(await fs.readFile(path, "utf8")); }
  catch { return fallback; }
};
const index = await read(indexPath, { years: [], total_archived: 0 });
const normalize = value => String(value || "").normalize("NFKD").toLowerCase()
  .replace(/[\\u0300-\\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const teams = {};
const headToHead = {};
const competitions = {};
const sports = {};
const sourceCounts = {};
const quality = {
  archive_records_read: 0,
  explicitly_finished: 0,
  confirmed_score_records: 0,
  records_without_confirmed_score: 0,
  skipped_unverified_records: 0
};
const asNumber = value => {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  if (typeof value === "string" && /^\\d+(?:\\.\\d+)?$/.test(value.trim())) return Number(value);
  return null;
};
const makeResult = match => {
  const results = Array.isArray(match.openligadb_results) ? match.openligadb_results : [];
  const final = results.find(item =>
    String(item.resultTypeKind || "").toLowerCase() === "after90minutes" ||
    /endresult|final result|full time/i.test(String(item.resultName || "")));
  if (final) {
    const home = asNumber(final.pointsTeam1), away = asNumber(final.pointsTeam2);
    if (home !== null && away !== null) return { home, away, method: "OpenLigaDB final result" };
  }
  const home = asNumber(match.home_score), away = asNumber(match.away_score);
  if (home !== null && away !== null) return { home, away, method: "explicit numeric score fields" };
  return null;
};
const addTeam = (name, opponent, match, side, result) => {
  const id = normalize(name);
  if (!id) return;
  const row = teams[id] || {
    id, name, sports: [], competitions: [], archived_matches: 0,
    confirmed_results: 0, wins: 0, draws: 0, losses: 0,
    points_for: 0, points_against: 0, last_matches: []
  };
  if (!row.sports.includes(match.sport)) row.sports.push(match.sport);
  if (match.competition && !row.competitions.includes(match.competition)) row.competitions.push(match.competition);
  row.archived_matches++;
  if (result) {
    row.confirmed_results++;
    const own = side === "home" ? result.home : result.away;
    const other = side === "home" ? result.away : result.home;
    row.points_for += own;
    row.points_against += other;
    if (own > other) row.wins++;
    else if (own < other) row.losses++;
    else row.draws++;
  }
  row.last_matches.push({
    match_id: String(match.id || ""),
    date: match.date,
    opponent,
    side,
    competition: match.competition || null,
    score: result ? (side === "home" ? result.home + "-" + result.away : result.away + "-" + result.home) : null,
    goals_for: result ? (side === "home" ? result.home : result.away) : null,
    goals_against: result ? (side === "home" ? result.away : result.home) : null,
    outcome: result ? ((side === "home" ? result.home : result.away) > (side === "home" ? result.away : result.home) ? "W" :
      (side === "home" ? result.home : result.away) < (side === "home" ? result.away : result.home) ? "L" : "D") : null,
    source: match.source || null,
    source_url: match.source_url || null,
    verified_at: match.verified_at || null,
    archive_status: match.archive_status
  });
  row.last_matches.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  row.last_matches = row.last_matches.slice(0, 20);
  teams[id] = row;
};
const archivedMatches = [];
for (const yearInfo of (index.years || [])) {
  if (!yearInfo.file) continue;
  const data = await read(yearInfo.file, { matches: [] });
  for (const match of (Array.isArray(data.matches) ? data.matches : [])) {
    quality.archive_records_read++;
    if (match.archive_status !== "finished" || match.status !== "finished") continue;
    quality.explicitly_finished++;
    const sourceRecords = Array.isArray(match.source_records) ? match.source_records : [];
    const proof = sourceRecords.find(item => /^https?:\\/\\//i.test(item?.source_url || item?.url || "") &&
      Date.parse(item?.verified_at || "")) ||
      ( /^https?:\\/\\//i.test(match.source_url || "") && Date.parse(match.verified_at || "")
        ? { source: match.source, source_url: match.source_url, verified_at: match.verified_at } : null );
    const sourceUrl = proof?.source_url || proof?.url || null;
    if (!proof || !sourceUrl || !Date.parse(match.date || "")) {
      quality.skipped_unverified_records++;
      continue;
    }
    const result = makeResult(match);
    if (result) quality.confirmed_score_records++;
    else quality.records_without_confirmed_score++;
    const record = {
      id: String(match.id || ""),
      sport: match.sport || "unknown",
      date: match.date,
      home: match.home || null,
      away: match.away || null,
      competition: match.competition || null,
      round: match.round || null,
      status: "finished",
      score: result ? { home: result.home, away: result.away, method: result.method } : null,
      goal_events: Array.isArray(match.openligadb_goals) ? match.openligadb_goals.map(goal => ({
        minute: goal.matchMinute ?? null,
        player: goal.goalGetterName || null,
        team_id: goal.scoringTeamId ?? null,
        score_home: goal.scoreTeam1 ?? null,
        score_away: goal.scoreTeam2 ?? null,
        penalty: goal.isPenalty === true,
        own_goal: goal.isOwnGoal === true
      })) : [],
      source: proof.source || match.source || (match.sources || [])[0] || null,
      source_url: sourceUrl,
      verified_at: proof.verified_at || match.verified_at,
      archived_at: match.archived_at || null,
      year: yearInfo.year
    };
    archivedMatches.push(record);
    const sport = record.sport;
    sports[sport] = sports[sport] || { archived_matches: 0, confirmed_results: 0 };
    sports[sport].archived_matches++;
    if (result) sports[sport].confirmed_results++;
    const compKey = normalize(record.competition || "unknown");
    const comp = competitions[compKey] || {
      name: record.competition || "Compétition inconnue",
      sport, archived_matches: 0, confirmed_results: 0, teams: []
    };
    comp.archived_matches++;
    if (result) comp.confirmed_results++;
    for (const name of [record.home, record.away]) if (name && !comp.teams.includes(name)) comp.teams.push(name);
    competitions[compKey] = comp;
    const source = record.source || "unknown";
    sourceCounts[source] = (sourceCounts[source] || 0) + 1;
    addTeam(record.home, record.away, match, "home", result);
    addTeam(record.away, record.home, match, "away", result);
    const pair = [normalize(record.home), normalize(record.away)].sort().join("|");
    const h2h = headToHead[pair] || {
      teams: [record.home, record.away].sort((a, b) => a.localeCompare(b)),
      archived_matches: 0, confirmed_results: 0, matches: []
    };
    h2h.archived_matches++;
    if (result) h2h.confirmed_results++;
    h2h.matches.push({
      match_id: record.id, date: record.date, home: record.home, away: record.away,
      score: record.score, competition: record.competition, source: record.source,
      source_url: record.source_url, verified_at: record.verified_at
    });
    h2h.matches.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
    h2h.matches = h2h.matches.slice(0, 30);
    headToHead[pair] = h2h;
  }
}
for (const team of Object.values(teams)) {
  team.last_matches.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  team.form_last_10 = team.last_matches.filter(x => x.outcome).slice(0, 10).map(x => x.outcome).join("");
}
for (const comp of Object.values(competitions)) comp.teams.sort((a, b) => a.localeCompare(b));
const output = {
  schema_version: 1,
  agent: "archive-research-agent",
  generated_at: now,
  execution_mode: "deterministic_archive_indexing_not_autonomous_llm",
  policy: [
    "Only archive_status=finished and status=finished records are treated as completed.",
    "A score is used only when an explicit final score and a verifiable source URL exist.",
    "Past fixtures without a confirmed result remain historical fixtures, not wins/losses.",
    "Every retrievable match keeps its source URL and verification timestamp.",
    "Historical records may inform future analysis only when sport, team identity, competition and date are compatible.",
    "Never use bookmaker odds, markets or predictions as historical sports evidence."
  ],
  archive: {
    generated_at: index.generated_at || null,
    total_archived_in_index: Number(index.total_archived || 0),
    years: index.years || []
  },
  quality,
  sports,
  source_counts: sourceCounts,
  teams,
  competitions,
  head_to_head: headToHead,
  recent_finished_matches: archivedMatches.sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 5000)
};
await fs.writeFile(outputPath, JSON.stringify(output, null, 2) + "\n");
console.log("Archive research index built:", JSON.stringify({
  archive_records_read: quality.archive_records_read,
  explicitly_finished: quality.explicitly_finished,
  confirmed_score_records: quality.confirmed_score_records,
  teams: Object.keys(teams).length,
  head_to_head_pairs: Object.keys(headToHead).length
}));
