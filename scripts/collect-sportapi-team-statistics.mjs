import fs from "node:fs/promises";

const API = "https://sportapi.ai/api";
const KEY = process.env.SPORTAPI_API_KEY || "";
const now = new Date();
const today = now.toISOString().slice(0, 10);
const statusPath = "data/sportapi-team-statistics-status.json";
const cachePath = "data/sportapi-team-statistics.json";
const matchesPath = "data/matches.json";
const MAX_TEAM_REQUESTS = 48;
const MAX_STATS_REQUESTS = 60;
const HISTORY_PER_TEAM = 5;
const read = async (path, fallback) => {
  try { return JSON.parse(await fs.readFile(path, "utf8")); } catch { return fallback; }
};
const write = async (path, value) => {
  await fs.mkdir("data", { recursive: true });
  await fs.writeFile(path, JSON.stringify(value, null, 2) + "\n");
};
const normalize = value => String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
const teamSlug = value => normalize(value).replace(/\s+/g, "-");
const validNumber = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
const isFinished = value => ["FT", "AET", "PENS", "FINISHED", "FINAL", "AOT"].includes(String(value || "").toUpperCase());

let status = await read(statusPath, { provider: "SportAPI.ai team statistics", last_attempt_date: null });
let cache = await read(cachePath, { schema_version: 1, provider: "SportAPI.ai", updated_at: null, events: {} });
if (!cache.events || typeof cache.events !== "object") cache.events = {};
const matchesData = await read(matchesPath, { matches: [] });
const matches = Array.isArray(matchesData.matches) ? matchesData.matches : [];
const matchStatisticsData = await read("data/match-statistics.json", { fixtures: {} });
const statisticsByMatch = matchStatisticsData.fixtures || {};
const TEAM_404_COOLDOWN_MS = 30 * 86400000;
const unavailableTeams = { ...(status.unavailable_teams || {}) };
for (const error of status.errors || []) {
  if (error?.stage === "team_history" && Number(error.status) === 404 && error.team_id &&
      ["slug_then_numeric", "basketball_team_games"].includes(error.resolution_method)) {
    const key = String(error.sport || "football") + "|" + String(error.team_id);
    unavailableTeams[key] ||= { status: 404, resolution_method: error.resolution_method,
      checked_at: status.completed_at || status.started_at || now.toISOString() };
  }
}

const apiUnavailableReason = !KEY ? "api_key_missing"
  : status.blocked_until_manual_review ? "blocked_until_manual_review"
  : status.auto_reactivate_at && Date.parse(status.auto_reactivate_at) > now.getTime() ? "waiting_for_quota_reset"
  : null;
const sameDayAttempts = status.last_attempt_date === today ? Number(status.same_day_attempts || 1) : 0;
const skipApiRequests = Boolean(apiUnavailableReason) ||
  (status.last_attempt_date === today && (status.state === "completed" || sameDayAttempts >= 2));
if (skipApiRequests) {
  console.log("SportAPI team statistics: API requests skipped (" +
    (apiUnavailableReason || "daily_request_budget_already_used") +
    "); cached statistics will still be attached to match details.");
}

const horizon = now.getTime() + 30 * 86400000;
const fixtures = matches.filter(match => {
  const kickoff = Date.parse(match.date || "");
  return match && match.sport === "football" &&
    String(match.status || "").toLowerCase() === "upcoming" &&
    Number.isFinite(kickoff) && kickoff > now.getTime() && kickoff <= horizon;
}).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));

const teamMap = new Map();
const fixtureEvidence = match => statisticsByMatch[String(match.id)] || match.verified_statistics || {};
const fixtureGapScore = match => {
  const evidence = fixtureEvidence(match);
  const home = Number(evidence.home?.sample_size || 0);
  const away = Number(evidence.away?.sample_size || 0);
  return (home === 0 ? 3 : 0) + (away === 0 ? 3 : 0) +
    (home > 0 && home < 3 ? 1 : 0) + (away > 0 && away < 3 ? 1 : 0);
};
for (const match of fixtures) {
  const sport = match.sport;
  const isSportApiFixture = String(match.id || "").startsWith("sportapi-" + sport + ":") ||
    String(match.source || "").toLowerCase() === "sportapi.ai";
  const sportApiId = (side) => match["sportapi_" + side + "_team_id"] ||
    (isSportApiFixture ? (match.source_team_ids?.[side] || match[side + "_team_id"]) : null);
  for (const side of ["home", "away"]) {
    const id = String(sportApiId(side) || "");
    if (!/^\d+$/.test(id)) continue;
    const key = sport + "|" + id;
    if (!teamMap.has(key)) teamMap.set(key, { key, sport, id, name: match[side], fixtures: [], priority_score: 0, earliest_kickoff: Infinity });
    const team = teamMap.get(key);
    team.fixtures.push(match);
    team.priority_score = Math.max(team.priority_score, fixtureGapScore(match));
    team.earliest_kickoff = Math.min(team.earliest_kickoff, Date.parse(match.date));
  }
}

let requests = 0, teamRequests = 0, statsRequests = 0, statsAvailable = 0, attachedRows = 0;
const errors = [];
const requestJson = async url => {
  requests++;
  const response = await fetch(url, {
    headers: { "X-Api-Key": KEY, accept: "application/json", "user-agent": "ExpertCoupon-SportAPI-team-statistics/1.0" },
    signal: AbortSignal.timeout(15000)
  });
  status.requests_made = requests;
  status.last_request_at = new Date().toISOString();
  status.quota = {
    daily_limit: Number(response.headers.get("x-ratelimit-limit")) || null,
    daily_remaining: Number(response.headers.get("x-ratelimit-remaining")) || null,
    monthly_limit: Number(response.headers.get("x-ratelimit-month-limit")) || null,
    monthly_remaining: Number(response.headers.get("x-ratelimit-month-remaining")) || null,
    observed_at: new Date().toISOString()
  };
  await write(statusPath, status);
  if (!response.ok) {
    const error = new Error("SportAPI.ai HTTP " + response.status);
    error.status = response.status;
    const retry = Number(response.headers.get("retry-after"));
    if (response.status === 429) {
      const monthRemaining = status.quota.monthly_remaining;
      const reset = Number(response.headers.get("x-ratelimit-month-reset")) ||
        Number(response.headers.get("x-ratelimit-reset"));
      error.autoReactivateAt = reset ? new Date(reset * 1000 + 5000).toISOString()
        : retry ? new Date(Date.now() + retry * 1000 + 5000).toISOString() : null;
      error.monthlyExhausted = monthRemaining === 0;
    }
    throw error;
  }
  const payload = await response.json();
  if (payload?.success !== true) throw new Error("SportAPI.ai success flag missing/false");
  return payload;
};

const teamGames = new Map();
let stopped = false;
status = { ...status, last_attempt_date: skipApiRequests ? status.last_attempt_date : today,
  same_day_attempts: skipApiRequests ? sameDayAttempts : sameDayAttempts + 1,
  started_at: now.toISOString(), state: skipApiRequests ? "reusing_cached_statistics" : "collecting",
  skip_api_requests_reason: skipApiRequests ? (apiUnavailableReason || "daily_request_budget_already_used") : null,
  requests_made: 0, team_requests: 0, stats_requests: 0, errors: [] };
await write(statusPath, status);

const teamCandidates = [...teamMap.values()].filter(team => {
  const unavailable = unavailableTeams[team.key];
  if (Number(unavailable?.status) !== 404) return true;
  const checkedAt = Date.parse(unavailable.checked_at || "");
  return !Number.isFinite(checkedAt) || now.getTime() - checkedAt >= TEAM_404_COOLDOWN_MS;
}).sort((a, b) => b.priority_score - a.priority_score ||
  a.earliest_kickoff - b.earliest_kickoff || a.key.localeCompare(b.key));
const selectedTeams = teamCandidates.slice(0, MAX_TEAM_REQUESTS);
for (const team of (skipApiRequests ? [] : selectedTeams)) {
  if (stopped) break;
  try {
    let payload = null;
    if (team.sport === "football") {
      // The documented slug endpoint exposes the team's recent results.
      // Resolve by slug first, but verify its numeric ID before accepting it.
      try {
        const candidate = await requestJson(API + "/teams/slug/" + encodeURIComponent(teamSlug(team.name)));
        teamRequests++;
        const resolvedId = String(candidate.team?.id || candidate.id || "");
        if (resolvedId === team.id) payload = candidate;
      } catch (error) {
        if (![404].includes(error.status)) throw error;
      }
      // Some provider names do not map 1:1 to URL slugs; fall back to the
      // stable numeric team endpoint rather than guessing another club.
      if (!payload) {
        payload = await requestJson(API + "/teams/" + team.id);
        teamRequests++;
      }
    }
    const body = payload.team || payload;
    const rawGames = payload.results || body.results || body.matches || payload.matches || body.recent_matches || [];
    const games = (Array.isArray(rawGames) ? rawGames : []).filter(game => {
      const date = Date.parse(game.kickoff_utc || game.start || game.date || game.datetime || "");
      return isFinished(game.status) && Number.isFinite(date) && date < now.getTime();
    }).sort((a, b) => Date.parse(b.kickoff_utc || b.start || b.date || b.datetime) -
      Date.parse(a.kickoff_utc || a.start || a.date || a.datetime));
    teamGames.set(team.key, { team, games });
  } catch (error) {
    errors.push({ stage: "team_history", sport: team.sport, team_id: team.id, status: error.status || null,
      resolution_method: "slug_then_numeric",
      error: String(error).slice(0, 200) });
    if (error.status === 404) unavailableTeams[team.key] = { status: 404, checked_at: new Date().toISOString() };
    if ([401, 403, 429].includes(error.status)) { stopped = true; break; }
  }
}

const gameQueue = new Map();
for (const { team, games } of teamGames.values()) {
  for (const game of games) {
    const id = String(game.id || game.game_id || "");
    if (!/^\d+$/.test(id)) continue;
    const key = team.sport + "|" + id;
    const date = game.kickoff_utc || game.start || game.date || game.datetime || null;
    const cached = cache.events[key];
    if (cached?.status === "available" || cached?.status === "no_statistics") continue;
    if (!gameQueue.has(key)) gameQueue.set(key, { key, sport: team.sport, id, date,
      game, teams: new Map() });
    gameQueue.get(key).teams.set(team.id, team.name);
  }
}

const statNames = {
  tackle_success: "tackle_accuracy", fgm: "field_goals_made", fga: "field_goals_attempted",
  tpm: "three_point_field_goals_made", tpa: "three_point_field_goals_attempted",
  ftm: "free_throws_made", fta: "free_throws_attempted", fg_pct: "field_goal_pct",
  tp_pct: "three_point_field_goal_pct", ft_pct: "free_throw_pct",
  oreb: "offensive_rebounds", dreb: "defensive_rebounds", reb: "total_rebounds",
  ast: "assists", stl: "steals", blk: "blocks", tov: "turnovers", pf: "fouls",
  pts_paint: "points_in_paint", pts_fastbreak: "fast_break_points",
  pts_off_tov: "turnover_points"
};
const toStats = raw => {
  const stats = [];
  for (const [key, value] of Object.entries(raw || {})) {
    if (key === "team_id" || !validNumber(value)) continue;
    const name = statNames[key] || key;
    stats.push({ name, label: name.replace(/_/g, " "), value: Number(value), display_value: String(value) });
  }
  for (const [made, attempted, name] of [
    ["fgm", "fga", "field_goals_made_attempted"],
    ["tpm", "tpa", "three_point_field_goals_made_attempted"],
    ["ftm", "fta", "free_throws_made_attempted"]
  ]) {
    if (validNumber(raw?.[made]) && validNumber(raw?.[attempted])) {
      stats.push({ name, label: name.replace(/_/g, " "), value: Number(raw[made]),
        display_value: String(raw[made]) + "/" + String(raw[attempted]) });
    }
  }
  return stats;
};
for (const item of (skipApiRequests ? [] : [...gameQueue.values()].slice(0, MAX_STATS_REQUESTS))) {
  if (stopped) break;
  const endpoint = "/fixtures/" + item.id + "/stats";
  const url = API + endpoint;
  try {
    const payload = await requestJson(url);
    statsRequests++;
    const data = payload.data || {};
    const event = {
      sport: "football", event_id: item.id, date: item.date,
      status: payload.available === false ? "no_statistics" : "available",
      source: "SportAPI.ai", source_url: url, retrieved_at: new Date().toISOString(),
      teams: []
    };
    for (const side of ["home", "away"]) {
      const stats = data[side] || {};
      const teamId = String(stats.team_id || item.game?.[side]?.id || "");
      const knownTeam = [...teamMap.values()].find(team => team.sport === item.sport && team.id === teamId);
      const rawName = item.game?.[side]?.name || item.game?.[side + "_team"] || null;
      const name = typeof rawName === "string" ? rawName : rawName?.name || rawName?.displayName || knownTeam?.name || null;
      event.teams.push({ side, team_id: teamId, name, statistics: toStats(stats) });
    }
    if (!event.teams.some(team => team.statistics.length)) event.status = "no_statistics";
    cache.events[item.key] = event;
    if (event.status === "available") statsAvailable++;
  } catch (error) {
    errors.push({ stage: "game_statistics", sport: item.sport, event_id: item.id,
      status: error.status || null, error: String(error).slice(0, 200) });
    if (error.status === 404) {
      cache.events[item.key] = { sport: item.sport, event_id: item.id, date: item.date,
        status: "no_statistics", source: "SportAPI.ai", source_url: url, retrieved_at: new Date().toISOString() };
    } else if ([401, 403, 429].includes(error.status)) { stopped = true; break; }
  }
}

const findTeam = (event, teamId, teamName) => {
  const teams = event?.teams || [];
  const byName = teams.find(team => team.name && normalize(team.name) === normalize(teamName));
  if (byName) return byName;
  return teams.find(team => teamId && team.team_id && String(team.team_id) === String(teamId)) || null;
};

for (const match of fixtures) {
  const histories = [];
  const kickoff = Date.parse(match.date || "");
  for (const side of ["home", "away"]) {
    const isSportApiFixture = String(match.id || "").startsWith("sportapi-" + match.sport + ":") ||
      String(match.source || "").toLowerCase() === "sportapi.ai";
    const teamId = String(match["sportapi_" + side + "_team_id"] ||
      (isSportApiFixture ? (match.source_team_ids?.[side] || match[side + "_team_id"]) : "") || "");
    const rows = [];
    const teamHistory = teamGames.get(match.sport + "|" + teamId);
    if (teamHistory) {
      for (const game of teamHistory.games) {
        const id = String(game.id || game.game_id || "");
        const event = cache.events[match.sport + "|" + id];
        if (!event || event.status !== "available") continue;
        const team = findTeam(event, teamId, match[side]);
        if (!team?.statistics?.length) continue;
        rows.push({ team: { name: match[side] }, team_name: match[side],
          statistics: team.statistics, event_id: event.event_id, date: event.date,
          source: "SportAPI.ai", source_url: event.source_url });
      }
    }
    // Reuse already cached event statistics even when today's API budget was used.
    for (const event of Object.values(cache.events || {})) {
      if (event.sport !== match.sport || event.status !== "available") continue;
      const eventDate = Date.parse(event.date || "");
      if (Number.isFinite(kickoff) && Number.isFinite(eventDate) && eventDate >= kickoff) continue;
      const team = findTeam(event, teamId, match[side]);
      if (!team?.statistics?.length) continue;
      if (rows.some(row => String(row.event_id) === String(event.event_id))) continue;
      rows.push({ team: { name: match[side] }, team_name: match[side],
        statistics: team.statistics, event_id: event.event_id, date: event.date,
        source: "SportAPI.ai", source_url: event.source_url });
    }
    rows.sort((a, b) => Date.parse(b.date || "") - Date.parse(a.date || ""));
    histories.push(...rows.slice(0, HISTORY_PER_TEAM));
  }
  const previous = Array.isArray(match.sportapi_recent_statistics) ? match.sportapi_recent_statistics : [];
  const merged = new Map();
  for (const row of [...histories, ...previous]) {
    const key = [normalize(row.team_name || row.team?.name), String(row.event_id || ""), String(row.date || "")].join("|");
    if (!merged.has(key)) merged.set(key, row);
  }
  const retained = [...merged.values()];
  const homeRows = retained.filter(row => normalize(row.team_name || row.team?.name) === normalize(match.home)).slice(0, HISTORY_PER_TEAM);
  const awayRows = retained.filter(row => normalize(row.team_name || row.team?.name) === normalize(match.away)).slice(0, HISTORY_PER_TEAM);
  const combined = [...homeRows, ...awayRows];
  if (combined.length) {
    match.sportapi_recent_statistics = combined;
    const first = combined[0];
    match.event_statistics = { ...(match.event_statistics || {}), source: "SportAPI.ai",
      source_url: first.source_url, retrieved_at: now.toISOString(),
      historical_sample_size: combined.length,
      note: "Statistiques réelles des dernières rencontres terminées des équipes; pas les statistiques du match à venir." };
    attachedRows += combined.length;
  }
}
cache.updated_at = now.toISOString();
cache.last_run = { requests_made: requests, team_requests: teamRequests, stats_requests: statsRequests,
  team_candidates: teamMap.size, teams_checked: teamGames.size, games_queued: gameQueue.size,
  games_with_statistics: statsAvailable, attached_rows: attachedRows, stopped,
  errors, completed_at: new Date().toISOString() };
status = { ...status,
  state: stopped ? "paused_after_access_or_quota_error" : skipApiRequests ? "cache_reused" : errors.length ? "partial" : "completed",
  unavailable_teams: unavailableTeams, skip_api_requests_reason: skipApiRequests ? (apiUnavailableReason || "daily_request_budget_already_used") : null,
  ...cache.last_run, quota: status.quota || null };
await write(cachePath, cache);
await write(statusPath, status);
await write(matchesPath, { ...matchesData, matches,
  sportapi_team_statistics: { state: status.state, updated_at: now.toISOString(), attached_rows: attachedRows } });
console.log(JSON.stringify(cache.last_run, null, 2));
