import fs from "node:fs/promises";

const now=new Date();
const today=now.toISOString().slice(0,10);
const HOUR=3600000;
const statusPath="data/football-data-org-status.json";
const matchesPath="data/matches.json";
const apiKey=process.env.FOOTBALL_DATA_API_KEY||"";
const read=async(file,fallback)=>{try{return JSON.parse(await fs.readFile(file,"utf8"));}catch{return fallback;}};
const write=async(file,value)=>{await fs.mkdir("data",{recursive:true});await fs.writeFile(file,JSON.stringify(value,null,2)+"\n");};
const norm=value=>String(value||"").normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().replace(/\b(fc|afc|cf|sc|ac|as|club)\b/g," ").replace(/[^a-z0-9]+/g," ").replace(/\s+/g," ").trim();

let status=await read(statusPath,{provider:"football-data.org",requests_made:0});
if(!apiKey){
 status={...status,state:"waiting_for_free_api_key",last_checked:now.toISOString(),requests_made:0,
  note:"No request made. Optional free-tier fixtures/results connector; configure FOOTBALL_DATA_API_KEY from the €0 Free plan only."};
 await write(statusPath,status);
 console.log("football-data.org skipped: free API key not configured; zero requests.");
 process.exit(0);
}
if(status.blocked_until_manual_review){
 console.log("football-data.org blocked until manual review; zero requests.");
 process.exit(0);
}
if(status.auto_reactivate_at && Date.parse(status.auto_reactivate_at)>now.getTime()){
 console.log("football-data.org rate-limit reset pending until "+status.auto_reactivate_at+"; zero requests.");
 process.exit(0);
}
if(status.auto_reactivate_at && Date.parse(status.auto_reactivate_at)<=now.getTime()){
 status.blocked_until_manual_review=false; status.state="quota_reset_ready";
 delete status.auto_reactivate_at; delete status.block_reason; await write(statusPath,status);
}
if(status.last_attempt_date===today && status.state!=="quota_reset_ready"){
 console.log("football-data.org skipped: one daily request already used.");
 process.exit(0);
}
const dateTo=new Date(now.getTime()+7*86400000).toISOString().slice(0,10);
const url=new URL("https://api.football-data.org/v4/matches");
url.searchParams.set("dateFrom",today);
url.searchParams.set("dateTo",dateTo);
status={...status,last_attempt_date:today,last_attempt_at:now.toISOString(),state:"request_started",requests_made:1};
await write(statusPath,status);
let payload;
try{
 const response=await fetch(url,{headers:{"X-Auth-Token":apiKey,accept:"application/json","user-agent":"ExpertCoupon-free-fixture-collector/1.0"},signal:AbortSignal.timeout(15000)});
 status.quota={requests_available_minute:Number(response.headers.get("x-requests-available-minute"))||null,
  seconds_to_counter_reset:Number(response.headers.get("x-requestcounter-reset"))||null,observed_at:now.toISOString()};
 if(!response.ok){
  const manualBlock=[401,403].includes(response.status), quotaBlock=response.status===429;
  const resetSeconds=Number(response.headers.get("x-requestcounter-reset"));
  status={...status,state:manualBlock?"blocked_until_manual_review":quotaBlock?"quota_wait":"error_no_retry_today",
   blocked_until_manual_review:manualBlock,
   ...(quotaBlock?{block_reason:"quota_or_rate_limit",auto_reactivate_at:new Date(now.getTime()+(resetSeconds>0?resetSeconds*1000:60*60*1000)+5000).toISOString()}:{}),
   http_status:response.status,
   error:"football-data.org HTTP "+response.status+"; no retry."};
  await write(statusPath,status);console.warn(status.error);process.exit(0);
 }
 payload=await response.json();
 if(!Array.isArray(payload.matches))throw new Error("Unexpected response: matches[] missing");
}catch(error){
 status={...status,state:"error_no_retry_today",error:String(error).slice(0,240),completed_at:now.toISOString()};
 await write(statusPath,status);console.warn("football-data.org failed; no retry:",String(error).slice(0,180));process.exit(0);
}
const incoming=[];
for(const m of payload.matches){
 const home=String(m.homeTeam?.name||"").trim(),away=String(m.awayTeam?.name||"").trim();
 const kickoff=new Date(m.utcDate||"");
 const competition=String(m.competition?.name||"").trim();
 if(!m.id||!home||!away||!competition||!Number.isFinite(kickoff.getTime()))continue;
 if(kickoff.getTime()>now.getTime()+8*86400000)continue;
 const rawStatus=String(m.status||"").toUpperCase();
 const matchStatus=rawStatus==="IN_PLAY"||rawStatus==="PAUSED"?"live":
  rawStatus==="FINISHED"?"finished":rawStatus==="SCHEDULED"||rawStatus==="TIMED"?"upcoming":"unknown";
 if(!["upcoming","live","finished"].includes(matchStatus))continue;
 const score=m.score?.fullTime||{};
 const scoreHome=Number.isFinite(score.home)?score.home:null;
 const scoreAway=Number.isFinite(score.away)?score.away:null;
 incoming.push({
  id:"football-data-org:"+m.id,external_id:String(m.id),sport:"football",home,away,
  date:kickoff.toISOString(),competition,status:matchStatus,venue:m.venue||null,
  source:"football-data.org",source_url:"https://www.football-data.org/",
  sources:["football-data.org"],
  source_records:[{source:"football-data.org",source_url:"https://www.football-data.org/",
   external_id:String(m.id),verified_at:now.toISOString(),role:"free_tier_fixture_result_source",
   attribution:"Football data provided by the Football-Data.org API"}],
  verified_at:now.toISOString(),
  ...(scoreHome!==null&&scoreAway!==null?{score:{full_time:{home:scoreHome,away:scoreAway}}}:{})
 });
}
const data=await read(matchesPath,{matches:[]});
const matches=Array.isArray(data.matches)?data.matches:[];
let added=0,enriched=0;
for(const item of incoming){
 const matchTime=Date.parse(item.date);
 const existing=matches.find(old=>{
  if(String(old.sport||"")!=="football")return false;
  const sameId=String(old.id||"")===item.id||(old.source_records||[]).some(r=>r.source==="football-data.org"&&String(r.external_id)===item.external_id);
  if(sameId)return true;
  const teams=norm(old.home)===norm(item.home)&&norm(old.away)===norm(item.away);
  const oldTime=Date.parse(old.date||"");
  const comp=norm(old.competition)===norm(item.competition);
  return teams&&comp&&Number.isFinite(oldTime)&&Math.abs(oldTime-matchTime)<=6*HOUR;
 });
 if(!existing){
  if(item.status==="upcoming"&&matchTime>now.getTime()) {matches.push(item);added++;}
  continue;
 }
 const records=[...(existing.source_records||[]),...item.source_records];
 existing.source_records=[...new Map(records.map(r=>[r.source+"|"+r.external_id,r])).values()];
 existing.sources=[...new Set([...(existing.sources||(existing.source?[existing.source]:[])),"football-data.org"])];
 existing.source_urls=[...new Set([...(existing.source_urls||[]),item.source_url])];
 if(!existing.venue&&item.venue)existing.venue=item.venue;
 if(!existing.score&&item.score)existing.score=item.score;
 existing.verified_at=[existing.verified_at,item.verified_at].filter(Boolean).sort().at(-1);
 enriched++;
}
matches.sort((a,b)=>Date.parse(a.date||0)-Date.parse(b.date||0));
data.matches=matches;data.count=matches.length;data.generated_at=now.toISOString();
data.sources=[...new Set([...(data.sources||[]),"football-data.org"])];
data.football_data_org_summary={matches_received:payload.matches.length,accepted:incoming.length,added,enriched,requests_made:1,free_tier:true};
await write(matchesPath,data);
status={...status,state:"completed",matches_received:payload.matches.length,accepted:incoming.length,
 fixtures_added:added,existing_fixtures_enriched:enriched,requests_made:1,
 free_plan_scope:"12 competitions; fixtures and delayed scores; one call/day; no paid endpoints or odds",
 attribution_required:true,completed_at:now.toISOString(),errors:[]};
await write(statusPath,status);
console.log("football-data.org:",JSON.stringify(data.football_data_org_summary));
