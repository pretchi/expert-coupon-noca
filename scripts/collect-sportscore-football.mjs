import fs from "node:fs/promises";

const API = "https://sportscore.com/api/widget/";
const CACHE = "data/sportscore-football-cache.json";
const STATUS = "data/sportscore-football-status.json";
const now = new Date();
const cycle = Math.floor(now.getTime() / (4 * 60 * 60 * 1000));
const timeout = ms => AbortSignal.timeout(ms);

const competitions = [
  ["Bundesliga","bundesliga"],["German Bundesliga Cup","german-bundesliga-cup"],
  ["DFB Pokal","dfb-pokal"],["DFL Supercup","dfl-supercup"],
  ["German Bundesliga 2","german-bundesliga-2"],["German 3.Liga","german-3liga"],
  ["German Frauen Bundesliga","german-frauen-bundesliga"],["German Bundesliga 5","german-bundesliga-5"],
  ["German Women's Bundesliga II","german-womens-bundesliga-ii"],["German Junioren Bundesliga Cup","german-junioren-bundesliga-cup"],
  ["Fußball-Landesliga","fuball-landesliga"],["GER JBH","ger-jbh"],
  ["GER Reg W","ger-reg-w"],["GMR U19","gmr-u19"],
  ["GR CUP W","gr-cup-w"],["Ger-V","ger-v"],
  ["GerS","gers"],["German Audi Cup","german-audi-cup"],
  ["German Bavaria League","german-bavaria-league"],["German Bayern State Premier League","german-bayern-state-premier-league"],
  ["German Berlin Cup","german-berlin-cup"],["German Landespokal","german-landespokal"],
  ["German NOFV-Oberliga","german-nofv-oberliga"],["German Oberliga Niedersachsen","german-oberliga-niedersachsen"],
  ["German Oberliga Westfalen","german-oberliga-westfalen"],["German Regionalliga","german-regionalliga"],
  ["German Regionalliga Play-off","german-regionalliga-play-off"],["German Schleswig Holstein Liga","german-schleswig-holstein-liga"],
  ["German Super Cup Women","german-super-cup-women"],["German U17 Youth League","german-u17-youth-league"],
  ["German U19 Cup","german-u19-cup"],["German U19 Youth League","german-u19-youth-league"],
  ["German Winter Cup","german-winter-cup"],["German Women's Cup","german-womens-cup"],
  ["German Women's League Cup","german-womens-league-cup"],["Germany BC","germany-bc"],
  ["GermanyY U19 P","germanyy-u19-p"],["Telekom Cup","telekom-cup"]
];

const first = (...values) => values.find(v => v !== undefined && v !== null && v !== "");
const label = value => {
  if (typeof value === "string" || typeof value === "number") return String(value).trim();
  if (value && typeof value === "object") return String(first(value.name,value.display_name,value.title,value.short_name,value.team_name,"")).trim();
  return "";
};
const rowsFrom = p => Array.isArray(p) ? p : [p?.matches,p?.fixtures,p?.events,p?.results,p?.data?.matches,p?.data?.fixtures,p?.data?.events,p?.data,p?.standings?.overall,p?.standings,p?.table,p?.teams].find(Array.isArray) || [];
const textOf = v => String(v ?? "").toLowerCase();
const dateOf = m => {
  for (const v of [m.start_time,m.kickoff,m.datetime,m.date_time,m.date]) {
    if (!v) continue;
    const d = new Date(v);
    if (Number.isFinite(d.getTime())) return d.toISOString();
  }
  return null;
};
const isLive = m => {
  if (m.is_live === true || m.live === true || m.in_play === true) return true;
  const s = textOf(first(m.status,m.match_status,m.state,m.status_text,m.status_detail));
  return /^(ht|1h|2h|q[1-4])$/.test(s.trim()) || /(live|in.play|1st.half|2nd.half|half.time|halftime|extra.time|penalt|period [1-9]|quarter [1-4])/.test(s);
};
const germanPattern = /germany|deutschland|\bgerman\b|bundesliga|dfb|landespokal|regionalliga|oberliga|landesliga|frauen|women|junioren|u17|u19|ger reg|ger jbh|gmr|ger-v|gers|telekom cup|bayern state|berlin cup|schleswig|bavaria league|audi cup|germany bc/i;
const isGerman = m => {
  const country = [m.country,m.country_name,m.competition_country,m.league_country,m.tournament_country,m.competition?.country,m.league?.country,m.tournament?.country].map(label).join(" ");
  const competition = [m.competition,m.league,m.tournament,m.event_name].map(label).join(" ");
  return /germany|deutschland|\bgerman\b/i.test(country) || germanPattern.test(competition);
};
const compact = (m,hint="") => {
  const home = label(first(m.home_team,m.home,m.team_home,m.competitors?.[0],m.homeTeam));
  const away = label(first(m.away_team,m.away,m.team_away,m.competitors?.[1],m.awayTeam));
  const id = first(m.id,m.match_id,m.slug);
  if (!home || !away || home === away || !id) return null;
  const date = dateOf(m);
  const competition = label(first(m.competition,m.league,m.tournament,m.event_name)) || hint || "Football allemand";
  const country = label(first(m.country,m.country_name,m.competition_country,m.league_country,m.competition?.country,m.league?.country));
  const status = label(first(m.status,m.match_status,m.state,m.status_text,m.status_detail)) || (isLive(m) ? "live" : "unknown");
  const score = first(m.score,m.scores);
  const scoreText = typeof score === "string" ? score.match(/(\d+)\s*[-:]\s*(\d+)/) : null;
  return {
    id:"sportscore-football:"+String(id),sport:"football",home,away,competition,
    country:country || "Germany",date,status,live:isLive(m),
    home_score:first(m.home_score,m.score_home,m.homeScore,score?.home,score?.home_score,scoreText?.[1]) ?? null,
    away_score:first(m.away_score,m.score_away,m.awayScore,score?.away,score?.away_score,scoreText?.[2]) ?? null,
    venue:label(first(m.venue,m.stadium)) || null,sportscore_match_id:String(id),
    source:"SportScore",source_url:"https://sportscore.com/",verified_at:now.toISOString()
  };
};
function collectTeamSlugs(value,hint,out,path="") {
  if (Array.isArray(value)) { for (const item of value) collectTeamSlugs(item,hint,out,path); return; }
  if (!value || typeof value !== "object") return;
  const key = path.toLowerCase();
  const candidate = first(value.team_slug,value.slug,value.team?.slug,value.participant?.slug);
  const teamName = label(first(value.team_name,value.name,value.team?.name,value.participant?.name));
  if (candidate && teamName && /(team|participant|competitor|standing|table|row)/.test(key)) {
    const slug=String(candidate).trim();
    if (slug && !out.has(slug)) out.set(slug,{slug,name:teamName,competition:hint});
  }
  for (const [k,v] of Object.entries(value)) {
    if (v && typeof v === "object") collectTeamSlugs(v,hint,out,path+"."+k);
  }
}
async function fetchJson(url,ms=12000) {
  return fetch(url,{headers:{accept:"application/json","user-agent":"ExpertCoupon/1.0 (SportScore widget; attribution: SportScore)"},signal:timeout(ms)});
}
async function readJson(path,fallback) { try { return JSON.parse(await fs.readFile(path,"utf8")); } catch { return fallback; } }
async function writeJson(path,value) { await fs.mkdir("data",{recursive:true}); await fs.writeFile(path,JSON.stringify(value,null,2)+"\n"); }

await fs.mkdir("data",{recursive:true});
let cache=await readJson(CACHE,{generated_at:null,live_matches:[],german_matches:[],german_team_slugs:[]});
let status=await readJson(STATUS,{provider:"SportScore Football",state:"not_checked",requests_made:0,blocked_until_manual_review:false});
if (status.blocked_until_manual_review) {
  console.log("SportScore football paused after a previous 403/429; manual review required before another request.");
  process.exit(0);
}
try {
  const liveResponse=await fetchJson(API+"matches/?sport=football&limit=50");
  if (liveResponse.status===403 || liveResponse.status===429) throw Object.assign(new Error("HTTP "+liveResponse.status),{blocked:true,status:liveResponse.status});
  if (!liveResponse.ok) throw new Error("HTTP "+liveResponse.status);
  const livePayload=await liveResponse.json();
  const raw=rowsFrom(livePayload);
  const normalized=raw.map(m=>compact(m)).filter(Boolean);
  let germanMatches=[...(Array.isArray(cache.german_matches)?cache.german_matches:[]),...normalized.filter(isGerman).map(m=>({...m,country:"Germany"}))];
  let teamMap=new Map((Array.isArray(cache.german_team_slugs)?cache.german_team_slugs:[]).map(t=>[t.slug,t]));

  let standingsRequests=0,teamsDiscovered=teamMap.size,teamRequests=0,teamRows=0;
  if (status.standings_cycle !== cycle || status.standings_schema !== "competition-slugs-v2") {
    teamMap=new Map();
    for (const [competition,slug] of competitions) {
      const url=API+"standings/?sport=football&slug="+encodeURIComponent(slug)+"&src=expert-coupon-noca";
      try {
        const response=await fetchJson(url,10000); standingsRequests++;
        if (response.status===403 || response.status===429) throw Object.assign(new Error("HTTP "+response.status),{blocked:true,status:response.status});
        if (!response.ok) { status.standings_errors=[...(status.standings_errors||[]),{competition,http_status:response.status}]; continue; }
        const payload=await response.json();
        collectTeamSlugs(payload,competition,teamMap);
      } catch(error) {
        if (error.blocked) throw error;
        status.standings_errors=[...(status.standings_errors||[]),{competition,error:String(error).slice(0,160)}];
      }
    }
    status.standings_cycle=cycle;
    status.standings_schema="competition-slugs-v2";
    status.team_batch_cycle=null;
    status.team_cursor=0;
    status.german_team_slugs=[...teamMap.values()];
    teamsDiscovered=teamMap.size;
  }

  const allTeams=[...(status.german_team_slugs||[])];
  const cursor=Number(status.team_cursor||0);
  const batch=status.team_batch_cycle===cycle?[]:allTeams.slice(cursor,cursor+120);
  status.team_batch_cycle=cycle;
  for (const team of batch) {
    try {
      const url=API+"team/?sport=football&slug="+encodeURIComponent(team.slug)+"&limit=30&src=expert-coupon-noca";
      const response=await fetchJson(url,10000); teamRequests++;
      if (response.status===403 || response.status===429) throw Object.assign(new Error("HTTP "+response.status),{blocked:true,status:response.status});
      if (!response.ok) continue;
      const payload=await response.json();
      const rows=rowsFrom(payload);
      teamRows+=rows.length;
      for (const row of rows) {
        const match=compact(row,team.competition);
        if (match && (isGerman(row) || germanPattern.test(match.competition) || !label(first(row.competition,row.league,row.tournament,row.event_name)))) {
          germanMatches.push({...match,country:"Germany"});
        }
      }
    } catch(error) {
      if (error.blocked) throw error;
      status.team_errors=[...(status.team_errors||[]),{team:team.slug,error:String(error).slice(0,160)}];
    }
  }
  status.team_cursor=cursor+batch.length>=allTeams.length?0:cursor+batch.length;
  status.team_rotation_complete=status.team_cursor===0;
  status.standings_requests=standingsRequests;
  status.teams_discovered=teamsDiscovered;
  status.team_requests=teamRequests;
  status.team_rows_received=teamRows;

  const cutoff=now.getTime()-180*86400000,ceiling=now.getTime()+365*86400000;
  const unique=[...new Map(germanMatches.filter(m=>!m.date || (Date.parse(m.date)>=cutoff && Date.parse(m.date)<=ceiling)).map(m=>[m.sportscore_match_id,m])).values()];
  const germany=unique.slice(-2000);
  const live=[...new Map([...normalized.filter(m=>m.live),...germany.filter(m=>m.live)].map(m=>[m.sportscore_match_id,m])).values()];
  cache={generated_at:now.toISOString(),provider:"SportScore",endpoint:"documented public /api/widget/ football endpoints",raw_records_received:raw.length,live_matches:live,german_matches:germany,german_team_slugs:allTeams};
  await writeJson(CACHE,cache);
  status={...status,provider:"SportScore Football",state:"completed",blocked_until_manual_review:false,http_status:liveResponse.status,rows_received:raw.length,live_matches_saved:live.length,german_matches_saved:germany.length,checked_at:now.toISOString(),error:null};
  await writeJson(STATUS,status);
  console.log("SportScore football: "+raw.length+" global records; "+live.length+" live; "+germany.length+" German matches; "+standingsRequests+" standings calls; "+teamsDiscovered+" teams found; "+teamRequests+" team calls; "+teamRows+" team fixtures.");
} catch(error) {
  if (error.blocked) status={...status,state:"blocked_until_manual_review",blocked_until_manual_review:true,http_status:error.status};
  else status={...status,state:"error_cached_fallback",error:String(error).slice(0,240)};
  status.checked_at=now.toISOString();
  await writeJson(STATUS,status);
  console.log("SportScore unavailable; previous cache retained: "+String(error).slice(0,180));
}
