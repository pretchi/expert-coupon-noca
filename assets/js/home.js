
(()=>{'use strict';
const API='./data/calendar.json';let all=[],sport='all',status='all',selectedDay='all',searchQuery='',selectedCompetition='',selectedCompetitionAliases=[],homeWindowSignature='';
let homeTeamLogoRegistry={};
function normalizeHomeLogoTeam(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').replace(/\b(?:f c|c f|s c|a f c|fc|cf|sc|afc|club)\b/g,' ').replace(/\s+/g,' ').trim();}
function trustedHomeTeamLogoUrl(value){try{const u=new URL(String(value||''));const host=u.hostname.toLowerCase();const local=host==='pretchi.github.io'&&/^\/expert-coupon-noca\/data\/team-logos\/[a-z0-9._-]+\.(?:png|svg|webp|jpe?g)$/i.test(u.pathname);const remote=host==='sportscore.com'||host.endsWith('.sportscore.com')||host==='espncdn.com'||host.endsWith('.espncdn.com')||host==='thesportsdb.com'||host.endsWith('.thesportsdb.com');return u.protocol==='https:'&&(local||remote)?u.href:'';}catch{return '';}}
async function applyTeamBadges(rows){
 try{const response=await fetch('./data/sportapi-team-logos.json?v=3',{cache:'no-store'});if(response.ok){const payload=await response.json();homeTeamLogoRegistry=payload&&payload.teams&&typeof payload.teams==='object'?payload.teams:homeTeamLogoRegistry;}}catch{}
 const resolve=(match,side)=>{
  const sport=String(match.sport||'football').toLowerCase();
  const name=normalizeHomeLogoTeam(match[side]);
  const record=(match.source_records||[]).find(row=>String(row.source||'').toLowerCase()==='sportapi.ai');
  const id=match['sportapi_'+side+'_team_id']||record?.[side+'_team_id']||null;
  const valid=entry=>entry&&entry.url&&entry.file&&entry.status!=='generic_logo_rejected'&&normalizeHomeLogoTeam(entry.name)===name;
  const entry=id?homeTeamLogoRegistry[sport+':'+String(id)]:null;
  if(valid(entry))return entry.url;
  const exact=Object.values(homeTeamLogoRegistry).filter(team=>team.sport===sport&&valid(team));
  if(exact.length===1)return exact[0].url;
  const direct=String(match[side+'_badge_url']||'');
  try{
   const u=new URL(direct),host=u.hostname.toLowerCase();
   if(u.protocol!=='https:')return null;
   if(host==='pretchi.github.io'&&u.pathname.includes('/data/team-logos/')){
    const file=u.pathname.split('/').pop(),m=file.match(/^([a-z0-9_-]+)-(\\d+)\\.(?:png|svg|webp|jpe?g)$/i);
    if(!m||m[1].toLowerCase()!==sport)return null;
    const owner=homeTeamLogoRegistry[sport+':'+m[2]];
    return valid(owner)&&owner.url===u.href?u.href:null;
   }
   const trusted=host==='espncdn.com'||host.endsWith('.espncdn.com')||host==='thesportsdb.com'||host.endsWith('.thesportsdb.com')||host==='sportscore.com'||host.endsWith('.sportscore.com');
   return trusted?u.href:null;
  }catch{return null;}
 };
 for(const match of rows){match.home_badge_url=match.home_logo=resolve(match,'home');match.away_badge_url=match.away_logo=resolve(match,'away');}
}
let simulationByMatch=new Map(),simulationCoverage=null,basketballSimulationByMatch=new Map();
let analysisVisibleLimit=80,groqReviewData=null;
let localAiBusy=false;
let groqChatBusy=false,groqChatHistory=[],groqChatMatchId='';
const collapsedDays=new Set();
const MATCHES_PER_BATCH=80;
let visibleMatchLimit=MATCHES_PER_BATCH;
let searchRenderTimer=null;
const searchIndexCache=new WeakMap();
const matchDateFormatter=new Intl.DateTimeFormat('fr-FR',{weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'Africa/Algiers'});
const matchTimeFormatter=new Intl.DateTimeFormat('fr-FR',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Algiers'});
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=d=>{const x=new Date(d);return Number.isNaN(+x)?'Date non précisée':new Intl.DateTimeFormat('fr-FR',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Algiers'}).format(x)};
function competitionInfo(m){
 const country=String(m.country||m.competition_country||'').trim();
 const key=country.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,'and').replace(/[^a-z]+/g,' ').trim();
 const iso={
  'algeria':'DZ','argentina':'AR','australia':'AU','bahrain':'BH','bangladesh':'BD','belgium':'BE','brazil':'BR','cameroon':'CM','cambodia':'KH','canada':'CA','china':'CN','hong kong china':'HK','congo':'CG','cyprus':'CY','democratic republic of the congo':'CD','egypt':'EG','ethiopia':'ET','france':'FR','gabon':'GA','gambia':'GM','ghana':'GH','india':'IN','indonesia':'ID','iran':'IR','iraq':'IQ','ireland':'IE','israel':'IL','italy':'IT','ivory coast':'CI','jamaica':'JM','japan':'JP','jordan':'JO','kuwait':'KW','libya':'LY','malawi':'MW','malaysia':'MY','mali':'ML','mauritania':'MR','mexico':'MX','morocco':'MA','myanmar':'MM','niger':'NE','nigeria':'NG','northern ireland':'GB','oman':'OM','portugal':'PT','qatar':'QA','rwanda':'RW','saudi arabia':'SA','senegal':'SN','sierra leone':'SL','scotland':'GB-SCT','sudan':'SD','syria':'SY','tanzania':'TZ','thailand':'TH','togo':'TG','trinidad and tobago':'TT','tunisia':'TN','turkey':'TR','uganda':'UG','united arab emirates':'AE','united states':'US','england':'GB-ENG','wales':'GB-WLS','vietnam':'VN','zambia':'ZM','spain':'ES'
 };
 const code=iso[key];
 if(code){
  let flag='';
  if(code==='GB-ENG')flag=String.fromCodePoint(0x1F3F4,0xE0067,0xE0062,0xE0065,0xE006E,0xE0067,0xE007F);
  else if(code==='GB-SCT')flag=String.fromCodePoint(0x1F3F4,0xE0067,0xE0062,0xE0073,0xE0063,0xE0074,0xE007F);
  else if(code==='GB-WLS')flag=String.fromCodePoint(0x1F3F4,0xE0067,0xE0062,0xE0077,0xE006C,0xE0073,0xE007F);
  else {const cc=code==='GB'?'GB':code;flag=String.fromCodePoint(...[...cc].map(ch=>0x1F1E6+ch.charCodeAt(0)-65));}
  return {country,flag};
 }
 const c=String(m.competition||'').toLowerCase();
 const rules=[
  [/premier league|championship|league one|league two|fa cup|carabao|efl/,'Angleterre','GB-ENG'],
  [/scottish|scotland/,'Écosse','GB-SCT'],
  [/bundesliga|dfb|germany/,'Allemagne','DE'],
  [/serie a|coppa italia|italy/,'Italie','IT'],
  [/ligue 1|coupe de france|france/,'France','FR'],
  [/la liga|copa del rey|spain/,'Espagne','ES'],
  [/eredivisie|netherlands|dutch/,'Pays-Bas','NL'],
  [/algerian|algeria|ligue professionnelle/,'Algérie','DZ'],
  [/botola|morocco|moroccan/,'Maroc','MA'],
  [/belgian|pro league|jupiler/,'Belgique','BE'],
  [/primeira liga|portugal/,'Portugal','PT'],
  [/mls|united states/,'États-Unis','US'],
  [/liga mx|mexico/,'Mexique','MX'],
  [/saudi|sau\.1/,'Arabie saoudite','SA'],
  [/brazil|brasileirao/,'Brésil','BR'],
  [/argentina|primera division/,'Argentine','AR'],
  [/turkish|super lig/,'Turquie','TR'],
  [/national basketball association|\\\\bnba\\\\b|g league|wnba/,'États-Unis','US'],
  [/argentinian|liga nacional de basquet/,'Argentine','AR'],
  [/acb|liga endesa|spanish basketball/,'Espagne','ES'],
  [/betclic elite|french basketball/,'France','FR']
 ];
 const found=rules.find(([re])=>re.test(c));
 if(!found)return {country:'',flag:''};
 const code2=found[2];
 const flag=code2==='GB-ENG'?String.fromCodePoint(0x1F3F4,0xE0067,0xE0062,0xE0065,0xE006E,0xE0067,0xE007F):code2==='GB-SCT'?String.fromCodePoint(0x1F3F4,0xE0067,0xE0062,0xE0073,0xE0063,0xE0074,0xE007F):String.fromCodePoint(...[...code2].map(ch=>0x1F1E6+ch.charCodeAt(0)-65));
 return {country:found[1],flag};
}
function teamCrestMarkup(url,name){try{const parsed=new URL(String(url||''));const host=parsed.hostname.toLowerCase();const trusted=host==='espncdn.com'||host.endsWith('.espncdn.com')||host==='thesportsdb.com'||host.endsWith('.thesportsdb.com')||host==='sportscore.com'||host.endsWith('.sportscore.com')||host==='pretchi.github.io'||host.endsWith('.github.io');if(parsed.protocol!=='https:'||!trusted)return '';return '<img class="team-crest" src="'+esc(parsed.href)+'" alt="Blason '+esc(name)+'" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.replaceWith(document.createTextNode(this.alt.replace(/^Blason /,&quot;&quot;).split(/\\s+/).slice(0,2).map(x=>x[0]).join(&quot;&quot;).toUpperCase()))">';}catch{return '';}}
function teamMarkup(name,country,flag,align,logo){const crest=teamCrestMarkup(logo,name);const symbol=flag?'<span class="flag" role="img" aria-label="'+esc(country||'Pays non confirmé')+'" title="'+esc(country||'Pays non confirmé')+'">'+esc(flag)+'</span>':'<span class="flag flag-missing" aria-hidden="true">🌐</span>';return '<div class="team '+align+'"><span class="teamhead">'+(crest||symbol)+'<span class="teamname">'+esc(name)+'</span></span>'+(country?'<small class="teamcountry">'+esc(country)+'</small>':'<small class="teamcountry">Pays à confirmer</small>')+'</div>';}
function competitionMarkup(m){
 const info=competitionInfo(m);
 return '<span class="competition">'+(info.flag?'<span class="competition-flag" title="'+esc(info.country)+'">'+info.flag+'</span>':'')+'<span class="competition-name">'+esc(m.competition||m.sport)+'</span></span>';
}
function valid(m){const hasSource=Boolean(/^https?:\/\//i.test(m?.source_url||'')||(Array.isArray(m?.source_records)&&m.source_records.some(x=>/^https?:\/\//i.test(x?.source_url||x?.url||''))));return m&&hasSource&&typeof m.home==='string'&&typeof m.away==='string'&&m.home.trim()&&m.away.trim()&&typeof m.sport==='string'&&m.sport.trim()&&m.date&&Number.isFinite(Date.parse(m.date));}
function priorityScore(m){
 const now=Date.now(),kick=Date.parse(m.date),hours=(kick-now)/3600000;
 if(m.status!=='upcoming'||!Number.isFinite(kick)||hours<0)return 0;
 let score=0;
 if(m.source)score+=2;
 if(m.venue)score+=1;
 if(m.home_country&&m.away_country)score+=1;
 if(hours<=72)score+=2;else if(hours<=168)score+=1;
 return score;
}
function dayKey(value){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Algiers',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value));const get=t=>parts.find(p=>p.type===t)?.value||'';return get('year')+'-'+get('month')+'-'+get('day');}
function dayTitle(key){const [y,mo,d]=key.split('-').map(Number);return new Intl.DateTimeFormat('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Africa/Algiers'}).format(new Date(Date.UTC(y,mo-1,d,12)));}
function dayShort(key){const [y,mo,d]=key.split('-').map(Number);return {weekday:new Intl.DateTimeFormat('fr-FR',{weekday:'short',timeZone:'Africa/Algiers'}).format(new Date(Date.UTC(y,mo-1,d,12))),date:new Intl.DateTimeFormat('fr-FR',{day:'2-digit',month:'short',timeZone:'Africa/Algiers'}).format(new Date(Date.UTC(y,mo-1,d,12)))};}
function timeLabel(value){return matchTimeFormatter.format(new Date(value));}
function searchableText(m){
 let cached=searchIndexCache.get(m);
 if(cached!==undefined)return cached;
 cached=[m.home,m.away,m.competition,m.sport,m.home_country,m.away_country,m.venue,m.date,m.kickoff_local].filter(Boolean).join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr');
 searchIndexCache.set(m,cached);
 return cached;
}
function matchEndTimestamp(m){
 const candidates=[m.end_datetime,m.end_time,m.actual_end_time,m.finished_at,m.completed_at,m.match_end,m.end_timestamp,m.endDateTime];
 for(const value of candidates){
  if(value===null||value===undefined||value==='')continue;
  const timestamp=typeof value==='number'?(value<1e12?value*1000:value):Date.parse(String(value));
  if(Number.isFinite(timestamp))return timestamp;
 }
 return null;
}
function effectiveStatus(m){
 const providerStatus=String(m.status||'unknown').toLowerCase();
 const now=Date.now(),kickoff=Date.parse(m.date),endTime=matchEndTimestamp(m);
 if(['finished','complete','completed','ended','after','ft'].includes(providerStatus))return 'finished';
 if(['live','in_progress','playing','1h','2h','ht','extra_time','penalties'].includes(providerStatus))return 'live';
 if(Number.isFinite(endTime)&&endTime<=now)return 'finished';
 if(providerStatus==='upcoming'&&Number.isFinite(kickoff)){
  if(kickoff>now)return 'upcoming';
  // Après le coup d'envoi, conserver la rencontre uniquement si sa fin prévue/réelle est fournie et encore future.
  if(Number.isFinite(endTime)&&endTime>now)return 'upcoming';
 }
 // Ne jamais déclarer un match terminé sur la seule base de sa date ou de son coup d'envoi.
 return 'unconfirmed';
}
function normalizeCompetitionName(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr').replace(/&/g,'and').replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();}
function filtered(){
 const now=Date.now(),limit=now+24*60*60*1000;
 const selectedKeys=new Set([selectedCompetition,...selectedCompetitionAliases].map(normalizeCompetitionName).filter(Boolean));
 const hasSelectedCompetition=selectedKeys.size>0;
 return all.filter(m=>{
  const currentStatus=effectiveStatus(m),kickoff=Date.parse(m.date);
  // Un championnat sélectionné prime sur le filtre sport : les événements du menu
  // transmettent déjà le sport, mais certains championnats peuvent être classés
  // différemment par les sources ajoutées au calendrier.
  const matchesSport=hasSelectedCompetition||sport==='all'||m.sport===sport;
  const matchesCompetition=!hasSelectedCompetition||[m.competition,...(Array.isArray(m.competition_aliases)?m.competition_aliases:[])].some(name=>selectedKeys.has(normalizeCompetitionName(name)));
  const terms=searchQuery.split(/\s+/).filter(Boolean);
  const matchesSearch=!terms.length||terms.every(term=>searchableText(m).includes(term));
  const visibleStatus=hasSelectedCompetition?currentStatus!=='finished'&&kickoff>now-6*60*60*1000:currentStatus==='upcoming';
  if(!visibleStatus||!Number.isFinite(kickoff)||!matchesSport||!matchesCompetition||!matchesSearch)return false;
  return hasSelectedCompetition||searchQuery?kickoff>now:kickoff<=limit;
 }).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
}
function sourceConfirmationCount(m){
 const calendarCount=Number(m.independent_source_count)||0;
 const calendarDomains=Array.isArray(m.source_domains)?m.source_domains.length:0;
 if(calendarCount||calendarDomains)return Math.max(calendarCount,calendarDomains);
 const records=Array.isArray(m.source_records)?m.source_records:[];
 const domains=[...new Set(records.filter(record=>String(record.source||'').toLowerCase()!=='sporting events'&&!String(record.independence||'').includes('unverified')).map(record=>{
  try{const host=new URL(record.source_url||record.url||'').hostname.toLowerCase();const normalizedHost=host.startsWith('www.')?host.slice(4):host;return normalizedHost.includes('espn.')?'espn.com':normalizedHost;}catch{return null;}
 }).filter(Boolean))];
 return domains.length;
}
function sourceConfirmationMarkup(m){
 const count=sourceConfirmationCount(m);
 return count>=2?count+' sources distinctes':count===1?'1 source · à recouper':'Source non confirmée';
}
function hasVerifiedStatValue(value,key=''){
 if(value===null||value===undefined)return false;
 const statKey=/(goal|but|point|shot|tir|corner|carton|card|foul|faute|possession|rebound|assist|pass|save|tackle|offside|xg|expected|average|per_match|percent|rate|score|run|wicket|ace|break|set|serve|return|block|steal|turnover|free_throw|three_point)/i.test(key);
 if(typeof value==='number')return statKey&&Number.isFinite(value);
 if(typeof value==='string')return statKey&&value.trim()!==''&&Number.isFinite(Number(value));
 if(Array.isArray(value))return value.some(item=>hasVerifiedStatValue(item,key));
 if(typeof value==='object')return Object.entries(value).some(([childKey,childValue])=>hasVerifiedStatValue(childValue,childKey));
 return false;
}
function matchDataIndicators(m){
 const stats=m?.statistics||{},basket=m?.basketball_analysis||{},event=m?.event_statistics;
 const hasStats=Boolean(m?.statistics_available)||hasVerifiedStatValue(stats)||hasVerifiedStatValue(basket)||hasVerifiedStatValue(event)||hasVerifiedStatValue(m?.verified_statistics);
 const simulation=typeof findFootballSimulation==='function'?findFootballSimulation(m):null;
 const eventMarkets=Array.isArray(m?.event_prediction_markets?.markets)&&m.event_prediction_markets.markets.length>0;
 const hasPrediction=Boolean(m?.prediction_available)||!!simulation||m?.prediction?.status==='available'||basket.status==='available'||eventMarkets;
 return {hasStats,hasPrediction};
}
function matchCard(m,i){
 const info=competitionInfo(m),state=({upcoming:'À venir',live:'En direct',finished:'Terminée'})[m.status]||'Statut inconnu';
 const sourceCount=sourceConfirmationCount(m);
 const indicators=matchDataIndicators(m);
 const indicatorsHtml=(indicators.hasStats?'<span class="home-data-flag">STATISTIQUES</span>':'')+(indicators.hasPrediction?'<span class="home-prediction-flag">PRONOSTICS</span>':'');
 const crest=(url,name,flag,country)=>{
  const fallback='<span class="home-team-fallback" title="Logo non disponible">'+esc(String(name||'?').trim().split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0]).join('').toUpperCase())+'</span>';
  const value=String(url||'');
  if(!/^https:\/\/pretchi\.github\.io\/expert-coupon-noca\/data\/team-logos\/[a-z0-9._-]+\.(?:png|svg|webp|jpe?g)$/i.test(value))return fallback;
  return '<img class="team-crest home-verified-crest" src="'+esc(value)+'" alt="Logo '+esc(name)+'" loading="eager" decoding="async">';
 };
 const homeLogo=crest(m.home_badge_url||m.home_logo||m.home_sportapi_logo,m.home,m.home_flag,m.home_country);
 const awayLogo=crest(m.away_badge_url||m.away_logo||m.away_sportapi_logo,m.away,m.away_flag,m.away_country);
 return '<button type="button" class="analysis-tile home-analysis-tile '+(indicators.hasStats&&indicators.hasPrediction?'home-complete-evidence':'')+'" data-home-match-id="'+esc(m.id)+'" aria-label="Ouvrir la fiche de '+esc(m.home)+' contre '+esc(m.away)+'"><span class="analysis-tile-top"><span>'+esc(info.flag||'🏟️')+' '+esc(m.competition||m.sport)+'</span><b>'+esc(timeLabel(m.date))+'</b></span><span class="analysis-tile-teams home-analysis-teams"><span class="home-analysis-team">'+homeLogo+'<strong>'+esc(m.home)+'</strong></span><i>VS</i><span class="home-analysis-team">'+awayLogo+'<strong>'+esc(m.away)+'</strong></span></span>'+ (indicatorsHtml?'<span class="home-data-indicators">'+indicatorsHtml+'</span>':'') +'<span class="analysis-tile-signal">'+esc(state)+'</span><span class="analysis-tile-bottom"><span>'+sourceCount+' source(s) recensée(s)</span><small>'+esc(matchDateFormatter.format(new Date(m.date)))+' · '+esc(timeLabel(m.date))+' · Toucher pour ouvrir la fiche</small></span></button>';
}

function groqMatchMarkup(match){
 const report=groqReviewData||{};
 const id=String(match?.id??match?.match_id??'');
 const reviewed=(Array.isArray(report.reviewed_matches)?report.reviewed_matches:[]).find(item=>String(item.match_id)===id);
 const legacy=String(report.match_id||'')===id?report:null;
 const orders=(Array.isArray(report.orders)?report.orders:[]).filter(item=>String(item.match_id)===id);
 const missing=Array.isArray(reviewed?.missing_evidence)?reviewed.missing_evidence:[];
 const pending=Array.isArray(reviewed?.already_pending_agent_tasks)?reviewed.already_pending_agent_tasks:[];
 const reviewText=legacy?.review||'';
 const stamp=report.generated_at?' · mise à jour '+fmt(report.generated_at):'';
 const state=reviewed?'Match examiné par Groq':legacy?'Ancien avis Groq disponible':'Aucun rapport Groq publié pour cette rencontre';
 const missingHtml=missing.length?'<ul>'+missing.map(item=>'<li>'+esc(item)+'</li>').join('')+'</ul>':'';
 const ordersHtml=orders.length?'<div class="prediction-subtitle">Missions Groq transmises</div><ul>'+orders.map(item=>'<li><b>'+esc(item.assigned_agent||'Agent')+'</b> · '+esc(item.task||'Mission non précisée')+' <small>('+esc(item.status||'en attente')+')</small></li>').join('')+'</ul>':'';
 const pendingHtml=pending.length?'<div class="prediction-subtitle">Missions déjà en attente</div><ul>'+pending.map(item=>'<li>'+esc(item.agent||'Agent')+' · '+esc(item.task||'Mission')+' ('+esc(item.status||'en attente')+')</li>').join('')+'</ul>':'';
 const overview=reviewed?.missing_evidence?.length?'Groq a identifié '+missing.length+' lacune(s) dans les nouvelles données collectées.':reviewed?'Aucune lacune listée dans le rapport reçu.':'';
 if(!reviewed&&!legacy&&!orders.length)return '<section class="prediction-panel groq-coordination-panel"><div class="prediction-headline"><h5>COORDINATION GROQ</h5><span class="prediction-confidence">En attente</span></div><p class="prediction-note">'+esc(state)+'. Cette fiche ne doit pas être considérée comme contrôlée par Groq.</p></section>';
 return '<section class="prediction-panel groq-coordination-panel"><div class="prediction-headline"><h5>COORDINATION GROQ</h5><span class="prediction-confidence">'+(orders.length?'Missions émises':reviewed?'Fiche examinée':'Avis existant')+'</span></div><p>'+esc(state)+esc(stamp)+'</p>'+(overview?'<p>'+esc(overview)+'</p>':'')+(missingHtml?'<div class="prediction-subtitle">Informations manquantes repérées</div>'+missingHtml:'')+ordersHtml+pendingHtml+(reviewText?'<div class="prediction-subtitle">Avis Groq enregistré</div><p class="prediction-note">'+esc(reviewText).replace(/\n/g,'<br>')+'</p>':'')+'<p class="prediction-note">Les missions indiquent des recherches à effectuer. Elles ne prouvent pas que les données ont déjà été récupérées ou vérifiées.</p></section>';
}
function footballEvidenceMarkup(m){
 const h=m?.statistics?.home||{},a=m?.statistics?.away||{},h2h=m?.head_to_head||{};
 const verified=m?.verified_statistics||{};
 const vh=verified.home||{},va=verified.away||{};
 const n=x=>x===null||x===undefined||x===''?'—':Number.isFinite(Number(x))?Number(x).toFixed(2):'—';
 const pct=x=>x===null||x===undefined||x===''?'—':Number.isFinite(Number(x))?Number(x).toFixed(1)+'%':'—';
 if(!h.sample_size&&!a.sample_size&&!h2h.sample_size&&!vh.sample_size&&!va.sample_size)return '';
 const half=s=>s?.sample_size?'<small>Mi-temps · '+esc(s.sample_size)+' matchs : '+n(s.average_goals_for)+' but(s) marqués et '+n(s.average_goals_against)+' encaissés en 1re période · '+n(s.second_half_goals_for)+' / '+n(s.second_half_goals_against)+' en 2e période</small>':'<small>Données de mi-temps : non disponibles dans cet échantillon.</small>';
 const team=(name,s)=>'<div class="prediction-form-row"><strong>'+esc(name)+'</strong><small>'+esc(s.sample_size??0)+' résultats récents · '+esc(s.archive_sample_size??0)+' issus des archives vérifiées · '+esc(s.source_count??0)+' source(s)</small><small>'+esc(s.wins??0)+' V / '+esc(s.draws??0)+' N / '+esc(s.losses??0)+' D · victoire '+pct(s.win_rate)+'</small><small>'+n(s.average_goals_for)+' but(s) marqués / match · '+n(s.average_goals_against)+' encaissés · total moyen '+n(s.average_total_goals)+'</small><small>BTTS '+pct(s.both_teams_scored_rate)+' · clean sheets '+pct(s.clean_sheet_rate)+' · +2,5 buts '+pct(s.over_2_5_rate)+'</small><small>Domicile : '+esc(s.venue_split?.home?.sample_size??0)+' matchs · '+n(s.venue_split?.home?.average_goals_for)+' pour / '+n(s.venue_split?.home?.average_goals_against)+' contre</small><small>Extérieur : '+esc(s.venue_split?.away?.sample_size??0)+' matchs · '+n(s.venue_split?.away?.average_goals_for)+' pour / '+n(s.venue_split?.away?.average_goals_against)+' contre</small>'+half(s.half_time)+'</div>';
 const recent=(m.recent_results||[]).map(section=>'<div class="prediction-form-row"><strong>'+esc(section.team||'Équipe')+' · résultats utilisés</strong><div class="prediction-score-list">'+(section.results||[]).slice(0,5).map(row=>{
  const date=Number.isFinite(Date.parse(row.date))?new Intl.DateTimeFormat('fr-FR',{day:'2-digit',month:'short',timeZone:'Africa/Algiers'}).format(new Date(row.date)):'Date —';
  return '<span class="prediction-score-chip">'+esc(date)+' · '+esc(row.opponent||'Adversaire —')+' · '+esc(row.goals_for)+'–'+esc(row.goals_against)+' · '+esc(row.result||'—')+(row.archived?' · archive':'')+'</span>';
 }).join('')+'</div></div>').join('');
 const h2hBlock=h2h.sample_size?'<div class="prediction-subtitle">Confrontations directes vérifiées</div><div class="prediction-form-row"><strong>'+esc(h2h.sample_size)+' rencontre(s) retrouvée(s)</strong><small>'+esc(h2h.home_team_record?.wins??0)+' victoire(s) '+esc(m.home)+' · '+esc(h2h.home_team_record?.draws??0)+' nul(s) · '+esc(h2h.home_team_record?.losses??0)+' victoire(s) '+esc(m.away)+'</small><div class="prediction-score-list">'+(h2h.matches||[]).slice(0,5).map(row=>'<span class="prediction-score-chip">'+esc(new Intl.DateTimeFormat('fr-FR',{day:'2-digit',month:'short',year:'numeric',timeZone:'Africa/Algiers'}).format(new Date(row.date)))+' · '+esc(row.home)+' '+esc(row.home_score)+'–'+esc(row.away_score)+' '+esc(row.away)+'</span>').join('')+'</div></div>':'<div class="prediction-subtitle">Confrontations directes</div><p class="prediction-note">Aucune confrontation commune vérifiée dans les données disponibles.</p>';
 const urls=[...new Set([...(h.source_urls||[]),...(a.source_urls||[])])].slice(0,4);
 const sources=urls.length?'<div class="prediction-subtitle">Sources des résultats</div><div class="prediction-score-list">'+urls.map((url,i)=>'<a class="prediction-score-chip" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Source '+(i+1)+' ↗</a>').join('')+'</div>':'';
 const labels={totalShots:'Tirs totaux',shotsOnTarget:'Tirs cadrés',shotPct:'Précision des tirs',crossPct:'Précision des centres',tacklePct:'Réussite des tacles',effectiveClearance:'Dégagements efficaces',wonCorners:'Corners',foulsCommitted:'Fautes commises',yellowCards:'Cartons jaunes',redCards:'Cartons rouges',offsides:'Hors-jeu',saves:'Arrêts',totalTackles:'Tacles',interceptions:'Interceptions',blockedShots:'Tirs bloqués',totalPasses:'Passes',accuratePasses:'Passes réussies',passPct:'Précision des passes',totalCrosses:'Centres',accurateCrosses:'Centres réussis',totalClearance:'Dégagements',effectiveTackles:'Tacles réussis',totalLongBalls:'Longs ballons',accurateLongBalls:'Longs ballons réussis',longballPct:'Précision des longs ballons',penaltyKickShots:'Tirs de penalty',penaltyKickGoals:'Buts sur penalty',firstHalfGoals:'Buts en première mi-temps',secondHalfGoals:'Buts en deuxième mi-temps'};
 const verifiedTeam=(name,s)=>{
  const metrics=Object.entries(s?.metrics||{}).filter(([,v])=>v&&Number.isFinite(Number(v.average))&&Number(v.sample_size)>0).slice(0,15);
  if(!metrics.length)return '<div class="prediction-form-row"><strong>'+esc(name)+'</strong><small>Aucune statistique événementielle vérifiée disponible pour cette équipe.</small></div>';
  const sourceNames=[...new Set(s.sources||[])].map(x=>x==='unknown'?'non vérifié':x);
  const sourceUrls=[...new Set(metrics.flatMap(([,v])=>v.source_urls||[]))].slice(0,3);
  return '<div class="prediction-form-row"><strong>'+esc(name)+'</strong><small>Échantillon : '+esc(s.sample_size??0)+' matchs · Sources : '+esc(sourceNames.join(', ')||'non précisées')+'</small><div class="prediction-score-list">'+metrics.map(([key,v])=>'<span class="prediction-score-chip">'+esc(labels[key]||key)+' : <b>'+n(v.average)+'</b> · '+esc(v.sample_size)+' matchs</span>').join('')+'</div>'+(sourceUrls.length?'<small>Références : '+sourceUrls.map((url,i)=>'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Source '+(i+1)+'</a>').join(' · ')+'</small>':'')+'</div>';
 };
 const verifiedBlock=(vh.sample_size||va.sample_size)?'<div class="prediction-subtitle">Statistiques événementielles vérifiées · données brutes agrégées</div><div class="prediction-form-grid">'+verifiedTeam(m.home,vh)+verifiedTeam(m.away,va)+'</div>':'';
 return '<div class="prediction-subtitle">Comparaison statistique détaillée · résultats vérifiés</div><div class="prediction-form-grid">'+team(m.home,h)+team(m.away,a)+'</div><div class="prediction-subtitle">Échantillon récent réellement utilisé</div><div class="prediction-form-grid">'+recent+'</div>'+h2hBlock+sources+verifiedBlock;
}

function predictionMarkup(m){
 if(m?.sport==='cricket'){
  const live=m.status==='live',hasScore=Boolean(m.home_score||m.away_score);
  const updated=m.verified_at?fmt(m.verified_at):'heure non communiquée';
  const scoreBlock=hasScore?'<div class="prediction-grid prediction-grid-main"><div><small>'+esc(m.home)+'</small><b>'+esc(m.home_score||'—')+'</b></div><div><small>'+esc(m.away)+'</small><b>'+esc(m.away_score||'—')+'</b></div></div>':'';
  return '<section class="prediction-panel"><div class="prediction-headline"><h5>CRICKET · '+(live?'SIGNALÉ EN DIRECT':'RENCONTRE PROGRAMMÉE')+'</h5><span class="prediction-confidence">ESPN</span></div><div class="prediction-lead"><span>'+esc(m.competition||'Cricket')+'</span><strong>'+esc(m.round||'Rencontre programmée')+'</strong><small>Format : '+esc(m.cricket_event_type||'non communiqué')+' · '+esc(m.venue||'Lieu non communiqué')+'</small></div>'+scoreBlock+'<p class="prediction-note">'+(m.status_detail?'Statut ESPN : '+esc(m.status_detail)+'. ':'')+'Score et statut relevés le '+esc(updated)+'. Le modèle cricket attend encore des historiques et scorecards suffisants ; aucun pronostic artificiel n’est affiché.</p></section>';
 }
 if(m?.sport==='tennis'){
  return '<section class="prediction-panel"><h5>ANALYSE TENNIS · EN ATTENTE</h5><p class="prediction-note">Le match est recensé. L’analyse attend des données vérifiées sur la surface, le classement et la forme récente des joueurs avant toute projection.</p></section>';
 }
 const basketball=m?.basketball_analysis||basketballSimulationByMatch.get(String(m.id));
 if(m?.sport==='basketball'){
  const sample=basketball?.sample||{},home=basketball?.home||{},away=basketball?.away||{},projection=basketball?.projection;
  const bm=basketball?.markets||{},eventMarkets=bm.event_statistics||[];
  const eventLines=rows=>(rows||[]).map(x=>'<span class="prediction-score-chip">Plus '+esc(x.line)+' : <b>'+Number(x.over_percent).toFixed(1)+'%</b> · Moins '+Number(x.under_percent).toFixed(1)+'%</span>').join('');
  const eventStatsMarkup=eventMarkets.map(item=>'<div class="market"><strong>'+esc(item.label)+'</strong><small>'+esc(m.home)+' : '+(item.home?.expected==null?'—':Number(item.home.expected).toFixed(1))+'/match · '+esc(m.away)+' : '+(item.away?.expected==null?'—':Number(item.away.expected).toFixed(1))+'/match · échantillons '+esc(item.home?.sample_size||0)+' / '+esc(item.away?.sample_size||0)+' · confiance '+esc(item.confidence||'limitée')+'</small>'+(item.total?'<small>Total attendu : '+Number(item.expected_total).toFixed(1)+'</small><div class="prediction-score-list">'+eventLines(item.total.lines)+'</div>':'<small>Total non calculé : moyenne manquante pour une équipe.</small>')+'<small>Seuils '+esc(m.home)+'</small><div class="prediction-score-list">'+eventLines(item.home?.lines)+'</div><small>Seuils '+esc(m.away)+'</small><div class="prediction-score-list">'+eventLines(item.away?.lines)+'</div></div>').join('');
  if(!projection||!Number.isFinite(Number(projection.home_points))||!Number.isFinite(Number(projection.away_points))) {
   if(eventStatsMarkup)return '<section class="prediction-panel"><div class="prediction-headline"><h5>PRONOSTICS STATISTIQUES BASKET</h5><span class="prediction-confidence">'+esc(basketball.confidence||'très limitée').toUpperCase()+'</span></div><p class="prediction-note">Les données événementielles vérifiées permettent ces marchés, mais l’historique des scores ne permet pas encore une projection du vainqueur.</p>'+eventStatsMarkup+'</section>';
   return '<section class="prediction-panel"><h5>ANALYSE BASKET · EN ATTENTE</h5><div class="prediction-wait">'+esc(sample.home??0)+' résultats récents pour '+esc(m.home)+' · '+esc(sample.away??0)+' pour '+esc(m.away)+'.</div><p class="prediction-note">La projection exploratoire est publiée dès un résultat terminé et vérifié pour chaque équipe; la confiance reste très faible si l’échantillon est réduit.</p></section>';
  }
  const n=x=>x===null||x===undefined||x===''?'—':Number.isFinite(Number(x))?Number(x).toFixed(1):'—';
  const pct=x=>x===null||x===undefined||x===''?'—':Number.isFinite(Number(x))?Number(x).toFixed(1)+'%':'—';
  const lean=projection.lean==='avantage_domicile'?'Avantage domicile':projection.lean==='avantage_exterieur'?'Avantage extérieur':'Match serré';
  const trends=s=>(s.total_thresholds||[]).map(t=>'<span class="prediction-score-chip">+ '+(t.threshold??t.line)+' pts <b>'+pct(Number(t.over_rate)*100)+'</b></span>').join('');
  const recentGames=s=>(s.recent_results||[]).slice(0,5).map(item=>{
   const date=Number.isFinite(Date.parse(item.date))?new Intl.DateTimeFormat('fr-FR',{day:'2-digit',month:'short',timeZone:'Africa/Algiers'}).format(new Date(item.date)):'Date non communiquée';
   const score=Number.isFinite(Number(item.points_for))&&Number.isFinite(Number(item.points_against))?item.points_for+' – '+item.points_against:'score indisponible';
   return '<span class="prediction-score-chip">'+esc(date)+' · '+esc(item.opponent)+' · '+esc(score)+' · '+esc(item.result)+'</span>';
  }).join('');
  const splitLine=s=>'<small>Domicile : '+n(s.venue_split?.home?.average_points_for)+' pour / '+n(s.venue_split?.home?.average_points_against)+' contre · Extérieur : '+n(s.venue_split?.away?.average_points_for)+' pour / '+n(s.venue_split?.away?.average_points_against)+' contre</small>';
  const teamCard=(name,s)=>'<div class="prediction-form-row"><strong>'+esc(name)+'</strong><span class="prediction-form-code">'+esc(s.last5?.form||'—')+'</span><small>'+esc(s.last5?.wins??0)+' V / '+esc(s.last5?.losses??0)+' D sur les 5 derniers · '+pct(s.last5?.win_rate)+' de victoires récentes</small><small>'+esc(s.wins??0)+' V / '+esc(s.losses??0)+' D au total · '+pct(s.win_rate)+' de victoires</small><small>'+n(s.average_points_for)+' pts marqués · '+n(s.average_points_against)+' encaissés · différentiel '+n(s.average_point_difference)+'</small><small>'+esc(s.sample_size??0)+' matchs · '+esc(s.venue_split?.home?.sample_size??0)+' domicile / '+esc(s.venue_split?.away?.sample_size??0)+' extérieur</small>'+splitLine(s)+'<small>Résultats récents vérifiés</small><div class="prediction-score-list">'+recentGames(s)+'</div><small>Fréquence des totaux par seuil</small><div class="prediction-score-list">'+trends(s)+'</div><small>Moyenne du total de points : '+n(s.average_total_points)+'</small></div>';
  const basketballMarketMarkup=(bm.result?'<div class="prediction-subtitle">Probabilité du vainqueur</div><div class="prediction-grid"><div><small>'+esc(m.home)+' gagne</small><b>'+pct(bm.result.home_win_percent)+'</b></div><div><small>'+esc(m.away)+' gagne</small><b>'+pct(bm.result.away_win_percent)+'</b></div></div>':'')+
   (bm.totals?.length?'<div class="prediction-subtitle">Totaux de points</div><div class="prediction-grid">'+bm.totals.map(x=>'<div><small>Total '+esc(x.line)+' points</small><b>Plus '+pct(x.over_percent)+'</b><small>Moins '+pct(x.under_percent)+'</small></div>').join('')+'</div>':'')+
   (bm.spreads?.length?'<div class="prediction-subtitle">Handicaps</div><div class="prediction-grid">'+bm.spreads.map(x=>'<div><small>'+esc(m.home)+' handicap '+esc(x.home_handicap)+'</small><b>'+pct(x.home_cover_percent)+'</b><small>'+esc(m.away)+' couvre : '+pct(x.away_cover_percent)+'</small></div>').join('')+'</div>':'')+
   (bm.team_totals?'<div class="prediction-subtitle">Points par équipe</div><div class="prediction-grid">'+['home','away'].map(side=>(bm.team_totals[side]||[]).map(x=>'<div><small>'+(side==='home'?esc(m.home):esc(m.away))+' · '+esc(x.line)+' points</small><b>Plus '+pct(x.over_percent)+'</b><small>Moins '+pct(x.under_percent)+'</small></div>').join('')).join('')+'</div>':'')+(eventStatsMarkup?'<div class="prediction-subtitle">Autres statistiques et marchés spécifiques au basket</div>'+eventStatsMarkup:'');
  return '<section class="prediction-panel"><div class="prediction-headline"><h5>ANALYSE STATISTIQUE BASKET</h5><span class="prediction-confidence">'+esc(basketball.confidence||'limitée').toUpperCase()+'</span></div><div class="prediction-lead"><span>Lecture de la projection</span><strong>'+lean+'</strong><small>Modèle basket distinct · sans cotes ni données de bookmakers</small><small>'+esc(basketball.agent_opinion?.status==="published"?(basketball.agent_opinion.rationale||"Avis autonome du simulateur."):"Avis en attente de données vérifiées.")+'</small></div><div class="prediction-grid prediction-grid-main"><div><small>'+esc(m.home)+' · points projetés</small><b>'+n(projection.home_points)+'</b></div><div><small>'+esc(m.away)+' · points projetés</small><b>'+n(projection.away_points)+'</b></div><div><small>Total projeté</small><b>'+n(projection.total_points)+'</b></div><div><small>Écart projeté</small><b>'+n(projection.home_margin)+'</b></div></div><div class="prediction-subtitle">Forme et statistiques récentes</div><div class="prediction-form-grid">'+teamCard(m.home,home)+teamCard(m.away,away)+'</div>'+basketballMarketMarkup+'<p class="prediction-note">Échantillon : '+esc(sample.home??0)+' matchs pour '+esc(m.home)+' dont '+esc(sample.home_at_home??0)+' à domicile · '+esc(sample.away??0)+' pour '+esc(m.away)+' dont '+esc(sample.away_away??0)+' à l’extérieur. '+esc(basketball.note||'Projection indicative, non garantie.')+'</p></section>';
 }
 const p=m?.prediction||{},sample=p.sample||{},v=p.probabilities||{},g=p.expected_goals||{},form=p.form_comparison||{};
 const pct=x=>Number.isFinite(Number(x))?Number(x).toFixed(1)+'%':'—',val=x=>Number.isFinite(Number(x))?Number(x).toFixed(2):'—';
 const bar=(label,value)=>{const n=Number(value),w=Number.isFinite(n)?Math.max(0,Math.min(100,n)):0;return '<div class="prediction-bar-row"><span>'+label+'</span><b>'+pct(value)+'</b><i><em style="width:'+w+'%"></em></i></div>';};
 if(p.status!=='available')return (typeof findFootballSimulation==='function'&&findFootballSimulation(m))?'':'<section class="prediction-panel"><h5>PRONOSTIC STATISTIQUE</h5><div class="prediction-wait">Données insuffisantes · '+esc(sample.home??0)+' résultats pour la première équipe et '+esc(sample.away??0)+' pour la seconde.</div><p class="prediction-note">'+esc(p.message||'Le modèle attend des résultats vérifiés avant de calculer une estimation.')+'</p></section>';
 const lean=p.statistical_lean||{},top=(p.top_scores||[]).map(x=>'<span class="prediction-score-chip">'+esc(x.score)+' <b>'+pct(x.probability)+'</b></span>').join('');
 const formRow=(team,name)=>'<div class="prediction-form-row"><strong>'+esc(name)+'</strong><span class="prediction-form-code">'+esc(team?.last5||'—')+'</span><small>'+esc(team?.points_last5??'—')+' pts / 15 · '+val(team?.goals_for_last5)+' buts marqués / match · '+val(team?.goals_against_last5)+' encaissés</small></div>';
 const extra=p.extended_markets||{};
 const marketCards=(rows,labelKey,valueKey='probability_percent')=>(rows||[]).map(row=>'<div><small>'+esc(row[labelKey])+'</small><b>'+pct(row[valueKey])+'</b></div>').join('');
 const totalCards=(rows)=>(rows||[]).map(row=>'<div><small>Total '+esc(row.line)+' · +</small><b>'+pct(row.over_percent)+'</b><small>Moins · '+pct(row.under_percent)+'</small></div>').join('');
 const extraMarkup=Object.keys(extra).length?'<details class="prediction-extra-markets"><summary>Afficher tous les marchés supplémentaires calculés</summary><div class="prediction-subtitle">Totaux de buts · lignes 0,5 à 5,5</div><div class="prediction-grid">'+totalCards(extra.total_goals)+'</div><div class="prediction-subtitle">Buts par équipe</div><div class="prediction-grid">'+totalCards((extra.home_team_goals||[]).map(x=>({...x,line:m.home+' · '+x.line})))+totalCards((extra.away_team_goals||[]).map(x=>({...x,line:m.away+' · '+x.line})))+'</div><div class="prediction-subtitle">Double chance et remboursé si nul</div><div class="prediction-grid">'+marketCards(extra.double_chance,'selection')+marketCards(extra.draw_no_bet,'selection')+'</div><div class="prediction-subtitle">Buts, clean sheet et victoire sans encaisser</div><div class="prediction-grid">'+marketCards(extra.both_teams_score,'selection')+marketCards(extra.clean_sheet,'selection')+marketCards(extra.win_to_nil,'selection')+'</div><div class="prediction-subtitle">Répartition des buts et marges</div><div class="prediction-grid">'+marketCards(extra.total_goals_bands,'range')+marketCards(extra.winning_margin,'margin')+marketCards(extra.result_and_btts,'selection')+'</div><div class="prediction-subtitle">Top 10 des scores exacts</div><div class="prediction-score-list">'+(extra.most_likely_scores||[]).map(x=>'<span class="prediction-score-chip">'+esc(x.score)+' <b>'+pct(x.probability_percent)+'</b></span>').join('')+'</div></details>':'';
 return '<section class="prediction-panel"><div class="prediction-headline"><h5>PRONOSTIC STATISTIQUE APPROFONDI</h5><span class="prediction-confidence">'+esc(p.confidence||'limitée').toUpperCase()+'</span></div><div class="prediction-lead"><span>Tendance statistique principale</span><strong>'+esc(({home_win:'Victoire à domicile',draw:'Match nul',away_win:'Victoire à l’extérieur'})[lean.outcome]||'Équilibre')+'</strong><small>'+pct(lean.probability)+' · écart avec la deuxième issue : '+pct(lean.margin_vs_second)+'</small></div><div class="prediction-grid prediction-grid-main"><div><small>'+esc(m.home)+' · buts attendus</small><b>'+val(g.home)+'</b></div><div><small>'+esc(m.away)+' · buts attendus</small><b>'+val(g.away)+'</b></div><div><small>Total attendu</small><b>'+val(g.total)+'</b></div><div><small>Score le plus probable</small><b class="prediction-score">'+esc(p.most_likely_score||'—')+'</b></div></div><div class="prediction-subtitle">Probabilités 1N2</div>'+bar('Victoire '+esc(m.home),v.home_win)+bar('Match nul',v.draw)+bar('Victoire '+esc(m.away),v.away_win)+'<div class="prediction-subtitle">Buts et marchés de total</div><div class="prediction-grid"><div><small>Plus de 1,5 but</small><b>'+pct(v.over_1_5)+'</b></div><div><small>Plus de 2,5 buts</small><b>'+pct(v.over_2_5)+'</b></div><div><small>Plus de 3,5 buts</small><b>'+pct(v.over_3_5)+'</b></div><div><small>Moins de 2,5 buts</small><b>'+pct(v.under_2_5)+'</b></div><div><small>Les deux marquent</small><b>'+pct(v.both_teams_score)+'</b></div><div><small>Au moins une équipe muette</small><b>'+pct(100-Number(v.both_teams_score))+'</b></div></div><div class="prediction-subtitle">Options complémentaires</div><div class="prediction-grid"><div><small>'+esc(m.home)+' marque</small><b>'+pct(v.home_to_score)+'</b></div><div><small>'+esc(m.away)+' marque</small><b>'+pct(v.away_to_score)+'</b></div><div><small>Double chance 1X</small><b>'+pct(v.home_or_draw)+'</b></div><div><small>Double chance X2</small><b>'+pct(v.draw_or_away)+'</b></div><div><small>Clean sheet '+esc(m.home)+'</small><b>'+pct(v.home_clean_sheet)+'</b></div><div><small>Clean sheet '+esc(m.away)+'</small><b>'+pct(v.away_clean_sheet)+'</b></div></div><div class="prediction-subtitle">Scores exacts les plus probables</div><div class="prediction-score-list">'+(top||'<span>Non disponible</span>')+'</div>'+extraMarkup+'<div class="prediction-subtitle">Forme récente comparée · 5 derniers matchs</div><div class="prediction-form-grid">'+formRow(form.home,m.home)+formRow(form.away,m.away)+'</div>'+footballEvidenceMarkup(m)+'<p class="prediction-note">Échantillon : '+esc(sample.home??0)+' résultats pour '+esc(m.home)+' dont '+esc(sample.home_at_home??0)+' à domicile · '+esc(sample.away??0)+' pour '+esc(m.away)+' dont '+esc(sample.away_away??0)+' à l’extérieur. Modèle '+esc(p.model||'statistique')+'. '+esc(p.note||'Estimation indicative, non garantie.')+'</p><p class="prediction-warning">Aucun pronostic n’est une garantie. Tirs cadrés, corners, absences et compositions ne sont pas intégrés faute de données confirmées.</p></section>';
}
function findFootballSimulation(m){
 const direct=simulationByMatch.get(String(m?.id));
 if(direct)return direct;
 // Les fournisseurs attribuent souvent des IDs différents au même match
 // et ajoutent/suppriment FC, AFC, SC ou des accents dans les noms.
 const key=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr')
  .replace(/&/g,' and ').replace(/\b(?:fc|afc|cf|sc|ac|fk|kvc|kv|sv|if|bk|cd|ud|as|us|rc|club)\b/g,' ')
  .replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
 const aliases={
  'man utd':'manchester united','man united':'manchester united','manchester utd':'manchester united',
  'man city':'manchester city','psg':'paris saint germain','paris sg':'paris saint germain',
  'inter':'inter milan','internazionale':'inter milan','atletico de madrid':'atletico madrid',
  'bayern munchen':'bayern munich','sporting lisbon':'sporting cp','athletic bilbao':'athletic club'
 };
 const team=value=>aliases[key(value)]||key(value);
 const sameTeam=(a,b)=>{
  const x=team(a),y=team(b);
  if(!x||!y)return false;
  if(x===y)return true;
  const xt=x.split(' ').filter(Boolean),yt=y.split(' ').filter(Boolean);
  const common=xt.filter(token=>yt.includes(token)).length;
  return common/Math.max(xt.length,yt.length,1)>=0.8;
 };
 const home=team(m?.home),away=team(m?.away),kickoff=Date.parse(m?.date||m?.kickoff_utc);
 if(!home||!away||!Number.isFinite(kickoff))return null;
 let best=null;
 for(const item of simulationByMatch.values()){
  const itemKickoff=Date.parse(item?.kickoff||item?.date);
  if(!Number.isFinite(itemKickoff))continue;
  const delta=Math.abs(itemKickoff-kickoff);
  // Évite de rattacher le pronostic d'une autre journée entre les mêmes clubs.
  if(delta>6*60*60*1000)continue;
  const directOrder=sameTeam(m.home,item.home)&&sameTeam(m.away,item.away);
  const reverseOrder=sameTeam(m.home,item.away)&&sameTeam(m.away,item.home);
  if(!directOrder&&!reverseOrder)continue;
  const competition=key(m.competition),predictionCompetition=key(item.competition);
  const sameCompetition=!competition||!predictionCompetition||competition===predictionCompetition||
   competition.includes(predictionCompetition)||predictionCompetition.includes(competition);
  const score=delta+(sameCompetition?0:60*60*1000);
  if(!best||score<best.score)best={item,score};
 }
 return best?.item||null;
}
function simulationMarkup(m){
 const s=findFootballSimulation(m);
 if(!s||m.sport!=='football')return '';
 const outcomes=s.markets?.result_1x2||[];
 const names={1:'Victoire domicile',X:'Match nul',2:'Victoire extérieur'};
 const outcomeHtml=outcomes.map(x=>'<div><small>'+names[x.selection]+'</small><b>'+Number(x.probability_percent).toFixed(1)+'%</b></div>').join('');
 const totals=s.markets?.total_goals_over||[];
 const totalHtml=totals.map(x=>'<div><small>Plus de '+x.line+' buts</small><b>'+Number(x.over_percent).toFixed(1)+'%</b><small>Moins : '+Number(x.under_percent).toFixed(1)+'%</small></div>').join('');
 const btts=s.markets?.both_teams_to_score||{};
 const doubleChanceHtml=(s.markets?.double_chance||[]).map(x=>'<div><small>Double chance '+esc(x.selection)+'</small><b>'+Number(x.probability_percent).toFixed(1)+'%</b></div>').join('');
 const teamGoals=s.markets?.team_total_goals||{};
 const teamGoalHtml=(team,label)=>(team||[]).map(x=>'<div><small>'+label+' +'+x.line+' buts</small><b>'+Number(x.over_percent).toFixed(1)+'%</b><small>Moins : '+Number(x.under_percent).toFixed(1)+'%</small></div>').join('');
 const clean=s.markets?.clean_sheet||{},winNil=s.markets?.win_to_nil||{},dnb=s.markets?.draw_no_bet||{};
 const bandHtml=(s.markets?.total_goals_bands||[]).map(x=>'<div><small>Total '+esc(x.range)+' buts</small><b>'+Number(x.probability_percent).toFixed(1)+'%</b></div>').join('');
 const marginLabels={home_by_1:'Domicile par 1','home_by_2+':'Domicile par 2+',draw:'Nul',away_by_1:'Extérieur par 1','away_by_2+':'Extérieur par 2+'};
 const marginHtml=(s.markets?.winning_margin||[]).map(x=>'<div><small>'+esc(marginLabels[x.margin]||x.margin)+'</small><b>'+Number(x.probability_percent).toFixed(1)+'%</b></div>').join('');
 const comboHtml=(s.markets?.result_and_btts||[]).map(x=>'<div><small>'+esc(x.selection)+'</small><b>'+Number(x.probability_percent).toFixed(1)+'%</b></div>').join('');
 const opinion=s.agent_opinion;
 const opinionText=opinion?.status==='published'?'Issue la plus probable : '+(opinion.most_likely_outcome==='1'?m.home:opinion.most_likely_outcome==='2'?m.away:'Match nul')+' · '+(Number.isFinite(Number(opinion.probability_percent))?Number(opinion.probability_percent).toFixed(1)+'%':'—')+' de probabilité 1N2 (ce chiffre n’est pas le niveau de confiance). Les probabilités des trois issues sont détaillées juste en dessous.':'';
 const scores=(s.markets?.most_likely_scores||[]).slice(0,10).map(x=>'<span class="prediction-score-chip">'+esc(x.score)+' <b>'+Number(x.probability_percent).toFixed(1)+'%</b></span>').join('');
 const eventMarkets=s.markets?.event_statistics||[];
 const eventLines=(rows)=>(rows||[]).map(x=>'<span class="prediction-score-chip">Plus '+esc(x.line)+' : <b>'+Number(x.over_percent).toFixed(1)+'%</b> · Moins '+Number(x.under_percent).toFixed(1)+'%</span>').join('');
 const eventMarketHtml=eventMarkets.map(item=>'<div class="market"><strong>'+esc(item.label)+'</strong><small>'+esc(m.home)+' : '+(item.home?.expected==null?'—':Number(item.home.expected).toFixed(1))+'/match · '+esc(m.away)+' : '+(item.away?.expected==null?'—':Number(item.away.expected).toFixed(1))+'/match · échantillons '+esc(item.home?.sample_size||0)+' / '+esc(item.away?.sample_size||0)+' · confiance '+esc(item.confidence||'limitée')+'</small>'+(item.total?'<small>Total attendu : '+Number(item.expected_total).toFixed(1)+'</small><div class="prediction-score-list">'+eventLines(item.total.lines)+'</div>':'<small>Total du match non calculé : une moyenne d’équipe manque.</small>')+'<small>Seuils équipe domicile</small><div class="prediction-score-list">'+eventLines(item.home?.lines)+'</div><small>Seuils équipe extérieure</small><div class="prediction-score-list">'+eventLines(item.away?.lines)+'</div></div>').join('');
 if(!s.expected_goals&&eventMarketHtml)return '<section class="prediction-panel"><div class="prediction-headline"><h5>PRÉDICTIONS STATISTIQUES ÉVÉNEMENTIELLES</h5><span class="prediction-confidence">'+esc(s.confidence||'très limitée').toUpperCase()+'</span></div><div class="prediction-grid">'+eventMarketHtml+'</div><p class="prediction-note">Historique de buts insuffisant pour calculer le résultat 1N2 ou les scores exacts. Les marchés ci-dessus reposent uniquement sur les feuilles statistiques vérifiées.</p></section>';
 return '<section class="prediction-panel"><div class="prediction-headline"><h5>SIMULATION INDÉPENDANTE · MODÈLE EXPÉRIMENTAL</h5><span class="prediction-confidence">'+esc(s.confidence||'limitée').toUpperCase()+'</span></div><div class="prediction-lead"><span>Deuxième diagnostic calculé séparément</span><strong>'+esc(s.model||'Simulateur indépendant')+'</strong><small>Sans cotes, données bookmakers ni pronostics des autres agents.</small><small>'+esc(opinionText)+'</small></div><div class="prediction-grid prediction-grid-main"><div><small>'+esc(m.home)+' · buts attendus</small><b>'+(s.expected_goals?.home==null?'—':Number(s.expected_goals.home).toFixed(2))+'</b></div><div><small>'+esc(m.away)+' · buts attendus</small><b>'+(s.expected_goals?.away==null?'—':Number(s.expected_goals.away).toFixed(2))+'</b></div></div><div class="prediction-subtitle">Probabilités du résultat</div><div class="prediction-grid">'+outcomeHtml+'</div><div class="prediction-subtitle">Autres marchés de résultat</div><div class="prediction-grid">'+doubleChanceHtml+'<div><small>Draw no bet · domicile</small><b>'+Number(dnb.home_percent||0).toFixed(1)+'%</b></div><div><small>Draw no bet · extérieur</small><b>'+Number(dnb.away_percent||0).toFixed(1)+'%</b></div>'+marginHtml+'</div><div class="prediction-subtitle">Totaux de buts du match</div><div class="prediction-grid">'+totalHtml+bandHtml+'</div><div class="prediction-subtitle">Buts par équipe</div><div class="prediction-grid">'+teamGoalHtml(teamGoals.home,esc(m.home))+teamGoalHtml(teamGoals.away,esc(m.away))+'</div><div class="prediction-subtitle">Autres scénarios</div><div class="prediction-grid"><div><small>'+esc(m.home)+' sans encaisser</small><b>'+Number(clean.home_percent||0).toFixed(1)+'%</b></div><div><small>'+esc(m.away)+' sans encaisser</small><b>'+Number(clean.away_percent||0).toFixed(1)+'%</b></div><div><small>'+esc(m.home)+' gagne sans encaisser</small><b>'+Number(winNil.home_percent||0).toFixed(1)+'%</b></div><div><small>'+esc(m.away)+' gagne sans encaisser</small><b>'+Number(winNil.away_percent||0).toFixed(1)+'%</b></div><div><small>Les deux équipes marquent · oui</small><b>'+Number(btts.yes_percent||0).toFixed(1)+'%</b></div><div><small>Les deux équipes marquent · non</small><b>'+Number(btts.no_percent||0).toFixed(1)+'%</b></div>'+comboHtml+'</div><div class="prediction-subtitle">Scores exacts les plus probables</div><div class="prediction-score-list">'+scores+'</div>'+(eventMarketHtml?'<div class="prediction-subtitle">Pronostics des statistiques événementielles</div><div class="prediction-grid">'+eventMarketHtml+'</div>':'')+'<p class="prediction-note">Échantillon : '+esc(s.evidence?.home_recent_matches||0)+' matchs domicile · '+esc(s.evidence?.away_recent_matches||0)+' matchs extérieur. Simulation exploratoire non encore validée par backtest historique.</p></section>';
}
function matchPredictionPreview(m){
  if(m?.sport==='cricket'){
   const state=m.status==='live'?'SIGNALÉ EN DIRECT':'À VENIR';
   const score=m.home_score||m.away_score?(m.home_score||'—')+' · '+(m.away_score||'—'):'Score en attente';
   return '<div class="match-prediction-preview"><div><small>CRICKET · '+state+'</small><strong>'+esc(score)+'</strong></div><div><small>FORMAT</small><strong>'+esc(m.cricket_event_type||'Non communiqué')+'</strong></div></div>';
  }
  if(m?.sport==='tennis')return '';
  const n=x=>x===null||x===undefined||x===''?'—':Number.isFinite(Number(x))?Number(x).toFixed(1):'—';
  if(m?.sport==='basketball'){
   const basketball=m.basketball_analysis||basketballSimulationByMatch.get(String(m.id));
   if(!basketball?.projection||!Number.isFinite(Number(basketball.projection.home_points))||!Number.isFinite(Number(basketball.projection.away_points)))return '';
   const p=basketball.projection;
   const label=p.lean==='avantage_domicile'?'Avantage domicile':p.lean==='avantage_exterieur'?'Avantage extérieur':'Match serré';
   return '<div class="match-prediction-preview"><div><small>BASKET · '+label.toUpperCase()+'</small><strong>'+n(p.home_points)+' – '+n(p.away_points)+'</strong></div><div><small>TOTAL PROJETÉ</small><strong>'+n(p.total_points)+'</strong></div><div><small>ÉCART</small><strong>'+n(p.home_margin)+'</strong></div><div><small>ÉCHANTILLON</small><strong>'+esc(basketball.sample?.home??0)+' / '+esc(basketball.sample?.away??0)+'</strong></div></div>';
  }
  if(m?.sport==='football'){
   const sim=findFootballSimulation(m);
   if(sim){
    const outcomes=(sim.markets?.result_1x2||[]).filter(x=>['1','X','2'].includes(String(x.selection))&&x.probability_percent!==null&&x.probability_percent!==undefined&&x.probability_percent!==''&&Number.isFinite(Number(x.probability_percent))).sort((a,b)=>Number(b.probability_percent)-Number(a.probability_percent));
    const best=outcomes[0],expected=sim.expected_goals||{},totals=sim.markets?.total_goals_over||[],over25=totals.find(x=>Number(x.line)===2.5),btts=sim.markets?.both_teams_to_score||{};
    const pct=x=>x===null||x===undefined||x===''||!Number.isFinite(Number(x))?'—':Number(x).toFixed(1)+'%';
    if(best){
     const label=best.selection==='1'?'Tendance '+m.home:best.selection==='2'?'Tendance '+m.away:'Tendance match nul';
     const total=Number.isFinite(Number(expected.home))&&Number.isFinite(Number(expected.away))?(Number(expected.home)+Number(expected.away)).toFixed(1):'—';
     return '<div class="match-prediction-preview"><div><small>SIMULATION INDÉPENDANTE · '+esc(label)+'</small><strong>'+pct(best.probability_percent)+'</strong></div><div><small>BUTS ATTENDUS</small><strong>'+total+'</strong></div><div><small>+2,5 BUTS</small><strong>'+pct(over25?.over_percent)+'</strong></div><div><small>BTTS · OUI</small><strong>'+pct(btts.yes_percent)+'</strong></div></div>';
    }
    if(Number.isFinite(Number(expected.home))&&Number.isFinite(Number(expected.away))){
     return '<div class="match-prediction-preview"><div><small>SIMULATION INDÉPENDANTE</small><strong>Diagnostic partiel</strong></div><div><small>'+esc(m.home)+' · BUTS ATTENDUS</small><strong>'+n(expected.home)+'</strong></div><div><small>'+esc(m.away)+' · BUTS ATTENDUS</small><strong>'+n(expected.away)+'</strong></div><div><small>CONFIANCE</small><strong>'+esc(sim.confidence||'limitée')+'</strong></div></div>';
    }
   }
  }
  const p=m?.prediction||{};if(p.status!=='available')return '';
  const v=p.probabilities||{},g=p.expected_goals||{},lean=p.statistical_lean||{};
  const label=({home_win:'Tendance domicile',draw:'Tendance nul',away_win:'Tendance extérieur'})[lean.outcome]||'Tendance statistique';
  const pct=x=>Number.isFinite(Number(x))?Number(x).toFixed(0)+'%':'—';
  return '<div class="match-prediction-preview"><div><small>PRONOSTIC · '+label+'</small><strong>'+pct(lean.probability)+'</strong></div><div><small>BUTS ATTENDUS</small><strong>'+n(g.total)+'</strong></div><div><small>+2,5 BUTS</small><strong>'+pct(v.over_2_5)+'</strong></div><div><small>BTTS</small><strong>'+pct(v.both_teams_score)+'</strong></div></div>';
 }function analysisQuickVerdictMarkup(m){
 const sim=findFootballSimulation(m);
 const p=m.prediction||{};
 const basket=m.basketball_analysis||{};
 let main='Pronostic non établi';
 let confidence='Faible';
 let argumentsText=[];
 let risk='Les données vérifiées sont insuffisantes pour confirmer une tendance.';
 if(sim){
  const outcomes=(sim.markets?.result_1x2||[]).filter(x=>Number.isFinite(Number(x.probability_percent))).slice().sort((a,b)=>Number(b.probability_percent)-Number(a.probability_percent));
  const best=outcomes[0];
  main=best?((best.selection==='1'?'Victoire '+m.home:best.selection==='2'?'Victoire '+m.away:'Match nul')+' · '+Number(best.probability_percent).toFixed(1)+'%'):'Tendance non déterminée';
  confidence=String(sim.confidence||'limited').toLowerCase()==='high'?'Élevée':String(sim.confidence||'limited').toLowerCase()==='moderate'?'Moyenne':'Faible';
  const nHome=Number(sim.evidence?.home_recent_matches||0),nAway=Number(sim.evidence?.away_recent_matches||0);
  if(nHome||nAway)argumentsText.push(nHome+' résultats récents pour '+m.home+' et '+nAway+' pour '+m.away);
  if(sim.expected_goals)argumentsText.push('Buts attendus : '+Number(sim.expected_goals.home||0).toFixed(2)+' – '+Number(sim.expected_goals.away||0).toFixed(2));
  risk=(Array.isArray(sim.limitations)&&sim.limitations[0])||'Modèle exploratoire non validé par backtest historique.';
 }else if(p.status==='available'){
  const lean=p.statistical_lean||{};
  main=({home_win:'Victoire '+m.home,draw:'Match nul',away_win:'Victoire '+m.away})[lean.outcome]||'Tendance statistique disponible';
  if(lean.probability!==undefined)main+=' · '+Number(lean.probability).toFixed(1)+'%';
  confidence=String(p.confidence||'Faible');
  if(p.sample)argumentsText.push('Échantillon : '+(p.sample.home??'—')+' / '+(p.sample.away??'—')+' résultats');
  if(p.expected_goals)argumentsText.push('Buts attendus : '+Number(p.expected_goals.home||0).toFixed(2)+' – '+Number(p.expected_goals.away||0).toFixed(2));
  risk='Pronostic à confirmer avec des sources indépendantes et un historique de validation.';
 }else if((basket.markets?.event_statistics||[]).length&&!basket.projection){
  const eventMarkets=basket.markets.event_statistics;
  main='Pronostics statistiques basket disponibles · '+eventMarkets.length+' marchés';
  confidence=String(basket.confidence||'très limitée');
  argumentsText.push('Statistiques ESPN vérifiées : '+eventMarkets.slice(0,3).map(x=>x.label+' '+(x.expected_total==null?'partiel':x.expected_total)).join(' · '));
  risk=basket.projection?'Confiance liée à la taille des échantillons.':'Historique de scores insuffisant pour calculer le vainqueur et le total de points.';
 }else if(basket.status==='available'&&basket.projection){
  const projection=basket.projection;
  main=(projection.lean==='avantage_domicile'?'Avantage '+m.home:projection.lean==='avantage_exterieur'?'Avantage '+m.away:'Match serré');
  confidence=String(basket.confidence||'Faible');
  argumentsText.push('Points projetés : '+Number(projection.home_points||0).toFixed(1)+' – '+Number(projection.away_points||0).toFixed(1));
  argumentsText.push('Échantillon : '+(basket.sample?.home??'—')+' / '+(basket.sample?.away??'—')+' matchs');
  risk='Effectifs, blessures et rotations non intégrés ou non confirmés.';
 }
 return '<div class="analysis-quick-verdict"><p><b>Pronostic principal :</b> '+esc(main)+'</p><p><b>Confiance :</b> '+esc(confidence)+'</p><p><b>Arguments :</b> '+(argumentsText.length?argumentsText.slice(0,2).map(esc).join(' · '):'aucun argument statistique suffisant')+'</p><p><b>Risque principal :</b> '+esc(risk)+'</p><p><b>Verdict :</b> À éviter pour le moment — aucune sélection n’est validée par un backtest.</p></div>';
}

function analysisEvidenceMarkup(m){
 const analysis=m.analysis||{},comparison=analysis.comparison||{};
 const rows=[
  ['Taux de victoire',comparison.home_win_rate,comparison.away_win_rate,'%'],
  ['Buts marqués par match',comparison.home_average_goals,comparison.away_average_goals,''],
  ['Buts encaissés par match',comparison.home_average_conceded,comparison.away_average_conceded,''],
  ['Matchs sans encaisser',comparison.home_clean_sheets,comparison.away_clean_sheets,'']
 ].filter(row=>[row[1],row[2]].some(value=>value!==null&&value!==undefined&&value!==''));
 const display=value=>value===null||value===undefined||value===''?'—':(Number.isFinite(Number(value))?Number(value).toLocaleString('fr-FR',{maximumFractionDigits:2})+'':'—');
 const table=rows.length?'<div class="market" style="margin-top:10px"><strong>Comparaison détaillée des équipes</strong><p class="hint">'+esc(m.home)+' · '+esc(m.away)+'</p>'+rows.map(row=>'<p class="hint" style="display:flex;justify-content:space-between;gap:10px;border-top:1px solid var(--line);padding-top:8px"><span>'+esc(row[0])+'</span><b>'+display(row[1])+row[3]+' — '+display(row[2])+row[3]+'</b></p>').join('')+'</div>':'';
 const recent=Array.isArray(m.recent_results)?m.recent_results:[];
 const recentHtml=recent.map(team=>{
  const results=Array.isArray(team.results)?team.results:[];
  if(!results.length)return '';
  return '<div class="market" style="margin-top:8px"><strong>'+esc(team.team||'Équipe')+' · derniers résultats disponibles</strong><ul style="margin:7px 0 0;padding-left:18px">'+results.slice(0,5).map(item=>{
   const score=item.goals_for!==undefined&&item.goals_against!==undefined?item.goals_for+' – '+item.goals_against:'score indisponible';
   return '<li>'+esc(item.date?new Date(item.date).toLocaleDateString('fr-FR',{timeZone:'Africa/Algiers'}):'Date non communiquée')+' · '+esc(item.opponent||'Adversaire non communiqué')+' · '+esc(score)+' · '+esc(item.result||'résultat non classé')+'</li>';
  }).join('')+'</ul></div>';
 }).join('');
 const note=analysis.note?'<p class="hint" style="margin-top:9px">'+esc(analysis.note)+'</p>':'';
 const stamp=analysis.generated_at?'<p class="hint">Données d’analyse actualisées : '+esc(fmt(analysis.generated_at))+' · couverture : '+esc(analysis.coverage||'non précisée')+'</p>':'';
 if(!table&&!recentHtml&&!note)return '<div class="market" style="margin-top:10px"><strong>Détails statistiques non encore disponibles pour cette rencontre.</strong><p class="hint">La fiche affiche uniquement les informations vérifiées reçues. Les éléments absents seront complétés lorsqu’une source les fournira.</p></div>';
 return '<div class="analysis-evidence-detail"><h5 style="margin:12px 0 6px">Détails disponibles pour cette rencontre</h5>'+stamp+table+recentHtml+note+'</div>';
}

function renderAnalysisShelf(base){
 const shelf=$('analysisCards');if(!shelf)return;
 for(const match of (base||[])){
  const basketball=basketballSimulationByMatch.get(String(match.id));
  if(match.sport==='basketball'&&basketball?.projection&&Number.isFinite(Number(basketball.projection.home_points))&&Number.isFinite(Number(basketball.projection.away_points)))match.basketball_analysis=basketball;
 }
 const now=Date.now();
 const hasSimulation=m=>{
  const sim=findFootballSimulation(m);
  if(!sim)return false;
  const outcomes=(sim.markets?.result_1x2||[]).filter(x=>['1','X','2'].includes(String(x.selection))&&x.probability_percent!==null&&x.probability_percent!==undefined&&x.probability_percent!==''&&Number.isFinite(Number(x.probability_percent)));
  const goals=sim.expected_goals||{};
  return outcomes.length>0||(Number.isFinite(Number(goals.home))&&Number.isFinite(Number(goals.away)));
 };
 const analyzed=(base||[]).filter(m=>{
  if(!m||String(m.status||'').toLowerCase()!=='upcoming'||!Number.isFinite(Date.parse(m.date)))return false;
  const kickoff=Date.parse(m.date),matchDay=dayKey(m.date),todayKey=dayKey(now);
  const matchStatus=String(m.match_status||m.event_status||m.fixture_status||'').toLowerCase();
  if(['finished','complete','completed','final','ft','ended','after extra time','after penalties'].includes(matchStatus))return false;
  if(kickoff<=now&&matchDay!==todayKey)return false;
  if(m.sport==='football')return hasSimulation(m)||m.prediction?.status==='available';
  if(m.sport==='basketball')return m.basketball_analysis?.status==='available'&&!!m.basketball_analysis?.projection;
  return m.analysis_status==='available'||m.analysis?.status==='available'||m.sport_analysis?.status==='available';
 }).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
 const totalAnalyzed=analyzed.length,visibleAnalyzed=analyzed.slice(0,analysisVisibleLimit);
 const count=$('analysisCount');if(count)count.textContent=String(totalAnalyzed);
 if(!analyzed.length){
  shelf.classList.add('analysis-square-grid');
  shelf.innerHTML='<div class="empty analysis-empty"><strong>Aucune rencontre analysée pour le moment</strong><p>Seules les rencontres ayant reçu une analyse calculée à partir de données sportives réelles apparaîtront ici. Le calendrier reste séparé.</p></div>';
  return;
 }
 const pct=v=>Number.isFinite(Number(v))?Number(v).toFixed(1)+'%':'—';
 const groups=new Map();
 for(const match of visibleAnalyzed){const key=dayKey(match.date);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(match);}
 const card=m=>{
  const sim=findFootballSimulation(m),p=m.prediction||{},basket=m.basketball_analysis||{};
  let signal='Analyse disponible',confidence='limitée',sample='Échantillon non communiqué';
  if(sim){
   const choices=(sim.markets?.result_1x2||[]).filter(x=>['1','X','2'].includes(String(x.selection))&&Number.isFinite(Number(x.probability_percent))).sort((a,b)=>Number(b.probability_percent)-Number(a.probability_percent));
   const best=choices[0];
   signal=best?(best.selection==='1'?'Tendance '+m.home:best.selection==='2'?'Tendance '+m.away:'Tendance match nul')+' · '+pct(best.probability_percent):'Simulation disponible';
   confidence=String(sim.confidence||'limitée');
   sample=(sim.evidence?.home_recent_matches??0)+' / '+(sim.evidence?.away_recent_matches??0)+' résultats';
  }else if(p.status==='available'){
   const lean=p.statistical_lean||{};
   signal=({home_win:'Tendance '+m.home,draw:'Tendance match nul',away_win:'Tendance '+m.away})[lean.outcome]||'Pronostic statistique disponible';
   if(lean.probability!==undefined)signal+=' · '+pct(lean.probability);
   confidence=String(p.confidence||'limitée');
   sample=(p.sample?.home??'—')+' / '+(p.sample?.away??'—')+' résultats';
  }else if(basket.status==='available'){
   signal=basket.projection?.lean==='avantage_domicile'?'Avantage '+m.home:basket.projection?.lean==='avantage_exterieur'?'Avantage '+m.away:'Projection basket disponible';
   confidence=String(basket.confidence||'limitée');
   sample=(basket.sample?.home??'—')+' / '+(basket.sample?.away??'—')+' résultats';
  }
  const info=competitionInfo(m),sourceCount=sourceConfirmationCount(m);
  return '<button type="button" class="analysis-tile" data-analysis-id="'+esc(m.id)+'" aria-label="Ouvrir l’analyse complète de '+esc(m.home)+' contre '+esc(m.away)+'"><span class="analysis-tile-top"><span>'+esc(info.flag||'🏟️')+' '+esc(m.competition||m.sport)+'</span><b>'+esc(timeLabel(m.date))+'</b></span><span class="analysis-tile-teams"><strong>'+esc(m.home)+'</strong><i>VS</i><strong>'+esc(m.away)+'</strong></span><span class="analysis-tile-signal">'+esc(signal)+'</span><span class="analysis-tile-bottom"><span>Confiance '+esc(confidence)+'</span><small>'+esc(sample)+' · '+sourceCount+' source(s) recensée(s)</small></span></button>';
 };
 shelf.classList.add('analysis-square-grid');
 shelf.innerHTML=[...groups.entries()].map(([key,items])=>'<section class="analysis-day"><div class="dayheading"><strong>📅 '+esc(dayTitle(key))+'</strong><span>'+items.length+' analyse'+(items.length>1?'s':'')+'</span></div><div class="analysis-squares">'+items.map(card).join('')+'</div></section>').join('')+(visibleAnalyzed.length<totalAnalyzed?'<div class="load-more-wrap"><button type="button" class="primary" data-analysis-more>Afficher plus d’analyses · '+visibleAnalyzed.length+' / '+totalAnalyzed+'</button></div>':'');
 shelf.querySelectorAll('[data-analysis-id]').forEach(button=>button.addEventListener('click',()=>{
  const match=analyzed.find(m=>String(m.id)===button.dataset.analysisId);
  if(match)toggleMatchDetails(match);
 }));
 const more=shelf.querySelector('[data-analysis-more]');
 if(more)more.addEventListener('click',()=>{analysisVisibleLimit+=80;renderAnalysisShelf(base);});
}
function render(){
 const base=filtered();
 homeWindowSignature=base.map(m=>String(m.id)).join('|');
 const dayByMatch=new Map(),dayCounts=new Map(),baseIndexByMatch=new Map();
 base.forEach((m,index)=>{
  const key=dayKey(m.date);
  dayByMatch.set(m,key);
  dayCounts.set(key,(dayCounts.get(key)||0)+1);
  baseIndexByMatch.set(m,index);
 });
 const days=[...dayCounts.keys()];
 if(selectedDay!=='all'&&!days.includes(selectedDay))selectedDay='all';
 const list=selectedDay==='all'?base:base.filter(m=>dayByMatch.get(m)===selectedDay);
 const visibleList=list.slice(0,visibleMatchLimit);
 const listDayCounts=new Map();
 for(const m of list){const key=dayByMatch.get(m);listDayCounts.set(key,(listDayCounts.get(key)||0)+1);}
 $('received').textContent=all.length;
 $('shown').textContent=list.length;
 $('matchSearchStatus').textContent=searchQuery?(list.length+' résultat(s) pour « '+$('matchSearchInput').value+' »'):'Recherche dans toutes les rencontres disponibles.';
 $('priorityCount').textContent=list.filter(m=>priorityScore(m)>=4).length;
 $('heading').textContent=({all:'Accueil · prochaines 24 heures',football:'Football · prochaines 24 heures',basketball:'Basket · prochaines 24 heures',cricket:'Cricket · prochaines 24 heures',tennis:'Tennis · prochaines 24 heures'})[sport];
 $('calendarDays').innerHTML='<button class="daychip '+(selectedDay==='all'?'active':'')+'" data-day="all"><strong>Tous</strong><small>'+base.length+' matchs</small></button>'+days.map(key=>{
  const short=dayShort(key),count=dayCounts.get(key)||0;
  return '<button class="daychip '+(selectedDay===key?'active':'')+'" data-day="'+key+'"><strong>'+esc(short.weekday)+'</strong><small>'+esc(short.date)+' · '+count+'</small></button>';
 }).join('');
 const groups=new Map();
 for(const m of visibleList){const key=dayByMatch.get(m);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(m);}
 let html='';
 for(const [key,items] of groups){
  const collapsed=collapsedDays.has(key),count=listDayCounts.get(key)||items.length;
  html+='<div class="daygroup"><button type="button" class="dayheading" data-toggle-day="'+key+'" aria-expanded="'+(!collapsed)+'" aria-controls="day-matches-'+key+'"><strong>📅 '+esc(dayTitle(key))+'</strong><span class="day-toggle"><span>'+count+' rencontre'+(count>1?'s':'')+' · horaires locaux</span><span class="day-chevron" aria-hidden="true">⌄</span></span></button><div class="daymatches analysis-squares" id="day-matches-'+key+'" '+(collapsed?'hidden':'')+'>'+items.map(m=>matchCard(m,baseIndexByMatch.get(m))).join('')+'</div></div>';
 }
 const empty='<div class="empty"><strong>Aucune rencontre vérifiée</strong><p>Pas de résultat pour ces filtres. Actualisez ou choisissez un autre sport/statut.</p></div>';
 const more=visibleList.length<list.length?'<div class="load-more-wrap"><button type="button" class="primary" data-load-more>Afficher plus de rencontres · '+visibleList.length+' / '+list.length+'</button></div>':'';
 $('matches').innerHTML=(html||empty)+more;
 renderAnalysisShelf(all);
 $('matches').querySelectorAll('[data-home-match-id]').forEach(card=>{
  card.addEventListener('click',()=>{
   const match=base.find(item=>String(item.id)===String(card.dataset.homeMatchId));
   if(match)toggleMatchDetails(match).catch(error=>console.error('Ouverture du dossier impossible',error));
  },{passive:true});
 });

}
const detailCache=new Map();
const detailPending=new Map();
function matchDetailFileKey(id){return btoa(String(id)).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");}
async function loadMatchDetails(match){
 const day=dayKey(match.date),id=String(match.id);
 if(detailCache.has(id))return detailCache.get(id);
 let pending=detailPending.get(id);
 if(!pending){
  const fileKey=matchDetailFileKey(id);
  pending=fetch('./data/match-details/'+day+'/'+fileKey+'.json',{headers:{accept:'application/json'},cache:'default'})
   .then(async response=>{
    if(response.ok)return response.json();
    if(response.status!==404)throw Error('Détails indisponibles · HTTP '+response.status);
    const legacy=await fetch('./data/match-details/'+day+'.json',{headers:{accept:'application/json'},cache:'default'});
    if(!legacy.ok)throw Error('Détails indisponibles · HTTP '+legacy.status);
    const payload=await legacy.json();
    const detail=(Array.isArray(payload.matches)?payload.matches:[]).find(item=>String(item.id)===id);
    if(!detail)throw Error('Dossier statistique introuvable pour cette rencontre.');
    return detail;
   })
   .then(detail=>{
    // Refuser un dossier JSON qui ne correspond pas à l'identifiant demandé.
    if(!detail||String(detail.id??'')!==id)throw Error('Identifiant du dossier incohérent : fiche ignorée.');
    detailCache.set(id,detail);return detail;
   });
  detailPending.set(id,pending);
 }
 try{return await pending;}finally{if(detailPending.get(id)===pending)detailPending.delete(id);}
}
let matchOpenRequest=0;
async function toggleMatchDetails(m){
 if(!m)return;
 const request=++matchOpenRequest;
 const modal=$('modal');
 modal.classList.remove('inline-details');
 /* Le centrage et les dimensions sont gérés par la règle CSS commune
    #modal:not(.inline-details) ; ne pas les redéfinir en JavaScript. */
 if(!modal.open){
  try{modal.showModal();}
  catch(error){modal.setAttribute('open','');}
 }
 if(m.sport==='basketball'&&!m.basketball_analysis){
  const basketball=basketballSimulationByMatch.get(String(m.id));
  if(basketball)m.basketball_analysis=basketball;
 }
 const expectedMatchId=String(m.id??(m.home+'-'+m.away+'-'+m.date));
 modal.dataset.matchId=expectedMatchId;
 // Réinitialiser les résultats propres au match précédent avant de remplir la nouvelle fiche.
 $('localAiResult').textContent='';
 $('localAiStatus').textContent='Analyse en attente.';
 $('instantResult').textContent='';
 $('grokStatsResult').textContent='';
 $('grokStatsSources').replaceChildren();
 $('grokStatsStatus').textContent='GROK en attente.';
 $('groqChatMessages').innerHTML='<div class="groq-chat-message assistant">Bonjour ! Je suis prêt à discuter de cette rencontre. Que veux-tu savoir ?</div>';
 $('groqChatInput').value='';
 $('groqChatStatus').textContent='Chat Groq prêt · lié au match ouvert.';
 groqChatHistory=[];
 groqChatMatchId=expectedMatchId;
 $('playerStatsPanel').innerHTML='<p class="hint">Chargement des données individuelles vérifiées…</p>';
 $('analysisState').textContent='Dossier de rencontre';
 detail(m);
 $('analysisState').textContent='Mise à jour des informations…';
 try{
  const full=await loadMatchDetails(m);
  if(request!==matchOpenRequest||!modal.open)return;
  if(full&&String(full.id??'')===expectedMatchId&&String(full.id)===String(m.id)){
   Object.assign(m,full);
   detail(m);
   $('analysisState').textContent='Dossier actualisé';
  }else $('analysisState').textContent='Données complémentaires non disponibles';
 }catch(error){
  if(request!==matchOpenRequest||!modal.open)return;
  $('analysisState').textContent='Données complémentaires non disponibles';
 }
}
function showInstantDiagnostic(match){
 const output=$('instantResult');
 if(!match)return;
 const sim=findFootballSimulation(match);
 if(match.sport==='basketball'){
  const b=match.basketball_analysis||{},p=b.projection||{};
  if(b.status!=='available'||!Number.isFinite(Number(p.home_points))||!Number.isFinite(Number(p.away_points))){
   const eventMarkets=b.markets?.event_statistics||[];
   if(eventMarkets.length){
    output.textContent='Pronostics statistiques disponibles : '+eventMarkets.map(x=>x.label+' '+(x.expected_total==null?'(partiel)':'total attendu '+x.expected_total)).join(' · ')+'. Projection du vainqueur et des points en attente d’un historique de scores suffisant.';
   }else output.textContent='Projection basket non disponible : les données vérifiées ne suffisent pas. Aucun score ne sera inventé.';
   return;
  }
  const lean=p.lean==='avantage_domicile'?'Avantage '+match.home:p.lean==='avantage_exterieur'?'Avantage '+match.away:'Match serré';
  output.textContent='Tendance principale : '+lean+'.\\nProjection : '+match.home+' '+Number(p.home_points).toFixed(1)+' — '+match.away+' '+Number(p.away_points).toFixed(1)+' points.\\nÉchantillon : '+(b.sample?.home??'—')+' / '+(b.sample?.away??'—')+' matchs.\\nRisque : projection indicative ; blessures, rotations et compositions non confirmées.';
  return;
 }
 if(match.sport!=='football'){
  output.textContent='Analyse spécifique non disponible pour ce sport : les données nécessaires ne sont pas encore confirmées.';
  return;
 }
 if(!sim){
  const covered=simulationCoverage?.simulated;
  const considered=simulationCoverage?.football_fixtures_considered;
  output.textContent='Cette rencontre ne possède pas encore de simulation calculée. Le simulateur couvre actuellement '+(Number.isFinite(Number(covered))?covered:'un nombre limité de')+' rencontres sur '+(Number.isFinite(Number(considered))?considered:'les rencontres')+' examinées. Elle ne fait pas partie des matchs calculés. Aucun chiffre ni pronostic ne sera inventé.';
  return;
 }
 const outcomes=Array.isArray(sim.markets?.result_1x2)?sim.markets.result_1x2:[];
 const valid=outcomes.filter(x=>Number.isFinite(Number(x.probability_percent))&&['1','X','2'].includes(String(x.selection)));
 if(!valid.length){output.textContent='Probabilités 1N2 indisponibles : aucun diagnostic fiable ne peut être produit.';return;}
 const labels={'1':'Victoire de '+match.home,'X':'Match nul','2':'Victoire de '+match.away};
 const ranked=[...valid].sort((a,b)=>Number(b.probability_percent)-Number(a.probability_percent));
 const top=ranked[0],pct=Number(top.probability_percent);
 const confidence=String(sim.confidence||'limited').toLowerCase();
 const sampleHome=Number(sim.evidence?.home_recent_matches)||0;
 const sampleAway=Number(sim.evidence?.away_recent_matches)||0;
 const expected=sim.expected_goals||{};
 const goalsHome=Number.isFinite(Number(expected.home))?Number(expected.home).toFixed(2):null;
 const goalsAway=Number.isFinite(Number(expected.away))?Number(expected.away).toFixed(2):null;
 const confLabel=confidence==='moderate'?'modérée':'limitée';
 const other=ranked.slice(1).map(x=>labels[x.selection]+': '+Number(x.probability_percent).toFixed(1)+'%').join(' · ');
 let conclusion='Tendance du modèle : '+labels[top.selection]+' ('+pct.toFixed(1)+'%).';
 conclusion+='\nConfiance : '+confLabel+'. Échantillon utilisé : '+sampleHome+' matchs pour '+match.home+' et '+sampleAway+' pour '+match.away+'.';
 if(goalsHome!==null&&goalsAway!==null) conclusion+='\nButs attendus par le modèle : '+match.home+' '+goalsHome+' — '+match.away+' '+goalsAway+'.';
 conclusion+='\nAutres probabilités : '+(other||'non disponibles')+'.';
 conclusion+='\nRisque principal : une probabilité de '+pct.toFixed(1)+'% laisse '+(100-pct).toFixed(1)+'% aux autres issues. '+(confidence==='moderate'?'Estimation exploratoire, non garantie.':'Confiance limitée : données insuffisantes pour valider une sélection.');
 if(confidence!=='moderate') conclusion+='\nDécision : aucune sélection fiable à retenir.';
 output.textContent=conclusion;
}
function creerPrompt(m) {
 const pmf = (k, l) => {
  let p = Math.exp(-l);
  for (let i = 1; i <= k; i++) p *= l / i;
  return p;
 };
 const a = Math.floor(m.butsDom), b = Math.floor(m.butsExt);
 const pScore = (100 * pmf(a, m.butsDom) * pmf(b, m.butsExt)).toFixed(0);

 return `Tu es le cerveau d'analyse d'Expert Coupon. Les calculs sont déjà faits par le moteur statistique : tu les interprètes, compares les signaux et expliques les limites. Réponds en français, en 5 points très courts :
1. Signal principal : ce que les probabilités indiquent, sans le présenter comme une certitude.
2. Comparaison : buts attendus et équilibre entre les deux équipes.
3. Marchés complémentaires : uniquement les tendances chiffrées fournies.
4. Fiabilité : taille de l'échantillon, fraîcheur et limites des preuves.
5. Décision : tendance prudente ou aucune sélection si les signaux sont faibles/contradictoires.
Ne recalcule pas les probabilités. N'invente aucun fait, chiffre, joueur, blessure ou composition. Les probabilités sont des estimations, pas des garanties. Les cotes bookmakers sont interdites comme preuve.

DONNÉES CALCULÉES :
${m.dom} - ${m.ext}
1X2 : ${m.dom} ${m.pDom}% | Nul ${m.pNul}% | ${m.ext} ${m.pExt}%
Buts attendus : ${m.dom} ${m.butsDom} | ${m.ext} ${m.butsExt}
Score le plus probable : ${a}-${b} (environ ${pScore}%)
Autres marchés calculés : ${m.marches||'non disponibles'}
Échantillon : ${m.nDom} matchs (${m.dom}), ${m.nExt} (${m.ext}). Confiance : ${m.confiance}.
Provenance : ${m.provenance||'non précisée'}.
Limites connues : ${m.limites||'non précisées'}.
Décision du calculateur : ${m.decision}`;
}
function buildFootballStatisticalBrief(match,simulation){
 const source=match?.statistics||{},home=source.home||{},away=source.away||{};
 const number=(value,digits=2)=>typeof value==='number'&&Number.isFinite(value)?Number(value.toFixed(digits)):undefined;
 const percent=value=>typeof value==='number'&&Number.isFinite(value)?Number((value*100).toFixed(1)):undefined;
 const team=row=>({
  sample_size:number(row.sample_size,0),wins:number(row.wins,0),draws:number(row.draws,0),losses:number(row.losses,0),
  win_rate_percent:percent(row.win_rate),average_goals_for:number(row.average_goals_for),average_goals_against:number(row.average_goals_against),
  scoring_rate_percent:percent(row.scoring_rate),clean_sheet_rate_percent:percent(row.clean_sheet_rate),
  both_teams_scored_percent:percent(row.both_teams_scored_rate),over_2_5_percent:percent(row.over_2_5_rate),
  last5:row.last5?.sample_size>0?{sample_size:number(row.last5.sample_size,0),form:row.last5.form||null,wins:number(row.last5.wins,0),draws:number(row.last5.draws,0),losses:number(row.last5.losses,0)}:undefined,
  venue_split:{
   home:row.venue_split?.home?.sample_size>0?{sample_size:number(row.venue_split.home.sample_size,0),win_rate_percent:percent(row.venue_split.home.win_rate),average_goals_for:number(row.venue_split.home.average_goals_for),average_goals_against:number(row.venue_split.home.average_goals_against)}:undefined,
   away:row.venue_split?.away?.sample_size>0?{sample_size:number(row.venue_split.away.sample_size,0),win_rate_percent:percent(row.venue_split.away.win_rate),average_goals_for:number(row.venue_split.away.average_goals_for),average_goals_against:number(row.venue_split.away.average_goals_against)}:undefined
  }
 });
 const clean=value=>Object.fromEntries(Object.entries(value).filter(([key,item])=>item!==undefined&&item!==null&&!(typeof item==='object'&&!Array.isArray(item)&&Object.keys(item).length===0)));
 if(!source.home&&!source.away)return '';
 const compact={
  source:source.source||null,verified_at:source.verified_at||null,scope:source.scope||null,comparison_status:source.comparison_status||null,
  home:clean(team(home)),away:clean(team(away)),model:simulation?.model||null,
  model_sample:{home:simulation?.evidence?.home_recent_matches??null,away:simulation?.evidence?.away_recent_matches??null},
  model_sources:simulation?.evidence?.source_count??null,model_confidence:simulation?.confidence||null
 };
 return '\n\nSYNTHÈSE STATISTIQUE VÉRIFIÉE (calculée avant l’analyse, ne pas compléter les champs absents) :\n'+JSON.stringify(compact)+
  '\nInterprète les écarts entre les deux équipes, la taille des échantillons et la séparation domicile/extérieur. Distingue les statistiques observées des probabilités du modèle. Une valeur absente ou un échantillon nul ne constitue pas une preuve.';
}
let ollamaAgentMemoryPromise=null;
function normalizeAgentTeam(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
async function appendAgentContext(prompt,match){
 try{
  if(!ollamaAgentMemoryPromise)ollamaAgentMemoryPromise=fetch('./data/ollama-agent-memory.json',{headers:{accept:'application/json'},cache:'no-store'}).then(r=>{if(!r.ok)throw Error('Mémoire agents indisponible');return r.json();}).catch(error=>{ollamaAgentMemoryPromise=null;throw error;});
  const memory=await ollamaAgentMemoryPromise;
  const id=String(match?.id??match?.match_id??'');
  const home=normalizeAgentTeam(match?.home),away=normalizeAgentTeam(match?.away);
  const report=(memory.matches||[]).find(row=>id&&String(row.match_id)===id)||
   (memory.matches||[]).find(row=>normalizeAgentTeam(row.home)===home&&normalizeAgentTeam(row.away)===away&&String(row.sport)===String(match?.sport||'football'));
  const summary=memory.agent_summary||{},learning=memory.verified_learning||{};
  const compact={
   bilan_agents:{rencontres_controlees:summary.matches_reviewed||0,multi_sources:summary.multi_source_matches||0,recommandations_publiees:summary.recommendations_published||0,football:summary.football||{},basketball:summary.basketball||{}},
   match_agent:report?{statut:report.status,sources_repertoriees:report.source_count,preuves_disponibles:report.available_evidence,preuves_manquantes:report.missing_evidence,decision:report.decision,statistiques_sportives:report.statistics||null}:{statut:'aucun rapport agent correspondant dans la sélection prioritaire'},
   apprentissage_verifie:{previsions_finales_verifiees:learning.settled_verified_predictions||0,observations:learning.lessons||[],modification_automatique_parametres:false},
   resultats_recents_verifies:(memory.recent_finished_matches||[]).slice(0,8),
   echanges_agents:(memory.agent_collaboration?.messages||[]).slice(-12)
  };
  return prompt.slice(0,8500)+'\\n\\nCONTEXTE AGENTS EXPERT COUPON (résumé contrôlé, ne constitue pas des statistiques brutes) :\\n'+JSON.stringify(compact).slice(0,4500)+
   '\\nRÈGLES : les indicateurs de présence ne donnent pas le contenu des preuves. N’invente pas les résultats, chiffres, compositions ou blessures. Si une preuve manque, dis-le. Les statistiques historiques fournies sont des moyennes descriptives, avec leur taille d’échantillon. Ne les présente pas comme des garanties ni comme des données en direct. Les résultats terminés vérifiés servent à contrôler les anciens diagnostics et à contextualiser les tendances, sans être confondus avec la forme actuelle. Tiens compte des échanges entre agents, mais signale tout désaccord ou toute preuve manquante. Les cotes ne sont jamais une preuve sportive.';
 }catch(error){console.warn('Mémoire agents non transmise à Ollama:',error);return prompt;}
}
// Appel direct du navigateur vers l'API officielle xAI.
let GROK_API_KEY=localStorage.getItem('ec_xai_api_key')||'';
let grokStatsBusy=false;
async function requestGrokStats(match){
 const button=$('askGrokStats'),state=$('grokStatsStatus'),output=$('grokStatsResult'),sources=$('grokStatsSources');
 if(grokStatsBusy||!match)return;
 if(!GROK_API_KEY){
  GROK_API_KEY=window.prompt('Entre ta clé API GROK (xAI) :')||'';
  if(!GROK_API_KEY.trim()){state.textContent='Clé GROK non renseignée.';return;}
  GROK_API_KEY=GROK_API_KEY.trim();
  localStorage.setItem('ec_xai_api_key',GROK_API_KEY);
 }
 grokStatsBusy=true;button.disabled=true;state.textContent='GROK recherche les statistiques de cette rencontre…';output.textContent='';sources.replaceChildren();
 try{
  const payload={sport:String(match.sport||''),competition:String(match.competition||''),home:String(match.home||''),away:String(match.away||''),date:String(match.date||''),country:String(match.country||''),venue:String(match.venue||'')};
  const prompt=[
   'Tu es un chercheur de statistiques sportives. Recherche uniquement des statistiques vérifiables pour CETTE rencontre. Aucun pronostic, pari ou prédiction.',
   'Identifie précisément le match par le sport, la compétition, les équipes et la date. Ne mélange pas une autre rencontre.',
   'Recherche selon le sport : forme récente, résultats, tirs et tirs cadrés, corners, possession, fautes, cartons, buts par mi-temps, compositions et statistiques des joueurs, buteurs et passeurs si disponibles.',
   'Sépare les données confirmées des données indisponibles. N’invente aucun chiffre. Indique la saison ou période et les sources. Réponse concise en français.',
   'RENCONTRE UNIQUE :',
   'Sport : '+payload.sport,'Compétition : '+payload.competition,'Pays : '+payload.country,
   'Domicile : '+payload.home,'Extérieur : '+payload.away,'Date : '+payload.date,'Lieu : '+payload.venue
  ].join('\n');
  const response=await fetch('https://api.x.ai/v1/responses',{
   method:'POST',
   headers:{'Content-Type':'application/json','Authorization':'Bearer '+GROK_API_KEY},
   body:JSON.stringify({model:'grok-4.7',input:[{role:'user',content:prompt}],tools:[{type:'web_search'}],store:false,max_output_tokens:1200}),
   signal:AbortSignal.timeout(90000)
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data?.error?.message||('Erreur API GROK HTTP '+response.status));
  let analysis=typeof data.output_text==='string'?data.output_text.trim():'';
  const citations=[];
  for(const item of Array.isArray(data.output)?data.output:[]){
   if(item.type!=='message'||!Array.isArray(item.content))continue;
   for(const block of item.content){
    if((block.type==='output_text'||block.type==='text')&&typeof block.text==='string'){
     if(!analysis)analysis+=block.text;
     for(const ann of Array.isArray(block.annotations)?block.annotations:[]){
      const url=ann.url||ann.url_citation?.url;
      if(url&&!citations.some(x=>x.url===url))citations.push({url,title:ann.title||ann.url_citation?.title||url});
     }
    }
   }
  }
  for(const item of Array.isArray(data.citations)?data.citations:[]){
   const url=typeof item==='string'?item:item.url;
   if(url&&!citations.some(x=>x.url===url))citations.push({url,title:item.title||url});
  }
  if(!analysis)throw new Error('GROK n’a renvoyé aucun texte exploitable.');
  output.textContent=analysis;
  for(const item of citations.slice(0,8)){
   if(!/^https?:\/\//i.test(item.url))continue;
   const a=document.createElement('a');a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=item.title;a.style.display='block';sources.appendChild(a);
  }
  state.textContent='Recherche terminée · '+citations.length+' source(s).';
 }catch(error){
  state.textContent='Statistiques GROK indisponibles.';
  output.textContent=error?.name==='TimeoutError'?'La recherche a dépassé le délai autorisé.':error instanceof Error?error.message:String(error);
 }finally{grokStatsBusy=false;button.disabled=false;}
}
function buildGroqOptimizedDossier(match){
 // Fiche courte et ordonnée : identité, statistiques, forme, historique, modèle.
 const excluded=/odds|bookmaker|bet365|betfair|unibet|stake|parions|cote|logo|badge|flag|crest|image|icon|html|markup|css|svg|debug|cache|raw|description|comment|article|news|url|widget|layout|source_records/i;
 const compact=(value,depth=0,key='')=>{
  if(value==null||depth>4||excluded.test(key))return undefined;
  if(typeof value==='string')return value.slice(0,180);
  if(typeof value!=='object')return value;
  if(Array.isArray(value))return value.slice(-5).map(item=>compact(item,depth+1)).filter(item=>item!==undefined);
  const out={};
  const entries=Object.entries(value).filter(([k,v])=>v!=null&&!excluded.test(k));
  const useful=/sample|count|average|rate|percent|goal|point|shot|corner|card|foul|win|draw|loss|form|result|score|home|away|model|probab|confidence|season|venue|total/i;
  entries.sort(([a],[b])=>Number(useful.test(b))-Number(useful.test(a)));
  for(const [k,v] of entries.slice(0,18)){
   const item=compact(v,depth+1,k);
   if(item!==undefined)out[k]=item;
  }
  return out;
 };
 const dossier={
  rencontre:{
   sport:match.sport||null,
   domicile:match.home||null,
   exterieur:match.away||null,
   competition:match.competition||null,
   date:match.date||null,
   lieu:match.venue||null
  }
 };
 const fields=[
  ['statistiques_verifiees',match.verified_statistics],
  ['statistiques',match.statistics],
  ['statistiques_evenement',match.event_statistics],
  ['forme_domicile',match.home_form],
  ['forme_exterieur',match.away_form],
  ['bilan_domicile',match.home_record],
  ['bilan_exterieur',match.away_record],
  ['derniers_resultats',match.recent_results],
  ['confrontations_directes',match.head_to_head||match.h2h],
  ['analyse_basketball',match.basketball_analysis],
  ['modele_statistique',match.expert_coupon_simulation||match.prediction]
 ];
 for(const [key,value] of fields){
  if(value===undefined||value===null)continue;
  const item=compact(value,0,key);
  if(item!==undefined)dossier[key]=item;
 }
 let json=JSON.stringify(dossier);
 // Réduction déterministe des champs secondaires si la fiche reste trop longue.
 for(const key of ['derniers_resultats','confrontations_directes','forme_domicile','forme_exterieur','bilan_domicile','bilan_exterieur']){
  if(json.length<=12000)break;
  delete dossier[key];json=JSON.stringify(dossier);
 }
 for(const key of ['statistiques_evenement','analyse_basketball','modele_statistique','statistiques_verifiees','statistiques']){
  if(json.length<=4000)break;
  if(dossier[key]&&typeof dossier[key]==='object'){
   dossier[key]=compact(dossier[key],2,key);
   json=JSON.stringify(dossier);
  }
 }
 return json.length<=12000?json:JSON.stringify({rencontre:dossier.rencontre,statistiques:'Dossier réduit : calculer uniquement avec les chiffres principaux transmis, sans inventer les valeurs manquantes.'});
}
async function requestLocalAi(match){
 const button=$('askLocalAi'),state=$('localAiStatus'),output=$('localAiResult');
 if(localAiBusy||!match)return;
 const engine=$('aiEngineSelect')?.value==='groq'?'groq':'ollama';
 const engineLabel=engine==='groq'?'Groq':'Ollama';
 localAiBusy=true;button.disabled=true;output.textContent='';
 state.textContent='Chargement de la fiche complète…';
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),engine==='groq'?180000:60000);
 try{
  // Charger le dossier complet pour les deux IA : le calendrier ne contient qu'un résumé.
  {
   const full=await loadMatchDetails(match);
   if(!full||String(full.id)!==String(match.id))throw new Error('La fiche statistique complète de cette rencontre est introuvable. Aucune fiche partielle n’a été envoyée.');
   Object.assign(match,full);
   if(match.sport==='football'){
    const simulation=findFootballSimulation(match);
    if(simulation)match.expert_coupon_simulation=simulation;
   }
   if(match.sport==='basketball'){
    const basketball=basketballSimulationByMatch.get(String(match.id));
    if(basketball)match.basketball_analysis=basketball;
   }
  }
  let prompt;
  if(engine==='groq'){
   const removeBookmakerData=value=>{
    if(Array.isArray(value))return value.map(removeBookmakerData);
    if(!value||typeof value!=='object')return value;
    const clean={};
    for(const [key,item] of Object.entries(value)){
     if(/odds|bookmaker|bet365|betfair|unibet|stake|parions|cote/i.test(key))continue;
     clean[key]=removeBookmakerData(item);
    }
    return clean;
   };
   const dossierText=buildGroqOptimizedDossier(removeBookmakerData(match));
   prompt=[
    'MISSION UNIQUE : effectuer des CALCULS MATHÉMATIQUES à partir des chiffres du dossier. Tu ne fais ni pronostic de pari, ni recommandation, ni coordination d’agents, ni commentaire général.',
    'Calcule uniquement les indicateurs que les données permettent réellement de calculer. N’invente jamais une valeur manquante et ne transforme pas une hypothèse en donnée.',
    'Pour le football : calcule les moyennes utiles, les buts attendus (lambda) et les probabilités de scores par la loi de Poisson si les données d’entrée le permettent, puis les probabilités 1/N/2 en pourcentages totalisant 100 %. Si les paramètres nécessaires manquent, indique précisément lesquels.',
    'Pour les autres sports : effectue uniquement les calculs statistiques adaptés aux chiffres fournis. Affiche les formules ou les étapes essentielles et les résultats numériques.',
    'Réponse courte et directe : CALCULS, RÉSULTATS, DONNÉES MANQUANTES. Aucun pari, aucune mise, aucun favori conseillé, aucune certitude.',
    'DOSSIER CHIFFRÉ : '+dossierText
   ].join('\\n');
  }else{
   const evidence={
    statistics:match.statistics||null,
    verified_statistics:match.verified_statistics||null,
    event_statistics:match.event_statistics||null,
    basketball_analysis:match.basketball_analysis||null,
    head_to_head:match.head_to_head||null,
    recent_results:match.recent_results||null,
    prediction:match.prediction||null,
    simulation:match.sport==='football'?(findFootballSimulation(match)||null):null,
    source_records:Array.isArray(match.source_records)?match.source_records.slice(0,8):[]
   };
   const evidenceText=JSON.stringify(evidence);
   if(evidenceText.length>14000)throw new Error('Les données statistiques dépassent la limite de transmission à Ollama.');
   prompt=[
    'RÔLE : tu es le pronostiqueur et analyste sportif indépendant d’Expert Coupon. Ta mission est de DONNER UN AVIS ARGUMENTÉ SUR L’ISSUE DU MATCH, pas de décrire la fiche.',
    'INTERDICTION : ne résume pas la fiche, ne répète pas les équipes, statistiques, pourcentages, moyennes, séries ou résultats transmis. Ne fais pas une liste des données : elles servent uniquement à construire ton jugement.',
    'RAISONNEMENT OBLIGATOIRE : compare les deux adversaires, confronte la forme aux statistiques et au modèle, repère les forces et faiblesses, évalue les déséquilibres et explique ce qui peut faire basculer le match. Interprète les preuves au lieu de les recopier.',
    'RÈGLE ABSOLUE — AUCUN PARI FORCÉ : tu n’as aucune obligation de proposer une sélection. Par défaut, écris « PAS DE PARI FIABLE ». Une sélection n’est autorisée que si plusieurs statistiques réelles, vérifiées, nombreuses et pertinentes convergent clairement vers le même marché et démontrent un avantage net. Si les données sont insuffisantes, contradictoires, peu fiables ou si l’incertitude reste élevée, refuse le pari. Le scénario le plus probable n’est pas automatiquement un pari fiable. N’invente jamais une sélection pour remplir la réponse.',
    'FORMAT COURT : 1) MON AVIS : jugement sur le match. 2) SCÉNARIO ATTENDU : déroulement possible. 3) DÉCISION : sélection uniquement si les critères stricts sont remplis, sinon « PAS DE PARI FIABLE ». 4) CONFIANCE : faible, moyenne ou élevée. 5) RISQUE PRINCIPAL : facteur d’incertitude.',
    'Justifie les conclusions par l’interprétation des preuves sans recopier les valeurs. Si les données sont insuffisantes ou contradictoires, explique pourquoi et réduis la confiance. N’invente aucun fait, chiffre, joueur, blessure, composition, source, résultat ni probabilité. Les bookmakers ne doivent jamais influencer ton avis. Ne fais aucun audit du site.',
    'SPORT : '+String(match.sport||'non précisé'),
    'RENCONTRE : '+String(match.home||'participant 1')+' — '+String(match.away||'participant 2'),
    'COMPÉTITION : '+String(match.competition||'non précisée'),
    'DATE : '+String(match.date||'non précisée'),
    'DONNÉES STRUCTURÉES : '+evidenceText
   ].join('\\n\\n');
  }
  const relayBase=(()=>{try{const key=engine==='groq'?'ec_groq_relay_url':'ec_local_relay_url';const fallback=engine==='groq'?'http://127.0.0.1:5001':'http://127.0.0.1:5000';const u=localStorage.getItem(key)||fallback;return u.endsWith('/')?u.slice(0,-1):u}catch{return engine==='groq'?'http://127.0.0.1:5001':'http://127.0.0.1:5000'}})();
  if(typeof prompt!=='string'||!prompt.trim())throw new Error('La fiche du match est vide : aucun contenu à transmettre à '+engineLabel+'.');
  state.textContent=(engine==='groq'?'Statistiques principales optimisées · envoi à ':'Fiche chargée · envoi à ')+engineLabel+'…';
  const response=await fetch(relayBase+'/analyze',{
   method:'POST',headers:{'Content-Type':'application/json'},
   signal:controller.signal,body:JSON.stringify({match:prompt,mode:'interpret',engine:'groq',match_id:String(match.id||''),sport:String(match.sport||''),home:String(match.home||''),away:String(match.away||''),competition:String(match.competition||''),date:String(match.date||'')})
  });
  const raw=await response.text();
  let data={};
  try{data=raw?JSON.parse(raw):{};}catch(parseError){throw new Error('Réponse du relais non JSON : '+raw.slice(0,500));}
  if(!response.ok)throw new Error(data.error||('Erreur HTTP '+response.status+'.'));
  const extractAnswer=value=>{
   if(typeof value==='string')return value.trim();
   if(Array.isArray(value))return value.map(extractAnswer).filter(Boolean).join('\n').trim();
   if(!value||typeof value!=='object')return '';
   for(const key of ['analysis','answer','response','text','content','output','result','data','message']){
    if(value[key]!==undefined&&value[key]!==null){
     const found=extractAnswer(value[key]);
     if(found)return found;
    }
   }
   if(Array.isArray(value.choices))return extractAnswer(value.choices);
   return '';
  };
  const answer=extractAnswer(data);
  if(!answer)throw new Error('Le relais a répondu, mais le texte est absent des champs reconnus. Réponse reçue : '+raw.slice(0,700));
  output.hidden=false;
  output.removeAttribute('hidden');
  output.style.display='block';
  output.style.visibility='visible';
  output.style.minHeight='90px';
  output.style.padding='14px';
  output.style.marginTop='10px';
  output.style.background='#f4f8ed';
  output.style.border='1px solid #dce8c8';
  output.style.borderRadius='10px';
  output.style.whiteSpace='pre-wrap';
  output.style.overflowWrap='anywhere';
  output.textContent=answer;
  state.textContent='Réponse reçue de '+engineLabel+' · '+String(match.sport||'sport')+'.';
  output.scrollIntoView({behavior:'smooth',block:'nearest'});
 }catch(error){
  const detailError=error?.name==='AbortError'?'délai dépassé':error instanceof Error?error.message:String(error);
  state.textContent='Erreur '+engineLabel+' : '+detailError;
  output.style.display='block';
  output.textContent=error?.name==='AbortError'?'Analyse interrompue : réponse trop lente.':error instanceof Error?error.message:String(error);
 }finally{
  clearTimeout(timeout);localAiBusy=false;button.disabled=false;
 }
}

function appendGroqChatMessage(role,message){const box=$('groqChatMessages');if(!box)return;const item=document.createElement('div');item.className='groq-chat-message '+(role==='user'?'user':'assistant');item.textContent=message;box.appendChild(item);box.scrollTop=box.scrollHeight;}
async function sendGroqChatMessage(){
 const input=$('groqChatInput'),send=$('groqChatSend'),status=$('groqChatStatus'),question=String(input?.value||'').trim();
 const match=all.find(item=>String(item.id??(item.home+'-'+item.away+'-'+item.date))===$('modal').dataset.matchId);
 if(!question||groqChatBusy)return;if(!match){status.textContent='Ouvre d’abord une fiche de match.';return;}
 if(groqChatMatchId!==String(match.id)){groqChatHistory=[];groqChatMatchId=String(match.id);$('groqChatMessages').replaceChildren();appendGroqChatMessage('assistant','Bonjour ! Je suis prêt à discuter de cette rencontre.');}
 groqChatBusy=true;send.disabled=true;input.disabled=true;appendGroqChatMessage('user',question);input.value='';status.textContent='Groq réfléchit…';
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),180000);
 try{
  const full=await loadMatchDetails(match);if(!full||String(full.id)!==String(match.id))throw new Error('La fiche complète de cette rencontre est introuvable.');Object.assign(match,full);
  const dossier=buildGroqOptimizedDossier(match);
  const history=groqChatHistory.slice(-8).map(item=>(item.role==='user'?'UTILISATEUR':'GROQ')+' : '+item.content).join('\n\n');
  const prompt=['Tu es Groq, assistant conversationnel sportif d’Expert Coupon. Réponds en français directement à la question et garde le fil de la discussion.','Match ouvert : '+String(match.home||'')+' — '+String(match.away||'')+' ; '+String(match.sport||'sport')+' ; '+String(match.competition||'compétition non précisée')+' ; '+String(match.date||'date non précisée')+'.','Fiche statistique complète (JSON) : '+dossier,history?'Historique récent :\n'+history:'','Nouvelle question : '+question,'N’invente aucun fait, chiffre, résultat, blessure, joueur, source ou probabilité. Si une donnée manque, dis-le. N’utilise pas les cotes des bookmakers.'].filter(Boolean).join('\n\n');
  const base=(()=>{try{const value=localStorage.getItem('ec_groq_relay_url')||'http://127.0.0.1:5001';return value.endsWith('/')?value.slice(0,-1):value}catch{return 'http://127.0.0.1:5001'}})();
  const response=await fetch(base+'/analyze',{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,body:JSON.stringify({match:prompt,mode:'interpret',engine:'groq',match_id:String(match.id||''),sport:String(match.sport||''),home:String(match.home||''),away:String(match.away||''),competition:String(match.competition||''),date:String(match.date||'')})});
  const raw=await response.text();let data={};try{data=raw?JSON.parse(raw):{}}catch{throw new Error('Réponse du relais illisible : '+raw.slice(0,300));}if(!response.ok)throw new Error(data.error||('Erreur HTTP '+response.status));
  const extract=value=>{if(typeof value==='string')return value.trim();if(Array.isArray(value))return value.map(extract).filter(Boolean).join('\n').trim();if(!value||typeof value!=='object')return '';for(const key of ['analysis','answer','response','text','content','output','result','data','message','choices'])if(value[key]!==undefined&&value[key]!==null){const found=extract(value[key]);if(found)return found;}return '';};
  const answer=extract(data);if(!answer)throw new Error('Groq a répondu sans texte exploitable.');
  groqChatHistory.push({role:'user',content:question},{role:'assistant',content:answer});groqChatHistory=groqChatHistory.slice(-12);appendGroqChatMessage('assistant',answer);status.textContent='Groq est prêt · conversation liée à cette fiche.';
 }catch(error){const message=error?.name==='AbortError'?'Délai dépassé : Groq n’a pas répondu à temps.':(error instanceof Error?error.message:String(error));appendGroqChatMessage('assistant','Erreur : '+message);status.textContent='Échec de l’envoi à Groq.';}
 finally{clearTimeout(timeout);groqChatBusy=false;send.disabled=false;input.disabled=false;input.focus();}
}
function detail(m){
 if(!m)return;
 $('modal').dataset.matchId=String(m.id??(m.home+'-'+m.away+'-'+m.date));
 const info=competitionInfo(m);
 $('predictionPanel').innerHTML=groqMatchMarkup(m)+predictionMarkup(m)+simulationMarkup(m);
 $('modalTitle').textContent=m.home+' — '+m.away;
 $('modalSub').textContent=(m.competition||m.sport)+' · '+fmt(m.date);
 $('matchSport').textContent=String(m.sport||'SPORT').replace(/_/g,' ').toUpperCase();
 $('matchCompetition').textContent=m.competition||'Compétition non communiquée';
 $('homeName').textContent=m.home||'Équipe domicile';
 $('awayName').textContent=m.away||'Équipe extérieure';
 const initials=name=>String(name||'?').trim().split(/\s+/).filter(Boolean).slice(0,2).map(part=>part.slice(0,1)).join('').toUpperCase();
 const modalCrest=(url,name)=>{const markup=teamCrestMarkup(url,name);return markup?markup.replace('alt=""','alt="'+initials(name)+'"').replace('onerror="this.remove()"','onerror="this.parentElement.textContent=this.alt"').replace('class="team-crest"','class="team-crest" style="width:100%;height:100%;object-fit:contain;padding:8px"'):initials(name);};
 $('homeBadge').innerHTML=modalCrest(m.home_logo||m.home_sportapi_logo||m.home_badge_url,m.home);
 $('awayBadge').innerHTML=modalCrest(m.away_logo||m.away_sportapi_logo||m.away_badge_url,m.away);
 $('matchKickoff').textContent=fmt(m.date);
 const basketball=m.sport==='basketball'?m.basketball_analysis:null;
 const verifiedFootball=m?.verified_statistics||{};
 const hasStats=m.sport==='basketball'?!!(basketball?.home?.sample_size&&basketball?.away?.sample_size):!!((m.statistics&&typeof m.statistics==='object'&&Object.keys(m.statistics).length)||Number(verifiedFootball.home?.sample_size)>0||Number(verifiedFootball.away?.sample_size)>0||m.home_record||m.away_record);
 const hasForm=m.sport==='basketball'?!!(basketball?.home?.last5?.sample_size||basketball?.away?.last5?.sample_size):!!(m.home_form||m.away_form||m.recent_form);
 const hasH2H=!!(m.head_to_head||m.h2h);
 const checks=[
  ['Affiche et calendrier',!!(m.home&&m.away&&m.date)],
  ['Source du calendrier',!!m.source],
  ['Lieu du match',!!m.venue],
  ['Bilans de saison',!!(m.home_record||m.away_record)],
  ['Statistiques récentes',hasStats],
  ['Forme récente',hasForm],
  ['Confrontations directes',hasH2H],
  ...(m.sport==='football'?[['Tirs cadrés récents',!!((m.statistics?.home?.shots_on_target_per_match!==undefined&&m.statistics?.away?.shots_on_target_per_match!==undefined)||(Number(verifiedFootball.home?.metrics?.shotsOnTarget?.sample_size)>0&&Number(verifiedFootball.away?.metrics?.shotsOnTarget?.sample_size)>0))],['Corners récents',!!((m.statistics?.home?.corners_per_match!==undefined&&m.statistics?.away?.corners_per_match!==undefined)||(Number(verifiedFootball.home?.metrics?.wonCorners?.sample_size)>0&&Number(verifiedFootball.away?.metrics?.wonCorners?.sample_size)>0))]]:[])
 ];
 const missing=checks.filter(x=>!x[1]).map(x=>x[0]);
 $('analysisState').textContent=hasStats||hasForm||hasH2H?'Données à recouper':'Diagnostic limité';
 $('diagnostic').innerHTML=analysisQuickVerdictMarkup(m)+analysisEvidenceMarkup(m)+'<div class="analysis-checklist"><strong>Contrôle des informations</strong><p style="margin:8px 0 0">Éléments vérifiés : '+checks.filter(x=>x[1]).map(x=>esc(x[0])).join(' · ')+'</p><p style="margin:6px 0 0">À compléter : '+(missing.length?missing.map(esc).join(' · '):'aucun élément manquant dans cette fiche')+'.</p></div>';
 const markets=m.sport==='football'?[
  ['Double chance (1X / X2)','À vérifier en premier','Nécessite forme domicile/extérieur et régularité.'],
  ['Plus/Moins de buts','À vérifier ensuite','Nécessite moyennes de buts et occasions récentes.'],
  ['Les deux équipes marquent','À vérifier ensuite','Nécessite fréquence BTTS et solidité défensive.'],
  ['Tirs totaux — équipe et total','Données événementielles à vérifier','Tirs tentés, tirs concédés et moyennes récentes par équipe.'],
  ['Tirs cadrés — équipe et total','Données événementielles à vérifier','Tirs cadrés pour et contre, moyennes récentes et séparation domicile/extérieur.'],
  ['Corners — équipe et total','Données événementielles à vérifier','Corners obtenus et concédés, moyennes récentes et tendances domicile/extérieur.'],
  ['Cartons jaunes et rouges','Données événementielles à vérifier','Cartons reçus et provoqués par équipe, arbitre uniquement si sa donnée est vérifiée.'],
  ['Fautes commises et subies','Données événementielles à vérifier','Volumes récents de fautes par équipe ; aucune estimation sans historique.'],
  ['Touches','Données événementielles à vérifier','Touches effectuées et concédées si la source les publie.'],
  ['Coups francs','Données événementielles à vérifier','Coups francs obtenus et concédés si disponibles.'],
  ['Hors-jeu','Données événementielles à vérifier','Fréquence des hors-jeu par équipe, sur matchs comparables.'],
  ['Arrêts des gardiens','Données événementielles à vérifier','Arrêts réalisés et tirs cadrés subis ; gardien titulaire à confirmer.'],
  ['Buts par mi-temps','Données événementielles à vérifier','Buts marqués et encaissés en première et deuxième mi-temps.'],
  ['Buteur et passeur décisif','Données joueurs à vérifier','Joueurs, titularisation, minutes, buts et passes décisives sur données fiables.'],
  ['Résultat 1N2','Plus exigeant','Nécessite avantage mesurable et effectifs confirmés.'],
  ['Score exact / buteur','Très spéculatif','À écarter sans données très solides.']
 ]:m.sport==='basketball'?[
  ['Handicap','À vérifier','Nécessite forme, rythme et disponibilité des joueurs.'],
  ['Total de points','À vérifier','Nécessite moyennes offensives/défensives récentes.'],
  ['Vainqueur','Plus exigeant','Nécessite effectifs et dynamique confirmés.']
 ]:m.sport==='tennis'?[
  ['Vainqueur du match','À vérifier','Nécessite surface, forme et état physique.'],
  ['Jeux / sets','À vérifier ensuite','Nécessite statistiques de service et retour.']
 ]:[
  ['Vainqueur','À vérifier','Nécessite forme et conditions de jeu.'],
  ['Totaux / manches','À vérifier ensuite','Nécessite statistiques récentes comparables.']
 ];
 const preferred=markets[0];
 const evidenceReady=hasStats||hasForm;
 if(m.sport==='football'){
  markets.find(x=>x[0].startsWith('Tirs cadrés'))[1]=(m.statistics?.home?.shots_on_target_per_match!==undefined&&m.statistics?.away?.shots_on_target_per_match!==undefined)?'Statistiques disponibles — à recouper':'En attente de statistiques vérifiées';
  markets.find(x=>x[0].startsWith('Corners'))[1]=(m.statistics?.home?.corners_per_match!==undefined&&m.statistics?.away?.corners_per_match!==undefined)?'Statistiques disponibles — à recouper':'En attente de statistiques vérifiées';
 }
 $('marketChoice').innerHTML='<div class="market featured"><span class="market-kicker">MARCHÉ À PRIVILÉGIER POUR L’ANALYSE</span><strong>'+esc(preferred[0])+'</strong><small>'+esc(preferred[1])+'</small><p class="hint" style="margin:7px 0 0">'+esc(preferred[2])+'</p><p style="margin:9px 0 0;color:var(--amber);font-size:12px"><strong>'+(evidenceReady?'À confirmer avec les statistiques disponibles.':'Aucune statistique de forme dans cette fiche : ne pas transformer ce marché en pari conseillé.')+'</strong></p></div>';
 const independent=findFootballSimulation(m);
 let simulationMarketsHtml='';
 if(independent){
  const names={1:'Victoire domicile',X:'Match nul',2:'Victoire extérieure'};
  const best=(independent.markets?.result_1x2||[])[0];
  const totals=independent.markets?.total_goals_over||[];
  const totalMarkup=totals.filter(x=>[1.5,2.5,3.5].includes(Number(x.line))).map(x=>'<div class="market"><strong>Plus de '+x.line+' but(s)</strong><small>'+Number(x.over_percent).toFixed(1)+'% · Moins : '+Number(x.under_percent).toFixed(1)+'%</small></div>').join('');
  const btts=independent.markets?.both_teams_to_score||{};
  $('marketChoice').innerHTML='<div class="market featured"><span class="market-kicker">TENDANCE DU SIMULATEUR INDÉPENDANT</span><strong>'+esc(names[best?.selection]||'Résultat incertain')+'</strong><small>'+Number(best?.probability_percent||0).toFixed(1)+'% selon le modèle</small><p class="hint" style="margin:7px 0 0">Buts attendus : '+Number(independent.expected_goals?.home||0).toFixed(2)+' – '+Number(independent.expected_goals?.away||0).toFixed(2)+'. Échantillon : '+esc(independent.evidence?.home_recent_matches||0)+' / '+esc(independent.evidence?.away_recent_matches||0)+' résultats.</p><p style="margin:9px 0 0;color:var(--amber);font-size:12px"><strong>Diagnostic exploratoire, pas une recommandation de pari : modèle non encore validé par backtest.</strong></p></div>';
  simulationMarketsHtml=totalMarkup+'<div class="market"><strong>Les deux équipes marquent</strong><small>Oui : '+Number(btts.yes_percent||0).toFixed(1)+'% · Non : '+Number(btts.no_percent||0).toFixed(1)+'%</small></div><div class="market"><strong>Double chance</strong><small>'+ (independent.markets?.double_chance||[]).map(x=>esc(x.selection)+' : '+Number(x.probability_percent).toFixed(1)+'%').join(' · ')+'</small></div>';
 }
 $('marketlist').innerHTML=simulationMarketsHtml+markets.slice(1).map(x=>'<div class="market"><strong>'+esc(x[0])+'</strong><small>'+esc(x[1])+'</small><p class="hint" style="margin:6px 0 0">'+esc(x[2])+'</p></div>').join('');
 const q=(site,terms)=>'https://www.google.com/search?q='+encodeURIComponent('site:'+site+' "'+m.home+'" "'+m.away+'" '+terms+' '+(m.competition||''));
 const groups=[
  ['Données et forme', [['ESPN','espn.com','stats standings form'],['Soccerway','soccerway.com','results form table'],['WorldFootball.net','worldfootball.net','match results'] ]],
  ['Analyses et previews', [['Sports Mole','sportsmole.co.uk','prediction preview'],['Forebet','forebet.com','prediction'],['PredictZ','predictz.com','prediction'],['WinDrawWin','windrawwin.com','prediction'] ]],
  ['Confrontations directes', [['11v11','11v11.com','head to head'],['WorldFootball.net','worldfootball.net','head to head'] ]]
 ];
 const recordedSources=(Array.isArray(m.source_records)?m.source_records:[]).map(r=>({name:(r.role==='secondary_fixture_cross_check'?'Référence secondaire · ':'')+(r.source||'Source'),url:r.source_url||r.url})).filter(r=>typeof r.url==='string'&&(r.url.startsWith('https://')||r.url.startsWith('http://'))).slice(0,8);
 const recordedMarkup=recordedSources.length?'<div class="sourcegroup"><h4>Sources et références de cette rencontre</h4><div class="predictionlinks">'+recordedSources.map(s=>'<a href="'+esc(s.url)+'" target="_blank" rel="noopener noreferrer">'+esc(s.name)+' ↗</a>').join('')+'</div></div>':'';
 $('sourcegroups').innerHTML=recordedMarkup+groups.map(g=>'<div class="sourcegroup"><h4>'+esc(g[0])+'</h4><div class="predictionlinks">'+g[1].map(s=>'<a href="'+esc(q(s[1],s[2]))+'" target="_blank" rel="noopener noreferrer">'+esc(s[0])+' ↗</a>').join('')+'</div></div>').join('');
 const rows=[['Équipe à domicile',m.home],['Pays domicile',m.home_country||'À confirmer'],['Bilan saison domicile',m.home_record||'Non communiqué par la source'],['Équipe extérieure',m.away],['Pays extérieur',m.away_country||'À confirmer'],['Bilan saison extérieur',m.away_record||'Non communiqué par la source'],['Sport',m.sport],['Compétition',m.competition],['Date et heure (Algérie)',fmt(m.date)],['Statut',m.status||'Non fourni'],['Stade',m.venue],['Source du calendrier',m.source],['Sources recensées',(m.sources||[]).join(' · ')||m.source],['Dernière vérification',m.verified_at?fmt(m.verified_at):'Non fournie'],['Identifiant de rencontre',m.id]];
 $('detailgrid').innerHTML=rows.map(([k,v])=>'<div><small>'+esc(k)+'</small>'+esc(v||'Non disponible')+'</div>').join('');
 renderHeadToHead(m);
 renderEventStatistics(m);
 const modal=$('modal');
 modal.classList.remove('inline-details');
 loadTeamAnalysis(m);
 showInstantDiagnostic(m);
}

function renderHeadToHead(m){
 const box=$('headToHeadPanel');if(!box)return;
 const h=m.head_to_head||m.h2h||{};
 const rows=Array.isArray(h.matches)?h.matches:[];
 const record=h.home_team_record||h.record||{};
 const recordText=Number.isFinite(Number(record.wins))||Number.isFinite(Number(record.draws))||Number.isFinite(Number(record.losses))
  ?'<p class="hint">Bilan '+esc(m.home)+': '+esc(record.wins??'—')+' victoire(s) · '+esc(record.draws??'—')+' nul(s) · '+esc(record.losses??'—')+' défaite(s).</p>':'';
 if(!rows.length){
  box.innerHTML='<strong>Aucune confrontation directe vérifiée disponible.</strong><p class="hint" style="margin-top:6px">Cela ne signifie pas qu’il n’y en a jamais eu : aucun match commun confirmé par identifiant n’est actuellement enregistré. Le H2H n’influence pas le modèle.</p>';
  return;
 }
 const list=rows.slice(0,10).map(item=>{
  const date=item.date&&Number.isFinite(Date.parse(item.date))?new Intl.DateTimeFormat('fr-FR',{dateStyle:'medium',timeZone:'Africa/Algiers'}).format(new Date(item.date)):'Date non communiquée';
  const score=Number.isFinite(Number(item.home_score))&&Number.isFinite(Number(item.away_score))?item.home_score+' – '+item.away_score:(item.score||'Score non communiqué');
  return '<div class="analysis-evidence-item"><strong>'+esc(item.home||m.home)+' '+esc(score)+' '+esc(item.away||m.away)+'</strong><small>'+esc(date)+' · '+esc(item.competition||'Compétition non précisée')+'</small></div>';
 }).join('');
 box.innerHTML=recordText+'<div class="analysis-evidence-grid">'+list+'</div><p class="analysis-source-note">Source : '+esc(h.source||'source non précisée')+'. '+esc(h.note||'Historique descriptif, sans influence sur les probabilités.')+'</p>';
}
function renderSportScoreTennisHistory(m){
 const form=m?.sportscore_player_form;
 if(!form||(!form.home?.matches?.length&&!form.away?.matches?.length))return '';
 const side=(label,entry)=>(entry?.matches||[]).length
  ?'<div class="sourcegroup"><h4>'+esc(label)+' · '+esc(entry.player||'Joueur')+' ('+esc(entry.sample_size||entry.matches.length)+' résultats)</h4><div class="analysis-evidence-grid">'+entry.matches.map(row=>{
    const result=row.result==='win'?'Victoire':row.result==='loss'?'Défaite':row.result==='draw'?'Égalité':'Résultat non calculé';
    const score=row.own_score!==null&&row.own_score!==undefined?String(row.own_score)+' – '+String(row.opponent_score??'—'):'Score non communiqué';
    const extras=[row.sets?'Sets : '+JSON.stringify(row.sets):'',row.statistics?'Statistiques : '+JSON.stringify(row.statistics):'',row.point_by_point?'Points : '+JSON.stringify(row.point_by_point):'',row.events?'Événements : '+JSON.stringify(row.events):''].filter(Boolean).join(' · ').slice(0,900);
    return '<div class="analysis-evidence-item"><strong>'+esc(result)+' · '+esc(score)+'</strong><small>'+esc(row.date?fmt(row.date):'Date non communiquée')+' · vs '+esc(row.opponent||'Adversaire non précisé')+' · '+esc(row.competition||'Tournoi non précisé')+'</small>'+(extras?'<small>'+esc(extras)+'</small>':'')+'</div>';
   }).join('')+'</div></div>':'';
 return '<section class="prediction-panel" style="margin-top:10px"><div class="prediction-headline"><h5>HISTORIQUE RÉCENT DES JOUEURS · SPORTScore</h5><span class="prediction-confidence">Résultats vérifiés</span></div>'+side('Domicile',form.home)+side('Extérieur',form.away)+'<p class="analysis-source-note"><a href="https://sportscore.com/" target="_blank" rel="noopener noreferrer">Powered by SportScore</a>. Historique descriptif ; aucune statistique absente n’est estimée.</p></section>';
}
function renderEventStatistics(m){
 const box=$('eventStatsPanel');if(!box)return;
 const recentSections=m.sport==='basketball'
  ?[{team:m.home,results:m.basketball_analysis?.home?.recent_results||[]},{team:m.away,results:m.basketball_analysis?.away?.recent_results||[]}]
  :(Array.isArray(m.recent_results)?m.recent_results:[]);
 const recentEventRows=recentSections.flatMap(section=>(section.results||[]).filter(row=>row.event_statistics).map(row=>({
  team:{name:row.event_statistics.team||section.team},event_id:row.event_statistics.event_id||row.event_id||null,date:row.event_statistics.date||row.date||null,source:row.event_statistics.source||'ESPN',
  statistics:(row.event_statistics.statistics||[]).map(stat=>({type:stat.name||stat.label,name:stat.name,value:stat.value,displayValue:stat.display_value}))
 })));
 const roots=[m.event_statistics,m.match_statistics,m.statistics_event,m.statistics,m.team_statistics].filter(x=>x&&typeof x==='object');
 const sides={home:[m.home,'home','home_team','local'],away:[m.away,'away','away_team','visitor']};
 const norm=v=>String(v||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
 const apiRows=roots.flatMap(root=>Array.isArray(root)?root:[]).concat(recentEventRows,Array.isArray(m.sportapi_recent_statistics)?m.sportapi_recent_statistics:[]);
 const apiAliases={shots:['Total Shots','Shots','totalShots','total_shots','shots'],shots_on_target:['Shots on Goal','Shots on Target','shotsOnTarget','shots_on_target','on_target'],shots_off_target:['Shots off Goal','Shots off Target','shotsOffTarget','shots_off_target'],corners:['Corner Kicks','Corners','cornerKicks','wonCorners','corners'],yellow_cards:['Yellow Cards','yellowCards','yellow_cards'],red_cards:['Red Cards','redCards','red_cards'],fouls:['Fouls','foulsCommitted','fouls','pf'],offsides:['Offsides','offsides'],saves:['Goalkeeper Saves','Saves','saves'],throw_ins:['Throw-ins','Throw Ins','throwIns','throw_ins'],free_kicks:['Free Kicks','freeKicks','free_kicks'],penalties:['Penalties','penalties','penaltyKickShots'],penalty_goals:['Penalty Goals','penaltyKickGoals'],substitutions:['Substitutions','substitutions'],blocked_shots:['Blocked Shots','blockedShots','blocked_shots'],possession:['Ball Possession','Possession','possessionPct','possession_pct'],completed_passes:['Completed Passes','completedPasses','accuratePasses','completed_passes'],total_passes:['Total Passes','totalPasses','Passes','total_passes'],pass_accuracy:['Pass Completion','Pass Completion %','passingAccuracy','passPct','pass_accuracy'],tackles:['Total Tackles','Tackles','totalTackles','tackles'],effective_tackles:['Effective Tackles','effectiveTackles'],tackle_accuracy:['Tackle %','tacklePct','tackle_accuracy'],interceptions:['Interceptions','interceptions'],clearances:['Clearances','Total Clearances','totalClearance'],effective_clearance:['Effective Clearances','effectiveClearance'],crosses:['Crosses','Total Crosses','totalCrosses'],accurate_crosses:['Accurate Crosses','accurateCrosses'],long_balls:['Long Balls','Total Long Balls','totalLongBalls'],accurate_long_balls:['Accurate Long Balls','accurateLongBalls'],long_ball_accuracy:['Long Ball %','longballPct'],shot_accuracy:['On Target %','shotPct'],total_rebounds:['Total Rebounds','totalRebounds','reb','total_rebounds'],offensive_rebounds:['Offensive Rebounds','offensiveRebounds','oreb','offensive_rebounds'],defensive_rebounds:['Defensive Rebounds','defensiveRebounds','dreb','defensive_rebounds'],assists:['Assists','assists','ast'],steals:['Steals','steals','stl'],blocks:['Blocks','blocks','blk'],turnovers:['Turnovers','turnovers','totalTurnovers','tov'],three_point_field_goal_pct:['3 Point Field Goal Percentage','threePointFieldGoalPct','three_point_field_goal_pct','tp_pct'],free_throw_pct:['Free Throw Percentage','freeThrowPct','free_throw_pct','ft_pct'],field_goal_pct:['Field Goal Percentage','fieldGoalPct','field_goal_pct','fg_pct'],points_in_paint:['Points in Paint','pointsInPaint','pts_paint'],fast_break_points:['Fast Break Points','fastBreakPoints','pts_fastbreak'],turnover_points:['Turnover Points','turnoverPoints','pts_off_tov'],technical_fouls:['Technical Fouls','technicalFouls','totalTechnicalFouls'],largest_lead:['Largest Lead','largestLead','largest_lead'],lead_changes:['Lead Changes','leadChanges'],lead_percentage:['Percent Led','leadPercentage'],team_turnovers:['Team Turnovers','teamTurnovers'],total_technical_fouls:['Total Technical Fouls','totalTechnicalFouls'],penalty_goals:['Penalty Kick Goals','penaltyKickGoals'],first_half_goals:['First Half Goals','firstHalfGoals'],second_half_goals:['Second Half Goals','secondHalfGoals'],field_goals_made_attempted:['Field Goals Made-Field Goals Attempted','fieldGoalsMade-fieldGoalsAttempted','field_goals_made_attempted'],three_point_field_goals_made_attempted:['Three Point Field Goals Made-Three Point Field Goals Attempted','threePointFieldGoalsMade-threePointFieldGoalsAttempted','three_point_field_goals_made_attempted'],free_throws_made_attempted:['Free Throws Made-Free Throws Attempted','freeThrowsMade-freeThrowsAttempted','free_throws_made_attempted'],quarter1_points:['Quarter 1 Points','quarter1Points'],quarter2_points:['Quarter 2 Points','quarter2Points'],quarter3_points:['Quarter 3 Points','quarter3Points'],quarter4_points:['Quarter 4 Points','quarter4Points']};
 const apiSamples={home:{},away:{}};
 const apiValue=(side,key)=>{
  const team=norm(sides[side][0]),values=[];
  for(const row of apiRows){
   const rowTeam=norm(row?.team?.name||row?.team_name||row?.name);
   if(!rowTeam||rowTeam!==team)continue;
   for(const stat of Array.isArray(row.statistics)?row.statistics:[]){
    const types=[stat?.type,stat?.name,stat?.label].map(norm).filter(Boolean);
    if((apiAliases[key]||[]).some(alias=>types.some(type=>type===norm(alias)||type.includes(norm(alias))))){
     const raw=stat.value??stat.displayValue??stat.display_value;
     if(raw!==null&&raw!==undefined&&raw!==''&&Number.isFinite(Number(String(raw).replace('%',''))))values.push(Number(String(raw).replace('%','')));
    }
   }
  }
  apiSamples[side][key]=values.length;
  if(!values.length)return null;
  const average=values.reduce((sum,value)=>sum+value,0)/values.length;
  const percentageKeys=['pass_accuracy','shot_accuracy','cross_accuracy','tackle_accuracy','long_ball_accuracy'];
  return Number((percentageKeys.includes(key)&&average>0&&average<=1?average*100:average).toFixed(1));
 };
 const apiTextValue=(side,key)=>{
  const team=norm(sides[side][0]);
  for(const row of apiRows){
   const rowTeam=norm(row?.team?.name||row?.team_name||row?.name);
   if(!rowTeam||rowTeam!==team)continue;
   for(const stat of Array.isArray(row.statistics)?row.statistics:[]){
    const types=[stat?.type,stat?.name,stat?.label].map(norm).filter(Boolean);
    if((apiAliases[key]||[]).some(alias=>types.some(type=>type===norm(alias)||type.includes(norm(alias))))){
     const raw=stat.display_value??stat.displayValue??stat.value;
     if(raw!==null&&raw!==undefined&&raw!=="")return String(raw);
    }
   }
  }
  return null;
 };
 const number=(v)=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(String(v).replace('%','')))?Number(String(v).replace('%','')):null;
 const read=(obj,keys)=>{
  if(!obj||typeof obj!=='object')return null;
  for(const key of keys){const v=number(obj[key]??obj[key+'_per_match']);if(v!==null)return v;}
  return null;
 };
 const pick=(side,keys,apiKey)=>{
  for(const root of roots){
   if(Array.isArray(root))continue;
   const detailed=read(root.detailed_match_statistics?.[side]?.averages,keys);
   if(detailed!==null)return detailed;
   const sideKey=sides[side].slice(1).find(k=>root[k]&&typeof root[k]==='object');
   if(sideKey){const v=read(root[sideKey],keys);if(v!==null)return v;}
   const v=read(root,keys.map(k=>k+'_'+side).concat(keys.map(k=>side+'_'+k)));
   if(v!==null)return v;
   for(const key of keys){const row=root[key];if(row&&typeof row==='object'){const v=read(row,sides[side].slice(1));if(v!==null)return v;}}
  }
  return apiKey?apiValue(side,apiKey):null;
 };
 const metrics=[
  ['Tirs totaux',['shots'],'shots'],['Tirs cadrés',['shots_on_target'],'shots_on_target'],['Tirs non cadrés',['shots_off_target'],'shots_off_target'],['Tirs bloqués',['blocked_shots'],'blocked_shots'],['Précision des tirs cadrés (%)',['shot_accuracy'],'shot_accuracy','%'],
  ['Corners',['corners'],'corners'],['Fautes commises',['fouls'],'fouls'],['Cartons jaunes',['yellow_cards'],'yellow_cards'],['Cartons rouges',['red_cards'],'red_cards'],['Hors-jeu',['offsides'],'offsides'],['Arrêts des gardiens',['saves'],'saves'],['Possession (%)',['possession'],'possession','%'],
  ['Passes réussies',['completed_passes'],'completed_passes'],['Passes tentées',['total_passes'],'total_passes'],['Précision des passes (%)',['pass_accuracy'],'pass_accuracy','%'],
  ['Centres totaux',['crosses'],'crosses'],['Centres réussis',['accurate_crosses'],'accurate_crosses'],['Précision des centres (%)',['cross_accuracy'],'cross_accuracy','%'],
  ['Tacles totaux',['tackles'],'tackles'],['Tacles réussis',['effective_tackles'],'effective_tackles'],['Efficacité des tacles (%)',['tackle_accuracy'],'tackle_accuracy','%'],['Interceptions football',['interceptions'],'interceptions'],
  ['Dégagements totaux',['clearances'],'clearances'],['Dégagements réussis',['effective_clearance'],'effective_clearance'],['Ballons longs',['long_balls'],'long_balls'],['Ballons longs réussis',['accurate_long_balls'],'accurate_long_balls'],['Précision des ballons longs (%)',['long_ball_accuracy'],'long_ball_accuracy','%'],
  ['Buts en 1re mi-temps',['first_half_goals'],'first_half_goals'],['Buts en 2e mi-temps',['second_half_goals'],'second_half_goals'],['Penalties tentés',['penalties'],'penalties'],['Buts sur penalty',['penalty_goals'],'penalty_goals'],['Touches',['throw_ins'],'throw_ins'],['Coups francs',['free_kicks'],'free_kicks'],['Remplacements',['substitutions'],'substitutions'],
  ['Basket · 1er quart-temps',['quarter1_points'],'quarter1_points'],['Basket · 2e quart-temps',['quarter2_points'],'quarter2_points'],['Basket · 3e quart-temps',['quarter3_points'],'quarter3_points'],['Basket · 4e quart-temps',['quarter4_points'],'quarter4_points'],
  ['Tirs réussis / tentés (dernier match)',['field_goals_made_attempted'],'field_goals_made_attempted','text'],['Adresse générale (%)',['field_goal_pct'],'field_goal_pct','%'],['3 points réussis / tentés (dernier match)',['three_point_field_goals_made_attempted'],'three_point_field_goals_made_attempted','text'],['Adresse à 3 points (%)',['three_point_field_goal_pct'],'three_point_field_goal_pct','%'],['Lancers francs réussis / tentés (dernier match)',['free_throws_made_attempted'],'free_throws_made_attempted','text'],['Adresse aux lancers francs (%)',['free_throw_pct'],'free_throw_pct','%'],
  ['Rebonds totaux',['total_rebounds'],'total_rebounds'],['Rebonds offensifs',['offensive_rebounds'],'offensive_rebounds'],['Rebonds défensifs',['defensive_rebounds'],'defensive_rebounds'],['Passes décisives',['assists'],'assists'],['Balles volées (basket)',['steals'],'steals'],['Contres',['blocks'],'blocks'],['Pertes de balle',['turnovers'],'turnovers'],['Pertes de balle équipe',['team_turnovers'],'team_turnovers'],['Fautes basket',['fouls'],'fouls'],['Fautes techniques',['technical_fouls'],'technical_fouls'],['Fautes techniques totales',['total_technical_fouls'],'total_technical_fouls'],['Points après pertes de balle',['turnover_points'],'turnover_points'],['Points dans la raquette',['points_in_paint'],'points_in_paint'],['Points en contre-attaque',['fast_break_points'],'fast_break_points'],['Plus grande avance',['largest_lead'],'largest_lead'],['Changements de leader',['lead_changes'],'lead_changes'],['Part du match en tête (%)',['lead_percentage'],'lead_percentage','%']
 ];
 const cards=metrics.map(([label,keys,apiKey,format])=>{
  const value=(side)=>format==='text'?apiTextValue(side,apiKey):pick(side,keys,apiKey);
  const h=value('home'),a=value('away'),suffix=label==='Possession'||label.includes('(%)')?'%':'';
  if(h===null&&a===null)return '';
  const sampleNote=apiKey&&(apiSamples.home[apiKey]||apiSamples.away[apiKey])?' · Échantillon : '+(apiSamples.home[apiKey]||0)+' / '+(apiSamples.away[apiKey]||0)+' match(s)':'';
  return '<div class="analysis-evidence-item"><strong>'+esc(label)+'</strong><small>'+esc(m.home)+': '+(h===null?'—':esc(h)+suffix)+' · '+esc(m.away)+': '+(a===null?'—':esc(a)+suffix)+sampleNote+'</small></div>';
 }).filter(Boolean).join('');
 const playerSource=m.player_statistics||m.players||m.lineups||m.player_events||
  recentSections.flatMap(section=>(section.results||[]).flatMap(row=>row.event_statistics?.player_statistics||[]));
 let playerRows=[];
 if(Array.isArray(playerSource))playerRows=playerSource.flatMap(x=>Array.isArray(x?.players)?x.players:[x]);
 else if(Array.isArray(playerSource?.players))playerRows=playerSource.players;
 else if(playerSource&&typeof playerSource==='object')playerRows=Object.values(playerSource).flatMap(x=>Array.isArray(x)?x:Array.isArray(x?.players)?x.players:[]);
 const playerValue=(p,keys)=>{
  for(const key of keys){const v=p?.[key];if(v!==undefined&&v!==null&&v!=='')return v;}
  const stats=Array.isArray(p?.statistics)?p.statistics:[];
  const aliases=keys.map(norm);
  const row=stats.find(stat=>aliases.some(alias=>norm(stat.name||stat.label)===alias||norm(stat.name||stat.label).includes(alias)));
  return row?.value??row?.display_value??null;
 };
 const playerFields=m.sport==='basketball'
  ?[['Points',['points','pts']],['Rebonds',['rebounds','reb','total rebounds']],['Passes décisives',['assists','ast']],['Interceptions',['steals','stl']],['Contres',['blocks','blk']],['Pertes de balle',['turnovers','to']],['Minutes',['minutes','min']]]
  :[['Buts',['goals','scored']],['Passes décisives',['assists','goal_assists']],['Tirs',['shots','total_shots']],['Tirs cadrés',['shots_on_target','on_target']],['Fautes commises',['fouls','fouls_committed']],['Cartons jaunes',['yellow_cards']],['Cartons rouges',['red_cards']],['Minutes',['minutes','minutes_played']]];
 const players=playerRows.length?'<div class="analysis-evidence-grid">'+playerRows.slice(0,30).map(p=>{
  const person=p.player||p,name=person.name||person.player_name||person.full_name||person.displayName||'Joueur non identifié',team=typeof p.team==='string'?p.team:(p.team?.name||p.team_name||'Équipe non précisée');
  const fields=playerFields.map(([label,keys])=>label+': '+(playerValue(p,keys)??'indisponible')).join(' · ');
  return '<div class="analysis-evidence-item"><strong>'+esc(name)+'</strong><small>'+esc(team)+' · '+esc(fields)+'</small></div>';
 }).join('')+'</div>':'<p class="analysis-source-note"><strong>Statistiques individuelles des joueurs :</strong> indisponibles dans les résumés consultés pour cette rencontre. Aucun joueur ni buteur potentiel ne sera inventé.</p>';
 const firstRecentEvent=recentSections.flatMap(section=>section.results||[]).map(row=>row.event_statistics).find(Boolean)||null;
 const source=roots.map(root=>root.source||root.provider).find(Boolean)||m.event_statistics?.source||m.statistics?.source||firstRecentEvent?.source||null;
 const sourceUrl=roots.map(root=>root.source_url||root.url).find(url=>typeof url==='string'&&(url.startsWith('https://')||url.startsWith('http://')))||m.event_statistics?.source_url||m.statistics?.source_url||firstRecentEvent?.source_url||null;
 const sourceLink=sourceUrl?' · <a href="'+esc(sourceUrl)+'" target="_blank" rel="noopener noreferrer" style="color:var(--green)">Ouvrir la source statistique ↗</a>':'';
 const statPredictionDefs=m.sport==='basketball'
  ?[['Rebonds totaux','total_rebounds'],['Rebonds offensifs','offensive_rebounds'],['Rebonds défensifs','defensive_rebounds'],['Passes décisives','assists'],['Interceptions','steals'],['Contres','blocks'],['Pertes de balle','turnovers'],['Points dans la raquette','points_in_paint'],['Points en contre-attaque','fast_break_points'],['Fautes','fouls']]
  :[['Tirs totaux','shots'],['Tirs cadrés','shots_on_target'],['Tirs non cadrés','shots_off_target'],['Tirs bloqués','blocked_shots'],['Corners','corners'],['Cartons jaunes','yellow_cards'],['Cartons rouges','red_cards'],['Fautes','fouls'],['Hors-jeu','offsides'],['Arrêts du gardien','saves'],['Touches','throw_ins'],['Coups francs','free_kicks'],['Centres','crosses'],['Tacles','tackles'],['Interceptions','interceptions'],['Dégagements','clearances']];
 const poissonOverPct=(lambda,line)=>{
  if(!Number.isFinite(lambda)||lambda<0)return null;
  let probability=Math.exp(-lambda),cumulative=probability;
  for(let k=1;k<=Math.floor(line);k++){probability*=lambda/k;cumulative+=probability;}
  return Number(((1-cumulative)*100).toFixed(1));
 };
 const statPredictionCards=statPredictionDefs.map(([label,key])=>{
  const homeValue=apiValue('home',key),awayValue=apiValue('away',key);
  if(homeValue===null&&awayValue===null)return '';
  const homeN=apiSamples.home[key]||0,awayN=apiSamples.away[key]||0;
  const partial='<small>'+esc(m.home)+': '+(homeValue===null?'indisponible':Number(homeValue).toFixed(1)+'/match')+' · '+esc(m.away)+': '+(awayValue===null?'indisponible':Number(awayValue).toFixed(1)+'/match')+'</small>';
  if(homeValue===null||awayValue===null)return '<div class="analysis-evidence-item"><strong>'+esc(label)+' · projection partielle</strong>'+partial+'<small>Le total du match n’est pas calculé : une équipe n’a pas de moyenne vérifiée.</small></div>';
  const expected=homeValue+awayValue;
  const lines=[...new Set([Math.max(0,Math.floor(expected)-1)+0.5,Math.floor(expected)+0.5,Math.ceil(expected)+0.5])];
  const lineHtml=lines.map(line=>'<span class="prediction-score-chip">Plus de '+line+' · <b>'+poissonOverPct(expected,line)+'%</b></span>').join('');
  const evidence=Math.min(homeN,awayN);
  const sampleLabel=evidence>=5?'échantillon fourni':evidence>=3?'échantillon limité':'échantillon réduit';
  return '<div class="analysis-evidence-item"><strong>'+esc(label)+' · total attendu '+expected.toFixed(1)+'</strong>'+partial+'<small>'+sampleLabel+' · '+homeN+' / '+awayN+' observation(s) vérifiées</small><div class="prediction-score-list">'+lineHtml+'</div></div>';
 }).filter(Boolean).join('');
 const statMarketBlock=statPredictionCards&&!simulationByMatch.get(String(m.id))?.markets?.event_statistics?.length?'<section class="prediction-panel"><div class="prediction-headline"><h5>PRÉDICTIONS DES STATISTIQUES DE MATCH</h5><span class="prediction-confidence">Données disponibles</span></div><p class="hint">Estimations calculées à partir des moyennes historiques réellement observées pour chaque équipe. Les seuils utilisent une approximation de Poisson ; la fiabilité dépend du nombre d’observations et ces estimations ne sont pas des garanties.</p><div class="analysis-evidence-grid">'+statPredictionCards+'</div></section>':'';
 const eventPredictionMarkets=m.event_prediction_markets?.markets||[];
 const eventMarketPct=value=>Number.isFinite(Number(value))?Number(value).toFixed(1)+'%':'—';
 const eventMarketLines=rows=>(rows||[]).map(row=>'<span class="prediction-score-chip">+ '+esc(row.line)+' · <b>'+eventMarketPct(row.over_percent)+'</b> <small>− '+eventMarketPct(row.under_percent)+'</small></span>').join('');
 const eventPredictionMarketBlock=eventPredictionMarkets.length?'<section class="prediction-panel"><div class="prediction-headline"><h5>PRONOSTICS DES STATISTIQUES VÉRIFIÉES</h5><span class="prediction-confidence">'+esc(m.event_prediction_markets.confidence||'limitée')+'</span></div><p class="hint">Estimations de marchés de comptage à partir des moyennes historiques réellement vérifiées. Les marchés d’une seule équipe restent visibles si l’autre côté manque ; aucun total combiné n’est alors inventé.</p><div class="analysis-evidence-grid">'+eventPredictionMarkets.map(market=>{
  const home=market.home||{},away=market.away||{},total=market.total;
  const confidence=({moderate:'modérée',limited:'limitée',very_limited:'très faible'})[market.confidence]||market.confidence||'limitée';
  const side=(name,item)=>item.expected===null||item.expected===undefined?'':('<small>'+esc(name)+' : '+Number(item.expected).toFixed(1)+'/match · '+esc(item.sample_size||0)+' observation(s)</small>'+('<div class="prediction-score-list">'+eventMarketLines(item.lines)+'</div>'));
  const totalMarkup=total?'<small>Total attendu : '+esc(market.expected_total)+' · échantillon minimum : '+esc(total.sample_size)+'</small><div class="prediction-score-list">'+eventMarketLines(total.lines)+'</div>':'<small>Total du match non calculé : historique manquant pour une équipe.</small>';
  return '<div class="analysis-evidence-item"><strong>'+esc(market.label)+' · confiance '+esc(confidence)+'</strong>'+side(m.home,home)+side(m.away,away)+totalMarkup+'</div>';
 }).join('')+'</div><p class="analysis-source-note">Modèle exploratoire de Poisson ; probabilités indicatives, non garanties.</p></section>':'';
 const eventBlock=cards?'<div class="analysis-evidence-grid">'+cards+'</div>':'<div class="analysisnote"><strong>Aucune statistique collective vérifiée reçue pour cette rencontre.</strong><p class="hint">Tirs, tirs cadrés, corners, cartons, fautes, hors-jeu, arrêts, touches, coups francs, penalties et buts par mi-temps restent en attente d’une source gratuite et exploitable. Aucune valeur ne sera estimée ni remplacée par zéro.</p></div>';
 box.innerHTML='<p class="hint"><strong>Statistiques événementielles vérifiées.</strong> Moyennes calculées à partir des derniers matchs historiques dont le résumé ESPN fournit la statistique. L’échantillon varie selon l’indicateur ; une donnée absente reste indisponible et n’est jamais remplacée par zéro. Ces valeurs décrivent les matchs précédents, pas la rencontre à venir.</p>'+eventBlock+(eventPredictionMarketBlock||statMarketBlock)+renderSportScoreTennisHistory(m)+'<p class="analysis-source-note">Source statistique : '+esc(source||'aucune source événementielle confirmée')+sourceLink+'. Les indicateurs non couverts attendent une source exploitable.</p>';
 const playerBox=$('playerStatsPanel');
 if(playerBox)playerBox.innerHTML=players;
}
function loadTeamAnalysis(m){
 const box=$('liveAnalysis');
 if(m.sport==='cricket'||m.sport==='tennis'){
  box.innerHTML='<strong>Analyse dédiée en préparation.</strong><p class="hint" style="margin:6px 0 0">Les rencontres sont collectées depuis ESPN. Les modèles cricket et tennis attendent encore des historiques statistiques suffisamment complets avant de publier une projection.</p>';
  return;
 }
 if(m.sport==='basketball'&&m.basketball_analysis){
  box.innerHTML='<strong>Analyse basket issue des résultats vérifiés.</strong><p class="hint" style="margin:6px 0 0">Les statistiques et la projection ci-dessus reposent sur les calendriers ESPN des deux équipes. Les blessures, rotations et temps de repos ne sont pas intégrés.</p>';
  return;
 }
 const collected=Array.isArray(m.recent_results)?m.recent_results:[];
 const hasCollected=collected.some(team=>Array.isArray(team.results)&&team.results.length>0);
 if(hasCollected||m.analysis_evidence){
  const teamCards=collected.map(team=>{
   const results=Array.isArray(team.results)?team.results:[];
   const summary=team.summary||{};
   const rows=results.slice(0,10).map(item=>{
    const score=Number.isFinite(Number(item.goals_for))&&Number.isFinite(Number(item.goals_against))?item.goals_for+' – '+item.goals_against:'score indisponible';
    const resultLabel=item.result==='W'?'Victoire':item.result==='D'?'Nul':item.result==='L'?'Défaite':'Résultat non classé';
    return '<li>'+esc(new Date(item.date).toLocaleDateString('fr-FR',{timeZone:'Africa/Algiers'}))+' · '+esc(item.opponent)+' · '+esc(score)+' · '+esc(resultLabel)+'</li>';
   }).join('');
   const form=esc(summary.form||'—');
   const record=[summary.wins??0,summary.draws??0,summary.losses??0].join(' / ');
   const last5=summary.last5||{};
   const venue=summary.venue_split||{};
   const pct=value=>value===null||value===undefined?'—':value+'%';
   const venueText='Domicile : '+(venue.home?.sample_size??0)+' matchs, '+(venue.home?.wins??'—')+' V, '+pct(venue.home?.win_rate)+' · Extérieur : '+(venue.away?.sample_size??0)+' matchs, '+(venue.away?.wins??'—')+' V, '+pct(venue.away?.win_rate);
   const trends='+1,5 buts '+pct(summary.over_1_5_rate)+' · +2,5 buts '+pct(summary.over_2_5_rate)+' · +3,5 buts '+pct(summary.over_3_5_rate)+' · -2,5 buts '+pct(summary.under_2_5_rate)+' · BTTS '+pct(summary.both_teams_scored_rate)+' · marque au moins 1 but '+pct(summary.scoring_rate);
   const extra='Moyenne marquée '+(summary.average_goals_for??'—')+' · encaissée '+(summary.average_goals_against??'—')+' · total buts/match '+(summary.average_total_goals??'—')+' · victoire '+pct(summary.win_rate)+' · clean sheets '+(summary.clean_sheets??'—')+' ('+pct(summary.clean_sheet_rate)+') · différence buts '+(summary.goal_difference??'—')+' · points/match '+(summary.points_per_match??'—')+' · série '+esc(summary.current_streak||'—');
   return '<div class="market" style="margin-top:10px"><strong>'+esc(team.team||'Équipe')+'</strong><p class="hint">Forme sur '+(summary.sample_size??0)+' matchs : '+form+' · V/N/D : '+record+' · Buts : '+(summary.goals_for??'—')+' pour, '+(summary.goals_against??'—')+' contre</p><p class="hint">5 derniers : '+esc(last5.form||'—')+' · '+(last5.wins??0)+' V / '+(last5.draws??0)+' N / '+(last5.losses??0)+' D · taux de victoire '+pct(last5.win_rate)+'</p><p class="hint">'+extra+'</p><p class="hint">'+trends+'</p><p class="hint">Répartition selon le lieu : '+venueText+'</p>'+(rows?'<ul style="margin:8px 0 0;padding-left:18px">'+rows+'</ul>':'<p class="hint">Aucun résultat terminé exploitable reçu pour cette équipe.</p>')+'</div>';
  }).join('');
  const homeSummary=collected.find(team=>team.team===m.home)?.summary||m.statistics?.home||{};
  const awaySummary=collected.find(team=>team.team===m.away)?.summary||m.statistics?.away||{};
  const comparisons=[
   ['Taux de victoire',homeSummary.win_rate,awaySummary.win_rate,'%'],
   ['Buts marqués / match',homeSummary.average_goals_for,awaySummary.average_goals_for,''],
   ['Buts encaissés / match',homeSummary.average_goals_against,awaySummary.average_goals_against,''],
   ['Matchs sans encaisser',homeSummary.clean_sheet_rate,awaySummary.clean_sheet_rate,'%'],
   ['Les deux équipes marquent',homeSummary.both_teams_scored_rate,awaySummary.both_teams_scored_rate,'%'],
   ['Total de buts / match',homeSummary.average_total_goals,awaySummary.average_total_goals,''],
   ['Plus de 1,5 buts',homeSummary.over_1_5_rate,awaySummary.over_1_5_rate,'%'],
   ['Plus de 2,5 buts',homeSummary.over_2_5_rate,awaySummary.over_2_5_rate,'%'],
   ['Plus de 3,5 buts',homeSummary.over_3_5_rate,awaySummary.over_3_5_rate,'%'],
   ['Moins de 2,5 buts',homeSummary.under_2_5_rate,awaySummary.under_2_5_rate,'%'],
   ['Buts en première mi-temps / match',homeSummary.half_time?.average_goals_for,awaySummary.half_time?.average_goals_for,''],
   ['Buts encaissés en première mi-temps / match',homeSummary.half_time?.average_goals_against,awaySummary.half_time?.average_goals_against,'']
  ].filter(item=>Number.isFinite(item[1])&&Number.isFinite(item[2]));
  const comparisonHtml=comparisons.length?'<div class="market" style="margin-top:12px"><strong>Comparaison directe des tendances</strong><p class="hint">Même fenêtre de résultats pour les deux équipes ; ces écarts décrivent le passé et ne prédisent pas le score.</p>'+comparisons.map(item=>'<p class="hint" style="display:flex;justify-content:space-between;gap:10px;border-top:1px solid var(--line);padding-top:7px"><span>'+esc(item[0])+'</span><b>'+item[1]+item[3]+' — '+item[2]+item[3]+'</b></p>').join('')+'</div>':'';
  const sourceLinks=collected.map(team=>team.results||[]).flat().map(item=>item.source_url).filter(Boolean);
  const sourceUrl=sourceLinks[0]||m.analysis_evidence?.home_schedule_url||m.analysis_evidence?.away_schedule_url||'https://www.espn.com/soccer/';
  box.innerHTML=(hasCollected?'<p><strong>Analyse progressive :</strong> résultats récents collectés pour cette rencontre.</p>':'<p><strong>Analyse en attente :</strong> la source ESPN n’a pas encore fourni de résultats récents exploitables pour les deux équipes.</p>')+teamCards+comparisonHtml+'<p class="hint" style="margin-top:10px">Source : <a href="'+esc(sourceUrl)+'" target="_blank" rel="noopener noreferrer" style="color:var(--green)">ESPN — calendriers et résultats des équipes</a>. Les statistiques sont calculées uniquement à partir des matchs terminés effectivement renvoyés par la source. Les taux sont des fréquences historiques, pas des probabilités garanties.</p>';
  return;
 }
 box.innerHTML='<strong>Collecte en attente.</strong><p class="hint" style="margin:6px 0 0">Les résultats récents vérifiés ne sont pas encore disponibles pour cette rencontre. Le site attend une collecte depuis ses sources autorisées ; aucune donnée ne sera inventée ni récupérée depuis un fournisseur non validé.</p>';
}

async function refreshDataBank(){
 const ids=['bankFootball','bankBasketball','bankObservations'];
 const fmt=value=>Number.isFinite(Number(value))?new Intl.NumberFormat('fr-FR').format(Number(value)):'—';
 try{
  const response=await fetch('./data/system-status.json',{headers:{accept:'application/json'},cache:'no-store'});
  if(!response.ok)throw Error('Rapport indisponible');
  const report=await response.json(),m=report.metrics||{},a=report.archive_research?.coverage||{};
  const values=[m.sport_counts?.football,m.sport_counts?.basketball,m.source_observations];
  ids.forEach((id,index)=>{const node=$(id);if(node)node.textContent=fmt(values[index]);});
  const stamp=report.generated_at?new Intl.DateTimeFormat('fr-FR',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Africa/Algiers'}).format(new Date(report.generated_at)):'date non communiquée';
  $('bankUpdated').textContent='Cycle vérifié · '+stamp;
  $('bankNote').textContent=(m.queued_deep_review_tasks??0)+' missions de collecte et de vérification restent en attente de preuves pour les nouvelles rencontres.';
 }catch(error){$('bankUpdated').textContent='Rapport temporairement indisponible';$('bankNote').textContent='La banque interne reste conservée. Les chiffres seront affichés au prochain chargement réussi du rapport.';}
}
async function refreshGroqReviewData(){
 try{
  const response=await fetch('./data/groq-review.json',{headers:{accept:'application/json'},cache:'no-store'});
  if(!response.ok)throw Error('Rapport Groq indisponible');
  groqReviewData=await response.json();
  if(all.length)render();
 }catch(error){groqReviewData=null;}
}
async function refreshSimulationData(){
 try{
  const response=await fetch('./data/simulation-lab.json',{headers:{accept:'application/json'},cache:'no-store'});
  if(!response.ok)throw Error('Simulation indisponible');
  const data=await response.json();
  simulationByMatch=new Map((Array.isArray(data.predictions)?data.predictions:[]).map(item=>[String(item.match_id),item]));
  simulationCoverage=data.coverage||null;
  if(all.length)render();
 }catch(error){simulationByMatch=new Map();simulationCoverage=null;}
}
async function refreshBasketballSimulationData(){
 try{
  const response=await fetch('./data/basketball-simulation-lab.json',{headers:{accept:'application/json'},cache:'no-store'});
  if(!response.ok)throw Error('Simulation basket indisponible');
  const data=await response.json();
  basketballSimulationByMatch=new Map((Array.isArray(data.predictions)?data.predictions:[]).map(item=>[String(item.match_id),item]));
  if(all.length)render();
 }catch(error){basketballSimulationByMatch=new Map();}
}
const CACHE_KEY='expert-coupon-calendar-cache-v2';
async function load(){
 const btn=$('refresh');
 btn.disabled=true;
 btn.textContent='Chargement…';
 $('connection').textContent='● Connexion…';
 if(!all.length){
  try{
   const cached=JSON.parse(localStorage.getItem(CACHE_KEY)||'null');
   if(cached&&Array.isArray(cached.matches)&&cached.matches.length){
    all=cached.matches.filter(valid);
    if(all.length){
     visibleMatchLimit=MATCHES_PER_BATCH;
     render();
     applyTeamBadges(all).then(()=>render()).catch(()=>{});
     $('connection').textContent='● Cache calendrier · actualisation';
     $('connection').style.color='var(--amber)';
     if(cached.generated_at)$('updated').textContent=fmt(cached.generated_at);
     render();
    }
   }
  }catch(cacheError){}
 }
 try{
  const response=await fetch(API,{headers:{accept:'application/json'},cache:'default'});
  if(!response.ok)throw Error('HTTP '+response.status);
  const data=await response.json();
  const rows=Array.isArray(data.matches)?data.matches
   :Array.isArray(data.days)?data.days.flatMap(day=>Array.isArray(day.matches)?day.matches:[]):null;
  if(!Array.isArray(rows))throw Error('Format calendrier invalide');
  all=rows.filter(valid);
  // Afficher les rencontres immédiatement : les logos ne doivent jamais bloquer le calendrier.
  detailCache.clear();
  detailPending.clear();
  visibleMatchLimit=MATCHES_PER_BATCH;
  render();
  applyTeamBadges(all).then(()=>render()).catch(error=>console.warn('Badges équipes indisponibles',error));
  if(all.length){
   try{localStorage.setItem(CACHE_KEY,JSON.stringify({matches:all,generated_at:data.generated_at||null}));}catch(cacheError){}
  }
  $('connection').textContent='● Calendrier connecté';
  $('connection').style.color='var(--green)';
  $('updated').textContent=data.generated_at?fmt(data.generated_at):'Non communiquée';
  render();
 }catch(error){
  let cachedAt=null;
  try{
   const cached=JSON.parse(localStorage.getItem(CACHE_KEY)||'null');
   if(cached&&Array.isArray(cached.matches)&&cached.matches.length){
    all=cached.matches.filter(valid);
    cachedAt=cached.generated_at||null;
   }
  }catch(cacheError){}
  $('connection').textContent=all.length?'● Calendrier sauvegardé':'● API indisponible';
  $('connection').style.color='var(--amber)';
  if(cachedAt)$('updated').textContent=fmt(cachedAt);else if(!all.length)$('updated').textContent='—';
  render();
  $('matches').insertAdjacentHTML('beforeend','<p class="hint">Connexion calendrier impossible ('+esc(error.message)+'). '+(all.length?'Les dernières rencontres valides sont conservées ; leur date de collecte est indiquée ci-dessus.':'Aucune donnée sauvegardée disponible pour le moment.')+' Réessayez après le rétablissement de la collecte.</p>');
 }finally{
  btn.disabled=false;
  btn.textContent='↻ Actualiser';
 }
}
window.addEventListener('ec:competition-select',event=>{const detail=event.detail||{},name=String(detail.name||'').trim(),nextSport=String(detail.sport||'').toLowerCase();if(!name)return;if(['football','basketball','cricket','tennis'].includes(nextSport))sport=nextSport;selectedCompetition=name;selectedCompetitionAliases=Array.isArray(detail.aliases)?detail.aliases.map(x=>String(x||'').trim()).filter(Boolean):[];searchQuery='';selectedDay='all';collapsedDays.clear();visibleMatchLimit=MATCHES_PER_BATCH;const input=$('matchSearchInput');if(input)input.value='';document.querySelectorAll('#sports [data-sport]').forEach(button=>button.classList.toggle('active',button.dataset.sport===sport));render();const heading=$('matches-heading')||$('heading');heading?.scrollIntoView({behavior:'smooth',block:'start'});});
$('matchSearchInput').addEventListener('input',e=>{selectedCompetition='';selectedCompetitionAliases=[];searchQuery=String(e.target.value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr').trim();selectedDay='all';collapsedDays.clear();visibleMatchLimit=MATCHES_PER_BATCH;clearTimeout(searchRenderTimer);searchRenderTimer=setTimeout(render,180);});
$('clearMatchSearch').addEventListener('click',()=>{clearTimeout(searchRenderTimer);$('matchSearchInput').value='';searchQuery='';selectedCompetition='';selectedCompetitionAliases=[];selectedDay='all';visibleMatchLimit=MATCHES_PER_BATCH;render();$('matchSearchInput').focus();});
$('sports').addEventListener('click',e=>{const b=e.target.closest('[data-sport]');if(!b)return;sport=b.dataset.sport;selectedDay='all';visibleMatchLimit=MATCHES_PER_BATCH;document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x===b));render();});
$('matches').addEventListener('click',e=>{const more=e.target.closest('[data-load-more]');if(more){visibleMatchLimit+=MATCHES_PER_BATCH;render();return;}const b=e.target.closest('[data-toggle-day]');if(!b)return;const key=b.dataset.toggleDay;if(collapsedDays.has(key))collapsedDays.delete(key);else collapsedDays.add(key);const expanded=!collapsedDays.has(key);b.setAttribute('aria-expanded',String(expanded));const panel=$('day-matches-'+key);if(panel)panel.hidden=!expanded;});
$('calendarDays').addEventListener('click',e=>{const b=e.target.closest('[data-day]');if(!b)return;selectedDay=b.dataset.day;visibleMatchLimit=MATCHES_PER_BATCH;render();});
$('filters').addEventListener('click',e=>{const b=e.target.closest('[data-status]');if(b){status=b.dataset.status;visibleMatchLimit=MATCHES_PER_BATCH;document.querySelectorAll('.filter').forEach(x=>x.classList.toggle('active',x===b));render();}});
$('instantDiagnostic').addEventListener('click',()=>{const match=all.find(item=>String(item.id??(item.home+'-'+item.away+'-'+item.date))===$('modal').dataset.matchId);if($('aiEngineSelect')?.value==='groq')requestLocalAi(match);else showInstantDiagnostic(match);});
$('askLocalAi').addEventListener('click',()=>{const match=all.find(item=>String(item.id??(item.home+'-'+item.away+'-'+item.date))===$('modal').dataset.matchId);requestLocalAi(match);});
$('groqChatSend').addEventListener('click',sendGroqChatMessage);
$('groqChatInput').addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();sendGroqChatMessage();}});
$('askGrokStats').addEventListener('click',()=>{const match=all.find(item=>String(item.id??(item.home+'-'+item.away+'-'+item.date))===$('modal').dataset.matchId);requestGrokStats(match);});
$('refresh').addEventListener('click',load);$('close').addEventListener('click',()=>{const modal=$('modal');matchOpenRequest++;if(modal.open)modal.close();else modal.removeAttribute('open');modal.removeAttribute('style');delete modal.dataset.matchId;});/* Chargements effectués au démarrage : aucune reconstruction différée au passage d'une rubrique pendant le défilement. */load();const runSecondaryLoads=()=>{refreshSimulationData();refreshDataBank();refreshGroqReviewData();};if('requestIdleCallback' in window)requestIdleCallback(runSecondaryLoads,{timeout:1800});else setTimeout(runSecondaryLoads,1200);setInterval(()=>{const signature=filtered().map(m=>String(m.id)).join('|');if(signature!==homeWindowSignature)render();},60000);
})();


