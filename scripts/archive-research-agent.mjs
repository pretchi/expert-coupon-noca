import fs from "node:fs/promises";

const now = new Date().toISOString();
const indexPath = "data/archive/index.json";
const outputPath = "data/archive-research.json";
const read = async (path, fallback) => {
  try { return JSON.parse(await fs.readFile(path, "utf8")); }
  catch { return fallback; }
};
const index = await read(indexPath, { generated_at: null, total_archived: 0, years: [] });
const normalize = value => String(value || "").normalize("NFKD").toLowerCase()
  .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const isHttpUrl = value => {
  try { const url = new URL(String(value || "")); return url.protocol === "http:" || url.protocol === "https:"; }
  catch { return false; }
};
const asScore = value => {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  if (typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim())) return Number(value);
  return null;
};
const finalScore = match => {
  const finals = Array.isArray(match.openligadb_results) ? match.openligadb_results : [];
  const final = finals.find(item =>
    String(item.resultTypeKind || "").toLowerCase() === "after90minutes" ||
    /endresult|final result|full time/i.test(String(item.resultName || "")));
  if (final) {
    const home = asScore(final.pointsTeam1);
    const away = asScore(final.pointsTeam2);
    if (home !== null && away !== null) return { home, away, method: "OpenLigaDB final result" };
  }
  const home = asScore(match.home_score);
  const away = asScore(match.away_score);
  if (home !== null && away !== null) return { home, away, method: "explicit numeric score fields" };
  return null;
};

const teams = {};
const headToHead = {};
const competitions = {};
const sports = {};
const sourceCounts = {};
const recentFinished = [];
const retrievalIndex = [];
const quality = {
  archive_records_read: 0,
  explicitly_finished: 0,
  confirmed_score_records: 0,
  records_without_confirmed_score: 0,
  skipped_unverified_records: 0,
  skipped_invalid_date_records: 0,
  skipped_epoch_sentinel_records: 0,
  rejected_unconfirmed: 0
};

function addTeam(name, opponent, match, side, score) {
  const id = normalize(name);
  if (!id) return;
  const team = teams[id] || {
    id, name, sports: [], competitions: [], archived_matches: 0,
    confirmed_results: 0, wins: 0, draws: 0, losses: 0,
    score_for: 0, score_against: 0, last_matches: []
  };
  if (match.sport && !team.sports.includes(match.sport)) team.sports.push(match.sport);
  if (match.competition && !team.competitions.includes(match.competition)) team.competitions.push(match.competition);
  team.archived_matches++;
  let own = null, against = null, outcome = null;
  if (score) {
    own = side === "home" ? score.home : score.away;
    against = side === "home" ? score.away : score.home;
    outcome = own > against ? "W" : own < against ? "L" : "D";
    team.confirmed_results++;
    team.score_for += own;
    team.score_against += against;
    if (outcome === "W") team.wins++;
    else if (outcome === "L") team.losses++;
    else team.draws++;
  }
  team.last_matches.push({
    event_id: String(match.id || ""),
    date: match.date,
    sport: match.sport || "unknown",
    opponent,
    side,
    competition: match.competition || null,
    score_for: own,
    score_against: against,
    outcome,
    source: match.source || (match.sources || [])[0] || null,
    source_url: match.source_url || null,
    verified_at: match.verified_at || null
  });
  team.last_matches.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  team.last_matches = team.last_matches.slice(0, 20);
  teams[id] = team;
}

for (const yearInfo of index.years || []) {
  if (!yearInfo.file) continue;
  const data = await read(yearInfo.file, { matches: [] });
  for (const match of Array.isArray(data.matches) ? data.matches : []) {
    quality.archive_records_read++;
    const searchRecord = {
      match_id: String(match.id || ""),
      year: Number(yearInfo.year),
      file: yearInfo.file,
      sport: match.sport || "unknown",
      competition: match.competition || null,
      date: match.date || null,
      home: match.home || null,
      away: match.away || null,
      status: match.status || "unknown",
      archive_status: match.archive_status || "unknown",
      home_score: match.home_score ?? null,
      away_score: match.away_score ?? null,
      source_urls: [...new Set([
        ...(Array.isArray(match.source_records) ? match.source_records.map(item => item?.source_url || item?.url) : []),
        match.source_url
      ].filter(isHttpUrl))],
      verified_result: false
    };
    retrievalIndex.push(searchRecord);
    if (match.archive_status !== "finished" || match.status !== "finished") {
      quality.rejected_unconfirmed++;
      continue;
    }
    quality.explicitly_finished++;

    const timestamp = Date.parse(match.date || "");
    if (!Number.isFinite(timestamp)) {
      quality.skipped_invalid_date_records++;
      continue;
    }
    // 1970-01-01 is a known OpenLigaDB missing-date sentinel in this archive, not a real fixture date.
    if (timestamp === 0 || String(match.date).startsWith("1970-01-01")) {
      quality.skipped_epoch_sentinel_records++;
      continue;
    }
    const sourceRecord = (match.source_records || []).find(item =>
      isHttpUrl(item?.source_url || item?.url) && Number.isFinite(Date.parse(item?.verified_at || "")));
    const topLevelProof = isHttpUrl(match.source_url) && Number.isFinite(Date.parse(match.verified_at || ""));
    const proof = topLevelProof
      ? { source: match.source || (match.sources || [])[0] || "unknown", url: match.source_url, verified_at: match.verified_at }
      : sourceRecord
        ? { source: sourceRecord.source || match.source || (match.sources || [])[0] || "unknown",
            url: sourceRecord.source_url || sourceRecord.url, verified_at: sourceRecord.verified_at }
        : null;
    const sourceUrl = proof?.url || null;
    if (!proof || !sourceUrl || !match.home || !match.away) {
      quality.skipped_unverified_records++;
      continue;
    }

    const score = finalScore(match);
    if (score) { quality.confirmed_score_records++; searchRecord.verified_result = true; }
    else quality.records_without_confirmed_score++;
    const record = {
      id: String(match.id || ""),
      sport: match.sport || "unknown",
      date: match.date,
      home: match.home,
      away: match.away,
      competition: match.competition || null,
      round: match.round || null,
      status: "finished",
      score,
      source: proof.source,
      source_url: sourceUrl,
      verified_at: proof.verified_at,
      archived_at: match.archived_at || null,
      year: yearInfo.year
    };
    recentFinished.push(record);

    const sport = record.sport;
    sports[sport] ||= { archived_matches: 0, confirmed_results: 0 };
    sports[sport].archived_matches++;
    if (score) sports[sport].confirmed_results++;

    const competitionKey = normalize(record.competition || "unknown");
    const competition = competitions[competitionKey] || {
      name: record.competition || "Compétition inconnue",
      sport, archived_matches: 0, confirmed_results: 0, teams: []
    };
    competition.archived_matches++;
    if (score) competition.confirmed_results++;
    for (const name of [record.home, record.away]) if (!competition.teams.includes(name)) competition.teams.push(name);
    competitions[competitionKey] = competition;

    const source = record.source || "unknown";
    sourceCounts[source] = (sourceCounts[source] || 0) + 1;
    const verifiedMatch = { ...match, source: record.source, source_url: record.source_url, verified_at: record.verified_at };
    addTeam(record.home, record.away, verifiedMatch, "home", score);
    addTeam(record.away, record.home, verifiedMatch, "away", score);

    const pair = [normalize(record.home), normalize(record.away)].sort().join("|");
    const h2h = headToHead[pair] || {
      teams: [record.home, record.away].sort((a, b) => a.localeCompare(b)),
      archived_matches: 0, confirmed_results: 0, matches: []
    };
    h2h.archived_matches++;
    if (score) h2h.confirmed_results++;
    h2h.matches.push({
      match_id: record.id, date: record.date, home: record.home, away: record.away,
      score, competition: record.competition, source: record.source,
      source_url: record.source_url, verified_at: record.verified_at
    });
    h2h.matches.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
    h2h.matches = h2h.matches.slice(0, 30);
    headToHead[pair] = h2h;
  }
}
for (const team of Object.values(teams)) {
  team.last_matches.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  team.form_last_10 = team.last_matches.filter(item => item.outcome).slice(0, 10).map(item => item.outcome).join("");
  const count = team.confirmed_results;
  team.average_score_for = count ? team.score_for / count : null;
  team.average_score_against = count ? team.score_against / count : null;
  team.archive_matches = team.archived_matches;
  team.form_last_5 = team.last_matches.filter(item => item.outcome).slice(0, 5).map(item => item.outcome).join("");
  team.average_goals_for = team.sports.includes("football") ? team.average_score_for : null;
  team.average_goals_against = team.sports.includes("football") ? team.average_score_against : null;
  team.goals_for = team.sports.includes("football") ? team.score_for : null;
  team.goals_against = team.sports.includes("football") ? team.score_against : null;
  team.last_results = team.last_matches.filter(item => item.outcome).map(item => ({
    event_id: item.event_id, date: item.date, sport: item.sport, competition: item.competition,
    team: team.name, opponent: item.opponent, venue: item.side,
    score_for: item.score_for, score_against: item.score_against,
    goals_for: team.sports.includes("football") ? item.score_for : null,
    goals_against: team.sports.includes("football") ? item.score_against : null,
    result: item.outcome, source: item.source, source_url: item.source_url, verified_at: item.verified_at
  }));
}
for (const competition of Object.values(competitions)) competition.teams.sort((a, b) => a.localeCompare(b));
recentFinished.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));

const output = {
  schema_version: 1,
  agent: "archive-study-agent",
  agent_id: "archive-study-agent",
  generated_at: now,
  execution_mode: "deterministic_archive_research_not_autonomous_llm",
  policy: [
    "Only archive_status=finished and status=finished records are studied as completed matches.",
    "A result is used only when an explicit final score and a verifiable source URL exist.",
    "Past fixtures without a confirmed score remain historical fixtures, not wins, draws or losses.",
    "The known 1970-01-01 missing-date sentinel is excluded from historical statistics.",
    "Every indexed match retains its source URL and verification timestamp when supplied.",
    "Historical records may inform future analysis only when sport, team identity, competition and date are compatible.",
    "Bookmaker odds, markets and predictions are never historical sports evidence."
  ],
  archive: {
    generated_at: index.generated_at || null,
    total_archived_in_index: Number(index.total_archived || 0),
    years: index.years || []
  },
  quality,
  coverage: {
    archive_entries: quality.archive_records_read,
    explicitly_finished: quality.explicitly_finished,
    verified_finished: quality.confirmed_score_records,
    rejected_unconfirmed: quality.rejected_unconfirmed,
    rejected_without_source: quality.skipped_unverified_records,
    rejected_without_score: quality.records_without_confirmed_score
  },
  sports,
  source_counts: sourceCounts,
  teams,
  competitions,
  head_to_head: headToHead,
  retrieval_index: retrievalIndex,
  recent_finished_matches: recentFinished.slice(0, 5000)
};
await fs.writeFile(outputPath, JSON.stringify(output, null, 2) + "\n");

const researchTeams = Object.fromEntries(Object.entries(teams).map(([id, team]) => {
  const lastResults = (team.last_matches || []).filter(item =>
    ["W", "D", "L"].includes(item.outcome) &&
    isHttpUrl(item.source_url) &&
    Number.isFinite(Date.parse(item.verified_at || ""))
  ).map(item => ({
    event_id: item.event_id,
    date: item.date,
    sport: item.sport,
    competition: item.competition,
    team: team.name,
    opponent: item.opponent,
    venue: item.side,
    goals_for: item.score_for,
    goals_against: item.score_against,
    result: item.outcome,
    source: item.source || "unknown",
    source_url: item.source_url,
    verified_at: item.verified_at
  }));
  return [id, {
    name: team.name,
    sports: team.sports || [],
    competitions: team.competitions || [],
    archive_matches: team.confirmed_results || 0,
    wins: team.wins || 0,
    draws: team.draws || 0,
    losses: team.losses || 0,
    goals_for: team.score_for || 0,
    goals_against: team.score_against || 0,
    average_goals_for: team.average_score_for ?? null,
    average_goals_against: team.average_score_against ?? null,
    form_last_5: lastResults.slice(0, 5).map(item => item.result).join(""),
    last_results: lastResults
  }];
}));
const research = {
  schema_version: 1,
  agent_id: "archive-research-agent",
  generated_at: now,
  execution_mode: "deterministic_verified_archive_research",
  coverage: {
    archive_entries: quality.archive_records_read,
    explicitly_finished: quality.explicitly_finished,
    verified_finished: quality.confirmed_score_records,
    records_without_confirmed_score: quality.records_without_confirmed_score,
    skipped_unverified_records: quality.skipped_unverified_records,
    skipped_invalid_date_records: quality.skipped_invalid_date_records,
    skipped_epoch_sentinel_records: quality.skipped_epoch_sentinel_records
  },
  sport_counts: sports,
  source_counts: sourceCounts,
  teams: researchTeams,
  competitions,
  head_to_head: headToHead,
  recent_finished_matches: recentFinished.filter(item => item.score && item.source_url && item.verified_at).slice(0, 5000),
  policy: output.policy
};
await fs.writeFile(researchOutputPath, JSON.stringify(research, null, 2) + "\n");

console.log("Archive research complete:", JSON.stringify({
  archive_records_read: quality.archive_records_read,
  explicitly_finished: quality.explicitly_finished,
  confirmed_score_records: quality.confirmed_score_records,
  teams: Object.keys(teams).length,
  head_to_head_pairs: Object.keys(headToHead).length,
  skipped_epoch_sentinel_records: quality.skipped_epoch_sentinel_records
}));
