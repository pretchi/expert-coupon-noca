import fs from "node:fs/promises";
const now=new Date(),today=now.toISOString().slice(0,10);
const start=new Date(now.getTime()-7*86400000),end=new Date(now.getTime()+30*86400000);
const mp="data/matches.json",op="data/alternative-source-crosschecks.json";
const feeds=[
{id:"sporting-events-football",sport:"football",url:"https://sporting-events.org/data/football.json",provider:"Sporting Events",type:"utc"},
{id:"sporting-events-basketball",sport:"basketball",url:"https://sporting-events.org/data/basketball.json",provider:"Sporting Events",type:"utc"}
];
const leagues=[["en.1","English Premier League"],["de.1","German Bundesliga"],["es.1","Spanish Primera División"],["it.1","Italian Serie A"],["fr.1","French Ligue 1"]];
const get=async url=>{const r=await fetch(url,{headers:{accept:"application/json","user-agent":"ExpertCoupon-calendar-crosscheck/1.0"},signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error("HTTP "+r.status);return r.json();};
const norm=s=>String(s||"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/&/g," and ").replace(/[^a-z0-9]+/g," ").replace(/\b(fc|cf|afc|sc|ac|as|rc|sv|fk|club|football club)\b/g," ").replace(/\s+/g," ").trim();
const aliases=new Map([["man utd","manchester united"],["man united","manchester united"],["man city","manchester city"],["bayern munchen","bayern munich"],["inter milan","internazionale"],["inter","internazionale"],["psg","paris saint germain"],["spurs","tottenham hotspur"],["wolves","wolverhampton wanderers"]]);
const key=s=>aliases.get(norm(s))||norm(s),same=(a,b)=>key(a.home)===key(b.home)&&key(a.away)===key(b.away);
const inWindow=d=>Number.isFinite(d.getTime())&&d>=start&&d<=end;
const utc=(date,time)=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(String(date||""))||!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(time||"")))return null;const d=new Date(date+"T"+time+":00Z");return Number.isFinite(d.getTime())?d:null;};
const data=JSON.parse(await fs.readFile(mp,"utf8"));if(!Array.isArray(data.matches))throw Error("Invalid matches.json");
let old={};try{old=JSON.parse(await fs.readFile(op,"utf8"));}catch{}
const out={schema_version:1,generated_at:now.toISOString(),policy:"Secondary cross-check only. Never creates fixtures or changes kickoff, score, status or competition. Not counted as independent confirmation until upstream independence is verified.",sources:{...(old.sources||{})},checks:[],errors:[]};
if(old.attempted_utc_date!==today){
out.attempted_utc_date=today;
for(const f of feeds){try{const p=await get(f.url);if(!Array.isArray(p.events))throw Error("Invalid events array");
const rows=p.events.flatMap((e,i)=>{const d=utc(e.date_utc,e.time_utc),home=String(e.home_team||"").trim(),away=String(e.away_team||"").trim();if(!d||!inWindow(d)||!home||!away)return[];return[{sport:f.sport,home,away,kickoff:d.toISOString(),dataset_url:f.url,attribution_url:"https://sporting-events.org/data/",event_url:e.url||null,external_id:String(e.match??i+1),provider:f.provider,check_type:"exact_teams_and_utc_kickoff",dataset_generated_at:p.generated||null}];});
out.checks.push(...rows);out.sources[f.id]={status:"collected",records_in_window:rows.length,dataset_generated_at:p.generated||null,retrieved_at:now.toISOString(),url:f.url,attribution_required:true,attribution_url:"https://sporting-events.org/data/"};
}catch(e){out.errors.push({source:f.id,error:String(e)});out.sources[f.id]={status:"error_no_retry_today",url:f.url,error:String(e),attempted_at:now.toISOString()};}}
const y=now.getUTCMonth()>=6?now.getUTCFullYear():now.getUTCFullYear()-1,season=y+"-"+String(y+1).slice(-2);
for(const [code,label] of leagues){const url=`https://raw.githubusercontent.com/openfootball/football.json/master/${season}/${code}.json`,id="openfootball-"+code;try{const p=await get(url);if(!Array.isArray(p.matches))throw Error("Invalid matches array");
const rows=p.matches.flatMap((e,i)=>{const date=String(e.date||"").slice(0,10),d=new Date(date+"T12:00:00Z"),home=String(e.team1||"").trim(),away=String(e.team2||"").trim();if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!inWindow(d)||!home||!away)return[];return[{sport:"football",home,away,date_utc:date,competition:p.name||label,round:e.round||null,dataset_url:url,external_id:`${season}:${code}:${i+1}`,provider:"OpenFootball",check_type:"teams_and_calendar_date_only",license:"CC0-1.0",kickoff_time_used:false}];});
out.checks.push(...rows);out.sources[id]={status:"collected",records_in_window:rows.length,competition:p.name||label,season,license:"CC0-1.0",retrieved_at:now.toISOString(),url};
}catch(e){out.errors.push({source:id,error:String(e)});out.sources[id]={status:"error_no_retry_today",url,error:String(e),attempted_at:now.toISOString()};}}
}else{out.attempted_utc_date=today;out.sources={...(old.sources||{})};out.checks=Array.isArray(old.checks)?old.checks:[];out.errors=Array.isArray(old.errors)?old.errors:[];}
let matched=0,eligible=0;
for(const m of data.matches){if(!["football","basketball"].includes(String(m.sport||"").toLowerCase()))continue;eligible++;const md=new Date(m.date||"");if(!Number.isFinite(md.getTime()))continue;const found=[];
for(const c of out.checks){if(c.sport!==m.sport||!same(m,c))continue;let ok=c.check_type==="exact_teams_and_utc_kickoff"?Math.abs(md.getTime()-new Date(c.kickoff).getTime())<=4*3600000:md.toISOString().slice(0,10)===c.date_utc;if(ok)found.push({provider:c.provider,check_type:c.check_type,checked_at:now.toISOString(),source_url:c.dataset_url,attribution_url:c.attribution_url||null,note:c.check_type==="teams_and_calendar_date_only"?"Équipes et date concordantes; heure non vérifiée.":"Équipes et horaire UTC concordants; fiche principale inchangée."});}
const unique=[...new Map(found.map(x=>[x.provider+"|"+x.source_url,x])).values()];if(unique.length){matched++;m.alternative_source_checks=unique;}else if(Array.isArray(m.alternative_source_checks))m.alternative_source_checks=m.alternative_source_checks.filter(x=>x.checked_at?.slice(0,10)===today);}
out.summary={utc_date:today,active_fixtures_checked:eligible,candidate_calendar_records:out.checks.length,fixtures_with_calendar_matches:matched,fixtures_without_calendar_match:eligible-matched,source_errors:out.errors.length,important:"Unmatched calendar events are never promoted; absence of a match does not invalidate a fixture."};
await fs.writeFile(mp,JSON.stringify(data,null,2)+"\n");await fs.writeFile(op,JSON.stringify(out,null,2)+"\n");
console.log("Alternative calendar cross-checks:",JSON.stringify(out.summary));
