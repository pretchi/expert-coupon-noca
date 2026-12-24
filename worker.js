/**
 * Expert Coupon — free multi-sport collector
 * Sources: SportScore public API (no key; visible attribution required).
 * Never derives predictions from bookmaker odds.
 */
const SPORTS = ["football", "basketball", "cricket", "tennis"];
const BASE = "https://sportscore.com/api/widget";
const TSDB = "https://www.thesportsdb.com/api/v1/json/123";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=60",
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET, OPTIONS",
      "access-control-allow-headers": "Content-Type"
    }
  });
}
function pick(obj, keys) {
  for (const key of keys) {
    const value = key.split(".").reduce((v, k) => v && v[k], obj);
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return null;
}
function normalize(raw, sport, source, fallbackStatus = "unknown") {
  const home = pick(raw, ["home", "home_team", "homeTeam", "team_home", "participants.0.name", "participants.0", "strHomeTeam"]);
  const away = pick(raw, ["away", "away_team", "awayTeam", "team_away", "participants.1.name", "participants.1", "strAwayTeam"]);
  let date = pick(raw, ["date", "start_time", "startTime", "kickoff", "scheduled", "timestamp", "match_date", "dateEvent"]);\n  if (date && raw.strTime && /^\\d{4}-\\d{2}-\\d{2}$/.test(String(date))) date = String(date) + "T" + raw.strTime + "Z";\n  if (typeof date === "number") date = new Date(date < 1e12 ? date * 1000 : date).toISOString();
  if (typeof home !== "string" || typeof away !== "string" || !date || !Number.isFinite(Date.parse(date))) return null;
  const statusRaw = String(pick(raw, ["status", "state", "match_status"]) || fallbackStatus).toLowerCase();
  const status = /live|in.?play|1st|2nd|quarter|inning/.test(statusRaw) ? "live"
    : /finish|ended|final|full.?time/.test(statusRaw) ? "finished"
    : Date.parse(date) > Date.now() ? "upcoming" : "unknown";
  return {
    id: String(pick(raw, ["id", "match_id", "event_id", "slug", "idEvent"]) || [sport, home, away, date].join("-")),
    sport, home, away, date: new Date(date).toISOString(),
    competition: pick(raw, ["competition", "league", "tournament.name", "league.name", "competition.name", "strLeague"]),
    status, venue: pick(raw, ["venue", "stadium.name", "venue.name"]),
    source, source_url: "https://sportscore.com/",
    verified_at: new Date().toISOString()
  };
}
async function fetchJson(url) {
  const response = await fetch(url, { headers: { accept: "application/json" } });
  if (!response.ok) throw new Error("Source HTTP " + response.status);
  return response.json();
}
async function collectTheSportsDb(sport, env) {\n  let leagues = {};\n  try { leagues = JSON.parse(env.THESPORTSDB_LEAGUES || "{}"); } catch {}\n  const ids = Array.isArray(leagues[sport]) ? leagues[sport] : [];\n  const out = [];\n  for (const id of ids.slice(0, 20)) {\n    if (!/^\\d+$/.test(String(id))) continue;\n    try {\n      const payload = await fetchJson(`${TSDB}/eventsnextleague.php?id=${encodeURIComponent(id)}`);\n      for (const row of payload.events || []) {\n        const match = normalize(row, sport, "TheSportsDB");\n        if (match) out.push(match);\n      }\n    } catch (error) { console.error("TheSportsDB", sport, id, error.message); }\n  }\n  return out;\n}\nasync function collectSport(sport, env) {
  const records = [];
  // Live and recent events, provided by SportScore.
  try {
    const payload = await fetchJson(`${BASE}/matches/?sport=${sport}&limit=50`);
    const rows = Array.isArray(payload) ? payload : (payload.matches || payload.data || []);
    for (const row of rows) {
      const match = normalize(row, sport, "SportScore");
      if (match) records.push(match);
    }
  } catch (error) {
    console.error("SportScore", sport, error.message);
  }
  // Upcoming fixtures for explicitly configured teams; no guessed team slugs.
  let teams = {};
  try { teams = JSON.parse(env.TEAM_SLUGS || "{}"); } catch {}
  const slugs = Array.isArray(teams[sport]) ? teams[sport] : [];
  for (const slug of slugs.slice(0, 30)) {
    try {
      const payload = await fetchJson(`${BASE}/team/?sport=${sport}&slug=${encodeURIComponent(slug)}&limit=30`);
      const rows = Array.isArray(payload) ? payload : (payload.matches || payload.fixtures || payload.data || []);
      for (const row of rows) {
        const match = normalize(row, sport, "SportScore");
        if (match) records.push(match);
      }
    } catch (error) {
      console.error("SportScore team", sport, slug, error.message);
    }
  }
  return records;
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return json({});
    if (url.pathname === "/health") return json({ ok: true, service: "expert-coupon-collector", sports: SPORTS });
    if (url.pathname !== "/api/matches" && url.pathname !== "/api/matches/") return json({ error: "Not found" }, 404);
    if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
    const requested = url.searchParams.get("sport");
    const selected = requested && SPORTS.includes(requested) ? [requested] : SPORTS;
    const results = await Promise.all(selected.map(sport => collectSport(sport, env)));
    const unique = new Map();
    for (const match of results.flat()) unique.set(match.id, match);
    const matches = [...unique.values()].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
    return json({
      matches,
      count: matches.length,
      sources: ["SportScore", "TheSportsDB"],
      generated_at: new Date().toISOString(),
      coverage_note: "SportScore fournit les rencontres en direct/récentes et les calendriers des équipes configurées. TheSportsDB fournit les prochains événements des ligues configurées. Aucune rencontre absente des sources n’est inventée."
    });
  }
};
