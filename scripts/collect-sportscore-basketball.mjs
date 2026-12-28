import fs from "node:fs/promises";

const API = "https://sportscore.com";
const CACHE = "data/sportscore-basketball-cache.json";
const DETAILS = "data/sportscore-basketball-details-cache.json";
const STATUS = "data/sportscore-basketball-status.json";
const now = new Date();
const WINDOW_DAYS = 14;
const DETAIL_REFRESH_MS = 12 * 60 * 60 * 1000;
const MAX_DETAILS = 30;
const first = (...values) => values.find(value => value !== undefined && value !== null && value !== "");
const label = value => {
  if (typeof value === "string" || typeof value === "number") return String(value).trim();
  if (value && typeof value === "object") return String(first(value.name,value.display_name,value.title,value.short_name,value.team_name,value.displayName,"")).trim();
  return "";
};
const read = async (path,fallback) => { try { return JSON.parse(await fs.readFile(path,"utf8")); } catch { return fallback; } };
const write = async (path,value) => { await fs.mkdir("data",{recursive:true}); await fs.writeFile(path,JSON.stringify(value)+"\n"); };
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
const teamObject = (m,side) => {
  const teams=m.teams||m.participants||m.competitors||{};
  return first(m[side+"_team"],m[side+"Team"],m["team_"+side],teams[side],teams[side+"_team"],Array.isArray(teams)?teams[side==="home"?0:1]:null)||{};
};
const imageUrl = value => { try { const url = new URL(String(value || "")); const host = url.hostname.toLowerCase(); return url.protocol === "https:" && (host === "sportscore.com" || host.endsWith(".sportscore.com") || host === "espncdn.com" || host.endsWith(".espncdn.com")) ? url.href : null; } catch { return null; } };
const flagForCountry = value => ({ "United States":"🇺🇸","USA":"🇺🇸","Argentina":"🇦🇷","Spain":"🇪🇸","France":"🇫🇷","Germany":"🇩🇪","Italy":"🇮🇹","Greece":"🇬🇷","Turkey":"🇹🇷","Serbia":"🇷🇸","Lithuania":"🇱🇹","Israel":"🇮🇱","Australia":"🇦🇺","Canada":"🇨🇦","Brazil":"🇧🇷","China":"🇨🇳","Japan":"🇯🇵","South Korea":"🇰🇷","Netherlands":"🇳🇱","Belgium":"🇧🇪" }[String(value || "").trim()] || null);
const teamName = (m,side) => {
  const team=teamObject(m,side);
  return label(first(m[side],m[side+"_name"],m[side+"_team_name"],team.name,team.display_name,team.full_name,team.short_name));
};
const compact = raw => {
  const m=raw?.match||raw?.fixture||raw?.event||raw;
  const home=teamName(m,"home"),away=teamName(m,"away");
  const rawId=first(m.id,m.match_id,m.fixture_id,m.event_id,m.slug,m.url,raw?.id,raw?.match_id,raw?.fixture_id,raw?.url);
  const id=rawId?String(rawId).split("?")[0].split("/").filter(Boolean).pop():null;
  const date=dateOf(m)||dateOf(raw);
  if(!home||!away||home===away||!id||!date)return null;
  const competitionObject=first(m.competition,m.league,m.tournament,raw?.competition,raw?.league)||{};
  const competition=label(first(m.competition,m.league,m.tournament,m.event_name,m.competition_name,m.league_name,m.competition?.name,m.league?.name,raw?.competition,raw?.league,raw?.competition?.name,raw?.league?.name))||"Basketball";
  const rawStatus=String(first(m.status,m.match_status,m.state,m.status_text,m.status_detail,raw?.status,raw?.match_status,"upcoming")).toLowerCase();
  const live=m.is_live===true||m.live===true||m.in_play===true||/(live|in.play|quarter|period|halftime|half.time)/.test(rawStatus);
  const finished=/(finished|full.time|final|completed|ended|^ft$)/.test(rawStatus);
  const kickoff=Date.parse(date);
  const status=live?"live":finished?"finished":kickoff>=now.getTime()?"upcoming":"unknown";
  if(!["live","upcoming","finished"].includes(status))return null;
  const score=first(m.score,m.scores,m.result,raw?.score,raw?.scores,raw?.result);
  const homeTeam=teamObject(m,"home"),awayTeam=teamObject(m,"away");
  return {
    id:"sportscore-basketball:"+String(id),sport:"basketball",home,away,date,competition,status,
    ...(first(m.country,m.country_name,m.competition_country,m.league_country,competitionObject.country)?{country:label(first(m.country,m.country_name,m.competition_country,m.league_country,competitionObject.country))}:{}),
    ...(imageUrl(first(m.home_logo,homeTeam.logo,homeTeam.badge,homeTeam.image))?{home_badge_url:imageUrl(first(m.home_logo,homeTeam.logo,homeTeam.badge,homeTeam.image))}:{}),
    ...(imageUrl(first(m.away_logo,awayTeam.logo,awayTeam.badge,awayTeam.image))?{away_badge_url:imageUrl(first(m.away_logo,awayTeam.logo,awayTeam.badge,awayTeam.image))}:{}),
    ...(first(m.home_team_slug,m.home_slug,homeTeam.slug)?{sportscore_home_team_slug:String(first(m.home_team_slug,m.home_slug,homeTeam.slug))}:{}),
    ...(first(m.away_team_slug,m.away_slug,awayTeam.slug)?{sportscore_away_team_slug:String(first(m.away_team_slug,m.away_slug,awayTeam.slug))}:{}),
    ...(first(m.competition_slug,m.league_slug,competitionObject.slug)?{sportscore_competition_slug:String(first(m.competition_slug,m.league_slug,competitionObject.slug))}:{}),
    ...(first(m.home_score,m.score_home,m.homeScore,score?.home,score?.home_score)!==undefined?{home_score:first(m.home_score,m.score_home,m.homeScore,score?.home,score?.home_score)}:{}),
    ...(first(m.away_score,m.score_away,m.awayScore,score?.away,score?.away_score)!==undefined?{away_score:first(m.away_score,m.score_away,m.awayScore,score?.away,score?.away_score)}:{}),
    venue:label(first(m.venue,m.stadium,m.venue?.name))||null,
    sportscore_match_id:String(id),source:"SportScore",sources:["SportScore"],
    sportscore_match_url:m.url?(String(m.url).startsWith("http")?String(m.url):"https://sportscore.com"+(String(m.url).startsWith("/")?"":"/")+String(m.url)):"https://sportscore.com/",
    source_url:m.url?(String(m.url).startsWith("http")?String(m.url):"https://sportscore.com"+(String(m.url).startsWith("/")?"":"/")+String(m.url)):"https://sportscore.com/",
    source_urls:[m.url?(String(m.url).startsWith("http")?String(m.url):"https://sportscore.com"+(String(m.url).startsWith("/")?"":"/")+String(m.url)):"https://sportscore.com/"],
    source_records:[{source:"SportScore",source_url:m.url?(String(m.url).startsWith("http")?String(m.url):"https://sportscore.com"+(String(m.url).startsWith("/")?"":"/")+String(m.url)):"https://sportscore.com/",external_id:String(id),verified_at:now.toISOString(),role:"free_public_basketball_fixture_source",attribution:"Powered by SportScore"}],
    verified_at:now.toISOString()
  };
};
async function fetchJson(url){
  const response=await fetch(url,{headers:{accept:"application/json","user-agent":"ExpertCoupon/1.0 (SportScore basketball API; Powered by SportScore)"},signal:AbortSignal.timeout(15000)});
  if(response.status===403||response.status===429)throw Object.assign(new Error("HTTP "+response.status),{blocked:true,status:response.status});
  if(!response.ok)throw new Error("HTTP "+response.status);
  return response.json();
}
await fs.mkdir("data",{recursive:true});
let status=await read(STATUS,{provider:"SportScore Basketball",state:"not_checked",requests_made:0,blocked_until_manual_review:false});
const old=await read(CACHE,{matches:[]});
if(status.blocked_until_manual_review){console.log("SportScore basketball paused after previous refusal.");process.exit(0);}
const start=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate())-7*86400000);
const end=new Date(start.getTime()+WINDOW_DAYS*86400000);
const collected=[];let requests=0,received=0;
try{
 for(let day=0;day<=WINDOW_DAYS;day++){
  const date=new Date(start.getTime()+day*86400000).toISOString().slice(0,10);
  const payload=await fetchJson(API+"/api/v1/fixtures/?sport=basketball&date="+date+"&limit=500&src=expert-coupon-noca");
  requests++;const rows=rowsFrom(payload);received+=rows.length;
  if(day===0)status.response_sample={top_level_keys:Object.keys(payload||{}).slice(0,30),row_keys:Object.keys(rows[0]||{}).slice(0,40),sample:{time:rows[0]?.time,status:rows[0]?.status,status_text:rows[0]?.status_text,home:rows[0]?.home,away:rows[0]?.away,url:rows[0]?.url,home_slug:rows[0]?.home_slug,away_slug:rows[0]?.away_slug,competition:rows[0]?.competition,competition_slug:rows[0]?.competition_slug}};
  for(const row of rows){const match=compact(row);if(!match)continue;const kickoff=Date.parse(match.date);if(kickoff>=now.getTime()-7*86400000&&kickoff<=end.getTime()+86400000)collected.push(match);}
 }
 const merged=new Map();
 for(const match of [...(Array.isArray(old.matches)?old.matches:[]),...collected])merged.set(String(match.sportscore_match_id||match.id),match);
 const matches=[...merged.values()].filter(m=>{const t=Date.parse(m.date||"");return Number.isFinite(t)&&t>=now.getTime()-7*86400000&&t<=end.getTime()+86400000;}).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)).slice(0,3000);
 const detailCache=await read(DETAILS,{details:{}});
 const details=detailCache.details&&typeof detailCache.details==="object"?detailCache.details:{};
 const activeIds=new Set(matches.map(m=>String(m.sportscore_match_id||"")).filter(Boolean));
 for(const id of Object.keys(details))if(!activeIds.has(id))delete details[id];
 for(const match of matches){const saved=details[String(match.sportscore_match_id||"")];if(saved)match.sportscore_match_data=saved;}
 let detailRequests=0;
 const candidates=matches.filter(m=>m.sportscore_match_id&&((m.status==="upcoming"&&Date.parse(m.date)>now.getTime())||(m.status==="finished"&&Date.parse(m.date)>=now.getTime()-7*86400000))).sort((a,b)=>{
  const aRank=a.status==="upcoming"?0:1,bRank=b.status==="upcoming"?0:1;
  return aRank-bRank||Date.parse(a.date)-Date.parse(b.date);
 }).filter(m=>{const saved=details[String(m.sportscore_match_id)];const stamp=Date.parse(saved?._expert_coupon_retrieved_at||"");return !saved||!Number.isFinite(stamp)||now.getTime()-stamp>=DETAIL_REFRESH_MS;}).slice(0,MAX_DETAILS);
 const statusCounts=matches.reduce((acc,m)=>(acc[m.status]=(acc[m.status]||0)+1,acc),{});
 console.log("SportScore basketball detail candidates:",candidates.length,"status counts:",JSON.stringify(statusCounts));
 for(const match of candidates){
  const id=String(match.sportscore_match_id);
  try{
   const lookup=/^\d+$/.test(id)?"id":"slug";
   const payload=await fetchJson(API+"/api/widget/match/?sport=basketball&"+lookup+"="+encodeURIComponent(id)+"&src=expert-coupon-noca");
   const detail=payload?.match||payload?.data?.match||payload?.data||payload;
   if(!detail||typeof detail!=="object"||Array.isArray(detail))continue;
   const allowed=/^(id|match_id|home|away|home_team|away_team|home_stats|away_stats|home_statistics|away_statistics|team_statistics|team_stats|statistics|stats|boxscore|box_score|match_statistics|match_stats|player_statistics|player_stats|players|events|timeline|lineups|score|scores|status|competition|league|venue|periods|quarters|start_time|date|kickoff|predictions|prediction)$/i;
   details[id]={...Object.fromEntries(Object.entries(detail).filter(([key,value])=>allowed.test(key)&&value!==undefined&&value!==null&&(typeof value!=="object"||JSON.stringify(value).length<=50000))),_expert_coupon_retrieved_at:now.toISOString()};
   match.sportscore_match_data=details[id];match.sportscore_detail_fetched_at=now.toISOString();detailRequests++;
  }catch(error){console.warn("SportScore basketball match detail skipped:",id,String(error).slice(0,140));status.detail_errors=[...(status.detail_errors||[]),{id,error:String(error).slice(0,180)}];if(error.status===403||error.status===429){status.blocked_until_manual_review=true;break;}break;}
 }
 await write(DETAILS,{generated_at:now.toISOString(),details});
 await write(CACHE,{generated_at:now.toISOString(),provider:"SportScore",endpoint:"/api/v1/fixtures/ by UTC date",requests_made:requests+detailRequests,raw_records_received:received,count:matches.length,matches});
 status={...status,provider:"SportScore Basketball",state:status.blocked_until_manual_review?"blocked_until_manual_review":matches.length?"completed":"no_matches_normalized",requests_made:requests,detail_requests_made:detailRequests,rows_received:received,fixtures_saved:matches.length,checked_at:now.toISOString()};
 await write(STATUS,status);
 console.log("SportScore basketball:",received,"fixtures received;",matches.length,"cached;",detailRequests,"match dossiers refreshed.");
}catch(error){
 status={...status,provider:"SportScore Basketball",state:error.blocked?"blocked_until_manual_review":"error_cached_fallback",blocked_until_manual_review:Boolean(error.blocked),http_status:error.status||null,error:String(error).slice(0,240),checked_at:now.toISOString()};
 await write(STATUS,status);
 console.log("SportScore basketball failed; previous cache retained:",String(error).slice(0,180));
}
