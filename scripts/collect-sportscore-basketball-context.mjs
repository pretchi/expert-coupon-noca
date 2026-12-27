import fs from "node:fs/promises";

const API="https://sportscore.com";
const FIXTURES="data/sportscore-basketball-cache.json";
const CACHE="data/sportscore-basketball-context-cache.json";
const MAX_TEAMS=16,MAX_SEARCHES=24,MAX_COMPETITIONS=6,MAX_H2H=12;
const TTL=24*60*60*1000,now=new Date();
const read=async(path,fallback)=>{try{return JSON.parse(await fs.readFile(path,"utf8"));}catch{return fallback;}};
const write=async(path,value)=>{await fs.mkdir("data",{recursive:true});await fs.writeFile(path,JSON.stringify(value)+"\n");};
const first=(...values)=>values.find(v=>v!==undefined&&v!==null&&v!=="");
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
const cache=await read(CACHE,{provider:"SportScore",team_schedules:{},competitions:{},head_to_head:{}});
if(cache.status==="paused_after_provider_refusal"){console.log("SportScore basketball context paused after 403/429; no automatic retry.");process.exit(0);}
cache.team_schedules||={};cache.competitions||={};cache.head_to_head||={};
const teams=new Map(),competitions=new Map();
for(const m of matches){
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
for(const [name,known]of [...competitions].slice(0,6)){if(known||stopped)continue;const found=await resolve(name);if(found)competitions.set(name,found);if([...competitions.values()].filter(Boolean).length>=MAX_COMPETITIONS)break;}
for(const m of matches){m.sportscore_home_team_slug||=teams.get(m.home)||null;m.sportscore_away_team_slug||=teams.get(m.away)||null;m.sportscore_competition_slug||=competitions.get(m.competition)||null;}
for(const team of [...new Set([...teams.values()].filter(Boolean))].slice(0,MAX_TEAMS)){
 if(fresh(cache.team_schedules[team]))continue;
 try{cache.team_schedules[team]={retrieved_at:now.toISOString(),data:await get("/api/widget/team/?sport=basketball&slug="+encodeURIComponent(team)+"&limit=30&src=expert-coupon-noca")};}
 catch(e){errors++;console.warn("SportScore basketball team schedule:",team,String(e).slice(0,100));if([403,429].includes(e.status)){stopped=true;break;}}
}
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
 for(const m of matches.filter(x=>x.status==="upcoming")){
  const a=slug(m.sportscore_home_team_slug),b=slug(m.sportscore_away_team_slug);if(!a||!b||count>=MAX_H2H)continue;
  const key=[a,b].sort().join("|");if(fresh(cache.head_to_head[key]))continue;
  try{cache.head_to_head[key]={retrieved_at:now.toISOString(),data:await get("/api/v1/h2h/?sport=basketball&team1="+encodeURIComponent(a)+"&team2="+encodeURIComponent(b)+"&limit=20&src=expert-coupon-noca")};count++;}
  catch(e){errors++;console.warn("SportScore basketball H2H:",key,String(e).slice(0,100));if([403,429].includes(e.status)){stopped=true;break;}}
 }
}
for(const m of matches){
 const a=slug(m.sportscore_home_team_slug),b=slug(m.sportscore_away_team_slug),comp=slug(m.sportscore_competition_slug);
 const h2h=a&&b?cache.head_to_head[[a,b].sort().join("|")]?.data||null:null;
 const competition=comp?cache.competitions[comp]||null:null;
 const homeSchedule=a?cache.team_schedules[a]?.data||null:null,awaySchedule=b?cache.team_schedules[b]?.data||null:null;
 if(h2h||competition||homeSchedule||awaySchedule)m.sportscore_context={provider:"SportScore",retrieved_at:now.toISOString(),home_team_schedule:homeSchedule,away_team_schedule:awaySchedule,head_to_head:h2h,competition};
 else delete m.sportscore_context;
}
const activeTeams=new Set([...teams.values()].filter(Boolean)),activeComps=new Set([...competitions.values()].filter(Boolean));
for(const key of Object.keys(cache.team_schedules))if(!activeTeams.has(key))delete cache.team_schedules[key];
for(const key of Object.keys(cache.competitions))if(!activeComps.has(key))delete cache.competitions[key];
const activePairs=new Set(matches.filter(x=>x.status==="upcoming").map(x=>{const a=slug(x.sportscore_home_team_slug),b=slug(x.sportscore_away_team_slug);return a&&b?[a,b].sort().join("|"):null;}).filter(Boolean));
for(const key of Object.keys(cache.head_to_head))if(!activePairs.has(key))delete cache.head_to_head[key];
cache.generated_at=now.toISOString();cache.status=stopped?"paused_after_provider_refusal":"completed";cache.last_run={requests,errors,team_slugs:activeTeams.size,competition_slugs:activeComps.size};
await write(CACHE,cache);await write(FIXTURES,fixtureCache);
console.log("SportScore basketball context:",JSON.stringify(cache.last_run));
