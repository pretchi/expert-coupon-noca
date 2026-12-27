import fs from "node:fs/promises";

const API = "https://sportscore.com";
const CACHE_PATH = "data/sportscore-context-cache.json";
const FIXTURE_PATH = "data/sportscore-football-cache.json";
const MAX_TEAM_SCHEDULES = 16;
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
cache.team_schedules ||= {};
cache.competitions ||= {};
const teamSlugs = new Set();
const competitionSlugs = new Set();
for (const match of matches) {
  if (match.status !== "upcoming" || Date.parse(match.date || "") <= now.getTime()) continue;
  for (const value of [match.sportscore_home_team_slug, match.sportscore_away_team_slug,
    match.sportscore_match_data?.home_team?.slug, match.sportscore_match_data?.away_team?.slug]) {
    const valid = slug(value);
    if (valid) teamSlugs.add(valid);
  }
  const competition = slug(first(match.sportscore_competition_slug,
    match.sportscore_match_data?.competition?.slug, match.sportscore_match_data?.league?.slug));
  if (competition) competitionSlugs.add(competition);
}
let requests = 0, errors = 0, stopped = false;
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
for (const match of matches) {
  const homeSlug = slug(match.sportscore_home_team_slug || match.sportscore_match_data?.home_team?.slug);
  const awaySlug = slug(match.sportscore_away_team_slug || match.sportscore_match_data?.away_team?.slug);
  const competitionSlug = slug(match.sportscore_competition_slug || match.sportscore_match_data?.competition?.slug || match.sportscore_match_data?.league?.slug);
  const homeSchedule = homeSlug ? cache.team_schedules[homeSlug]?.data || null : null;
  const awaySchedule = awaySlug ? cache.team_schedules[awaySlug]?.data || null : null;
  const competitionData = competitionSlug ? cache.competitions[competitionSlug] || null : null;
  if (homeSchedule || awaySchedule || (competitionData && Object.keys(competitionData).some(key => key !== "retrieved_at"))) {
    match.sportscore_context = {
      provider: "SportScore",
      retrieved_at: now.toISOString(),
      home_team_schedule: homeSchedule,
      away_team_schedule: awaySchedule,
      competition: competitionData
    };
  } else {
    delete match.sportscore_context;
  }
}
for (const key of Object.keys(cache.team_schedules)) if (!teamSlugs.has(key)) delete cache.team_schedules[key];
for (const key of Object.keys(cache.competitions)) if (!competitionSlugs.has(key)) delete cache.competitions[key];
cache.generated_at = now.toISOString();
cache.status = stopped ? "paused_after_provider_refusal" : "completed";
cache.last_run = { requests, errors, team_slugs_seen: teamSlugs.size, competitions_seen: competitionSlugs.size };
await write(CACHE_PATH, cache);
await write(FIXTURE_PATH, fixtureCache);
console.log("SportScore context:", JSON.stringify(cache.last_run), "— team schedules, standings, scorers and assists retained where slugs are supplied.");
