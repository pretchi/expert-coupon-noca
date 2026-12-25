import fs from "node:fs/promises";

const read = async (path, fallback) => {
  try { return JSON.parse(await fs.readFile(path, "utf8")); }
  catch { return fallback; }
};
const index = await read("data/archive/index.json", { generated_at: null, total_archived: 0, years: [] });
const now = new Date().toISOString();
const normalize = value => String(value || "").normalize("NFKD").toLowerCase()
  .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const teams = {};
const headToHead = {};
const competitions = {};
const sportCounts = {};
const sourceCounts = {};
const quality = {
  archive_records_read: 0,
  verified_finished: 0,
  confirmed_score_records: 0,
  finished_without_confirmed_score: 0,
  skipped_without_source_or_date: 0,
  records_with_goal_events: 0
};
const number = value => {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  if (typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim())) return Number(value);
  return null;
};
function finalScore(match) {
  const rows = Array.isArray(match.openligadb_results) ? match.openligadb_results : [];
  const final = rows.find(row =>
    String(row.resultTypeKind || "").toLowerCase() === "after90minutes" ||
    /endresult|final result|full time/i.test(String(row.resultName || "")));
  const half = rows.find(row =>
    String(row.resultTypeKind || "").toLowerCase() === "halftime" ||
    /halbzeit|half.?time/i.test(String(row.resultName || "")));
  const home = number(final?.pointsTeam1) ?? number(match.home_score) ?? number(match.homeScore);
  const away = number(final?.pointsTeam2) ?? number(match.away_score) ?? number(match.awayScore);
  if (home === null || away === null) return null;
  return {
    home, away,
    halftime_home: number(half?.pointsTeam1),
    halftime_away: number(half?.pointsTeam2),
    method: final ? "OpenLigaDB final result" : "explicit final numeric score"
  };
}
function ensureTeam(name, sport, competition, countMatch = true) {
  const id = normalize(name);
  if (!id) return null;
  const row = teams[id] || {
    id, name, sports: [], competitions: [], archive_matches: 0,
    confirmed_results: 0, wins: 0, draws: 0, losses: 0,
    goals_for: 0, goals_against: 0, last_results: []
  };
  if (sport && !row.sports.includes(sport)) row.sports.push(sport);
  if (competition && !row.competitions.includes(competition)) row.competitions.push(competition);
  if (countMatch) row.archive_matches++;
  teams[id] = row;
  return row;
}
function addTeamResult(teamName, opponent, match, side, score, sourceUrl, license, verifiedAt) {
  const team = ensureTeam(teamName, match.sport, match.competition, false);
  if (!team || !score) return;
  const own = side === "home" ? score.home : score.away;
  const against = side === "home" ? score.away : score.home;
  const result = own > against ? "W" : own < against ? "L" : "D";
  team.confirmed_results++;
  team.goals_for += own;
  team.goals_against += against;
  if (result === "W") team.wins++;
  else if (result === "L") team.losses++;
  else team.draws++;
  team.last_results.push({
    event_id: String(match.id || match.external_id || ""),
    date: match.date,
    sport: match.sport || "unknown",
    competition: match.competition || null,
    team: teamName,
    opponent,
    venue: side,
    goals_for: own,
    goals_against: against,
    result,
    source: match.source || (match.sources || [])[0] || "unknown",
    source_url: sourceUrl,
    verified_at: verifiedAt,
    license: license || null,
    halftime_goals_for: side === "home" ? score.halftime_home : score.halftime_away,
    halftime_goals_against: side === "home" ? score.halftime_away : score.halftime_home
  });
}
for (const yearInfo of (index.years || [])) {
  if (!yearInfo.file) continue;
  const data = await read(yearInfo.file, { matches: [] });
  for (const match of (Array.isArray(data.matches) ? data.matches : [])) {
    quality.archive_records_read++;
    if (match.archive_status !== "finished" || match.status !== "finished") continue;
    const sourceRecord = (match.source_records || []).find(item =>
      /^https?:\/\//i.test(item?.source_url || "") && Number.isFinite(Date.parse(item?.verified_at || "")));
    const directSourceValid = /^https?:\/\//i.test(match.source_url || "") &&
      Number.isFinite(Date.parse(match.verified_at || ""));
    const sourceUrl = sourceRecord?.source_url || (directSourceValid ? match.source_url : "");
    const verifiedAt = sourceRecord?.verified_at || (directSourceValid ? match.verified_at : null);
    if (!sourceUrl || !verifiedAt || !Number.isFinite(Date.parse(match.date || ""))) {
      quality.skipped_without_source_or_date++;
      continue;
    }
    quality.verified_finished++;
    const score = finalScore(match);
    if (score) quality.confirmed_score_records++;
    else quality.finished_without_confirmed_score++;
    const sport = match.sport || "unknown";
    const source = match.source || (match.sources || [])[0] || "unknown";
    sportCounts[sport] = sportCounts[sport] || { archived_matches: 0, confirmed_results: 0 };
    sportCounts[sport].archived_matches++;
    if (score) sportCounts[sport].confirmed_results++;
    sourceCounts[source] = (sourceCounts[source] || 0) + 1;
    if (Array.isArray(match.openligadb_goals) && match.openligadb_goals.length) quality.records_with_goal_events++;
    const competitionKey = normalize(match.competition || "unknown");
    const competition = competitions[competitionKey] || {
      name: match.competition || "Compétition inconnue", sport,
      archived_matches: 0, confirmed_results: 0, teams: []
    };
    competition.archived_matches++;
    if (score) competition.confirmed_results++;
    for (const name of [match.home, match.away]) {
      if (name && !competition.teams.includes(name)) competition.teams.push(name);
    }
    competitions[competitionKey] = competition;
    ensureTeam(match.home, sport, match.competition);
    ensureTeam(match.away, sport, match.competition);
    if (match.home) teams[normalize(match.home)].archive_matches++;
    if (match.away) teams[normalize(match.away)].archive_matches++;
    if (!match.home || !match.away) continue;
    if (score) {
      addTeamResult(match.home, match.away, match, "home", score, sourceUrl, sourceRecord?.license, verifiedAt);
      addTeamResult(match.away, match.home, match, "away", score, sourceUrl, sourceRecord?.license, verifiedAt);
      const pairKey = [normalize(match.home), normalize(match.away)].sort().join("|");
      const pair = headToHead[pairKey] || {
        teams: [match.home, match.away].sort((a, b) => a.localeCompare(b)),
        matches: [], confirmed_results: 0
      };
      pair.confirmed_results++;
      pair.matches.push({
        event_id: String(match.id || match.external_id || ""),
        date: match.date, home: match.home, away: match.away,
        home_score: score.home, away_score: score.away,
        halftime_home: score.halftime_home, halftime_away: score.halftime_away,
        competition: match.competition || null, sport,
        source, source_url: sourceUrl, verified_at: verifiedAt
      });
      pair.matches.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
      pair.matches = pair.matches.slice(0, 30);
      headToHead[pairKey] = pair;
    }
  }
}
for (const team of Object.values(teams)) {
  team.last_results.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  team.last_results = team.last_results.slice(0, 20);
  const lastFive = team.last_results.slice(0, 5);
  team.form_last_5 = lastFive.map(row => row.result).join("");
  team.average_goals_for = team.confirmed_results ? Math.round(team.goals_for / team.confirmed_results * 100) / 100 : null;
  team.average_goals_against = team.confirmed_results ? Math.round(team.goals_against / team.confirmed_results * 100) / 100 : null;
}
for (const competition of Object.values(competitions)) competition.teams.sort((a, b) => a.localeCompare(b));
const output = {
  schema_version: 1,
  agent_id: "archive-research-agent",
  generated_at: now,
  execution_mode: "deterministic_archive_research_not_autonomous_llm",
  archive: { generated_at: index.generated_at || null, total_archived: Number(index.total_archived || 0), years: index.years || [] },
  coverage: {
    ...quality,
    teams_profiled: Object.keys(teams).length,
    head_to_head_pairs: Object.keys(headToHead).length,
    competitions_indexed: Object.keys(competitions).length
  },
  sport_counts: sportCounts,
  source_counts: sourceCounts,
  teams,
  competitions,
  head_to_head: headToHead
};
await fs.writeFile("data/archive-research.json", JSON.stringify(output, null, 2) + "\n");
console.log("Archive research completed:", JSON.stringify(output.coverage));
