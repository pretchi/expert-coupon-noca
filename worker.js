/**
 * Expert Coupon — free multi-sport collector.
 * Public sources only; never use bookmaker odds as prediction data.
 */
const SPORTS = ["football", "basketball", "cricket", "tennis"];
const SPORTScore = "https://sportscore.com/api/widget";
const TSDB = "https://www.thesportsdb.com/api/v1/json/123";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "public, max-age=60",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, OPTIONS",
    "access-control-allow-headers": "Content-Type"
  }});
}
function pick(obj, keys) {
  for (const key of keys) {
    const value = key.split(".").reduce((v, k) => v && v[k], obj);
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return null;
}
function normalize(raw, sport, source) {
  const home = pick(raw, ["home", "home_team", "homeTeam", "team_home", "participants.0.name", "participants.0", "strHomeTeam"]);
  const away = pick(raw, ["away", "away_team", "awayTeam", "team_away", "participants.1.name", "participants.1", "strAwayTeam"]);
  let date = pick(raw, ["date", "start_time", "startTime", "kickoff", "scheduled", "timestamp", "match_date", "dateEvent", "strTimestamp"]);
  if (date && raw.strTime && /^\\d{4}-\\d{2}-\\d{2}$/.test(String(date))) date = String(date) + "T" + raw.strTime + "Z";
  if (typeof date === "number") date = new Date(date < 1e12 ? date * 1000 : date).toISOString();
  if (typeof home !== "string" || typeof away !== "string" || !date || !Number.isFinite(Date.parse(date))) return null;
  const rawStatus = String(pick(raw, ["status", "state", "match_status", "strStatus"]) || "").toLowerCase();
  const status = /live|in.?play|1st|2nd|quarter|inning/.test(rawStatus) ? "live"
    : /finish|ended|final|full.?time|match.?finished/.test(rawStatus) ? "finished"
    : Date.parse(date) > Date.now() ? "upcoming" : "unknown";
  return {
    id: String(pick(raw, ["id", "match_id", "event_id", "slug", "idEvent"]) || [sport, home, away, date].join("-")),
    sport, home, away, date: new Date(date).toISOString(),
    competition: pick(raw, ["competition", "league", "tournament.name", "league.name", "competition.name", "strLeague"]),
    status, venue: pick(raw, ["venue", "stadium.name", "venue.name", "strVenue"]),
    source, source_url: source === "TheSportsDB" ? "https://www.thesportsdb.com/" : "https://sportscore.com/",
    verified_at: new Date().toISOString()
  };
}
async function fetchJson(url) {
  const response = await fetch(url, { headers: { accept: "application/json" } });
  if (!response.ok) throw new Error("Source HTTP " + response.status);
  return response.json();
}
async function collectTheSportsDb(sport, env) {
  let leagues = {};
  try { leagues = JSON.parse(env.THESPORTSDB_LEAGUES || "{}"); } catch {}
  const ids = Array.isArray(leagues[sport]) ? leagues[sport] : [];
  const out = [];
  for (const id of ids.slice(0, 20)) {
    if (!/^\\d+$/.test(String(id))) continue;
    try {
      const payload = await fetchJson(`${TSDB}/eventsnextleague.php?id=${encodeURIComponent(id)}`);
      for (const row of payload.events || []) {
        const match = normalize(row, sport, "TheSportsDB");
        if (match) out.push(match);
      }
    } catch (error) { console.error("TheSportsDB", sport, id, error.message); }
  }
  return out;
}
async function collectSport(sport, env) {
  const records = [];
  try {
    const payload = await fetchJson(`${SPORTScore}/matches/?sport=${sport}&limit=50`);
    const rows = Array.isArray(payload) ? payload : (payload.matches || payload.data || []);
    for (const row of rows) {
      const match = normalize(row, sport, "SportScore");
      if (match) records.push(match);
    }
  } catch (error) { console.error("SportScore", sport, error.message); }

  // Team calendars are enabled only for exact slugs configured by the project owner.
  let teams = {};
  try { teams = JSON.parse(env.TEAM_SLUGS || "{}"); } catch {}
  for (const slug of (Array.isArray(teams[sport]) ? teams[sport] : []).slice(0, 30)) {
    try {
      const payload = await fetchJson(`${SPORTScore}/team/?sport=${sport}&slug=${encodeURIComponent(slug)}&limit=30`);
      const rows = Array.isArray(payload) ? payload : (payload.matches || payload.fixtures || payload.data || []);
      for (const row of rows) {
        const match = normalize(row, sport, "SportScore");
        if (match) records.push(match);
      }
    } catch (error) { console.error("SportScore team", sport, slug, error.message); }
  }
  return records.concat(await collectTheSportsDb(sport, env));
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
    const batches = await Promise.all(selected.map(sport => collectSport(sport, env)));
    const unique = new Map();
    for (const match of batches.flat()) {
      const key = [match.sport, match.home.toLowerCase(), match.away.toLowerCase(), match.date.slice(0, 16)].join("|");
      if (!unique.has(key) || match.source === "TheSportsDB") unique.set(key, match);
    }
    const matches = [...unique.values()].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
    return json({
      matches, count: matches.length,
      sources: ["SportScore", "TheSportsDB"],
      generated_at: new Date().toISOString(),
      coverage_note: "SportScore fournit les rencontres récentes/en direct et les calendriers des équipes configurées. TheSportsDB fournit les prochains événements des ligues configurées. Les données non publiées par les sources ne sont pas inventées."
    });
  }
};
