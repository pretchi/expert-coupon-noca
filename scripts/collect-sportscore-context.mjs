import fs from "node:fs/promises";

const API = "https://sportscore.com";
const CACHE_PATH = "data/sportscore-context-cache.json";
const FIXTURE_PATH = "data/sportscore-football-cache.json";
const MAX_TEAM_SCHEDULES = 16;
const MAX_TEAM_SEARCHES = 24;
const MAX_COMPETITION_SEARCHES = 6;
const MAX_H2H = 12;
const MAX_COMPETITIONS = 6;
const TTL_MS = 24 * 60 * 60 * 1000;
const now = new Date();
const read = async (path, fallback) => {
  try { return JSON.parse(await fs.readFile(path, "utf8")); } catch { return fallback; }
};
const write = async (path, value) => {
  await fs.mkdir("data", { recursive: true });
  await fs.writeFile(path, JSON.stringify(value) + "\n");
};
const first = (...values) => values.find(value => value !== undefined && value !== null && value !== "");
const slug = value => /^[a-z0-9][a-z0-9-]{1,90}$/i.test(String(value || "")) ? String(value) : null;
const fresh = row => Number.isFinite(Date.parse(row?.retrieved_at || "")) &&
  now.getTime() - Date.parse(row.retrieved_at) < TTL_MS;
async function getJson(path) {
  const response = await fetch(API + path, {
    headers: { accept: "application/json", "user-agent": "ExpertCoupon/1.0 (SportScore public sports data; Powered by SportScore)" },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw Object.assign(new Error("HTTP " + response.status), { status: response.status });
  return response.json();
}
const fixtureCache = await read(FIXTURE_PATH, { matches: [] });
const matches = Array.isArray(fixtureCache.matches) ? fixtureCache.matches : [];
const cache = await read(CACHE_PATH, { provider: "SportScore", schema_version: 1, team_schedules: {}, competitions: {} });
if (cache.status === "paused_after_provider_refusal") {
  console.log("SportScore context paused after 403/429; no automatic retry.");
  process.exit(0);
}
cache.team_schedules ||= {};
cache.competitions ||= {};
cache.head_to_head ||= {};
const teamSlugs = new Set();
const competitionSlugs = new Set();
const teamNames = new Map();
const competitionNames = new Map();
for (const match of matches) {
  if (match.status !== "upcoming" || Date.parse(match.date || "") <= now.getTime()) continue;
  const homeSlug = slug(first(match.sportscore_home_team_slug, match.sportscore_match_data?.home_team?.slug));
  const awaySlug = slug(first(match.sportscore_away_team_slug, match.sportscore_match_data?.away_team?.slug));
  if (homeSlug) teamSlugs.add(homeSlug);
  if (awaySlug) teamSlugs.add(awaySlug);
  if (match.home) teamNames.set(match.home, homeSlug);
  if (match.away) teamNames.set(match.away, awaySlug);
  const competition = slug(first(match.sportscore_competition_slug,
    match.sportscore_match_data?.competition?.slug, match.sportscore_match_data?.league?.slug));
  if (competition) competitionSlugs.add(competition);
  if (match.competition) competitionNames.set(match.competition, competition);
}
let requests = 0, errors = 0, stopped = false;
const norm = value => String(value || "").normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const searchRows = payload => {
  const found = [];
  const walk = (value, depth = 0) => {
    if (!value || depth > 4) return;
    if (Array.isArray(value)) { for (const item of value) walk(item, depth + 1); return; }
    if (typeof value !== "object") return;
    if (value.slug && (value.name || value.display_name || value.title || value.team_name || value.competition_name)) found.push(value);
    for (const [key, child] of Object.entries(value)) if (["teams","competitions","leagues","players","results","items","data","matches"].includes(key)) walk(child, depth + 1);
  };
  walk(payload);
  return found;
};
async function resolveSlug(name) {
  if (!name) return null;
  try {
    const payload = await getJson("/api/v1/search/?sport=football&q=" + encodeURIComponent(name) + "&src=expert-coupon-noca");
    requests++;
    const exact = searchRows(payload).find(row => norm(first(row.name,row.display_name,row.title,row.team_name,row.competition_name)) === norm(name));
    return exact ? slug(exact.slug) : null;
  } catch (error) {
    errors++;
    console.warn("SportScore search skipped:", name, String(error).slice(0, 120));
    if ([403,429].includes(error.status)) stopped = true;
    return null;
  }
}
for (const [name, known] of [...teamNames].slice(0, MAX_TEAM_SEARCHES)) {
  if (known || stopped) continue;
  const resolved = await resolveSlug(name);
  if (resolved) teamNames.set(name, resolved);
  if (resolved) teamSlugs.add(resolved);
  if ([...teamSlugs].length >= MAX_TEAM_SCHEDULES) break;
}
for (const [name, known] of [...competitionNames].slice(0, MAX_COMPETITION_SEARCHES)) {
  if (known || stopped) continue;
  const resolved = await resolveSlug(name);
  if (resolved) competitionNames.set(name, resolved);
  if (resolved) competitionSlugs.add(resolved);
  if ([...competitionSlugs].length >= MAX_COMPETITIONS) break;
}
for (const match of matches) {
  match.sportscore_home_team_slug ||= teamNames.get(match.home) || null;
  match.sportscore_away_team_slug ||= teamNames.get(match.away) || null;
  match.sportscore_competition_slug ||= competitionNames.get(match.competition) || null;
}
for (const team of [...teamSlugs].slice(0, MAX_TEAM_SCHEDULES)) {
  if (fresh(cache.team_schedules[team])) continue;
  try {
    const data = await getJson("/api/widget/team/?sport=football&slug=" + encodeURIComponent(team) + "&limit=30&src=expert-coupon-noca");
    cache.team_schedules[team] = { retrieved_at: now.toISOString(), data };
    requests++;
  } catch (error) {
    errors++;
    console.warn("SportScore team schedule skipped:", team, String(error).slice(0, 140));
    if ([403, 429].includes(error.status)) { stopped = true; break; }
  }
}
if (!stopped) {
  for (const competition of [...competitionSlugs].slice(0, MAX_COMPETITIONS)) {
    if (fresh(cache.competitions[competition])) continue;
    const record = cache.competitions[competition] || {};
    try {
      const [standings, scorers, assists] = await Promise.all([
        getJson("/api/widget/standings/?sport=football&slug=" + encodeURIComponent(competition) + "&src=expert-coupon-noca"),
        getJson("/api/widget/topscorers/?sport=football&slug=" + encodeURIComponent(competition) + "&limit=50&stat=goals&src=expert-coupon-noca"),
        getJson("/api/widget/topscorers/?sport=football&slug=" + encodeURIComponent(competition) + "&limit=50&stat=assists&src=expert-coupon-noca")
      ]);
      cache.competitions[competition] = { retrieved_at: now.toISOString(), standings, top_scorers: scorers, top_assists: assists };
      requests += 3;
    } catch (error) {
      errors++;
      console.warn("SportScore competition context skipped:", competition, String(error).slice(0, 140));
      if ([403, 429].includes(error.status)) { stopped = true; break; }
      cache.competitions[competition] = record;
    }
  }
}
if (!stopped) {
  let h2hCount = 0;
  for (const match of matches.filter(row => row.status === "upcoming" && Date.parse(row.date || "") > now.getTime())) {
    const homeSlug = slug(match.sportscore_home_team_slug), awaySlug = slug(match.sportscore_away_team_slug);
    if (!homeSlug || !awaySlug || h2hCount >= MAX_H2H) continue;
    const key = [homeSlug, awaySlug].sort().join("|");
    if (fresh(cache.head_to_head[key])) continue;
    try {
      const data = await getJson("/api/v1/h2h/?sport=football&team1=" + encodeURIComponent(homeSlug) +
        "&team2=" + encodeURIComponent(awaySlug) + "&limit=20&src=expert-coupon-noca");
      cache.head_to_head[key] = { retrieved_at: now.toISOString(), data };
      requests++;
      h2hCount++;
    } catch (error) {
      errors++;
      console.warn("SportScore head-to-head skipped:", key, String(error).slice(0, 120));
      if ([403,429].includes(error.status)) { stopped = true; break; }
    }
  }
}
for (const match of matches) {
  const homeSlug = slug(match.sportscore_home_team_slug || match.sportscore_match_data?.home_team?.slug);
  const awaySlug = slug(match.sportscore_away_team_slug || match.sportscore_match_data?.away_team?.slug);
  const competitionSlug = slug(match.sportscore_competition_slug || match.sportscore_match_data?.competition?.slug || match.sportscore_match_data?.league?.slug);
  const homeSchedule = homeSlug ? cache.team_schedules[homeSlug]?.data || null : null;
  const awaySchedule = awaySlug ? cache.team_schedules[awaySlug]?.data || null : null;
  const competitionData = competitionSlug ? cache.competitions[competitionSlug] || null : null;
  const h2hKey = homeSlug && awaySlug ? [homeSlug, awaySlug].sort().join("|") : null;
  const headToHead = h2hKey ? cache.head_to_head[h2hKey]?.data || null : null;
  if (homeSchedule || awaySchedule || headToHead || (competitionData && Object.keys(competitionData).some(key => key !== "retrieved_at"))) {
    match.sportscore_context = {
      provider: "SportScore",
      retrieved_at: now.toISOString(),
      home_team_schedule: homeSchedule,
      away_team_schedule: awaySchedule,
      head_to_head: headToHead,
      competition: competitionData
    };
  } else {
    delete match.sportscore_context;
  }
}
for (const key of Object.keys(cache.team_schedules)) if (!teamSlugs.has(key)) delete cache.team_schedules[key];
for (const key of Object.keys(cache.competitions)) if (!competitionSlugs.has(key)) delete cache.competitions[key];
const activeH2H = new Set(matches.filter(row => row.status === "upcoming").map(row => {
  const a = slug(row.sportscore_home_team_slug), b = slug(row.sportscore_away_team_slug);
  return a && b ? [a,b].sort().join("|") : null;
}).filter(Boolean));
for (const key of Object.keys(cache.head_to_head)) if (!activeH2H.has(key)) delete cache.head_to_head[key];
cache.generated_at = now.toISOString();
cache.status = stopped ? "paused_after_provider_refusal" : "completed";
cache.last_run = { requests, errors, team_slugs_seen: teamSlugs.size, competitions_seen: competitionSlugs.size };
await write(CACHE_PATH, cache);
await write(FIXTURE_PATH, fixtureCache);
console.log("SportScore context:", JSON.stringify(cache.last_run), "— team schedules, standings, scorers and assists retained where slugs are supplied.");
