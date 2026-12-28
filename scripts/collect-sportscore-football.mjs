import fs from "node:fs/promises";

const API = "https://sportscore.com";
const CACHE = "data/sportscore-football-cache.json";
const STATUS = "data/sportscore-football-status.json";
const now = new Date();
const WINDOW_DAYS = 7;
const DETAIL_REFRESH_MS = 12 * 60 * 60 * 1000;
const MAX_DETAIL_FIXTURES_PER_RUN = 30;
const first = (...values) => values.find(v => v !== undefined && v !== null && v !== "");
const label = value => {
  if (typeof value === "string" || typeof value === "number") return String(value).trim();
  if (value && typeof value === "object") return String(first(value.name,value.display_name,value.title,value.short_name,value.team_name,value.displayName,"")).trim();
  return "";
};
const imageUrl = value => { try { const raw = typeof value === "object" && value ? first(value.href,value.url,value.src,value.image,value.logo) : value; const url = new URL(String(raw || "")); const host = url.hostname.toLowerCase(); return url.protocol === "https:" && (host === "sportscore.com" || host.endsWith(".sportscore.com") || host === "espncdn.com" || host.endsWith(".espncdn.com")) ? url.href : null; } catch { return null; } };
const teamLogo = team => {
  if (!team || typeof team !== "object") return null;
  for (const key of ["logo","logo_url","badge","badge_url","crest","crest_url","image","image_url","team_logo","team_badge","avatar"]) {
    const found = imageUrl(team[key]);
    if (found) return found;
  }
  for (const key of ["logos","images","media","branding"]) {
    const list = team[key];
    if (Array.isArray(list)) {
      for (const item of list) { const found = imageUrl(item); if (found) return found; }
    } else if (list && typeof list === "object") {
      for (const value of Object.values(list)) { const found = imageUrl(value); if (found) return found; }
    }
  }
  return null;
};
const readJson = async (path,fallback) => { try { return JSON.parse(await fs.readFile(path,"utf8")); } catch { return fallback; } };
const writeJson = async (path,value) => { await fs.mkdir("data",{recursive:true}); await fs.writeFile(path,JSON.stringify(value,null,2)+"\n"); };
const rowsFrom = p => {
  if (Array.isArray(p)) return p;
  for (const v of [p?.matches,p?.fixtures,p?.events,p?.results,p?.data?.matches,p?.data?.fixtures,p?.data?.events,p?.data?.results,p?.data,p?.items]) if (Array.isArray(v)) return v;
  return [];
};
const dateOf = m => {
  for (const v of [m.start_time,m.kickoff,m.kickoff_at,m.scheduled_at,m.start_at,m.start,m.datetime,m.date_time,m.utcDate,m.date_utc,m.match_date,m.match_time,m.time,m.date]) {
    if (!v) continue;
    const d = new Date(typeof v === "number" ? (v < 100000000000 ? v * 1000 : v) : v);
    if (Number.isFinite(d.getTime())) return d.toISOString();
  }
  return null;
};
const teamName = (m,side) => {
  const teams=m.teams||m.participants||m.competitors||{};
  return label(first(
    m[side],m[side+"_team"],m[side+"Team"],m["team_"+side],m[side+"_participant"],
    m[side+"_competitor"],m[side+"_name"],m[side]?.name,
    teams[side],teams[side+"_team"],teams[side+"Team"],
    Array.isArray(teams)?teams[side==="home"?0:1]:undefined
  ));
};
const compact = (raw) => {
  const m=raw?.match||raw?.fixture||raw?.event||raw;
  const home=teamName(m,"home"), away=teamName(m,"away");
  const rawId=first(m.id,m.match_id,m.fixture_id,m.event_id,m.slug,m.url,raw?.id,raw?.match_id,raw?.fixture_id,raw?.url);
  const id=rawId?String(rawId).split("?")[0].split("/").filter(Boolean).pop():null; 
  const date=dateOf(m)||dateOf(raw);
  if(!home||!away||home===away||!id||!date) return null;
  const teams=m.teams||m.participants||m.competitors||{};
  const homeObject=first(m.home_team,m.homeTeam,m.team_home,teams.home,teams.home_team,Array.isArray(teams)?teams[0]:null)||{};
  const awayObject=first(m.away_team,m.awayTeam,m.team_away,teams.away,teams.away_team,Array.isArray(teams)?teams[1]:null)||{};
  const competitionObject=first(m.competition,m.league,m.tournament,raw?.competition,raw?.league)||{};
  const homeSlug=first(m.home_team_slug,m.home_slug,homeObject?.slug,homeObject?.team_slug);
  const awaySlug=first(m.away_team_slug,m.away_slug,awayObject?.slug,awayObject?.team_slug);
  const competitionSlug=first(m.competition_slug,m.league_slug,competitionObject?.slug,competitionObject?.competition_slug);
  const competition=label(first(m.competition,m.league,m.tournament,m.event_name,m.competition_name,m.league_name,m.competition?.name,m.league?.name,raw?.competition,raw?.league,raw?.competition?.name,raw?.league?.name)) || "Football";
  const country=label(first(m.country,m.country_name,m.competition_country,m.league_country,m.competition?.country,m.league?.country,raw?.country,raw?.competition?.country));
  const rawStatus=String(first(m.status,m.match_status,m.state,m.status_text,m.status_detail,raw?.status,raw?.match_status,"upcoming")).toLowerCase();
  const live=m.is_live===true||m.live===true||m.in_play===true||/(live|in.play|1st.half|2nd.half|half.time|halftime|extra.time|penalt)/.test(rawStatus);
  const finished=/(finished|full.time|final|completed|ended|^ft$)/.test(rawStatus);
  const kickoff=Date.parse(date);
  const status=live?"live":finished?"finished":kickoff>=now.getTime()?"upcoming":"unknown";
  if(status!=="upcoming") return null;
  const score=first(m.score,m.scores,m.result,raw?.score,raw?.scores,raw?.result);
  return {
    id:"sportscore-football:"+String(id),sport:"football",home,away,date,competition,
    ...(country?{country}:{}),status,live,
    ...(teamLogo(homeObject)||imageUrl(m.home_logo)?{home_badge_url:teamLogo(homeObject)||imageUrl(m.home_logo)}:{}),
    ...(teamLogo(awayObject)||imageUrl(m.away_logo)?{away_badge_url:teamLogo(awayObject)||imageUrl(m.away_logo)}:{}),
    ...(first(m.home_score,m.score_home,m.homeScore,score?.home,score?.home_score)!==undefined?{home_score:first(m.home_score,m.score_home,m.homeScore,score?.home,score?.home_score)}:{}),
    ...(first(m.away_score,m.score_away,m.awayScore,score?.away,score?.away_score)!==undefined?{away_score:first(m.away_score,m.score_away,m.awayScore,score?.away,score?.away_score)}:{}),
    venue:label(first(m.venue,m.stadium,m.venue?.name))||null,
    sportscore_match_id:String(id),
    ...(homeSlug?{sportscore_home_team_slug:String(homeSlug)}:{}),
    ...(awaySlug?{sportscore_away_team_slug:String(awaySlug)}:{}),
    ...(competitionSlug?{sportscore_competition_slug:String(competitionSlug)}:{}),
    source:"SportScore",sources:["SportScore"],
    sportscore_match_url:m.url?(String(m.url).startsWith("http")?String(m.url):"https://sportscore.com"+(String(m.url).startsWith("/")?"":"/")+String(m.url)):"https://sportscore.com/",
    source_url:m.url?(String(m.url).startsWith("http")?String(m.url):"https://sportscore.com"+(String(m.url).startsWith("/")?"":"/")+String(m.url)):"https://sportscore.com/",
    source_urls:[m.url?(String(m.url).startsWith("http")?String(m.url):"https://sportscore.com"+(String(m.url).startsWith("/")?"":"/")+String(m.url)):"https://sportscore.com/"],
    source_records:[{source:"SportScore",source_url:m.url?(String(m.url).startsWith("http")?String(m.url):"https://sportscore.com"+(String(m.url).startsWith("/")?"":"/")+String(m.url)):"https://sportscore.com/",external_id:String(id),verified_at:now.toISOString(),role:"free_public_football_fixture_source",attribution:"Powered by SportScore"}],
    verified_at:now.toISOString()
  };
};
async function fetchJson(url) {
  const response=await fetch(url,{headers:{accept:"application/json","user-agent":"ExpertCoupon/1.0 (SportScore API; Powered by SportScore)"},signal:AbortSignal.timeout(15000)});
  if(response.status===403||response.status===429) throw Object.assign(new Error("HTTP "+response.status),{blocked:true,status:response.status});
  if(!response.ok) throw new Error("HTTP "+response.status);
  return response.json();
}
await fs.mkdir("data",{recursive:true});
let status=await readJson(STATUS,{provider:"SportScore Football",state:"not_checked",requests_made:0,blocked_until_manual_review:false});
const oldCache=await readJson(CACHE,{matches:[]});
if(status.blocked_until_manual_review){
  console.log("SportScore football paused after a previous access/quota refusal; no request made.");
  process.exit(0);
}
const start=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()));
const end=new Date(start.getTime()+WINDOW_DAYS*86400000);
const oldRows=Array.isArray(oldCache.matches)?oldCache.matches:[];
const collected=[];
let requests=0,received=0;
try {
  // SportScore's documented v1 fixtures endpoint is date-based. Fetch each day
  // of the coming week; the old widget/matches endpoint only returned live/recent
  // games and was not a future fixture calendar.
  for(let day=0;day<=WINDOW_DAYS;day++){
    const date=new Date(start.getTime()+day*86400000).toISOString().slice(0,10);
    const url=API+"/api/v1/fixtures/?sport=football&date="+date+"&limit=500&src=expert-coupon-noca";
    const payload=await fetchJson(url); requests++;
    const rows=rowsFrom(payload); received+=rows.length;
  if (day===0) status.response_sample={
      top_level_keys:Object.keys(payload||{}).slice(0,30),
      row_keys:Object.keys(rows[0]||{}).slice(0,40),
      sample:{time:rows[0]?.time,status:rows[0]?.status,status_text:rows[0]?.status_text,home:rows[0]?.home,away:rows[0]?.away,url:rows[0]?.url,home_slug:rows[0]?.home_slug,away_slug:rows[0]?.away_slug,competition:rows[0]?.competition,competition_slug:rows[0]?.competition_slug}
    };
    for(const row of rows){
      const match=compact(row);
      if(!match) continue;
      const kickoff=Date.parse(match.date);
      if(kickoff<start.getTime()||kickoff>end.getTime()+86400000) continue;
      collected.push(match);
    }
  }
  // Retain fresh cached fixtures if one date was absent from a provider response.
  const merged=new Map();
  for(const m of [...oldRows,...collected]){
    const key=m.sportscore_match_id||m.id;
    if(key) merged.set(String(key),m);
  }
  const matches=[...merged.values()].filter(m=>{
    const t=Date.parse(m.date||"");
    return m.sport==="football"&&m.status==="upcoming"&&Number.isFinite(t)&&t>now.getTime()&&t<=end.getTime()+86400000;
  }).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)).slice(0,3000);
  // Fetch a small, quota-conscious sample of full match dossiers. The public
  // SportScore detail endpoint can expose team statistics/lineups/timeline.
  const detailCache = await readJson("data/sportscore-football-details-cache.json", { details: {} });
  const details = detailCache.details && typeof detailCache.details === "object" ? detailCache.details : {};
  for (const match of matches) {
    const saved = details[String(match.sportscore_match_id || "")];
    if (saved) match.sportscore_match_data = saved;
  }
  // Keep only detail records for the active rolling calendar; this prevents
  // the provider cache from growing forever while preserving current dossiers.
  const activeIds = new Set(matches.map(row => String(row.sportscore_match_id || "")).filter(Boolean));
  for (const id of Object.keys(details)) if (!activeIds.has(id)) delete details[id];
  let detailRequests = 0;
  const detailCandidates = matches
    .filter(row => row.status === "upcoming" && Date.parse(row.date) > now.getTime() && row.sportscore_match_id)
    .sort((a,b) => Date.parse(a.date) - Date.parse(b.date))
    .filter(row => {
      const saved = details[String(row.sportscore_match_id)];
      const refreshed = Date.parse(saved?._expert_coupon_retrieved_at || "");
      return !saved || !Number.isFinite(refreshed) || now.getTime() - refreshed >= DETAIL_REFRESH_MS;
    })
    .slice(0, MAX_DETAIL_FIXTURES_PER_RUN);
  console.log("SportScore football detail candidates:", detailCandidates.length, "from", matches.length, "cached fixtures.");
  for (const match of detailCandidates) {
    const id = String(match.sportscore_match_id);
    try {
      const lookup = /^\d+$/.test(id) ? "id" : "slug";
      const payload = await fetchJson(API + "/api/widget/match/?sport=football&" + lookup + "=" + encodeURIComponent(id) + "&src=expert-coupon-noca");
      const detail = payload?.match || payload?.data?.match || payload?.data || payload;
      if (!detail || typeof detail !== "object" || Array.isArray(detail)) continue;
      const allowed = /^(id|match_id|home|away|home_team|away_team|home_stats|away_stats|home_statistics|away_statistics|team_statistics|team_stats|statistics|stats|match_statistics|match_stats|player_statistics|player_stats|players|events|incidents|timeline|lineups|home_xi|away_xi|home_formation|away_formation|home_ht_score|away_ht_score|referee|round|score|scores|status|competition|league|venue|duration|periods|halves|first_half|second_half|start_time|date|kickoff|predictions|prediction|forecasts|forecast|prediction_markets|probabilities|home_team_slug|away_team_slug|competition_slug|league_slug|slug)$/i;
      details[id] = Object.fromEntries(Object.entries(detail).filter(([key,value]) =>
        allowed.test(key) && value !== undefined && value !== null &&
        (typeof value !== "object" || JSON.stringify(value).length <= 50000)));
      details[id]._expert_coupon_retrieved_at = now.toISOString();
      match.sportscore_match_data = details[id];
      match.sportscore_detail_fetched_at = now.toISOString();
      detailRequests++;
    } catch (error) {
      console.warn("SportScore football match detail skipped:", id, String(error).slice(0, 140));
      status.detail_errors = [...(status.detail_errors || []), { id, error: String(error).slice(0, 180) }];
      if (error.status === 403 || error.status === 429) {
        status.blocked_until_manual_review = true;
        status.state = "blocked_until_manual_review";
        break;
      }
      break;
    }
  }
  detailCache.generated_at = now.toISOString();
  detailCache.details = details;
  await writeJson("data/sportscore-football-details-cache.json", detailCache);
  status.details_cached = Object.keys(details).length;
  status.detail_requests_made = detailRequests;
  const cache={generated_at:now.toISOString(),provider:"SportScore",endpoint:"/api/v1/fixtures/ by UTC date",requests_made:requests + detailRequests,raw_records_received:received,count:matches.length,matches};
  await writeJson(CACHE,cache);
  // Publish a compact catalogue from real upcoming SportScore fixtures only.
  const catalogueMap=new Map();
  for(const match of matches){
    const country=String(match.country||"").trim(),competition=String(match.competition||"").trim();
    if(!country||!competition) continue;
    const key=country.toLocaleLowerCase("en")+"|"+competition.toLocaleLowerCase("en");
    const item=catalogueMap.get(key)||{country,competition,fixture_count:0,first_kickoff:match.date,last_kickoff:match.date,source:"SportScore",verified:true};
    item.fixture_count++;
    if(Date.parse(match.date)<Date.parse(item.first_kickoff)) item.first_kickoff=match.date;
    if(Date.parse(match.date)>Date.parse(item.last_kickoff)) item.last_kickoff=match.date;
    catalogueMap.set(key,item);
  }
  const competitions=[...catalogueMap.values()].sort((a,b)=>a.country.localeCompare(b.country)||a.competition.localeCompare(b.competition));
  const requestedCountries=["Algeria","Scotland","Morocco","Germany","Netherlands"];
  const countries=requestedCountries.map(country=>{
    const rows=competitions.filter(item=>item.country.toLowerCase()===country.toLowerCase());
    return {country:country==="Netherlands"?"Netherlands (Hollande)":country,fixture_count:rows.reduce((n,item)=>n+item.fixture_count,0),competition_count:rows.length,status:rows.length?"confirmed_upcoming_fixtures":"no_confirmed_upcoming_fixtures",competitions:rows};
  });
  await writeJson("data/sportscore-football-competitions.json",{generated_at:now.toISOString(),provider:"SportScore",window_days:WINDOW_DAYS,verified_only:true,country_count:new Set(competitions.map(item=>item.country)).size,competition_count:competitions.length,fixture_count:matches.length,countries,competitions});

  status={...status,provider:"SportScore Football",
    state:status.blocked_until_manual_review?"blocked_until_manual_review":matches.length?"completed":"no_matches_normalized",
    blocked_until_manual_review:Boolean(status.blocked_until_manual_review),
    requests_made:requests,rows_received:received,fixtures_saved:matches.length,
    fixtures_in_window:matches.filter(m=>Date.parse(m.date)>=now.getTime()&&Date.parse(m.date)<=end.getTime()).length,
    checked_at:now.toISOString(),error:status.blocked_until_manual_review?(status.detail_errors||[]).at(-1)?.error||"SportScore detail endpoint refused access":null};
  await writeJson(STATUS,status);
  console.log("SportScore football: "+received+" raw fixtures across "+requests+" daily calls; "+matches.length+" cached; "+status.fixtures_in_window+" upcoming within seven days.");
} catch(error) {
  status={...status,provider:"SportScore Football",state:error.blocked?"blocked_until_manual_review":"error_cached_fallback",blocked_until_manual_review:Boolean(error.blocked),http_status:error.status||null,error:String(error).slice(0,240),checked_at:now.toISOString()};
  await writeJson(STATUS,status);
  console.log("SportScore football failed; previous cache retained: "+String(error).slice(0,180));
}
