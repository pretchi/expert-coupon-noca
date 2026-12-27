import fs from "node:fs/promises";
// Keep stale-fixture alerts aligned with the archive policy for each sport.
import { isBeyondUpcomingGrace, staleUpcomingGraceHours } from "./match-time-policy.mjs";
const now = new Date(), nowIso = now.toISOString();
const matchesData = JSON.parse(await fs.readFile("data/matches.json","utf8"));
const ACTIVE_SPORTS = new Set(["football", "basketball"]);
const matches = (Array.isArray(matchesData.matches) ? matchesData.matches : [])
 .filter(match => ACTIVE_SPORTS.has(String(match.sport || "").trim().toLowerCase()));
const registry = JSON.parse(await fs.readFile("data/source-registry.json","utf8"));
const archive = JSON.parse(await fs.readFile("data/archive/index.json","utf8"));
let archiveResearch={coverage:{},generated_at:null};
try { archiveResearch=JSON.parse(await fs.readFile("data/archive-research.json","utf8")); } catch {}
const observationsPath = "data/source-observations.json";
let inbox = {schema_version:1,updated_at:null,observations:[]};
try { inbox = JSON.parse(await fs.readFile(observationsPath,"utf8")); } catch {}
if (!Array.isArray(inbox.observations)) inbox.observations=[];
const seen = new Set(inbox.observations.map(x=>[x.match_id||"",x.source||"",x.url||""].join("|")));
let added=0;
for (const match of matches) {
 const records = Array.isArray(match.source_records)&&match.source_records.length ? match.source_records :
  [{source:match.source||"unknown",source_url:match.source_url||null,verified_at:match.verified_at||null}];
 for (const record of records) {
  const url=record.source_url||record.url;
  if(typeof url!=="string"||!/^https?:\/\//i.test(url)) continue;
  const source=record.source||match.source||"unknown";
  const key=[String(match.id||""),source,url].join("|");
  if(seen.has(key)) continue;
  let domain=null; try {domain=new URL(url).hostname.toLowerCase().replace(/^www\./,"");} catch {}
  inbox.observations.push({url,name:source,domain,role:"fixture",sport:match.sport||null,competition:match.competition||null,
   match_id:String(match.id||""),discovered_by:"source-provenance-agent",discovered_at:nowIso,
   verified_at:record.verified_at||match.verified_at||null,
   status:(record.verified_at||match.verified_at)?"observed_with_source_timestamp":"observed_unverified",
   notes:"URL copiée d'une fiche existante; ne constitue pas une validation indépendante."});
  seen.add(key); added++;
 }
}
inbox.updated_at=nowIso;
if(inbox.observations.length>12000) inbox.observations=inbox.observations.slice(-12000);
await fs.writeFile(observationsPath,JSON.stringify(inbox,null,2)+"\n");
const sourceCounts={},sportCounts={},competitionCounts={},anomalies=[];
for(const m of matches){
 const sources=[...new Set([...(Array.isArray(m.sources)?m.sources:[]),...(m.source?[m.source]:[])])];
 for(const s of (sources.length?sources:["unknown"])) sourceCounts[s]=(sourceCounts[s]||0)+1;
 const sport=m.sport||"unknown"; sportCounts[sport]=(sportCounts[sport]||0)+1;
 const comp=m.competition||"unknown"; competitionCounts[comp]=(competitionCounts[comp]||0)+1;
 const kickoff=Date.parse(m.date), age=Number.isFinite(kickoff)?(now.getTime()-kickoff)/3600000:null;
 const teams=[m.home,m.away].map(v=>String(v||"").trim());
 if(teams.some(n=>/^(acme|citizens bank|tbd|tbc|tba|unknown|home team|away team|team [ab])$/i.test(n)))
  anomalies.push({match_id:m.id,type:"generic_team_name",severity:"review",teams,note:"Vérifier la source officielle; aucune correction automatique."});
 if(m.status==="live"&&age!==null&&age>6)
  anomalies.push({match_id:m.id,type:"stale_live_status",severity:"high",age_hours:Math.round(age*10)/10,note:"Résultat non confirmé; ne pas convertir automatiquement en terminé."});
 if(m.status==="upcoming"&&isBeyondUpcomingGrace(kickoff,now.getTime(),m.sport))
  anomalies.push({match_id:m.id,type:"past_upcoming_status",severity:"high",age_hours:Math.round(age*10)/10,grace_hours:staleUpcomingGraceHours(m.sport)});
 if(m.status==="unknown"&&isBeyondUpcomingGrace(kickoff,now.getTime(),m.sport)&&/horaire passé/i.test(String(m.status_detail||"")))
  anomalies.push({match_id:m.id,type:"past_unconfirmed_status",severity:"review",age_hours:Math.round(age*10)/10,
   note:"Le coup d'envoi est passé; le résultat reste non confirmé et la rencontre n'est pas présentée comme à venir."});
 if(teams[0]&&teams[1]&&teams[0].toLowerCase()===teams[1].toLowerCase())
  anomalies.push({match_id:m.id,type:"identical_teams",severity:"high"});
}
const total=matches.length, ranked=Object.entries(sourceCounts).sort((a,b)=>b[1]-a[1]), top=ranked[0]||["none",0];
const anomalyMatches = new Set(anomalies.map(item=>String(item.match_id))).size;
const missing=["football","basketball"].filter(s=>!sportCounts[s]);
const archiveTime=Date.parse(archive.generated_at||"");
const report={generated_at:nowIso,execution_mode:"deterministic_lightweight_audits_not_autonomous_llm",
 summary:{matches_reviewed:total,source_observations_added:added,source_observations_total:inbox.observations.length,
 anomalies_detected:anomalyMatches,missing_sports:missing,top_source:top[0],
 top_source_share_percent:total?Math.round(top[1]/total*1000)/10:0,archive_total:Number(archive.total_archived||0),
 archive_generated_at:archive.generated_at||null,archive_verified_results:Number(archiveResearch.coverage?.verified_finished||0)},
 agents:[
 {id:"source-provenance-agent",status:"completed",items_added:added},
 {id:"fixture-sanity-agent",status:"completed",anomalies:anomalyMatches},
 {id:"coverage-agent",status:"completed",missing_sports:missing,top_source:top[0]},
 {id:"archive-watch-agent",status:archiveTime&&now.getTime()-archiveTime<36*3600000?"completed":"review_required",archive_total:Number(archive.total_archived||0),generated_at:archive.generated_at||null},
 {id:"archive-research-agent",status:archiveResearch.generated_at&&archiveResearch.coverage?.verified_finished!==undefined?"completed":"review_required",verified_finished:Number(archiveResearch.coverage?.verified_finished||0),rejected_unconfirmed:Number(archiveResearch.coverage?.rejected_unconfirmed||0),generated_at:archiveResearch.generated_at||null}],
 source_counts:sourceCounts,sport_counts:sportCounts,competition_counts:competitionCounts,anomalies};
await fs.writeFile("data/agent-health.json",JSON.stringify(report,null,2)+"\n");
console.log(`Lightweight agents: ${total} matches, ${anomalyMatches} anomalous fixtures, ${added} provenance observations added.`);
