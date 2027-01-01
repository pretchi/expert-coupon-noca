
(()=>{'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const normalize=s=>String(s||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
let data=null,selected='all',sportSelected='all',searchQuery='',activeMatch=null,activeDetails=null,basketballLab=new Map(),competitionCountryFilter='',catalogCountrySelection='all',competitionCatalog=null;
const collapsedDays=new Set(),detailPending=new Map();
const dateFmt=new Intl.DateTimeFormat('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Africa/Algiers'});
let dateTimeFilter=null;
function localDateAndMinutes(match){
 const raw=match.kickoff_utc||match.date||'';
 const stamp=Date.parse(raw);if(!Number.isFinite(stamp))return null;
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Algiers',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(stamp));
 const part=k=>parts.find(x=>x.type===k)?.value||'00';
 return {date:part('year')+'-'+part('month')+'-'+part('day'),minutes:Number(part('hour'))*60+Number(part('minute'))};
}
function passesDateTimeFilter(match){
 if(!dateTimeFilter)return true;
 const local=localDateAndMinutes(match);if(!local)return false;
 if(local.date<dateTimeFilter.startDate||local.date>dateTimeFilter.endDate)return false;
 if(local.date===dateTimeFilter.startDate&&local.minutes<dateTimeFilter.start)return false;
 if(local.date===dateTimeFilter.endDate&&local.minutes>dateTimeFilter.end)return false;
 return true;
}
function setupDateTimeControls(){
 const nowParts=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Algiers',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
 const part=k=>nowParts.find(x=>x.type===k)?.value||'00';
 const fill=(id,values,selected)=>{$(id).innerHTML=values.map(([v,l])=>'<option value="'+v+'"'+(v===selected?' selected':'')+'>'+l+'</option>').join('');};
 const days=Array.from({length:31},(_,i)=>{const v=String(i+1).padStart(2,'0');return [v,v];});
 fill('filterStartDay',days,part('day'));fill('filterEndDay',days,part('day'));
 fill('filterMonth',Array.from({length:12},(_,i)=>{const v=String(i+1).padStart(2,'0');return [v,v];}),part('month'));
 const year=Number(part('year'));fill('filterYear',Array.from({length:8},(_,i)=>{const v=String(year-1+i);return [v,v];}),String(year));
 const hours=Array.from({length:24},(_,i)=>{const v=String(i).padStart(2,'0');return [v,v];});
 const minutes=Array.from({length:60},(_,i)=>{const v=String(i).padStart(2,'0');return [v,v];});
 fill('filterStartHour',hours,'00');fill('filterStartMinute',minutes,'00');fill('filterEndHour',hours,'23');fill('filterEndMinute',minutes,'59');
}
function applyDateTimeFilter(){
 const startDay=$('filterStartDay').value,endDay=$('filterEndDay').value,month=$('filterMonth').value,year=$('filterYear').value;
 const startDate=year+'-'+month+'-'+startDay,endDate=year+'-'+month+'-'+endDay;
 const validDate=value=>{const [y,mo,d]=value.split('-').map(Number),check=new Date(Date.UTC(y,mo-1,d));return check.getUTCFullYear()===y&&check.getUTCMonth()+1===mo&&check.getUTCDate()===d;};
 if(!validDate(startDate)||!validDate(endDate)){
  $('dateTimeFilterStatus').textContent='Un des jours choisis n’existe pas dans ce mois. Vérifie les dates.';return;
 }
 if(startDate>endDate){$('dateTimeFilterStatus').textContent='Le jour de fin doit être égal ou après le jour de début.';return;}
 const start=Number($('filterStartHour').value)*60+Number($('filterStartMinute').value);
 const end=Number($('filterEndHour').value)*60+Number($('filterEndMinute').value);
 if(end<start){$('dateTimeFilterStatus').textContent='L’heure de fin doit être après l’heure de début.';return;}
 dateTimeFilter={startDate,endDate,start,end};selected='all';render();
 const fmt=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
 $('dateTimeFilterStatus').textContent='Filtre actif : du '+startDay+'/'+month+'/'+year+' au '+endDay+'/'+month+'/'+year+' · de '+fmt(start)+' à '+fmt(end)+' (heure d’Algérie).';
}

function initials(name){return String(name||'?').trim().split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase();}
let teamLogoRegistry={};
function normalizeLogoTeam(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').replace(/\b(?:f c|c f|s c|a f c|fc|cf|sc|afc|club)\b/g,' ').replace(/\s+/g,' ').trim();}
function trustedTeamLogoUrl(value){try{const u=new URL(String(value||''));const host=u.hostname.toLowerCase();const remote=host==='sportscore.com'||host.endsWith('.sportscore.com')||host==='espncdn.com'||host.endsWith('.espncdn.com')||host==='thesportsdb.com'||host.endsWith('.thesportsdb.com');return u.protocol==='https:'&&remote?u.href:'';}catch{return '';}}
function logoFor(m,side){
 const sport=String(m.sport||'football').toLowerCase();
 const name=normalizeLogoTeam(m[side]);
 const record=(m.source_records||[]).find(row=>String(row.source||'').toLowerCase()==='sportapi.ai');
 const id=m['sportapi_'+side+'_team_id']||record?.[side+'_team_id']||null;
 const valid=team=>team&&team.url&&team.file&&team.status!=='generic_logo_rejected'&&normalizeLogoTeam(team.name)===name;
 const entry=id?teamLogoRegistry[sport+':'+String(id)]:null;
 if(valid(entry))return entry.url;
 const exact=Object.values(teamLogoRegistry).filter(team=>team.sport===sport&&valid(team));
 if(exact.length===1)return exact[0].url;
 const direct=String(m[side+'_badge_url']||'');
 try{
  const u=new URL(direct),host=u.hostname.toLowerCase();
  if(u.protocol!=='https:')return '';
  if(host==='pretchi.github.io'&&u.pathname.includes('/data/team-logos/')){
   const match=u.pathname.split('/').pop().match(/^([a-z0-9_-]+)-(\\d+)\\.(?:png|svg|webp|jpe?g)$/i);
   if(!match||match[1].toLowerCase()!==sport)return '';
   const owner=teamLogoRegistry[sport+':'+match[2]];
   return valid(owner)&&owner.url===u.href?u.href:'';
  }
  return trustedTeamLogoUrl(direct);
 }catch{return '';}
}
function teamHtml(m,side){const name=m[side],logo=logoFor(m,side),flag=m[side+'_flag'],fallback=esc(initials(name));const image=logo?'<img class="team-crest" src="'+esc(logo)+'" alt="Logo '+esc(name)+'" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-fallback="'+fallback+'" onerror="this.replaceWith(Object.assign(document.createElement(\'span\'),{className:\'crest-fallback\',textContent:this.dataset.fallback}))">':'<span class="crest-fallback">'+fallback+'</span>';return '<span class="teamhead">'+image+'<span class="teamname">'+esc(name)+'</span></span><span class="teamcountry">'+(flag?esc(flag)+' ':'')+esc(m[side+'_country']||'Pays à confirmer')+'</span>';}
async function loadBadges(){try{const response=await fetch('./data/sportapi-team-logos.json?v=2',{cache:'no-store'});if(!response.ok)return false;const payload=await response.json();teamLogoRegistry=payload&&payload.teams&&typeof payload.teams==='object'?payload.teams:{};return true;}catch{teamLogoRegistry={};return false;}}
function competitionFlag(m){if(m.country_flag)return m.country_flag;if(m.home_flag&&m.away_flag&&m.home_country===m.away_country)return m.home_flag;const key=normalize(m.country||'');const flags={'united states':'🇺🇸','usa':'🇺🇸','argentina':'🇦🇷','spain':'🇪🇸','france':'🇫🇷','germany':'🇩🇪','italy':'🇮🇹','greece':'🇬🇷','turkey':'🇹🇷','serbia':'🇷🇸','lithuania':'🇱🇹','israel':'🇮🇱','australia':'🇦🇺','canada':'🇨🇦','brazil':'🇧🇷','china':'🇨🇳','japan':'🇯🇵','south korea':'🇰🇷','netherlands':'🇳🇱','belgium':'🇧🇪','algeria':'🇩🇿','morocco':'🇲🇦'};if(flags[key])return flags[key];const competition=String(m.competition||'').toLowerCase();const rules=[[/bundesliga|dfb pokal|german/,'🇩🇪'],[/eredivisie|eerste divisie|dutch|holland/,'🇳🇱'],[/premier league|championship|fa cup|england/,'🇬🇧'],[/scottish|scotland/,'🏴'],[/ligue 1|coupe de france|france/,'🇫🇷'],[/serie a|coppa italia|italy/,'🇮🇹'],[/la liga|copa del rey|spain/,'🇪🇸'],[/algerian|algeria/,'🇩🇿'],[/botola|morocco/,'🇲🇦'],[/national basketball association|\\bnba\\b|g league|wnba/,'🇺🇸'],[/argentinian|liga nacional de basquet/,'🇦🇷']];return rules.find(([pattern])=>pattern.test(competition))?.[1]||'';}

function renderCompetitionCatalog(){
 const select=$('competitionCountrySelect'),list=$('competitionCatalogList'),meta=$('competitionCatalogMeta');
 if(!select||!list||!meta)return;
 if(!competitionCatalog){meta.textContent='Catalogue SportScore en attente de publication.';list.textContent='Les compétitions seront affichées après la prochaine collecte.';return;}
 const countries=competitionCatalog.countries||[];
 const allCountries=[...new Set((competitionCatalog.competitions||[]).map(x=>x.country))].sort((a,b)=>a.localeCompare(b));
 const requested=['Algeria','Scotland','Morocco','Germany','Netherlands'];
 const options=[...new Set([...requested,...allCountries])];
 select.innerHTML='<option value="">Tous les pays</option>'+options.map(country=>'<option value="'+esc(country)+'">'+esc(country==='Netherlands'?'Pays-Bas (Hollande)':country)+'</option>').join('');
 select.value=catalogCountrySelection==='all'?'':catalogCountrySelection;
 const selectedCountry=catalogCountrySelection==='all'?'':catalogCountrySelection;
 const rows=(competitionCatalog.competitions||[]).filter(x=>!selectedCountry||normalize(x.country)===normalize(selectedCountry));
 meta.textContent=competitionCatalog.competition_count+' compétitions confirmées · '+competitionCatalog.country_count+' pays · '+competitionCatalog.fixture_count+' rencontres à venir · source SportScore';
 if(!selectedCountry){list.innerHTML='<p class="catalog-empty">Catalogue vérifié : '+competitionCatalog.competition_count+' compétitions dans '+competitionCatalog.country_count+' pays. Choisis un pays pour afficher ses ligues et filtrer le calendrier.</p>';return;}
 if(!rows.length){
  const noFixture=selectedCountry&&requested.includes(selectedCountry);
  list.innerHTML='<p class="catalog-empty">'+(noFixture?'Aucune rencontre à venir confirmée par SportScore pour les Pays-Bas (Hollande) dans la fenêtre actuelle. Le pays reste surveillé ; aucune ligue n’est ajoutée sans fixture vérifiée.':'Aucune compétition avec rencontre confirmée pour ce pays dans la fenêtre actuelle.')+'</p>';
  return;
 }
 list.innerHTML=rows.map(item=>'<span class="catalog-league"><b>'+esc(item.competition)+'</b><small>'+item.fixture_count+' match(s) · '+esc(item.source)+'</small></span>').join('');
}
function dayTitle(day){return day.title||dateFmt.format(new Date(day.date+'T12:00:00Z'));}
function matchId(m){return String(m.id??(m.home+'-'+m.away+'-'+m.kickoff_utc));}
const sportScoreFixtureCache=new Map(),sportScoreDetailCache=new Map();
function sportScoreNorm(v){return String(v||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();}
function sportScoreTeam(m,side){const raw=m?.[side+'_team']??m?.[side];if(typeof raw==='string'||typeof raw==='number')return String(raw);const t=raw&&typeof raw==='object'?raw:{};return String(t.name??t.display_name??t.full_name??t.short_name??m?.[side+'_name']??m?.[side+'_team_name']??'');}
function sportScoreRows(d){if(Array.isArray(d))return d;if(Array.isArray(d?.matches))return d.matches;if(Array.isArray(d?.data?.matches))return d.data.matches;if(Array.isArray(d?.data))return d.data;if(Array.isArray(d?.results))return d.results;return [];}
async function loadSportScoreDetails(m){
 const sport=String(m.sport||'').toLowerCase();if(!['football','basketball'].includes(sport))return null;
 const day=String(m.kickoff_utc||m.date||m.day_key||'').slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return null;
 const home=sportScoreNorm(m.home),away=sportScoreNorm(m.away);if(!home||!away)return null;
 const key=sport+'|'+day+'|'+home+'|'+away;
 if(sportScoreDetailCache.has(key)){const cached=sportScoreDetailCache.get(key);if(Date.now()-cached.savedAt<30000)return cached.result;sportScoreDetailCache.delete(key);}
 const cacheKey=sport+'|'+day;let fixtures=sportScoreFixtureCache.get(cacheKey);
 if(!fixtures||Date.now()-fixtures.savedAt>60000){
  const url='https://sportscore.com/api/v1/fixtures/?sport='+encodeURIComponent(sport)+'&date='+encodeURIComponent(day)+'&limit=100&src=expert-coupon';
  const response=await fetch(url,{headers:{accept:'application/json'},cache:'no-store'});
  if(!response.ok)throw Error('SportScore fixtures HTTP '+response.status);
  const payload=await response.json();fixtures={savedAt:Date.now(),rows:sportScoreRows(payload)};sportScoreFixtureCache.set(cacheKey,fixtures);
 }
 const same=(x,y)=>x===y||(x.length>4&&y.length>4&&(x.includes(y)||y.includes(x)));
 const matches=fixtures.rows.filter(row=>same(home,sportScoreNorm(sportScoreTeam(row,'home')))&&same(away,sportScoreNorm(sportScoreTeam(row,'away'))));
 if(matches.length!==1)return null;
 const fixture=matches[0],id=fixture.id??fixture.match_id??fixture.slug;if(id===undefined||id===null||id==='')return null;
 const detailKey=sport+'|'+String(id);if(sportScoreDetailCache.has(detailKey)){const cached=sportScoreDetailCache.get(detailKey);if(Date.now()-cached.savedAt<30000)return cached.result;sportScoreDetailCache.delete(detailKey);}
 const url='https://sportscore.com/api/widget/match/?'+new URLSearchParams({sport,id:String(id),src:'expert-coupon'}).toString();
 const response=await fetch(url,{headers:{accept:'application/json'},cache:'no-store'});if(!response.ok)throw Error('SportScore fiche HTTP '+response.status);
 const payload=await response.json(),match=payload?.data?.match??payload?.match??payload?.data??payload;
 const result={match,fixture_id:String(id),source:'SportScore',source_url:'https://sportscore.com/'};
 const cachedResult={savedAt:Date.now(),result};sportScoreDetailCache.set(detailKey,cachedResult);sportScoreDetailCache.set(key,cachedResult);return result;
}
function matchCard(m){
 const id=matchId(m),source=m.source_confirmation_level==='multi_source'?(m.independent_source_count||2)+' sources vérifiées':(m.source||'Source à vérifier');
 const sim=simulationByMatch.get(String(m.id))||basketballLab.get(id);
 const verified=m.verified_statistics||{};
 const eventMarkets=m.event_prediction_markets?.markets||verified.event_prediction_markets?.markets||m.basketball_analysis?.markets?.event_statistics||[];
 const hasPrediction=Boolean(m.prediction_available)||!!sim||m.prediction?.status==='available'||m.basketball_analysis?.status==='available'||eventMarkets.length>0;
 const hasStats=Boolean(m.statistics_available)||!!(m.statistics&&Object.keys(m.statistics).length||m.event_statistics||m.match_statistics||m.recent_results?.some(x=>(x.results||[]).length)||m.basketball_analysis?.home?.sample_size&&m.basketball_analysis?.away?.sample_size||verified.home?.sample_size||verified.away?.sample_size||verified.fixture_detail);
 const markers=(hasPrediction?'<span class="calendar-data-badge prediction">PRONOSTICS</span>':'')+(hasStats?'<span class="calendar-data-badge stats">STATISTIQUES</span>':'');
 const priority=hasPrediction||hasStats?' data-evidence-match="true"':'';
 return '<article class="match compact-match match-card'+(hasPrediction||hasStats?' evidence-match':'')+'" data-match-card="'+esc(id)+'"'+priority+'><button class="match-open" data-open-match="'+esc(id)+'" type="button" aria-label="Ouvrir le dossier du match '+esc(m.home)+' contre '+esc(m.away)+'"><div class="matchtop"><div class="competition"><span>'+esc(competitionFlag(m))+'</span><span class="competition-name">'+esc(m.competition||m.sport||'Sport')+'</span></div><span class="status">À VENIR</span></div><div class="teams"><div class="team">'+teamHtml(m,'home')+'</div><div class="vs">VS</div><div class="team">'+teamHtml(m,'away')+'</div></div><div class="card-meta"><span class="kickoff">📅 '+esc(Number.isFinite(Date.parse(m.kickoff_utc||m.date))?dateFmt.format(new Date(m.kickoff_utc||m.date)):'Date à confirmer')+'</span><span>·</span><span>◷ '+esc(m.kickoff_local||'Heure à confirmer')+'</span></div>'+(markers?'<div class="calendar-evidence-badges">'+markers+'</div>':'')+'</button><div class="compact-footer"><span class="compact-date">'+esc(source)+'</span><div class="actions"><button class="action details-action" data-open-match="'+esc(id)+'" type="button">Détails du match</button><button class="action primary" data-analyze="'+esc(id)+'" type="button">Analyser avec IA</button></div></div><pre class="ai-result" data-card-result="'+esc(id)+'"></pre></article>';
}
function hasFullVerifiedStatistics(m){
 const candidates=[m.verified_statistics,m.statistics].filter(x=>x&&typeof x==='object');
 for(const item of candidates){
  const sides=['home','away'].map(side=>item[side]||{});
  const parentProof=!!(item.source&&item.verified_at||item.generated_at||item.sources_used?.length);
  const sidesReady=sides.every(side=>{
   const metrics=side.metrics&&typeof side.metrics==='object'?Object.keys(side.metrics).length:0;
   const proof=!!(side.source||side.source_url||side.source_count>0||side.sources?.length||side.source_urls?.length||parentProof);
   return Number(side.sample_size)>=3&&metrics>=3&&proof;
  });
  if(sidesReady&&(parentProof||sides.some(side=>side.source_count>0||side.sources?.length||side.source_urls?.length)))return true;
 }
 const basket=m.basketball_analysis||{};
 const basketProof=Number(basket.home?.sample_size)>=3&&Number(basket.away?.sample_size)>=3&&
  basket.home?.metrics&&Object.keys(basket.home.metrics).length>=3&&
  basket.away?.metrics&&Object.keys(basket.away.metrics).length>=3&&
  Number.isFinite(Number(basket.projection?.total_points))&&
  Number(basket.evidence?.source_count)>0&&Array.isArray(basket.evidence?.source_urls)&&basket.evidence.source_urls.length>0;
 return basket.status==='available'&&basketProof;
}
function hasCompleteVerifiedStats(m){
 const v=m.verified_statistics||{},s=m.statistics||{};
 const hasSource=x=>(Array.isArray(x?.sources)&&x.sources.length>0)||(Array.isArray(x?.source_urls)&&x.source_urls.some(u=>String(u).startsWith('http')));
 const sideReady=x=>Number(x?.sample_size)>0&&x.metrics&&typeof x.metrics==='object'&&!Array.isArray(x.metrics)&&Object.keys(x.metrics).length>0&&hasSource(x);
 const verifiedReady=sideReady(v.home)&&sideReady(v.away)&&hasSource(v)&&!!(v.generated_at||v.verified_at);
 const statisticsReady=sideReady(s.home)&&sideReady(s.away)&&!!s.source&&!!s.verified_at;
 return verifiedReady||statisticsReady;
}
function render(){const nowParts=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Algiers',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const today=nowParts.find(x=>x.type==='year').value+'-'+nowParts.find(x=>x.type==='month').value+'-'+nowParts.find(x=>x.type==='day').value;const endDateObj=new Date(today+'T12:00:00Z');endDateObj.setUTCDate(endDateObj.getUTCDate()+9);const endDate=endDateObj.toISOString().slice(0,10);const futureDays=(data.days||[]).filter(day=>day.date>=today&&day.date<=endDate).map(day=>({...day,matches:(day.matches||[]).filter(m=>String(m.status||'').toLowerCase()==='upcoming'&&/^https?:\/\//i.test(m.source_url||'')&&Number.isFinite(Date.parse(m.kickoff_utc||m.date))&&Boolean(String(m.sport||'').trim())&&(sportSelected==='all'||m.sport===sportSelected)&&(!competitionCountryFilter||normalize(m.country||'')===normalize(competitionCountryFilter))&&passesDateTimeFilter(m)&&(!searchQuery||normalize([m.home,m.away,m.competition,m.sport,m.home_country,m.away_country].join(' ')).includes(normalize(searchQuery)))).sort((a,b)=>Date.parse(a.kickoff_utc||a.date)-Date.parse(b.kickoff_utc||b.date))})).filter(d=>d.matches.length);const total=futureDays.reduce((n,d)=>n+d.matches.length,0);const days=selected==='all'?futureDays:futureDays.filter(d=>d.date===selected);$('total').textContent=total;$('scheduled').textContent=total;$('daysCount').textContent=futureDays.length;$('shownCount').textContent=total+' match(s)';$('days').innerHTML='<button class="'+(selected==='all'?'active':'')+'" data-day="all">Toutes · '+total+'</button>'+futureDays.map(d=>'<button class="'+(selected===d.date?'active':'')+'" data-day="'+d.date+'">'+esc(d.title)+' · '+d.matches.length+'</button>').join('');$('calendar').innerHTML=days.map(d=>'<section class="day"><button class="dayhead" type="button" data-toggle-day="'+d.date+'" aria-expanded="'+(!collapsedDays.has(d.date))+'"><strong>📅 '+esc(dayTitle(d))+'</strong><span class="muted">'+d.matches.length+' rencontre(s) <span class="chevron">⌄</span></span></button><div class="day-fixtures" id="day-'+d.date+'" '+(collapsedDays.has(d.date)?'hidden':'')+'>'+d.matches.map(matchCard).join('')+'</div></section>').join('')||'<div class="empty">Aucune rencontre ne correspond aux filtres sélectionnés.</div>';}
function matchDetailFileKey(id){return btoa(String(id)).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");}
async function loadDetails(m){const day=String(m.day_key||m.kickoff_utc||m.date||'').slice(0,10),id=matchId(m);let pending=detailPending.get(id);if(!pending){const fileKey=matchDetailFileKey(id),refresh=Date.now();pending=fetch('./data/match-details/'+day+'/'+fileKey+'.json?refresh='+refresh,{cache:'no-store'}).then(async r=>{if(r.ok)return r.json();if(r.status!==404)throw Error('Détails statistiques non publiés pour cette rencontre.');const legacy=await fetch('./data/match-details/'+day+'.json?refresh='+refresh,{cache:'no-store'});if(!legacy.ok)throw Error('Détails statistiques non publiés pour cette journée.');const payload=await legacy.json(),detail=(payload.matches||[]).find(x=>String(x.id)===id);if(!detail)throw Error('Dossier statistique introuvable pour cette rencontre.');return detail;});detailPending.set(id,pending);}try{return await pending;}finally{if(detailPending.get(id)===pending)detailPending.delete(id);}}
function safeStats(value,depth=0){if(depth>5||value===null||value===undefined)return undefined;if(Array.isArray(value))return value.slice(0,12).map(x=>safeStats(x,depth+1)).filter(x=>x!==undefined);if(typeof value==='object'){const out={};for(const [k,v] of Object.entries(value)){if(/odds|bookmaker|betting|coupon|market|price|stake|affiliate/i.test(k))continue;const x=safeStats(v,depth+1);if(x!==undefined)out[k]=x;}return out;}if(typeof value==='string')return value.slice(0,500);if(typeof value==='number'||typeof value==='boolean')return value;return undefined;}
function buildEvidence(m){const fields=['sport','competition','date','venue','source','source_url','sources','source_urls','source_records','source_confirmation_level','independent_source_count','sportscore_live','sportscore_context','verified_statistics','statistics','event_statistics','statistics_event','match_statistics','team_statistics','sportapi_recent_statistics','home_record','away_record','home_form','away_form','recent_form','recent_results','head_to_head','h2h','form','analysis_evidence','basketball_analysis','lineups','injuries','players','player_statistics','player_events'];const evidence={};for(const k of fields)if(m[k]!==undefined)evidence[k]=safeStats(m[k]);return evidence;}

let simulationByMatch=new Map(),simulationCoverage=null;
const fmt=d=>{const x=new Date(d);return Number.isNaN(+x)?'Date non précisée':new Intl.DateTimeFormat('fr-FR',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Algiers'}).format(x)};
function competitionInfo(m){
 if(m.sport!=='football')return {country:'',flag:''};
 const c=String(m.competition||'').toLowerCase();
 const rules=[
  [/premier league|championship|league one|league two|fa cup|carabao|efl/,'Angleterre',String.fromCodePoint(0x1F3F4,0xE0067,0xE0062,0xE0065,0xE006E,0xE0067,0xE007F)],
  [/scottish|scotland/,'Écosse',String.fromCodePoint(0x1F3F4,0xE0067,0xE0062,0xE0073,0xE0063,0xE0074,0xE007F)],[/bundesliga|dfb|germany/,'Allemagne','🇩🇪'],
  [/serie a|coppa italia|italy/,'Italie','🇮🇹'],[/ligue 1|coupe de france|france/,'France','🇫🇷'],
  [/la liga|copa del rey|spain/,'Espagne','🇪🇸'],[/eredivisie|netherlands|dutch/,'Pays-Bas','🇳🇱'],
  [/belgian|pro league|jupiler/,'Belgique','🇧🇪'],[/primeira liga|portugal/,'Portugal','🇵🇹'],
  [/mls|united states/,'États-Unis','🇺🇸'],[/liga mx|mexico/,'Mexique','🇲🇽'],
  [/saudi|sau\.1/,'Arabie saoudite','🇸🇦'],[/brazil|brasileirao/,'Brésil','🇧🇷'],
  [/argentina|primera division/,'Argentine','🇦🇷'],[/turkish|super lig/,'Turquie','🇹🇷']
 ];
 const found=rules.find(([re])=>re.test(c));
 return found?{country:found[1],flag:found[2]}:{country:'',flag:''};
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
 const basketball=m?.basketball_analysis;
 if(m?.sport==='basketball'){
  const sample=basketball?.sample||{},home=basketball?.home||{},away=basketball?.away||{},projection=basketball?.projection;
  const bm=basketball?.markets||{},eventMarkets=bm.event_statistics||[];
  const eventLines=rows=>(rows||[]).map(x=>'<span class="prediction-score-chip">Plus '+esc(x.line)+' : <b>'+Number(x.over_percent).toFixed(1)+'%</b> · Moins '+Number(x.under_percent).toFixed(1)+'%</span>').join('');
  const eventStatsMarkup=eventMarkets.map(item=>'<div class="market"><strong>'+esc(item.label)+'</strong><small>'+esc(m.home)+' : '+(item.home?.expected==null?'—':Number(item.home.expected).toFixed(1))+'/match · '+esc(m.away)+' : '+(item.away?.expected==null?'—':Number(item.away.expected).toFixed(1))+'/match · échantillons '+esc(item.home?.sample_size||0)+' / '+esc(item.away?.sample_size||0)+' · confiance '+esc(item.confidence||'limitée')+'</small>'+(item.total?'<small>Total attendu : '+Number(item.expected_total).toFixed(1)+'</small><div class="prediction-score-list">'+eventLines(item.total.lines)+'</div>':'<small>Total non calculé : moyenne manquante pour une équipe.</small>')+'<small>Seuils '+esc(m.home)+'</small><div class="prediction-score-list">'+eventLines(item.home?.lines)+'</div><small>Seuils '+esc(m.away)+'</small><div class="prediction-score-list">'+eventLines(item.away?.lines)+'</div></div>').join('');
  if(basketball?.status!=='available'||!projection){
   if(eventStatsMarkup)return '<section class="prediction-panel"><div class="prediction-headline"><h5>PRONOSTICS STATISTIQUES BASKET</h5><span class="prediction-confidence">'+esc(basketball?.confidence||'très limitée').toUpperCase()+'</span></div><p class="prediction-note">Les données événementielles vérifiées permettent ces marchés, mais l’historique des scores ne permet pas encore une projection du vainqueur.</p>'+eventStatsMarkup+'</section>';
   return '<section class="prediction-panel"><h5>ANALYSE BASKET · EN ATTENTE</h5><div class="prediction-wait">'+esc(sample.home??0)+' résultats récents pour '+esc(m.home)+' · '+esc(sample.away??0)+' pour '+esc(m.away)+'.</div><p class="prediction-note">La projection sera affichée lorsque cinq résultats terminés et vérifiés au minimum seront disponibles pour chaque équipe.</p></section>';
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
  return '<section class="prediction-panel"><div class="prediction-headline"><h5>ANALYSE STATISTIQUE BASKET</h5><span class="prediction-confidence">'+esc(basketball.confidence||'limitée').toUpperCase()+'</span></div><div class="prediction-lead"><span>Lecture de la projection</span><strong>'+lean+'</strong><small>Modèle basket distinct · sans cotes ni données de bookmakers</small></div><div class="prediction-grid prediction-grid-main"><div><small>'+esc(m.home)+' · points projetés</small><b>'+n(projection.home_points)+'</b></div><div><small>'+esc(m.away)+' · points projetés</small><b>'+n(projection.away_points)+'</b></div><div><small>Total projeté</small><b>'+n(projection.total_points)+'</b></div><div><small>Écart projeté</small><b>'+n(projection.home_margin)+'</b></div></div><div class="prediction-subtitle">Forme et statistiques récentes</div><div class="prediction-form-grid">'+teamCard(m.home,home)+teamCard(m.away,away)+'</div>'+basketballMarketMarkup+'<p class="prediction-note">Échantillon : '+esc(sample.home??0)+' matchs pour '+esc(m.home)+' dont '+esc(sample.home_at_home??0)+' à domicile · '+esc(sample.away??0)+' pour '+esc(m.away)+' dont '+esc(sample.away_away??0)+' à l’extérieur. '+esc(basketball.note||'Projection indicative, non garantie.')+'</p></section>';
 }
 const p=m?.prediction||{},sample=p.sample||{},v=p.probabilities||{},g=p.expected_goals||{},form=p.form_comparison||{};
 const pct=x=>Number.isFinite(Number(x))?Number(x).toFixed(1)+'%':'—',val=x=>Number.isFinite(Number(x))?Number(x).toFixed(2):'—';
 const bar=(label,value)=>{const n=Number(value),w=Number.isFinite(n)?Math.max(0,Math.min(100,n)):0;return '<div class="prediction-bar-row"><span>'+label+'</span><b>'+pct(value)+'</b><i><em style="width:'+w+'%"></em></i></div>';};
 if(p.status!=='available')return (typeof findFootballSimulation==='function'&&findFootballSimulation(m))?'':'<section class="prediction-panel"><h5>PRONOSTIC STATISTIQUE</h5><div class="prediction-wait">Données insuffisantes · '+esc(sample.home??0)+' résultats pour la première équipe et '+esc(sample.away??0)+' pour la seconde.</div><p class="prediction-note">'+esc(p.message||'Le modèle attend des résultats vérifiés avant de calculer une estimation.')+'</p></section>';
 const lean=p.statistical_lean||{},top=(p.top_scores||[]).map(x=>'<span class="prediction-score-chip">'+esc(x.score)+' <b>'+pct(x.probability)+'</b></span>').join('');
 const formRow=(team,name)=>'<div class="prediction-form-row"><strong>'+esc(name)+'</strong><span class="prediction-form-code">'+esc(team?.last5||'—')+'</span><small>'+esc(team?.points_last5??'—')+' pts / 15 · '+val(team?.goals_for_last5)+' buts marqués / match · '+val(team?.goals_against_last5)+' encaissés</small></div>';
 const extra=p.extended_markets||{};
 const marketCards=(rows,labelKey)=>(rows||[]).map(row=>'<div><small>'+esc(row[labelKey])+'</small><b>'+pct(row.probability_percent)+'</b></div>').join('');
 const totalCards=(rows)=>(rows||[]).map(row=>'<div><small>Total '+esc(row.line)+' · +</small><b>'+pct(row.over_percent)+'</b><small>Moins · '+pct(row.under_percent)+'</small></div>').join('');
 const extraMarkup=Object.keys(extra).length?'<details class="prediction-extra-markets"><summary>Afficher tous les marchés supplémentaires calculés</summary><div class="prediction-subtitle">Totaux de buts · lignes 0,5 à 5,5</div><div class="prediction-grid">'+totalCards(extra.total_goals)+'</div><div class="prediction-subtitle">Buts par équipe</div><div class="prediction-grid">'+totalCards((extra.home_team_goals||[]).map(x=>({...x,line:m.home+' · '+x.line})))+totalCards((extra.away_team_goals||[]).map(x=>({...x,line:m.away+' · '+x.line})))+'</div><div class="prediction-subtitle">Double chance et remboursé si nul</div><div class="prediction-grid">'+marketCards(extra.double_chance,'selection')+marketCards(extra.draw_no_bet,'selection')+'</div><div class="prediction-subtitle">Buts, clean sheet et victoire sans encaisser</div><div class="prediction-grid">'+marketCards(extra.both_teams_score,'selection')+marketCards(extra.clean_sheet,'selection')+marketCards(extra.win_to_nil,'selection')+'</div><div class="prediction-subtitle">Répartition des buts et marges</div><div class="prediction-grid">'+marketCards(extra.total_goals_bands,'range')+marketCards(extra.winning_margin,'margin')+marketCards(extra.result_and_btts,'selection')+'</div><div class="prediction-subtitle">Top 10 des scores exacts</div><div class="prediction-score-list">'+(extra.most_likely_scores||[]).map(x=>'<span class="prediction-score-chip">'+esc(x.score)+' <b>'+pct(x.probability_percent)+'</b></span>').join('')+'</div></details>':'';
 return '<section class="prediction-panel"><div class="prediction-headline"><h5>PRONOSTIC STATISTIQUE APPROFONDI</h5><span class="prediction-confidence">'+esc(p.confidence||'limitée').toUpperCase()+'</span></div><div class="prediction-lead"><span>Tendance statistique principale</span><strong>'+esc(({home_win:'Victoire à domicile',draw:'Match nul',away_win:'Victoire à l’extérieur'})[lean.outcome]||'Équilibre')+'</strong><small>'+pct(lean.probability)+' · écart avec la deuxième issue : '+pct(lean.margin_vs_second)+'</small></div><div class="prediction-grid prediction-grid-main"><div><small>'+esc(m.home)+' · buts attendus</small><b>'+val(g.home)+'</b></div><div><small>'+esc(m.away)+' · buts attendus</small><b>'+val(g.away)+'</b></div><div><small>Total attendu</small><b>'+val(g.total)+'</b></div><div><small>Score le plus probable</small><b class="prediction-score">'+esc(p.most_likely_score||'—')+'</b></div></div><div class="prediction-subtitle">Probabilités 1N2</div>'+bar('Victoire '+esc(m.home),v.home_win)+bar('Match nul',v.draw)+bar('Victoire '+esc(m.away),v.away_win)+'<div class="prediction-subtitle">Buts et marchés de total</div><div class="prediction-grid"><div><small>Plus de 1,5 but</small><b>'+pct(v.over_1_5)+'</b></div><div><small>Plus de 2,5 buts</small><b>'+pct(v.over_2_5)+'</b></div><div><small>Plus de 3,5 buts</small><b>'+pct(v.over_3_5)+'</b></div><div><small>Moins de 2,5 buts</small><b>'+pct(v.under_2_5)+'</b></div><div><small>Les deux marquent</small><b>'+pct(v.both_teams_score)+'</b></div><div><small>Au moins une équipe muette</small><b>'+pct(100-Number(v.both_teams_score))+'</b></div></div><div class="prediction-subtitle">Options complémentaires</div><div class="prediction-grid"><div><small>'+esc(m.home)+' marque</small><b>'+pct(v.home_to_score)+'</b></div><div><small>'+esc(m.away)+' marque</small><b>'+pct(v.away_to_score)+'</b></div><div><small>Double chance 1X</small><b>'+pct(v.home_or_draw)+'</b></div><div><small>Double chance X2</small><b>'+pct(v.draw_or_away)+'</b></div><div><small>Clean sheet '+esc(m.home)+'</small><b>'+pct(v.home_clean_sheet)+'</b></div><div><small>Clean sheet '+esc(m.away)+'</small><b>'+pct(v.away_clean_sheet)+'</b></div></div><div class="prediction-subtitle">Scores exacts les plus probables</div><div class="prediction-score-list">'+(top||'<span>Non disponible</span>')+'</div>'+extraMarkup+'<div class="prediction-subtitle">Forme récente comparée · 5 derniers matchs</div><div class="prediction-form-grid">'+formRow(form.home,m.home)+formRow(form.away,m.away)+'</div>'+footballEvidenceMarkup(m)+'<p class="prediction-note">Échantillon : '+esc(sample.home??0)+' résultats pour '+esc(m.home)+' dont '+esc(sample.home_at_home??0)+' à domicile · '+esc(sample.away??0)+' pour '+esc(m.away)+' dont '+esc(sample.away_away??0)+' à l’extérieur. Modèle '+esc(p.model||'statistique')+'. '+esc(p.note||'Estimation indicative, non garantie.')+'</p><p class="prediction-warning">Aucun pronostic n’est une garantie. Tirs cadrés, corners, absences et compositions ne sont pas intégrés faute de données confirmées.</p></section>';
}

function findFootballSimulation(m){
 const direct=simulationByMatch.get(String(m?.id));
 if(direct)return direct;
 const key=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr').replace(/[^a-z0-9]/g,'');
 const home=key(m?.home),away=key(m?.away);
 if(!home||!away)return null;
 for(const item of simulationByMatch.values()){
  if(key(item.home)===home&&key(item.away)===away)return item;
 }
 return null;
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
function analysisQuickVerdictMarkup(m){
 const sim=simulationByMatch.get(String(m.id));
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
  risk='Historique de scores insuffisant pour calculer le vainqueur et le total de points.';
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

function showInstantDiagnostic(match){
 const output=$('dialogInstantResult');
 if(!match)return;
 const sim=simulationByMatch.get(String(match.id));
 if(match.sport==='basketball'){
  const b=match.basketball_analysis||{},p=b.projection||{};
  if(b.status!=='available'||!Number.isFinite(Number(p.home_points))||!Number.isFinite(Number(p.away_points))){
   const eventMarkets=b.markets?.event_statistics||[];
   if(eventMarkets.length)output.textContent='Pronostics statistiques disponibles : '+eventMarkets.map(x=>x.label+' '+(x.expected_total==null?'(partiel)':'total attendu '+x.expected_total)).join(' · ')+'. Projection du vainqueur et des points en attente d’un historique de scores suffisant.';
   else output.textContent='Projection basket non disponible : les données vérifiées ne suffisent pas. Aucun score ne sera inventé.';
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

function detail(m){
 if(!m)return;
 $('matchDialog').dataset.matchId=String(m.id??(m.home+'-'+m.away+'-'+m.date));
 const info=competitionInfo(m);
 $('dialogPredictionPanel').innerHTML=predictionMarkup(m)+simulationMarkup(m);
 $('dialogTitle').textContent=m.home+' — '+m.away;
 $('dialogSub').textContent=(m.competition||m.sport)+' · '+fmt(m.date);
 $('dialogSport').textContent=String(m.sport||'SPORT').replace(/_/g,' ').toUpperCase();
 $('dialogCompetition').textContent=m.competition||'Compétition non communiquée';
 $('dialogHomeName').textContent=m.home||'Équipe domicile';
 $('dialogAwayName').textContent=m.away||'Équipe extérieure';
 const initials=name=>String(name||'?').trim().split(/\s+/).filter(Boolean).slice(0,2).map(part=>part.slice(0,1)).join('').toUpperCase();
 const setDialogBadge=(element,side,name)=>{
  const logo=logoFor(m,side);
  element.textContent='';
  if(logo){
   const img=document.createElement('img');
   img.src=logo;img.alt='Logo de '+(name||'équipe');img.loading='lazy';img.decoding='async';
   img.referrerPolicy='no-referrer';
   img.onerror=()=>{element.textContent=initials(name);};
   element.appendChild(img);
  }else element.textContent=initials(name);
 };
 setDialogBadge($('dialogHomeBadge'),'home',m.home);
 setDialogBadge($('dialogAwayBadge'),'away',m.away);
 $('dialogKickoff').textContent=fmt(m.date);
 const basketball=m.sport==='basketball'?m.basketball_analysis:null;
 const verifiedFootball=m?.verified_statistics||{};
 const hasStats=m.sport==='basketball'?!!(basketball?.home?.sample_size&&basketball?.away?.sample_size):!!((m.statistics&&typeof m.statistics==='object'&&Object.keys(m.statistics).length)||Number(verifiedFootball.home?.sample_size)>0||Number(verifiedFootball.away?.sample_size)>0||m.home_record||m.away_record);
 const hasForm=m.sport==='basketball'?!!(basketball?.home?.last5?.sample_size||basketball?.away?.last5?.sample_size):!!(m.home_form||m.away_form||m.recent_form);
 const hasH2H=!!(m.head_to_head||m.h2h||m.sportscore_context?.head_to_head);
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
 $('dialogState').textContent=hasStats||hasForm||hasH2H?'Données à recouper':'Diagnostic limité';
 $('dialogDiagnostic').innerHTML=analysisQuickVerdictMarkup(m)+'<div class="analysis-checklist"><strong>Contrôle des informations</strong><p style="margin:8px 0 0">Éléments vérifiés : '+checks.filter(x=>x[1]).map(x=>esc(x[0])).join(' · ')+'</p><p style="margin:6px 0 0">À compléter : '+(missing.length?missing.map(esc).join(' · '):'aucun élément manquant dans cette fiche')+'.</p></div>';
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
 $('dialogMarketChoice').innerHTML='<div class="market featured"><span class="market-kicker">MARCHÉ À PRIVILÉGIER POUR L’ANALYSE</span><strong>'+esc(preferred[0])+'</strong><small>'+esc(preferred[1])+'</small><p class="hint" style="margin:7px 0 0">'+esc(preferred[2])+'</p><p style="margin:9px 0 0;color:var(--amber);font-size:12px"><strong>'+(evidenceReady?'À confirmer avec les statistiques disponibles.':'Aucune statistique de forme dans cette fiche : ne pas transformer ce marché en pari conseillé.')+'</strong></p></div>';
 const independent=simulationByMatch.get(String(m.id));
 let simulationMarketsHtml='';
 if(independent){
  const names={1:'Victoire domicile',X:'Match nul',2:'Victoire extérieure'};
  const best=(independent.markets?.result_1x2||[])[0];
  const totals=independent.markets?.total_goals_over||[];
  const totalMarkup=totals.filter(x=>[1.5,2.5,3.5].includes(Number(x.line))).map(x=>'<div class="market"><strong>Plus de '+x.line+' but(s)</strong><small>'+Number(x.over_percent).toFixed(1)+'% · Moins : '+Number(x.under_percent).toFixed(1)+'%</small></div>').join('');
  const btts=independent.markets?.both_teams_to_score||{};
  $('dialogMarketChoice').innerHTML='<div class="market featured"><span class="market-kicker">TENDANCE DU SIMULATEUR INDÉPENDANT</span><strong>'+esc(names[best?.selection]||'Résultat incertain')+'</strong><small>'+Number(best?.probability_percent||0).toFixed(1)+'% selon le modèle</small><p class="hint" style="margin:7px 0 0">Buts attendus : '+Number(independent.expected_goals?.home||0).toFixed(2)+' – '+Number(independent.expected_goals?.away||0).toFixed(2)+'. Échantillon : '+esc(independent.evidence?.home_recent_matches||0)+' / '+esc(independent.evidence?.away_recent_matches||0)+' résultats.</p><p style="margin:9px 0 0;color:var(--amber);font-size:12px"><strong>Diagnostic exploratoire, pas une recommandation de pari : modèle non encore validé par backtest.</strong></p></div>';
  simulationMarketsHtml=totalMarkup+'<div class="market"><strong>Les deux équipes marquent</strong><small>Oui : '+Number(btts.yes_percent||0).toFixed(1)+'% · Non : '+Number(btts.no_percent||0).toFixed(1)+'%</small></div><div class="market"><strong>Double chance</strong><small>'+ (independent.markets?.double_chance||[]).map(x=>esc(x.selection)+' : '+Number(x.probability_percent).toFixed(1)+'%').join(' · ')+'</small></div>';
 }
 $('dialogMarketList').innerHTML=simulationMarketsHtml+markets.slice(1).map(x=>'<div class="market"><strong>'+esc(x[0])+'</strong><small>'+esc(x[1])+'</small><p class="hint" style="margin:6px 0 0">'+esc(x[2])+'</p></div>').join('');
 const q=(site,terms)=>'https://www.google.com/search?q='+encodeURIComponent('site:'+site+' "'+m.home+'" "'+m.away+'" '+terms+' '+(m.competition||''));
 const groups=[
  ['Données et forme', [['ESPN','espn.com','stats standings form'],['Soccerway','soccerway.com','results form table'],['WorldFootball.net','worldfootball.net','match results'] ]],
  ['Analyses et previews', [['Sports Mole','sportsmole.co.uk','prediction preview'],['Forebet','forebet.com','prediction'],['PredictZ','predictz.com','prediction'],['WinDrawWin','windrawwin.com','prediction'] ]],
  ['Confrontations directes', [['11v11','11v11.com','head to head'],['WorldFootball.net','worldfootball.net','head to head'] ]]
 ];
 const recordedSources=(Array.isArray(m.source_records)?m.source_records:[]).map(r=>({name:(r.role==='secondary_fixture_cross_check'?'Référence secondaire · ':'')+(r.source||'Source'),url:r.source_url||r.url})).filter(r=>typeof r.url==='string'&&(r.url.startsWith('https://')||r.url.startsWith('http://'))).slice(0,8);
 const recordedMarkup=recordedSources.length?'<div class="sourcegroup"><h4>Sources et références de cette rencontre</h4><div class="predictionlinks">'+recordedSources.map(s=>'<a href="'+esc(s.url)+'" target="_blank" rel="noopener noreferrer">'+esc(s.name)+' ↗</a>').join('')+'</div></div>':'';
 $('dialogSourceGroups').innerHTML=recordedMarkup+groups.map(g=>'<div class="sourcegroup"><h4>'+esc(g[0])+'</h4><div class="predictionlinks">'+g[1].map(s=>'<a href="'+esc(q(s[1],s[2]))+'" target="_blank" rel="noopener noreferrer">'+esc(s[0])+' ↗</a>').join('')+'</div></div>').join('');
 const rows=[['Équipe à domicile',m.home],['Pays domicile',m.home_country||'À confirmer'],['Bilan saison domicile',m.home_record||'Non communiqué par la source'],['Équipe extérieure',m.away],['Pays extérieur',m.away_country||'À confirmer'],['Bilan saison extérieur',m.away_record||'Non communiqué par la source'],['Sport',m.sport],['Compétition',m.competition],['Date et heure (Algérie)',fmt(m.date)],['Statut',m.status||'Non fourni'],['Stade',m.venue],['Source du calendrier',m.source],['Sources recensées',(m.sources||[]).join(' · ')||m.source],['Dernière vérification',m.verified_at?fmt(m.verified_at):'Non fournie'],['Identifiant de rencontre',m.id]];
 $('dialogDetailGrid').innerHTML=rows.map(([k,v])=>'<div><small>'+esc(k)+'</small>'+esc(v||'Non disponible')+'</div>').join('');
 renderHeadToHead(m);
 renderEventStatistics(m);
 const modal=$('matchDialog');
 modal.classList.remove('inline-details');
 if(!modal.open)modal.showModal();
 loadTeamAnalysis(m);
 showInstantDiagnostic(m);
}

function renderHeadToHead(m){
 const box=$('dialogHeadToHeadPanel');if(!box)return;
 const h=m.head_to_head||m.h2h||m.sportscore_context?.head_to_head||{};
 const rows=Array.isArray(h.matches)?h.matches:Array.isArray(h.data?.matches)?h.data.matches:Array.isArray(h.results)?h.results:[];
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
 box.innerHTML=recordText+'<div class="analysis-evidence-grid">'+list+'</div><p class="analysis-source-note">Source : '+esc(h.source||'SportScore')+'. '+esc(h.note||'Historique descriptif, sans influence sur les probabilités.')+'</p>';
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
function renderSportScoreContext(m){
 const context=m?.sportscore_context||{};
 const sportScoreDetail=m?.verified_statistics?.fixture_detail||m?.sportscore_live?.match||{};
 const rowsOf=(value,keys)=>{if(Array.isArray(value))return value;for(const key of keys){if(Array.isArray(value?.[key]))return value[key];if(Array.isArray(value?.data?.[key]))return value.data[key];}if(Array.isArray(value?.data))return value.data;return [];};
 const teamRows=(title,value)=>{const rows=rowsOf(value,['matches','fixtures','events','results']);if(!rows.length)return '';return '<div class="market"><strong>'+esc(title)+' · '+rows.length+' rencontre(s) répertoriée(s)</strong>'+rows.slice(0,8).map(row=>{const date=row.date||row.start_time||row.kickoff||row.utcDate||'';const home=row.home?.name||row.home_team?.name||row.home||row.team1?.name||'';const away=row.away?.name||row.away_team?.name||row.away||row.team2?.name||'';const score=row.score||row.result||((row.home_score!==undefined&&row.away_score!==undefined)?row.home_score+'–'+row.away_score:'');return '<p class="hint">'+esc(date?String(date).slice(0,10):'Date non communiquée')+' · '+esc(home||row.opponent||row.team||'Rencontre')+(away?' — '+esc(away):'')+(score?' · '+esc(typeof score==='object'?JSON.stringify(score):score):'')+'</p>';}).join('')+'</div>';};
 const competition=context.competition||{};
 const standings=rowsOf(competition.standings,['standings','table','rows','teams']);
 const scorers=rowsOf(competition.top_scorers,['players','scorers','top_scorers','rows']);
 const assists=rowsOf(competition.top_assists,['players','scorers','top_scorers','rows']);
 const leaders=rowsOf(competition.leaders,['leaders','players','rows']);
 const teamLeaders=rowsOf(competition.team_leaders,['leaders','teams','rows']);
 const table=rows=>rows.slice(0,12).map((row,index)=>'<tr><td>' + esc(row.position??row.rank??index+1) + '</td><td>'+esc(row.team?.name||row.team_name||row.name||row.player?.name||row.player_name||row.player||'—')+'</td><td>'+esc(row.points??row.pts??row.goals??row.total??'—')+'</td><td>'+esc(row.played??row.matches??row.assists??'—')+'</td></tr>').join('');
 const tableBlock=(title,rows,firstLabel,secondLabel)=>rows.length?'<div class="market"><strong>'+esc(title)+'</strong><table><thead><tr><th>#</th><th>'+firstLabel+'</th><th>'+secondLabel+'</th><th>Matchs / passes</th></tr></thead><tbody>'+table(rows)+'</tbody></table></div>':'';
 const box=sportScoreDetail.box_score||sportScoreDetail.boxscore||{};
 const playerRows=side=>Array.isArray(box[side])?box[side].slice(0,15):[];
 const playerTable=side=>{const rows=playerRows(side);return rows.length?'<div class="market"><strong>'+esc(side==='home'?m.home:m.away)+' · statistiques des joueurs SportScore</strong><div class="analysis-evidence-grid">'+rows.map(p=>'<p class="hint"><b>'+esc(p.name||p.player||'Joueur')+'</b> · '+esc(p.min??p.minutes??'—')+' min · '+esc(p.pts??p.points??'—')+' pts · '+esc(p.reb??p.rebounds??'—')+' reb · '+esc(p.ast??p.assists??'—')+' ast · '+esc(p.stl??p.steals??'—')+' int · '+esc(p.blk??p.blocks??'—')+' ctr</p>').join('')+'</div></div>':'';};
 const lineups=sportScoreDetail.lineups||{};
 const lineupTable=side=>{const rows=lineups[side+'_xi']||lineups[side+'_lineup']||lineups[side]?.players||[];return Array.isArray(rows)&&rows.length?'<div class="market"><strong>'+esc(side==='home'?m.home:m.away)+' · composition SportScore</strong><p class="hint">Formation : '+esc(lineups[side+'_formation']||lineups[side]?.formation||'non communiquée')+'</p>'+rows.slice(0,18).map(p=>'<p class="hint">'+esc(p.number??p.shirt_number??'')+' · '+esc(p.name||p.player||'Joueur')+' · '+esc(p.position||'poste non communiqué')+'</p>').join('')+'</div>':'';};
 const incidents=Array.isArray(sportScoreDetail.incidents)?sportScoreDetail.incidents:Array.isArray(sportScoreDetail.timeline)?sportScoreDetail.timeline:[];
 const incidentBlock=incidents.length?'<div class="market"><strong>Événements SportScore</strong>'+incidents.slice(0,24).map(item=>'<p class="hint">'+esc(item.time??item.minute??'')+' · '+esc(item.type||item.event||'Événement')+' · '+esc(item.player||item.name||'Joueur non précisé')+' · '+esc(item.side||'')+'</p>').join('')+'</div>':'';
 const sections=[teamRows(m.home+' · calendrier SportScore',context.home_team_schedule),teamRows(m.away+' · calendrier SportScore',context.away_team_schedule),tableBlock('Classement SportScore',standings,'Équipe','Pts'),tableBlock('Meilleurs buteurs SportScore',scorers,'Joueur','Buts'),tableBlock('Meilleurs passeurs SportScore',assists,'Joueur','Passes'),tableBlock('Leaders statistiques SportScore',leaders,'Joueur','Statistique'),tableBlock('Leaders des équipes SportScore',teamLeaders,'Équipe','Statistique'),playerTable('home'),playerTable('away'),lineupTable('home'),lineupTable('away'),incidentBlock].filter(Boolean);
 return sections.length?'<section class="prediction-panel"><h5>DONNÉES COMPLÉMENTAIRES SPORTScore</h5>'+sections.join('')+'<p class="analysis-source-note"><a href="https://sportscore.com/" target="_blank" rel="noopener noreferrer">Powered by SportScore</a> · données publiées par le fournisseur, sans extrapolation.</p></section>':'';
}
function renderEventStatistics(m){
 const box=$('dialogEventStatsPanel');if(!box)return;
 const recentSections=m.sport==='basketball'
  ?[{team:m.home,results:m.basketball_analysis?.home?.recent_results||[]},{team:m.away,results:m.basketball_analysis?.away?.recent_results||[]}]
  :(Array.isArray(m.recent_results)?m.recent_results:[]);
 const recentEventRows=recentSections.flatMap(section=>(section.results||[]).filter(row=>row.event_statistics).map(row=>({
  team:{name:row.event_statistics.team||section.team},
  statistics:(row.event_statistics.statistics||[]).map(stat=>({type:stat.name||stat.label,name:stat.name,value:stat.value,displayValue:stat.display_value}))
 })));
 const verified=m.verified_statistics||{};
 const verifiedTeamRows=['home','away'].map(side=>({team:{name:m[side]},statistics:Object.entries(verified[side]?.metrics||{}).map(([name,item])=>({name,label:name,value:item?.average,display_value:item?.average===undefined?null:String(item.average)}))}));
 const sportScoreDetail=verified.fixture_detail||m.sportscore_live?.match||{};
 const sportScoreBoxRows=['home','away'].map(side=>({team:{name:m[side]},statistics:(sportScoreDetail.stats||sportScoreDetail.statistics||[]).map(stat=>({name:stat.label||stat.name,type:stat.label||stat.name,value:stat[side]??stat[side+'_value'],display_value:stat[side]??stat[side+'_value']}))}));
 const roots=[m.event_statistics,m.match_statistics,m.statistics_event,m.statistics,m.team_statistics,verified.fixture_detail,m.sportscore_live?.match].filter(x=>x&&typeof x==='object');
 const sides={home:[m.home,'home','home_team','local'],away:[m.away,'away','away_team','visitor']};
 const norm=v=>String(v||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
 const compactKey=v=>norm(v).replace(/\s+/g,'');
 const sportApiRows=(Array.isArray(m.sportapi_recent_statistics)?m.sportapi_recent_statistics:[]).map(row=>({...row,team:{name:row.team?.name||row.team_name||(typeof row.team==='string'?row.team:null)||row.name||null}}));
 const rootRows=roots.flatMap(root=>{
  if(Array.isArray(root))return root;
  if(Array.isArray(root.teams))return root.teams;
  if(Array.isArray(root.statistics))return [root];
  return [];
 });
 const apiRows=[...rootRows,...sportApiRows,...recentEventRows,...verifiedTeamRows,...sportScoreBoxRows];
 const apiAliases={shots:['Total Shots','Shots','totalShots'],shots_on_target:['Shots on Goal','Shots on Target','shotsOnTarget'],shots_off_target:['Shots off Goal','Shots off Target','shotsOffTarget'],corners:['Corner Kicks','Corners','cornerKicks','wonCorners'],yellow_cards:['Yellow Cards','yellowCards'],red_cards:['Red Cards','redCards'],fouls:['Fouls','foulsCommitted'],offsides:['Offsides','offsides'],saves:['Goalkeeper Saves','Saves','saves'],throw_ins:['Throw-ins','Throw Ins','throwIns'],free_kicks:['Free Kicks','freeKicks'],penalties:['Penalties','penalties','penaltyKickShots'],penalty_goals:['Penalty Goals','penaltyKickGoals'],substitutions:['Substitutions','substitutions'],blocked_shots:['Blocked Shots','blockedShots'],possession:['Ball Possession','Possession','possessionPct'],completed_passes:['Completed Passes','completedPasses','accuratePasses'],total_passes:['Total Passes','totalPasses','Passes'],pass_accuracy:['Pass Completion','Pass Completion %','passingAccuracy','passPct'],tackles:['Total Tackles','Tackles','totalTackles'],effective_tackles:['Effective Tackles','effectiveTackles'],tackle_accuracy:['Tackle %','tacklePct'],interceptions:['Interceptions','interceptions'],clearances:['Clearances','Total Clearances','totalClearance'],effective_clearance:['Effective Clearances','effectiveClearance'],crosses:['Crosses','Total Crosses','totalCrosses'],accurate_crosses:['Accurate Crosses','accurateCrosses'],long_balls:['Long Balls','Total Long Balls','totalLongBalls'],accurate_long_balls:['Accurate Long Balls','accurateLongBalls'],long_ball_accuracy:['Long Ball %','longballPct'],shot_accuracy:['On Target %','shotPct'],total_rebounds:['Total Rebounds','totalRebounds'],offensive_rebounds:['Offensive Rebounds','offensiveRebounds'],defensive_rebounds:['Defensive Rebounds','defensiveRebounds'],assists:['Assists','assists'],steals:['Steals','steals'],blocks:['Blocks','blocks'],turnovers:['Turnovers','turnovers','totalTurnovers'],three_point_field_goal_pct:['3 Point Field Goal Percentage','threePointFieldGoalPct'],free_throw_pct:['Free Throw Percentage','freeThrowPct'],field_goal_pct:['Field Goal Percentage','fieldGoalPct'],points_in_paint:['Points in Paint','pointsInPaint'],fast_break_points:['Fast Break Points','fastBreakPoints'],turnover_points:['Turnover Points','turnoverPoints'],technical_fouls:['Technical Fouls','technicalFouls','totalTechnicalFouls'],largest_lead:['Largest Lead','largestLead'],lead_changes:['Lead Changes','leadChanges'],lead_percentage:['Percent Led','leadPercentage'],team_turnovers:['Team Turnovers','teamTurnovers'],total_technical_fouls:['Total Technical Fouls','totalTechnicalFouls'],long_balls:['Total Long Balls','totalLongBalls'],penalty_goals:['Penalty Kick Goals','penaltyKickGoals'],first_half_goals:['First Half Goals','firstHalfGoals'],second_half_goals:['Second Half Goals','secondHalfGoals'],field_goals_made_attempted:['Field Goals Made-Field Goals Attempted','fieldGoalsMade-fieldGoalsAttempted'],three_point_field_goals_made_attempted:['Three Point Field Goals Made-Three Point Field Goals Attempted','threePointFieldGoalsMade-threePointFieldGoalsAttempted'],free_throws_made_attempted:['Free Throws Made-Free Throws Attempted','freeThrowsMade-freeThrowsAttempted'],quarter1_points:['Quarter 1 Points','quarter1Points'],quarter2_points:['Quarter 2 Points','quarter2Points'],quarter3_points:['Quarter 3 Points','quarter3Points'],quarter4_points:['Quarter 4 Points','quarter4Points']};
 const apiSamples={home:{},away:{}};
 const apiValue=(side,key)=>{
  const team=norm(sides[side][0]),values=[];
  for(const row of apiRows){
   const rowTeam=norm(row?.team?.name||row?.team_name||row?.name);
   if(!rowTeam||!(rowTeam===team||rowTeam.includes(team)||team.includes(rowTeam)))continue;
   for(const stat of Array.isArray(row.statistics)?row.statistics:[]){
    const types=[stat?.type,stat?.name,stat?.label].map(norm).filter(Boolean);
    if((apiAliases[key]||[]).some(alias=>types.some(type=>compactKey(type)===compactKey(alias)||compactKey(type).includes(compactKey(alias))))){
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
   if(!rowTeam||!(rowTeam===team||rowTeam.includes(team)||team.includes(rowTeam)))continue;
   for(const stat of Array.isArray(row.statistics)?row.statistics:[]){
    const types=[stat?.type,stat?.name,stat?.label].map(norm).filter(Boolean);
    if((apiAliases[key]||[]).some(alias=>types.some(type=>compactKey(type)===compactKey(alias)||compactKey(type).includes(compactKey(alias))))){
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
   const sideKey=[...sides[side].slice(1),side+'_stats',side+'_statistics'].find(k=>root[k]&&typeof root[k]==='object');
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
 const sourceNames=[...new Set([...roots.map(root=>root.source||root.provider),...sportApiRows.map(row=>row.source),...recentEventRows.map(row=>row.source)].filter(Boolean))];
 const source=sourceNames.join(' · ')||m.event_statistics?.source||m.statistics?.source||firstRecentEvent?.source||null;
 const sourceUrl=roots.map(root=>root.source_url||root.url).find(url=>typeof url==='string'&&(url.startsWith('https://')||url.startsWith('http://')))||sportApiRows.find(row=>row.source_url)?.source_url||m.event_statistics?.source_url||m.statistics?.source_url||firstRecentEvent?.source_url||null;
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
 const statMarketBlock=statPredictionCards?'<section class="prediction-panel"><div class="prediction-headline"><h5>PRÉDICTIONS DES STATISTIQUES DE MATCH</h5><span class="prediction-confidence">Données disponibles</span></div><p class="hint">Estimations calculées à partir des moyennes historiques réellement observées pour chaque équipe. Les seuils utilisent une approximation de Poisson ; la fiabilité dépend du nombre d’observations et ces estimations ne sont pas des garanties.</p><div class="analysis-evidence-grid">'+statPredictionCards+'</div></section>':'';
 const verifiedEventPrediction=m.verified_statistics?.event_prediction_markets||{};
 const eventPredictionMarkets=m.event_prediction_markets?.markets||verifiedEventPrediction.markets||[];
 const eventPredictionConfidence=m.event_prediction_markets?.confidence||verifiedEventPrediction.confidence||'limitée';
 const eventMarketPct=value=>Number.isFinite(Number(value))?Number(value).toFixed(1)+'%':'—';
 const eventMarketLines=rows=>(rows||[]).map(row=>'<span class="prediction-score-chip">+ '+esc(row.line)+' · <b>'+eventMarketPct(row.over_percent)+'</b> <small>− '+eventMarketPct(row.under_percent)+'</small></span>').join('');
 const eventPredictionMarketBlock=eventPredictionMarkets.length?'<section class="prediction-panel"><div class="prediction-headline"><h5>PRONOSTICS DES STATISTIQUES VÉRIFIÉES</h5><span class="prediction-confidence">'+esc(eventPredictionConfidence)+'</span></div><p class="hint">Estimations de marchés de comptage à partir des moyennes historiques réellement vérifiées. Les marchés d’une seule équipe restent visibles si l’autre côté manque ; aucun total combiné n’est alors inventé.</p><div class="analysis-evidence-grid">'+eventPredictionMarkets.map(market=>{
  const home=market.home||{},away=market.away||{},total=market.total;
  const confidence=({moderate:'modérée',limited:'limitée',very_limited:'très faible'})[market.confidence]||market.confidence||'limitée';
  const side=(name,item)=>item.expected===null||item.expected===undefined?'':('<small>'+esc(name)+' : '+Number(item.expected).toFixed(1)+'/match · '+esc(item.sample_size||0)+' observation(s)</small>'+('<div class="prediction-score-list">'+eventMarketLines(item.lines)+'</div>'));
  const totalMarkup=total?'<small>Total attendu : '+esc(market.expected_total)+' · échantillon minimum : '+esc(total.sample_size)+'</small><div class="prediction-score-list">'+eventMarketLines(total.lines)+'</div>':'<small>Total du match non calculé : historique manquant pour une équipe.</small>';
  return '<div class="analysis-evidence-item"><strong>'+esc(market.label)+' · confiance '+esc(confidence)+'</strong>'+side(m.home,home)+side(m.away,away)+totalMarkup+'</div>';
 }).join('')+'</div><p class="analysis-source-note">Modèle exploratoire de Poisson ; probabilités indicatives, non garanties.</p></section>':'';
 const eventBlock=cards?'<div class="analysis-evidence-grid">'+cards+'</div>':'<div class="analysisnote"><strong>Aucune statistique collective vérifiée reçue pour cette rencontre.</strong><p class="hint">Tirs, tirs cadrés, corners, cartons, fautes, hors-jeu, arrêts, touches, coups francs, penalties et buts par mi-temps restent en attente d’une source gratuite et exploitable. Aucune valeur ne sera estimée ni remplacée par zéro.</p></div>';
 box.innerHTML='<p class="hint"><strong>Statistiques événementielles vérifiées.</strong> Données issues des historiques disponibles auprès des sources intégrées (dont SportAPI.ai et ESPN). Les valeurs sont calculées ou reprises uniquement lorsqu’elles sont réellement fournies ; l’échantillon varie selon l’indicateur. Une donnée absente reste indisponible et n’est jamais remplacée par zéro. Ces valeurs décrivent les matchs précédents, pas la rencontre à venir.</p>'+eventBlock+(eventPredictionMarketBlock||statMarketBlock)+renderSportScoreTennisHistory(m)+'<p class="analysis-source-note">Sources statistiques exploitées : '+esc(source||'aucune source événementielle confirmée')+sourceLink+'. Les indicateurs non couverts attendent une source exploitable.</p>';
 const playerBox=$('dialogPlayerStatsPanel');
 if(playerBox)playerBox.innerHTML=players+renderSportScoreContext(m);
}

function loadTeamAnalysis(m){
 const box=$('dialogLiveAnalysis');
 if(m.sport==='cricket'||m.sport==='tennis'){
  box.innerHTML='<strong>Analyse dédiée en préparation.</strong><p class="hint" style="margin:6px 0 0">Les rencontres sont collectées depuis ESPN. Les modèles cricket et tennis attendent encore des historiques statistiques suffisamment complets avant de publier une projection.</p>';
  return;
 }
 if(m.sport==='basketball'&&m.basketball_analysis){
  box.innerHTML='<strong>Analyse basket issue des résultats vérifiés.</strong><p class="hint" style="margin:6px 0 0">Les données disponibles auprès des sources intégrées complètent cette analyse. Les blessures, rotations et temps de repos ne sont pas supposés lorsqu’ils ne sont pas fournis.</p>';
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
function showDialog(m,details){
 activeMatch=m;activeDetails=details;
 const merged={...m,date:m.date||m.kickoff_utc,...(details||{})};
 if(merged.sport==='basketball'&&!merged.basketball_analysis)merged.basketball_analysis=basketballLab.get(matchId(merged))||null;
 activeMatch=merged;
 detail(merged);
 $('dialogAnalyze').disabled=false;
}
let dialogOpenRequest=0;
async function openDetails(m){
 if(!m)return;
 const request=++dialogOpenRequest;
 activeMatch=m;activeDetails=null;
 try{
  showDialog(m,null);
 }catch(error){
  const modal=$('matchDialog');
  modal.setAttribute('open','');
  modal.classList.add('dialog-fallback-open');
 }
 const modal=$('matchDialog');
 if(!modal.open){try{modal.showModal();}catch{modal.setAttribute('open','');}}
 try{
  const details=await loadDetails(m);
  if(request!==dialogOpenRequest||!modal.open)return;
  activeDetails=details||null;
  let sportscore=null;
  try{sportscore=await loadSportScoreDetails(m);}catch(error){sportscore={error:error.message||'SportScore indisponible'};}
  if(request!==dialogOpenRequest||!modal.open)return;
  const merged={...m,date:m.date||m.kickoff_utc,...(details||{}),...(sportscore?{sportscore_live:sportscore}:{sportscore_live:{not_found:true}})};
  activeDetails=merged;
  if(merged.sport==='basketball'&&!merged.basketball_analysis)merged.basketball_analysis=basketballLab.get(matchId(merged))||null;
  activeMatch=merged;
  detail(merged);
 }catch(error){
  if(request!==dialogOpenRequest)return;
  const status=$('dialogState');
  if(status)status.textContent='Fiche partielle · détails statistiques non chargés';
  const note=$('dialogDiagnostic');
  if(note)note.insertAdjacentHTML('beforeend','<p class="hint">Les détails complémentaires ne sont pas publiés pour cette rencontre. Les informations du calendrier restent affichées.</p>');
 }
}

async function analyzeMatch(m,button,cardResult){if(!m)return;button.disabled=true;const result=cardResult||$('dialogAiResult'),state=cardResult?null:$('dialogAiState');result.textContent='Chargement des statistiques vérifiées…';result.classList.add('visible');if(state)state.textContent='Récupération des données du match…';try{const details=activeMatch&&matchId(activeMatch)===matchId(m)?activeDetails:await loadDetails(m);const merged={...m,...(details||{})};if(merged.sport==='basketball'&&!merged.basketball_analysis)merged.basketball_analysis=basketballLab.get(matchId(m))||null;const evidence=buildEvidence(merged);const statKeys=Object.keys(evidence).filter(k=>!['sport','competition','date','venue','source','source_url','source_records','source_confirmation_level','independent_source_count'].includes(k));if(!statKeys.length){throw Error('Aucune statistique vérifiée disponible pour cette rencontre. L’IA n’a pas été appelée.');}const prompt='Tu es un analyste sportif indépendant. Examine toi-même les données statistiques réelles ci-dessous et forme ton propre jugement. Ne suis aucune prédiction préfabriquée. Ne tiens aucun compte des cotes ni des bookmakers.\n\nRègles : distingue les faits des interprétations ; compare les deux équipes ; évalue la forme, les statistiques pertinentes et la qualité/taille des échantillons ; signale les contradictions et les données manquantes ; ne fabrique aucun chiffre, joueur, blessure ou composition ; si les preuves sont insuffisantes, dis clairement qu’aucune conclusion fiable ne peut être tirée. Réponds en français, de façon concise et structurée : 1) constat statistique, 2) comparaison, 3) facteurs de risque, 4) jugement indépendant et niveau de confiance.\n\nRENCONTRE : '+merged.home+' — '+merged.away+'\nCOMPÉTITION : '+(merged.competition||merged.sport)+'\nDONNÉES ET SOURCES :\n'+JSON.stringify(evidence).slice(0,8000);if(state)state.textContent='Envoi des statistiques à Ollama…';result.textContent='Analyse en cours sur votre téléphone…';const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),90000);try{const response=await fetch((()=>{try{const u=localStorage.getItem('ec_local_relay_url')||'http://127.0.0.1:5000';return u.endsWith('/')?u.slice(0,-1):u}catch{return'http://127.0.0.1:5000'}})()+'/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({match:prompt,mode:'interpret'}),signal:controller.signal});const payload=await response.json().catch(()=>({}));if(!response.ok||!payload.success||!payload.analysis)throw Error(payload.error||'Réponse IA indisponible (HTTP '+response.status+').');result.textContent=payload.analysis;if(state)state.textContent='Analyse terminée · IA locale';}finally{clearTimeout(timeout);}}catch(error){result.textContent=error.name==='AbortError'?'Analyse interrompue : délai dépassé.':error.message||String(error);if(state)state.textContent='Analyse indisponible';}finally{button.disabled=false;}}
setupDateTimeControls();
$('applyDateTimeFilter').addEventListener('click',applyDateTimeFilter);$('competitionCountrySelect').addEventListener('change',e=>{catalogCountrySelection=e.target.value||'all';competitionCountryFilter=catalogCountrySelection==='all'?'':catalogCountrySelection;selected='all';renderCompetitionCatalog();render();});
$('resetDateTimeFilter').addEventListener('click',()=>{dateTimeFilter=null;selected='all';$('filterStartHour').value='00';$('filterStartMinute').value='00';$('filterEndHour').value='23';$('filterEndMinute').value='59';render();$('dateTimeFilterStatus').textContent='Filtre désactivé : toutes les dates et heures disponibles sont affichées.';});
$('days').addEventListener('click',e=>{const day=e.target.closest('[data-day]');if(!day)return;selected=day.dataset.day;render();});$('sportFilter').addEventListener('click',e=>{const button=e.target.closest('[data-sport]');if(!button)return;sportSelected=button.dataset.sport;selected='all';$('sportFilter').querySelectorAll('[data-sport]').forEach(x=>x.classList.toggle('active',x===button));render();});$('calendarSearch').addEventListener('input',e=>{searchQuery=e.target.value||'';selected='all';render();});$('calendar').addEventListener('click',async e=>{const rawTarget=e.target;const target=rawTarget instanceof Element?rawTarget:rawTarget?.parentElement;if(!target||!target.closest('#calendar'))return;const toggle=target.closest('[data-toggle-day]');if(toggle){const key=toggle.dataset.toggleDay;if(collapsedDays.has(key))collapsedDays.delete(key);else collapsedDays.add(key);const open=!collapsedDays.has(key);toggle.setAttribute('aria-expanded',String(open));const panel=$('day-'+key);if(panel)panel.hidden=!open;return;}const findMatch=id=>(data.days||[]).flatMap(day=>day.matches||[]).find(item=>matchId(item)===String(id));const analyze=target.closest('[data-analyze]');if(analyze){const m=findMatch(analyze.dataset.analyze),card=analyze.closest('.match-card'),output=card?.querySelector('[data-card-result]');if(m)analyzeMatch(m,analyze,output);return;}const opener=target.closest('[data-open-match]');if(opener){const m=findMatch(opener.dataset.openMatch);if(m){e.preventDefault();openDetails(m);}return;}});$('dialogAnalyze').addEventListener('click',()=>{if(activeMatch)analyzeMatch(activeMatch,$('dialogAnalyze'),$('dialogAiResult'));});$('closeDialog').addEventListener('click',()=>$('matchDialog').close());$('dialogInstantDiagnostic').addEventListener('click',()=>{if(activeMatch)showInstantDiagnostic({...activeMatch,...(activeDetails||{})});});$('matchDialog').addEventListener('click',e=>{if(e.target===$('matchDialog'))$('matchDialog').close();});
async function init(){try{const [calendarResponse]=await Promise.all([fetch('./data/calendar.json?refresh='+Date.now(),{cache:'no-store'}),loadBadges()]);if(!calendarResponse.ok)throw Error('Calendrier non publié ('+calendarResponse.status+')');data=await calendarResponse.json();try{const cr=await fetch('./data/sportscore-football-competitions.json',{cache:'no-store'});if(cr.ok)competitionCatalog=await cr.json();}catch{competitionCatalog=null;}renderCompetitionCatalog();try{const sr=await fetch('./data/simulation-lab.json?refresh='+Date.now(),{cache:'no-store'});if(sr.ok){const sd=await sr.json();simulationByMatch=new Map((sd.predictions||[]).map(x=>[String(x.match_id),x]));simulationCoverage=sd.coverage||null;}}catch{simulationByMatch=new Map();simulationCoverage=null;}try{const br=await fetch('./data/basketball-simulation-lab.json?refresh='+Date.now(),{cache:'no-store'});if(br.ok){const bd=await br.json();basketballLab=new Map((bd.predictions||[]).map(x=>[String(x.match_id),x]));}}catch{}$('updated').textContent='Dernière organisation : '+new Intl.DateTimeFormat('fr-FR',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Algiers'}).format(new Date(data.generated_at))+' · heures d’Algérie';render();if(data.unscheduled_count)$('unscheduled').innerHTML='<div class="warn">'+data.unscheduled_count+' rencontre(s) sans horaire fiable restent à corriger. Aucun horaire n’est inventé.</div>';}catch(error){$('calendar').innerHTML='<div class="empty">'+esc(error.message)+'. Relancez la mise à jour du calendrier.</div>';}}
init();
})();
