import fs from "node:fs/promises";

const API = "https://sportscore.com/api/widget/matches/?sport=football&limit=50";
const CACHE = "data/sportscore-football-cache.json";
const STATUS = "data/sportscore-football-status.json";
const now = new Date();
const timeout = AbortSignal.timeout(15000);

const first = (...values) => values.find(v => v !== undefined && v !== null && v !== "");
const label = value => {
  if (typeof value === "string" || typeof value === "number") return String(value).trim();
  if (value && typeof value === "object") return String(first(value.name, value.display_name, value.title, value.short_name, "")).trim();
  return "";
};
const rowsFrom = p => Array.isArray(p) ? p : [p?.matches, p?.data?.matches, p?.data, p?.results].find(Array.isArray) || [];
const dateOf = m => {
  for (const v of [m.start_time,m.kickoff,m.datetime,m.date_time,m.date]) {
    if (!v) continue;
    const d = new Date(v);
    if (Number.isFinite(d.getTime())) return d.toISOString();
  }
  return null;
};
const textOf = v => String(v ?? "").toLowerCase();
const isLive = m => {
  if (m.is_live === true || m.live === true || m.in_play === true) return true;
  const s = textOf(first(m.status,m.match_status,m.state,m.status_text,m.status_detail));
  return /^(ht|1h|2h|q[1-4])$/.test(s.trim()) || /(live|in.play|1st.half|2nd.half|half.time|halftime|extra.time|penalt|period [1-9]|quarter [1-4])/.test(s);
};
const isGerman = m => {
  const c = [m.country,m.country_name,m.competition_country,m.league_country,m.tournament_country,m.competition?.country,m.league?.country,m.tournament?.country]
    .map(label).join(" ").toLowerCase();
  const comp = [m.competition,m.league,m.tournament,m.event_name].map(label).join(" ").toLowerCase();
  return /germany|deutschland|\bgerman\b/.test(c) ||
    /bundesliga|2\. bundesliga|3\. liga|regionalliga|oberliga|dfb.pokal|landespokal|frauen.bundesliga|women.?s bundesliga|junioren.bundesliga/.test(comp);
};
const compact = m => {
  const home = label(first(m.home_team,m.home,m.team_home,m.competitors?.[0],m.homeTeam));
  const away = label(first(m.away_team,m.away,m.team_away,m.competitors?.[1],m.awayTeam));
  const id = first(m.id,m.match_id,m.slug);
  const date = dateOf(m);
  if (!home || !away || !id) return null;
  const competition = label(first(m.competition,m.league,m.tournament,m.event_name)) || "Football";
  const country = label(first(m.country,m.country_name,m.competition_country,m.league_country,m.competition?.country,m.league?.country));
  const status = label(first(m.status,m.match_status,m.state,m.status_text,m.status_detail)) || (isLive(m) ? "live" : "unknown");
  const score = first(m.score,m.scores);
  const scoreText = typeof score === "string" ? score.match(/(\\d+)\\s*[-:]\\s*(\\d+)/) : null;
  return {
    id: "sportscore-football:" + String(id), sport:"football", home, away, competition,
    country: country || (isGerman(m) ? "Germany" : null), date, status,
    live: isLive(m),
    home_score: first(m.home_score,m.score_home,m.homeScore,score?.home,score?.home_score,scoreText?.[1]) ?? null,
    away_score: first(m.away_score,m.score_away,m.awayScore,score?.away,score?.away_score,scoreText?.[2]) ?? null,
    venue: label(first(m.venue,m.stadium)) || null,
    sportscore_match_id: String(id),
    source:"SportScore", source_url:"https://sportscore.com/",
    verified_at:now.toISOString()
  };
};

await fs.mkdir("data",{recursive:true});
let old = {generated_at:null,live_matches:[],german_matches:[]};
try { old = JSON.parse(await fs.readFile(CACHE,"utf8")); } catch {}
let status = {provider:"SportScore Football",state:"not_checked",requests_made:0};
try { status = {...status,...JSON.parse(await fs.readFile(STATUS,"utf8"))}; } catch {}
if (status.blocked_until_manual_review) {
  console.log("SportScore football paused after a previous 403/429; manual review required before another request.");
  process.exit(0);
}
try {
  const response = await fetch(API,{headers:{accept:"application/json","user-agent":"ExpertCoupon/1.0 (SportScore widget; attribution: SportScore)"},signal:timeout});
  if (response.status === 403 || response.status === 429) {
    status = {...status,state:"blocked_until_manual_review",blocked_until_manual_review:true,http_status:response.status,checked_at:now.toISOString()};
    await fs.writeFile(STATUS,JSON.stringify(status,null,2)+"\n");
    console.log("SportScore paused after HTTP "+response.status+"; no automatic retry policy change.");
    process.exit(0);
  }
  if (!response.ok) throw new Error("HTTP "+response.status);
  const payload = await response.json();
  const raw = rowsFrom(payload);
  const normalized = raw.map(compact).filter(Boolean);
  const live = normalized.filter(m=>m.live);
  const german = normalized.filter(m=>isGerman(raw.find(r=>String(first(r.id,r.match_id,r.slug))===m.sportscore_match_id.replace("sportscore-football:","")) || {}));
  const unique = rows => [...new Map(rows.map(m=>[m.sportscore_match_id,m])).values()];
  const cache = {generated_at:now.toISOString(),provider:"SportScore",endpoint:"public /api/widget/matches/ football",raw_records_received:raw.length,live_matches:unique(live),german_matches:unique(german)};
  await fs.writeFile(CACHE,JSON.stringify(cache,null,2)+"\n");
  status = {...status,provider:"SportScore Football",state:"completed",blocked_until_manual_review:false,http_status:response.status,rows_received:raw.length,live_matches_saved:cache.live_matches.length,german_matches_saved:cache.german_matches.length,checked_at:now.toISOString(),error:null};
  await fs.writeFile(STATUS,JSON.stringify(status,null,2)+"\n");
  console.log("SportScore football: "+raw.length+" records; "+cache.live_matches.length+" live; "+cache.german_matches.length+" German.");
} catch (error) {
  status = {...status,provider:"SportScore Football",state:"error_cached_fallback",checked_at:now.toISOString(),error:String(error).slice(0,240)};
  await fs.writeFile(STATUS,JSON.stringify(status,null,2)+"\n");
  console.log("SportScore unavailable; previous cache retained: "+String(error).slice(0,180));
}
