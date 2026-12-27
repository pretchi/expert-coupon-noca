import fs from "node:fs/promises";

const API="https://sportscore.com";
const FIXTURES="data/sportscore-basketball-cache.json";
const CACHE="data/sportscore-basketball-context-cache.json";
const MAX_TEAMS=24,MAX_SEARCHES=36,MAX_COMPETITIONS=8,MAX_H2H=12;
const TTL=24*60*60*1000,now=new Date();
const read=async(path,fallback)=>{try{return JSON.parse(await fs.readFile(path,"utf8"));}catch{return fallback;}};
const write=async(path,value)=>{await fs.mkdir("data",{recursive:true});await fs.writeFile(path,JSON.stringify(value)+"\n");};
const first=(...values)=>values.find(v=>v!==undefined&&v!==null&&v!=="");
const label=value=>typeof value==="string"||typeof value==="number"?String(value).trim():String(first(value?.name,value?.display_name,value?.title,value?.team_name,"")).trim();
const slug=value=>/^[a-z0-9][a-z0-9-]{1,90}$/i.test(String(value||""))?String(value):null;
const norm=value=>String(value||"").normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
const fresh=row=>Number.isFinite(Date.parse(row?.retrieved_at||""))&&now.getTime()-Date.parse(row.retrieved_at)<TTL;
let requests=0,errors=0,stopped=false;
async function get(path){
 const response=await fetch(API+path,{headers:{accept:"application/json","user-agent":"ExpertCoupon/1.0 (SportScore basketball context; Powered by SportScore)"},signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Object.assign(new Error("HTTP "+response.status),{status:response.status});
 requests++;return response.json();
}
const fixtureCache=await read(FIXTURES,{matches:[]}),matches=Array.isArray(fixtureCache.matches)?fixtureCache.matches:[];
const sourceMatchesData=await read("data/matches.json",{matches:[]});
const sourceMatches=Array.isArray(sourceMatchesData.matches)?sourceMatchesData.matches:[];
const seedMatches=sourceMatches.filter(m=>m.sport==="basketball"&&m.status==="upcoming"&&Date.parse(m.date||"")>now.getTime())
 .sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)).slice(0,150);
const cache=await read(CACHE,{provider:"SportScore",team_schedules:{},competitions:{},head_to_head:{}});
if(cache.status==="paused_after_provider_refusal"){console.log("SportScore basketball context paused after 403/429; no automatic retry.");process.exit(0);}
cache.team_schedules||={};cache.competitions||={};cache.head_to_head||={};
const teams=new Map(),competitions=new Map();
for(const m of [...matches,...seedMatches]){
 if(m.status!=="upcoming"||Date.parse(m.date||"")<=now.getTime())continue;
 const home=slug(m.sportscore_home_team_slug),away=slug(m.sportscore_away_team_slug),comp=slug(m.sportscore_competition_slug);
 teams.set(m.home,home);teams.set(m.away,away);if(comp)competitions.set(m.competition,comp);
}
const rows=[];
const walk=(v,d=0)=>{if(!v||d>4)return;if(Array.isArray(v)){for(const x of v)walk(x,d+1);return;}if(typeof v!=="object")return;if(v.slug&&first(v.name,v.display_name,v.title,v.team_name,v.competition_name))rows.push(v);for(const [k,x]of Object.entries(v))if(["teams","competitions","leagues","results","items","data"].includes(k))walk(x,d+1);};
async function resolve(name){
 try{const data=await get("/api/v1/search/?sport=basketball&q="+encodeURIComponent(name)+"&src=expert-coupon-noca");rows.length=0;walk(data);return slug(rows.find(x=>norm(first(x.name,x.display_name,x.title,x.team_name,x.competition_name))===norm(name))?.slug);}
 catch(e){errors++;console.warn("SportScore basketball search:",name,String(e).slice(0,100));if([403,429].includes(e.status))stopped=true;return null;}
}
for(const [name,known]of [...teams].slice(0,MAX_SEARCHES)){if(known||stopped)continue;const found=await resolve(name);if(found)teams.set(name,found);if([...teams.values()].filter(Boolean).length>=MAX_TEAMS)break;}
for(const [name,known]of [...competitions].slice(0,8)){if(known||stopped)continue;const found=await resolve(name);if(found)competitions.set(name,found);if([...competitions.values()].filter(Boolean).length>=MAX_COMPETITIONS)break;}
for(const m of [...matches,...seedMatches]){m.sportscore_home_team_slug||=teams.get(m.home)||null;m.sportscore_away_team_slug||=teams.get(m.away)||null;m.sportscore_competition_slug||=competitions.get(m.competition)||null;}
const scheduleRows=payload=>{if(Array.isArray(payload))return payload;for(const value of [payload?.matches,payload?.fixtures,payload?.events,payload?.results,payload?.data?.matches,payload?.data?.fixtures,payload?.data?.events,payload?.data?.results,payload?.data,payload?.items])if(Array.isArray(value))return value;return [];};
const compactSchedule=payload=>({matches:scheduleRows(payload).slice(0,12).map(row=>({
 date:first(row.time,row.start_time,row.date,row.kickoff),
 home:label(first(row.home,row.home_name,row.home_team?.name,row.home_team_name)),
 away:label(first(row.away,row.away_name,row.away_team?.name,row.away_team_name)),
 home_score:first(row.home_score,row.score?.home),away_score:first(row.away_score,row.score?.away),
 score:row.score||null,status:row.status||row.status_text||null,
 competition:label(first(row.competition?.name,row.competition,row.league?.name,row.league)),url:row.url||null
})).filter(row=>row.home&&row.away)});
const compactRows=(payload,keys,limit)=>{if(Array.isArray(payload))return payload.slice(0,limit);for(const key of keys)if(Array.isArray(payload?.[key]))return payload[key].slice(0,limit);for(const key of ["data","results","items"])if(payload?.[key])return compactRows(payload[key],keys,limit);return [];};
const scheduleFixture=row=>{
 const match=row?.match||row?.fixture||row?.event||row;
 const home=label(first(match.home,match.home_name,match.home_team?.name,match.home_team_name)),away=label(first(match.away,match.away_name,match.away_team?.name,match.away_team_name));
 const time=first(match.time,match.start_time,match.kickoff,match.datetime,match.date_time,match.date),date=time?new Date(time):null;
 const rawId=first(match.id,match.match_id,match.fixture_id,match.slug,match.url),id=rawId?String(rawId).split("?")[0].split("/").filter(Boolean).pop():null;
 if(!home||!away||!id||!date||!Number.isFinite(date.getTime())||date.getTime()<now.getTime()-7*86400000||date.getTime()>now.getTime()+14*86400000)return null;
 const rawStatus=String(first(match.status,match.status_text,"upcoming")).toLowerCase();
 const finished=/(finished|full.time|final|completed|ended|^ft$)/.test(rawStatus);
 const live=/(live|in.play|quarter|period|halftime|half.time)/.test(rawStatus);
 if(live||(!finished&&date.getTime()<=now.getTime()))return null;
 const pageUrl=match.url?(String(match.url).startsWith("http")?String(match.url):API+(String(match.url).startsWith("/")?"":"/")+String(match.url)):API+"/";
 return {
  id:"sportscore-basketball:"+id,sport:"basketball",home:String(home),away:String(away),date:date.toISOString(),
  competition:label(first(match.competition?.name,match.competition,match.league?.name,match.league))||"Basketball",
  status:finished?"finished":"upcoming",sportscore_match_id:id,sportscore_match_url:pageUrl,
  sportscore_home_team_slug:first(match.home_slug,match.home_team?.slug)||null,
  sportscore_away_team_slug:first(match.away_slug,match.away_team?.slug)||null,
  sportscore_competition_slug:first(match.competition_slug,match.competition?.slug,match.league?.slug)||null,
  ...(match.home_score!==undefined?{home_score:match.home_score}:{}),...(match.away_score!==undefined?{away_score:match.away_score}:{}),
  source:"SportScore",sources:["SportScore"],source_url:pageUrl,source_urls:[pageUrl],
  source_records:[{source:"SportScore",source_url:pageUrl,external_id:id,verified_at:now.toISOString(),role:"team_schedule_fixture",attribution:"Powered by SportScore"}],
  verified_at:now.toISOString()
 };
};
for(const team of [...new Set([...teams.values()].filter(Boolean))].slice(0,MAX_TEAMS)){
 if(fresh(cache.team_schedules[team]))continue;
 try{cache.team_schedules[team]={retrieved_at:now.toISOString(),data:await get("/api/widget/team/?sport=basketball&slug="+encodeURIComponent(team)+"&limit=30&src=expert-coupon-noca")};}
 catch(e){errors++;console.warn("SportScore basketball team schedule:",team,String(e).slice(0,100));if([403,429].includes(e.status)){stopped=true;break;}}
}
const scheduleMatches=[];
for(const team of [...new Set([...teams.values()].filter(Boolean))].slice(0,MAX_TEAMS)){
 for(const row of scheduleRows(cache.team_schedules[team]?.data)){const fixture=scheduleFixture(row);if(fixture)scheduleMatches.push(fixture);}
}
const mergedFixtures=new Map([...scheduleMatches,...matches].map(m=>[String(m.sportscore_match_id||m.id),m]));
matches.splice(0,matches.length,...[...mergedFixtures.values()].sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)).slice(0,3000));
if(!stopped){
 for(const comp of [...new Set([...competitions.values()].filter(Boolean))].slice(0,MAX_COMPETITIONS)){
  if(fresh(cache.competitions[comp]))continue;
  try{
   const [standings,leaders,teamLeaders]=await Promise.all([
    get("/api/widget/standings/?sport=basketball&slug="+encodeURIComponent(comp)+"&src=expert-coupon-noca"),
    get("/api/widget/leaders/?sport=basketball&slug="+encodeURIComponent(comp)+"&limit=30&src=expert-coupon-noca"),
    get("/api/widget/team-leaders/?sport=basketball&slug="+encodeURIComponent(comp)+"&limit=40&src=expert-coupon-noca")
   ]);
   cache.competitions[comp]={retrieved_at:now.toISOString(),standings,leaders,team_leaders:teamLeaders};
  }catch(e){errors++;console.warn("SportScore basketball competition:",comp,String(e).slice(0,100));if([403,429].includes(e.status)){stopped=true;break;}}
 }
}
if(!stopped){
 let count=0;
 for(const m of [...matches,...seedMatches].filter(x=>x.status==="upcoming")){
  const a=slug(m.sportscore_home_team_slug),b=slug(m.sportscore_away_team_slug);if(!a||!b||count>=MAX_H2H)continue;
  const key=[a,b].sort().join("|");if(fresh(cache.head_to_head[key]))continue;
  try{cache.head_to_head[key]={retrieved_at:now.toISOString(),data:await get("/api/v1/h2h/?sport=basketball&team1="+encodeURIComponent(a)+"&team2="+encodeURIComponent(b)+"&limit=20&src=expert-coupon-noca")};count++;}
  catch(e){errors++;console.warn("SportScore basketball H2H:",key,String(e).slice(0,100));if([403,429].includes(e.status)){stopped=true;break;}}
 }
}
for(const m of [...matches,...seedMatches]){
 const a=slug(m.sportscore_home_team_slug),b=slug(m.sportscore_away_team_slug),comp=slug(m.sportscore_competition_slug);
 const h2hRaw=a&&b?cache.head_to_head[[a,b].sort().join("|")]?.data||null:null;
 const h2h=h2hRaw?{matches:compactRows(h2hRaw,["matches","results","rows"],10)}:null;
 const competitionRaw=comp?cache.competitions[comp]||null:null;
 const competition=competitionRaw?{
  standings:{standings:compactRows(competitionRaw.standings,["standings","table","rows","teams"],20)},
  leaders:compactRows(competitionRaw.leaders,["leaders","players","rows"],15),
  team_leaders:compactRows(competitionRaw.team_leaders,["leaders","teams","rows"],15)
 }:null;
 const homeScheduleRaw=a?cache.team_schedules[a]?.data||null:null,awayScheduleRaw=b?cache.team_schedules[b]?.data||null:null;
 if(h2hRaw||competitionRaw||homeScheduleRaw||awayScheduleRaw)m.sportscore_context={provider:"SportScore",retrieved_at:now.toISOString(),home_team_schedule:homeScheduleRaw?compactSchedule(homeScheduleRaw):null,away_team_schedule:awayScheduleRaw?compactSchedule(awayScheduleRaw):null,head_to_head:h2h,competition};
 else delete m.sportscore_context;
}
const activeTeams=new Set([...teams.values()].filter(Boolean)),activeComps=new Set([...competitions.values()].filter(Boolean));
for(const key of Object.keys(cache.team_schedules))if(!activeTeams.has(key))delete cache.team_schedules[key];
for(const key of Object.keys(cache.competitions))if(!activeComps.has(key))delete cache.competitions[key];
const activePairs=new Set([...matches,...seedMatches].filter(x=>x.status==="upcoming").map(x=>{const a=slug(x.sportscore_home_team_slug),b=slug(x.sportscore_away_team_slug);return a&&b?[a,b].sort().join("|"):null;}).filter(Boolean));
for(const key of Object.keys(cache.head_to_head))if(!activePairs.has(key))delete cache.head_to_head[key];
fixtureCache.matches=matches;sourceMatchesData.matches=sourceMatches;
cache.generated_at=now.toISOString();cache.status=stopped?"paused_after_provider_refusal":"completed";cache.last_run={requests,errors,team_slugs:activeTeams.size,competition_slugs:activeComps.size};
await write(CACHE,cache);await write(FIXTURES,fixtureCache);await write("data/matches.json",sourceMatchesData);
console.log("SportScore basketball context:",JSON.stringify(cache.last_run));
