
(()=>{'use strict';
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=v=>{const d=new Date(v);return Number.isFinite(+d)?new Intl.DateTimeFormat('fr-FR',{dateStyle:'full',timeStyle:'short',timeZone:'Africa/Algiers'}).format(d):'Date non communiquée'};
const pct=v=>Number.isFinite(Number(v))?Number(v).toFixed(1)+' %':'Non disponible';
const sourceLinks=(m,p)=>{const h2h=p.contextual_evidence?.head_to_head?.matches||m.sportscore_context?.head_to_head?.matches||m.sportscore_context?.head_to_head?.data?.matches||[];const urls=[...(m.source_urls||[]),...(m.source_records||[]).map(x=>x.source_url),...(m.statistics?.source_url?[m.statistics.source_url]:[]),...(m.verified_statistics?.fixture_detail_source==='SportScore'||m.sportscore_context?['https://sportscore.com/']:[]),...(p.evidence?.source_urls||[]),...h2h.map(x=>x.source_url),...(p.home?.recent_results||[]).map(x=>x.source_url),...(p.away?.recent_results||[]).map(x=>x.source_url)].filter(u=>typeof u==='string'&&/^https?:\/\//i.test(u));return [...new Set(urls)].map(u=>'<p class="source"><a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">'+esc(u)+'</a></p>').join('')||'<p class="muted">Aucune URL de source publiée avec cette analyse.</p>';};
const sampleLabel=p=>{const e=p.evidence||{};if(p.sample)return (p.sample.home??'—')+' / '+(p.sample.away??'—')+' matchs';if(Number.isFinite(Number(e.home_recent_matches))||Number.isFinite(Number(e.away_recent_matches)))return (e.home_recent_matches??'—')+' / '+(e.away_recent_matches??'—')+' matchs';return 'Échantillon non communiqué';};
let reportSectionIndex=0;const initials=v=>String(v||'EC').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase()||'EC';const marketSection=(title,body)=>{const isMarket=/Résultat 1X2|Vainqueur basket|Double chance|Total de buts|Totaux de points|Buts par équipe|Points par équipe|Handicaps et spreads|Pronostics des statistiques événementielles|Les deux équipes marquent|Scores exacts|Bandes de buts|Marge de victoire|Draw no bet|Résultat combiné|Clean sheet/i.test(title);if(!body&&isMarket)body=unavailableCase(title);if(!body)return '';return '<section class="detail'+(/statistiques|événementielles/i.test(title)?' statistics-section':'')+'" id="report-section-'+(++reportSectionIndex)+'"><h3><span class="section-index">'+String(reportSectionIndex).padStart(2,'0')+'</span>'+esc(title)+'</h3>'+body+'</section>';};
let analysisTeamLogoRegistry={};
function normalizeAnalysisLogoTeam(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').replace(/\b(?:f c|c f|s c|a f c|fc|cf|sc|afc|club)\b/g,' ').replace(/\s+/g,' ').trim();}
function trustedAnalysisTeamLogoUrl(value){try{const u=new URL(String(value||'')),host=u.hostname.toLowerCase();const remote=host==='espncdn.com'||host.endsWith('.espncdn.com')||host==='thesportsdb.com'||host.endsWith('.thesportsdb.com')||host==='sportscore.com'||host.endsWith('.sportscore.com');return u.protocol==='https:'&&remote?u.href:'';}catch{return '';}}
function analysisTeamLogo(match,side){
 const sport=String(match.sport||'football').toLowerCase(),name=normalizeAnalysisLogoTeam(match[side]);
 const record=(match.source_records||[]).find(row=>String(row.source||'').toLowerCase()==='sportapi.ai');
 const id=match['sportapi_'+side+'_team_id']||record?.[side+'_team_id']||null;
 const valid=team=>team&&team.url&&team.file&&team.status!=='generic_logo_rejected'&&normalizeAnalysisLogoTeam(team.name)===name;
 const entry=id?analysisTeamLogoRegistry[sport+':'+String(id)]:null;
 if(valid(entry))return entry.url;
 const exact=Object.values(analysisTeamLogoRegistry).filter(team=>team.sport===sport&&valid(team));
 if(exact.length===1)return exact[0].url;
 const direct=String(match[side+'_badge_url']||'');
 try{
  const u=new URL(direct),host=u.hostname.toLowerCase();
  if(u.protocol!=='https:')return '';
  if(host==='pretchi.github.io'&&u.pathname.includes('/data/team-logos/')){
   const found=u.pathname.split('/').pop().match(/^([a-z0-9_-]+)-(\\d+)\\.(?:png|svg|webp|jpe?g)$/i);
   if(!found||found[1].toLowerCase()!==sport)return '';
   const owner=analysisTeamLogoRegistry[sport+':'+found[2]];
   return valid(owner)&&owner.url===u.href?u.href:'';
  }
  return trustedAnalysisTeamLogoUrl(direct);
 }catch{return '';}
}

function analysisCountry(m,side){const raw=m[side+'_country']??m[side+'_team']?.country??m[side+'_team']?.country_name??'';const code=String(m[side+'_country_code']??m[side+'_team']?.country_code??(typeof raw==='string'&&/^[A-Za-z]{2}$/.test(raw)?raw:'')).toUpperCase();const flag=/^[A-Z]{2}$/.test(code)?String.fromCodePoint(...[...code].map(c=>127397+c.charCodeAt(0))):'';const name=typeof raw==='object'?(raw.name||raw.display_name||''):raw;return [flag,name&&String(name).toUpperCase()!==code?name:''].filter(Boolean).join(' ')||'Pays non communiqué';}
function setAnalysisDossierHeader(m){
 const set=(id,value)=>{const el=$(id);if(el)el.textContent=String(value??'');};
 const home=String(m.home||'Équipe domicile'),away=String(m.away||'Équipe extérieure');
 set('analysisDossierSport',m.sport||'Sport');set('analysisDossierCompetition',m.competition||'Compétition');
 set('analysisDossierHome',home);set('analysisDossierAway',away);
 set('analysisDossierKickoff',date(m.date||m.kickoff||m.kickoff_utc));
 set('analysisDossierState','Analyse publiée');
 for(const [side,id,name] of [['home','analysisDossierHomeBadge',home],['away','analysisDossierAwayBadge',away]]){
  const badge=$(id),url=analysisTeamLogo(m,side);
  if(badge)badge.innerHTML=url?'<img src="'+esc(url)+'" alt="'+esc(name)+'" loading="lazy" onerror="this.parentElement.textContent=this.alt.split(/\\s+/).slice(0,2).map(x=>x[0]).join(&quot;&quot;).toUpperCase()">':esc(initials(name));
 }
}

async function load(){
 try{
  const [cr,sr,br,gr,lr,pr,msr]=await Promise.all([fetch('./data/calendar.json',{cache:'default'}),fetch('./data/simulation-lab.json',{cache:'default'}),fetch('./data/basketball-simulation-lab.json',{cache:'default'}).catch(()=>null),fetch('./data/groq-review.json',{cache:'default'}).catch(()=>null),fetch('./data/sportapi-team-logos.json?v=2',{cache:'default'}).catch(()=>null),fetch('./data/prediction-ledger.json',{cache:'default'}).catch(()=>null),fetch('./data/match-statistics.json',{cache:'default'}).catch(()=>null)]);
  if(lr&&lr.ok){const lp=await lr.json();analysisTeamLogoRegistry=lp&&lp.teams&&typeof lp.teams==='object'?lp.teams:{};}
  if(!cr.ok||!sr.ok)throw Error('Calendrier ou fichiers de simulation indisponibles');
  const md=await cr.json(),sd=await sr.json(),bd=br&&br.ok?await br.json().catch(()=>({})): {},gd=gr&&gr.ok?await gr.json().catch(()=>({})): {},pd=pr&&pr.ok?await pr.json().catch(()=>({})): {},msd=msr&&msr.ok?await msr.json().catch(()=>({})): {},matches=Array.isArray(md.matches)?md.matches:Array.isArray(md.days)?md.days.flatMap(day=>Array.isArray(day.matches)?day.matches:[]):[];
  const byId=new Map(matches.map(m=>[String(m.id),m])),ledgerPredictions=Object.values(pd.pending&&typeof pd.pending==='object'?pd.pending:{}).map(p=>({...p,sport:p.sport||'football',markets:p.markets||{result_1x2:[{selection:'1',probability_percent:Number(p.probabilities?.['1'])*100},{selection:'X',probability_percent:Number(p.probabilities?.X)*100},{selection:'2',probability_percent:Number(p.probabilities?.['2'])*100}].filter(x=>Number.isFinite(x.probability_percent))}})),predictions=[...(Array.isArray(sd.predictions)?sd.predictions:[]),...ledgerPredictions],basketballPredictions=Array.isArray(bd.predictions)?bd.predictions:[];
  const groqPanelMarkup=match=>{
   const id=String(match?.id??match?.match_id??'');
   const reviewed=(Array.isArray(gd.reviewed_matches)?gd.reviewed_matches:[]).find(item=>String(item.match_id)===id);
   const legacy=String(gd.match_id||'')===id?gd:null;
   const orders=(Array.isArray(gd.orders)?gd.orders:[]).filter(item=>String(item.match_id)===id);
   const missing=Array.isArray(reviewed?.missing_evidence)?reviewed.missing_evidence:[];
   const pending=Array.isArray(reviewed?.already_pending_agent_tasks)?reviewed.already_pending_agent_tasks:[];
   const stamp=gd.generated_at?' · '+date(gd.generated_at):'';
   const state=reviewed?'Fiche examinée par Groq':legacy?'Avis Groq antérieur disponible':'Aucun rapport Groq publié pour cette rencontre';
   const missingHtml=missing.length?'<ul>'+missing.map(item=>'<li>'+esc(item)+'</li>').join('')+'</ul>':'';
   const orderHtml=orders.length?'<h4>Missions Groq transmises aux agents</h4><ul>'+orders.map(item=>'<li><b>'+esc(item.assigned_agent||'Agent')+'</b> · '+esc(item.task||'Mission')+' <small>('+esc(item.status||'en attente')+')</small></li>').join('')+'</ul>':'';
   const pendingHtml=pending.length?'<h4>Missions déjà en attente</h4><ul>'+pending.map(item=>'<li>'+esc(item.agent||'Agent')+' · '+esc(item.task||'Mission')+'</li>').join('')+'</ul>':'';
   const oldReview=legacy?.review?'<h4>Avis Groq enregistré</h4><p>'+esc(legacy.review)+'</p>':'';
   if(!reviewed&&!legacy&&!orders.length)return marketSection('Coordination Groq','<p class="muted">'+esc(state)+'. Le rapport sera affiché ici lorsqu’il sera publié pour cette rencontre.</p>');
   return marketSection('Coordination Groq','<p><b>'+esc(state)+'</b>'+esc(stamp)+'</p>'+(missingHtml?'<h4>Informations manquantes repérées</h4>'+missingHtml:'')+orderHtml+pendingHtml+oldReview+'<p class="muted">Une mission envoyée n’est pas une preuve collectée. Les données ne seront considérées comme vérifiées qu’après réception d’une source et d’une date de collecte.</p>');
  };
  const hasPublishedPrediction=p=>{
   // Le contenu analytique publié fait foi : certains anciens rapports valides n'ont pas de champ status.
   if(!p||typeof p!=='object')return false;
   const markets=p.markets&&Object.values(p.markets).some(v=>Array.isArray(v)?v.length>0:!!v&&typeof v==='object'&&Object.keys(v).length>0);
   const probabilities=p.probabilities&&Object.values(p.probabilities).some(v=>v!==null&&v!==''&&Number.isFinite(Number(v)));
   const projection=p.projection&&Object.values(p.projection).some(v=>v!==null&&v!==undefined&&String(v).trim()!=='');
   // Une simple fiche de statistiques ne suffit pas : un pronostic calculé est obligatoire.
   return !!(markets||probabilities||projection);
  };
  // Les simulations peuvent provenir d'un identifiant fournisseur différent de celui
  // conservé dans matches.json. Dans ce cas, leurs propres métadonnées suffisent
  // à répertorier l'analyse sans relancer de calcul ni inventer de rencontre.
  const matchForPrediction=p=>{
   if(!p||!p.match_id)return null;
   const existing=byId.get(String(p.match_id));
   const predictionDate=p.kickoff||p.date;
   const existingDate=existing&&Number.isFinite(Date.parse(existing.date))?existing.date:null;
   const kickoff=existingDate||predictionDate;
   const predictionHome=typeof p.home==='string'?p.home:(p.home?.name||p.home?.displayName||p.home?.team_name||null);
   const predictionAway=typeof p.away==='string'?p.away:(p.away?.name||p.away?.displayName||p.away?.team_name||null);
   const homeName=existing?.home||predictionHome,awayName=existing?.away||predictionAway;
   if(!Number.isFinite(Date.parse(kickoff))||typeof homeName!=='string'||!homeName.trim()||typeof awayName!=='string'||!awayName.trim())return null;
   // Les métadonnées du calendrier restent prioritaires lorsqu'elles sont valides.
   // Si elles sont incomplètes, compléter depuis la prédiction déjà publiée.
   if(existing)return {
    ...existing,
    date:kickoff,
    home:homeName,
    away:awayName,
    sport:existing.sport||p.sport||'football',
    competition:existing.competition||p.competition||'',
    prediction:existing.prediction||p
   };
   return {id:String(p.match_id),sport:p.sport||'football',competition:p.competition||'',date:kickoff,home:homeName,away:awayName,prediction:p};
  };
  for(const p of basketballPredictions){
   const m=matchForPrediction(p);
   if(m&&String(m.sport||p.sport).toLowerCase()==='basketball'&&(p.agent||p.model)&&hasPublishedPrediction(p))m.basketball_analysis=p;
  }
  const rows=new Map();
  // Inclure aussi les analyses basket publiées dont l'identifiant n'existe plus dans matches.json.
  // Cela ne déclenche aucun calcul : on ne fait que répertorier les prédictions déjà disponibles.
  for(const p of basketballPredictions){
   const m=matchForPrediction(p);
   if(m&&String(m.sport||p.sport).toLowerCase()==='basketball'&&(p.agent||p.model)&&hasPublishedPrediction(p))rows.set(String(m.id),{m,p,kind:'basketball'});
  }
  for(const p of predictions){
   const m=matchForPrediction(p);
   if(m&&(p.agent||p.model)&&hasPublishedPrediction(p))rows.set(String(m.id),{m,p,kind:'football'});
  }
  const normalizeKey=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const normalizeSport=v=>{const s=normalizeKey(v);return ['soccer','association football','football soccer'].includes(s)?'football':['basket','hoops'].includes(s)?'basketball':s;};
  for(const m of matches){
   const b=m.basketball_analysis||{};
   if((b.agent||b.model)&&hasPublishedPrediction(b))rows.set(String(m.id),{m,p:b,kind:'basketball'});
   else if((m.prediction?.agent||m.prediction?.model)&&hasPublishedPrediction(m.prediction)){
    const existing=rows.get(String(m.id));
    if(existing)existing.matchPrediction=m.prediction;
    else rows.set(String(m.id),{m,p:m.prediction,kind:normalizeSport(m.sport)==='basketball'?'basketball':'football'});
   }
  }
  // Publier aussi les marchés statistiques calculés depuis les historiques vérifiés,
  // même si le simulateur principal n'a pas encore produit un dossier complet.
  for(const m of matches){
   const verified=m.verified_statistics||{},eventPrediction=verified.event_prediction_markets||{};
   if(!Array.isArray(eventPrediction.markets)||!eventPrediction.markets.length)continue;
   const id=String(m.id),existing=rows.get(id),kind=normalizeSport(m.sport)==='basketball'?'basketball':'football';
   const fallbackPrediction={
    model:'verified-event-statistics',agent:'statistics-analyst',
    confidence:eventPrediction.confidence||'limited',
    sample:{home:verified.home?.sample_size??0,away:verified.away?.sample_size??0},
    home:verified.home||{},away:verified.away||{},
    markets:{event_statistics:eventPrediction.markets},
    evidence:{home_recent_matches:verified.home?.sample_size??0,away_recent_matches:verified.away?.sample_size??0,
      source_count:m.independent_source_count??m.source_records?.length??1,source_urls:[m.source_url||'https://sportscore.com/']}
   };
   if(existing)existing.p={...existing.p,markets:{...(existing.p.markets||{}),event_statistics:existing.p.markets?.event_statistics?.length?existing.p.markets.event_statistics:eventPrediction.markets}};
   else rows.set(id,{m,p:fallbackPrediction,kind});
  }
  // Filet de sécurité : publier les marchés statistiques calculés même si
  // le simulateur principal n'a pas encore écrit de prédiction pour cette fixture.
  for(const m of matches){
   const id=String(m.id),record=msd.fixtures?.[id],eventPrediction=record?.event_prediction_markets||{};
   if(!Array.isArray(eventPrediction.markets)||!eventPrediction.markets.length)continue;
   const kind=normalizeSport(m.sport)==='basketball'?'basketball':'football';
   const fallbackPrediction={
    model:'verified-match-statistics-markets-v1',agent:'statistics-analyst',
    confidence:eventPrediction.confidence||'very_limited',
    sample:{home:record.home?.sample_size??0,away:record.away?.sample_size??0},
    home:record.home||{},away:record.away||{},
    markets:{event_statistics:eventPrediction.markets},
    evidence:{home_recent_matches:record.home?.sample_size??0,away_recent_matches:record.away?.sample_size??0,
     source_count:new Set([...(record.home?.source_urls||[]),...(record.away?.source_urls||[])]).size,
     source_urls:eventPrediction.source_urls||[]}
   };
   const existing=rows.get(id);
   if(existing){
    const previous=Array.isArray(existing.p.markets?.event_statistics)?existing.p.markets.event_statistics:[];
    const merged=new Map([...previous,...eventPrediction.markets].map(item=>[item.key||item.label,item]));
    existing.p={...existing.p,markets:{...(existing.p.markets||{}),event_statistics:[...merged.values()]}};
   }else rows.set(id,{m,p:fallbackPrediction,kind});
  }
  // Toute rencontre disposant déjà d'une prédiction publiée et calculée est répertoriée ici.
  const clubAliases=new Map([
   ['man utd','manchester united'],['man united','manchester united'],['manchester utd','manchester united'],['manchester u','manchester united'],
   ['man city','manchester city'],['manchester city fc','manchester city'],
   ['psg','paris saint germain'],['paris sg','paris saint germain'],['paris saint germain fc','paris saint germain'],
   ['inter','inter milan'],['internazionale','inter milan'],['fc internazionale milano','inter milan'],
   ['atletico de madrid','atletico madrid'],['atletico madrid cf','atletico madrid'],
   ['bayern munchen','bayern munich'],['fc bayern munchen','bayern munich'],
   ['sporting lisbon','sporting cp'],['sporting clube de portugal','sporting cp'],
   ['athletic bilbao','athletic club'],['athletic club bilbao','athletic club'],['hearts','heart of midlothian'],['kaa gent','gent']
  ]);
  const normalizeClub=v=>{
   let s=normalizeKey(v).replace(/^(fc|afc|cf|sc|ac|fk|kvc|kv|sv|if|bk|cd|ud|as|us|rc|real club)\s+/,'').replace(/\s+(fc|afc|cf|sc|ac|fk|sv|if|bk|cd|ud|club)$/,'').trim();
   return clubAliases.get(s)||s;
  };
  const sameClub=(a,b)=>{
   const x=normalizeClub(a),y=normalizeClub(b);
   if(!x||!y)return false;
   if(x===y)return true;
   const xt=x.split(' ').filter(Boolean),yt=y.split(' ').filter(Boolean);
   const common=xt.filter(t=>yt.includes(t)).length;
   const overlap=common/Math.max(xt.length,yt.length,1);
   return overlap>=0.8;
  };
  const sharedSourceEvent=(a,b)=>{
   const records=m=>(Array.isArray(m.source_records)?m.source_records:[]).map(r=>String(r.source||'')+'|'+String(r.external_id||'')).filter(x=>!x.endsWith('|'));
   const ids=new Set(records(a));return records(b).some(x=>ids.has(x));
  };
  const sameProviderTeamIds=(a,b)=>{
   for(const provider of ['sportapi','espn']){
    const ah=a[provider+'_home_team_id'],aa=a[provider+'_away_team_id'];
    const bh=b[provider+'_home_team_id'],ba=b[provider+'_away_team_id'];
    if(ah&&aa&&bh&&ba&&String(ah)===String(bh)&&String(aa)===String(ba))return true;
    if(ah&&aa&&bh&&ba&&String(ah)===String(ba)&&String(aa)===String(bh))return true;
   }
   return false;
  };
  const sameTeams=(a,b)=>sameProviderTeamIds(a.m,b.m)||(
   sameClub(a.m.home,b.m.home)&&sameClub(a.m.away,b.m.away)||
   sameClub(a.m.home,b.m.away)&&sameClub(a.m.away,b.m.home)
  );
  const sameCompetition=(a,b)=>{
   const x=normalizeKey(a.m.competition||''),y=normalizeKey(b.m.competition||'');
   if(!x||!y)return !x&&!y;
   return x===y||x.includes(y)||y.includes(x);
  };
  const confidenceValue=v=>{const s=String(v||'').toLowerCase();return /high|élevée|elevee/.test(s)?3:/moderate|modérée|moderee/.test(s)?2:/limited|limitée|limitee/.test(s)?1:0;};
  const bestGemPick=row=>{
   const p=row.p||{},mk=p.markets||{},out=[],add=(label,value)=>{const n=Number(value);if(Number.isFinite(n)&&n>=65&&n<100)out.push({label,probability:n});};
   const addRows=(items,labeler)=>{for(const x of Array.isArray(items)?items:[])add(labeler(x),x.probability_percent??x.probability);};
   if(row.kind==='basketball'){
    const r=mk.result||{};
    add(row.m.home+' gagne',r.home_win_percent);add(row.m.away+' gagne',r.away_win_percent);
    for(const x of mk.totals||[])if(Number(x.line)>=100&&Number(x.line)<=250){add('Plus de '+x.line+' points',x.over_percent);add('Moins de '+x.line+' points',x.under_percent);}
    for(const x of mk.spreads||[]){add(row.m.home+' couvre '+x.home_handicap,x.home_cover_percent);add(row.m.away+' couvre le handicap',x.away_cover_percent);}
    for(const side of ['home','away'])for(const x of mk.team_totals?.[side]||[])add((side==='home'?row.m.home:row.m.away)+' · total points '+x.line,x.over_percent);
   }else{
    for(const x of mk.result_1x2||[])add(x.selection==='1'?row.m.home:x.selection==='2'?row.m.away:'Match nul',x.probability_percent);
    addRows(mk.double_chance,x=>'Double chance '+x.selection);
    addRows(mk.draw_no_bet,x=>'Remboursé si nul · '+(x.selection==='home'?row.m.home:row.m.away));
    const b=mk.both_teams_to_score||{};add('Les deux équipes marquent : oui',b.yes_percent);add('Les deux équipes marquent : non',b.no_percent);
    for(const x of mk.total_goals_over||[])if(Number(x.line)>=1.5&&Number(x.line)<=3.5){add('Plus de '+x.line+' buts',x.over_percent);add('Moins de '+x.line+' buts',x.under_percent);}
    for(const side of ['home','away'])for(const x of mk.team_total_goals?.[side]||[])add((side==='home'?row.m.home:row.m.away)+' · '+x.line+' buts',x.over_percent);
    addRows(mk.clean_sheet,x=>'Clean sheet · '+(x.selection==='home'?row.m.home:row.m.away));
    addRows(mk.win_to_nil,x=>'Victoire sans encaisser · '+(x.selection==='home'?row.m.home:row.m.away));
    addRows(mk.total_goals_bands,x=>'Buts au total · '+x.range);
    addRows(mk.winning_margin,x=>'Marge de victoire · '+x.margin);
    addRows(mk.result_and_btts,x=>'Résultat + les deux équipes marquent · '+x.selection);
   }
   const eventMarkets=Array.isArray(mk.event_statistics)?mk.event_statistics:(row.m.verified_statistics?.event_prediction_markets?.markets||[]);
   for(const market of eventMarkets){
    for(const [side,team] of [['home',row.m.home],['away',row.m.away]]){
     for(const line of market[side]?.lines||[]){
      add(market.label+' · '+team+' plus de '+line.line,line.over_percent);
      add(market.label+' · '+team+' moins de '+line.line,line.under_percent);
     }
    }
    for(const line of market.total?.lines||[]){
     add(market.label+' · total plus de '+line.line,line.over_percent);
     add(market.label+' · total moins de '+line.line,line.under_percent);
    }
   }
   return out.sort((a,b)=>b.probability-a.probability)[0]||null;
  };
  const dossierSample=row=>{
   const p=row.p||{},e=p.evidence||{},m=row.m||{};
   const stats=[m.statistics||{},m.verified_statistics||{}];
   const home=[Number(p.home?.sample_size||p.sample?.home||e.home_recent_matches||0),...stats.map(source=>Number(source.home?.sample_size||0))].filter(Number.isFinite);
   const away=[Number(p.away?.sample_size||p.sample?.away||e.away_recent_matches||0),...stats.map(source=>Number(source.away?.sample_size||0))].filter(Number.isFinite);
   return Math.min(Math.max(...home,0),Math.max(...away,0));
  };
  const dossierScore=row=>{
   const p=row.p||{},m=row.m||{},e=p.evidence||{};
   const statSources=[m.statistics||{},m.verified_statistics||{}];
   const sample=dossierSample(row);
   const statFields=objects=>{
    const fields=new Set();
    for(const o of objects){
     if(!o||typeof o!=='object')continue;
     for(const [key,value] of Object.entries(o)){
      if(!['recent_results','last5','venue_split','source_urls','metrics'].includes(key)&&value!==null&&value!==undefined&&typeof value!=='object')fields.add(key);
     }
     for(const key of Object.keys(o.metrics||{}))fields.add(key);
    }
    return fields.size;
   };
   const homeStats=statFields([...statSources.map(source=>source.home),p.home]);
   const awayStats=statFields([...statSources.map(source=>source.away),p.away]);
   const recentRows=[...(p.home?.recent_results||[]),...(p.away?.recent_results||[]),...(m.recent_results||[]).flatMap(team=>team.results||[]),...(m.verified_statistics?.recent_results||[])];
   const recent=recentRows.length;
   const eventRows=(Array.isArray(p.event_statistics)?p.event_statistics.length:0)
    +(Array.isArray(m.event_statistics)?m.event_statistics.length:0)
    +(Array.isArray(m.event_prediction_markets?.markets)?m.event_prediction_markets.markets.length:0)
    +(Array.isArray(m.verified_statistics?.event_prediction_markets?.markets)?m.verified_statistics.event_prediction_markets.markets.length:0)
    +statSources.reduce((n,source)=>n+(Array.isArray(source.fixture_detail?.stats)?source.fixture_detail.stats.length:0),0);
   const markets=p.markets||p.probabilities||{};
   const marketCount=Object.values(markets).reduce((n,v)=>n+(Array.isArray(v)?v.length:(v&&typeof v==='object'?Object.keys(v).length:0)),0);
   const h2h=Number(m.head_to_head?.sample_size||p.head_to_head?.sample_size||m.sportscore_context?.head_to_head?.matches?.length||m.sportscore_context?.head_to_head?.data?.matches?.length||0);
   const sourceCount=Number(e.source_count??m.analysis_evidence?.source_count??m.independent_source_count??m.source_records?.length??1);
   return sample*8+(homeStats+awayStats)*2+recent*1.5+eventRows*2+marketCount*3+h2h*2+sourceCount*4+confidenceValue(p.confidence)*5;
  };
  const isGemCandidate=row=>{
   // Toute prédiction réellement publiée doit être consultable.
   // La richesse des statistiques sert au classement, jamais à masquer un dossier valide.
   return hasPublishedPrediction(row.p);
  };
  const gemScore=row=>dossierScore(row)+(bestGemPick(row)?.probability||0)*0.05;
  const rankRow=r=>gemScore(r);
  // Déduplication multi-source : identifiants d'événement communs, puis sport + équipes + compétition + horaire.
  // La compétition évite de fusionner deux affiches distinctes entre les mêmes clubs.
  const clusters=[];
  const analysisNow=Date.now();
  // Conserver uniquement les rencontres futures non terminées.
  const candidates=[...rows.values()].filter(({m})=>{const kickoff=Date.parse(m.date);const status=normalizeKey(m.status||m.state||m.match_status||m.fixture_status||'');const closed=/\b(finished|complete|completed|final|ended|after extra time|after penalties|cancelled|canceled|postponed|abandoned|suspended|live|in progress|halftime|half time|in play)\b/.test(status);return !closed&&Number.isFinite(kickoff)&&kickoff>=analysisNow;}).sort((a,b)=>Date.parse(a.m.date)-Date.parse(b.m.date));
  for(const row of candidates){
   const sport=normalizeSport(row.m.sport||row.kind),kickoff=Date.parse(row.m.date);
   const index=clusters.findIndex(existing=>{
    const other=existing.row;
    if(normalizeSport(other.m.sport||other.kind)!==sport)return false;
    if(sharedSourceEvent(other.m,row.m))return true;
    const otherKickoff=Date.parse(other.m.date);
    return Math.abs(otherKickoff-kickoff)<=18*60*60*1000&&sameCompetition(other,row)&&sameTeams(other,row);
   });
   if(index<0)clusters.push({row});
   else if(rankRow(row)>rankRow(clusters[index].row))clusters[index]={row};
  }
  const list=clusters.map(group=>group.row).filter(isGemCandidate).map(row=>({...row,pick:bestGemPick(row)})).sort((a,b)=>dossierScore(b)-dossierScore(a)||confidenceValue(b.p.confidence)-confidenceValue(a.p.confidence)||(b.pick?.probability||0)-(a.pick?.probability||0));
  $('state').textContent=list.length+' match(s) avec pronostic publié · '+rows.size+' prédiction(s) examinée(s) · classement par richesse des statistiques, diagnostics, échantillons et marchés calculés.';
  if(!list.length){$('content').innerHTML='<div class="empty"><b>Aucun pronostic publié pour les rencontres à venir</b><p class="muted">Les fiches apparaîtront dès qu’une prédiction calculée sera publiée. Les rencontres sans pronostic ne sont pas ajoutées artificiellement.</p></div>';return;}
  const groups=new Map();for(const row of list){const k=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Algiers',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(row.m.date));if(!groups.has(k))groups.set(k,[]);groups.get(k).push(row);}
  $('content').innerHTML=[...groups.entries()].map(([day,items])=>'<section class="day"><h2>'+esc(date(day+'T12:00:00Z').split(' à ')[0])+' · '+items.length+' pépite(s) classées</h2><div class="grid">'+items.map(({m,p,kind,pick})=>{
   const signal=pick?pick.label+' · '+pct(pick.probability):'Pronostic publié';
   const sample=sampleLabel(p),evidence=p.evidence||{},confidence=String(p.confidence||'Non communiquée'),sourceCount=Number(evidence.source_count??m.independent_source_count??0);
   const proofLine='Confiance : '+confidence+' · '+sample+' · '+sourceCount+' source(s) vérifiée(s)';
   const homeLogo=analysisTeamLogo(m,'home');
   const awayLogo=analysisTeamLogo(m,'away');
   const logoHtml=(url,name)=>url?'<img class="team-crest" src="'+esc(url)+'" alt="Logo de '+esc(name||'équipe')+'" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement(&quot;span&quot;),{className:&quot;team-crest crest-fallback&quot;,textContent:this.alt.replace(/^Logo de /,&quot;&quot;).split(/\\s+/).slice(0,2).map(x=>x[0]).join(&quot;&quot;).toUpperCase()}))">':'<span class="team-crest crest-fallback" aria-hidden="true">'+esc(initials(name))+'</span>';
   return '<button class="match-card compact-match tile" type="button" data-id="'+esc(m.id)+'"><span class="match-open"><span class="matchtop"><span class="competition"><span class="competition-name">'+esc(m.competition||m.sport||kind)+'</span></span><span class="status">'+esc(kind.toUpperCase())+'</span></span><span class="teams"><span class="team"><span class="teamhead">'+logoHtml(homeLogo,m.home)+'<span class="teamname">'+esc(m.home)+'</span></span><span class="teamcountry">'+esc(analysisCountry(m,'home'))+'</span></span><b class="vs">VS</b><span class="team"><span class="teamhead">'+logoHtml(awayLogo,m.away)+'<span class="teamname">'+esc(m.away)+'</span></span><span class="teamcountry">'+esc(analysisCountry(m,'away'))+'</span></span></span><span class="card-meta"><b class="kickoff">📅 '+esc(new Intl.DateTimeFormat('fr-FR',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Algiers'}).format(new Date(m.date)))+'</b><span>· '+esc(sample)+'</span></span></span><span class="compact-footer"><span class="compact-date">★ TOP '+(list.findIndex(item=>String(item.m.id)===String(m.id))+1)+' · '+esc(signal)+'</span><span class="action primary">Ouvrir l’analyse ↗</span></span></button>';
  }).join('')+'</div></section>').join('');
  $('content').addEventListener('click',event=>{const btn=event.target.closest('[data-id]');if(!btn)return;const row=rows.get(btn.dataset.id)||list.find(item=>String(item.m.id)===String(btn.dataset.id));const dialog=$('detail'),detailContent=$('detailContent');if(!row){detailContent.innerHTML='<section class="detail"><h3>Dossier introuvable</h3><p>Cette rencontre n’est plus disponible dans les données chargées. Actualise la page.</p></section>';dialog.setAttribute('open','');dialog.style.display='block';dialog.style.position='fixed';dialog.style.inset='2vh 4px';dialog.style.zIndex='99999';return;}detailContent.innerHTML='<p style="padding:24px;color:#17212b">Ouverture du dossier…</p>';try{if(!dialog.open){if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');}}catch(openError){dialog.setAttribute('open','');dialog.style.display='block';dialog.style.position='fixed';dialog.style.inset='2vh 4px';dialog.style.zIndex='99999';}try{reportSectionIndex=0;const {m,p}=row;setAnalysisDossierHeader(m);const modelPrediction=row.matchPrediction||m.prediction||null;
   const markets=p.markets||{},probabilities=p.probabilities||modelPrediction?.probabilities||{},e=p.evidence||{},h2h=p.contextual_evidence?.head_to_head||{matches:m.sportscore_context?.head_to_head?.matches||m.sportscore_context?.head_to_head?.data?.matches||[]};
   const safePct=v=>v===null||v===undefined?'Non disponible':pct(v),safeMetric=v=>v===null||v===undefined?'Non disponible':esc(v);
   const localAiBox='<section class="detail" id="local-ai-pick"><h3><span class="section-index">★</span>Conseils de l’IA locale</h3><p class="muted">Envoie la fiche complète de cette rencontre à l’IA pour obtenir jusqu’à 3 avis courts.</p><button type="button" class="action primary" id="run-local-ai">ANALYSER AVEC L’IA</button><div id="local-ai-result" aria-live="polite">En attente de ton analyse.</div></section>';
   const renderRows=(items,render)=>Array.isArray(items)?items.map(render).join(''):'';
   const predictionCase=(label,value,basis='Calcul issu des statistiques publiées par le modèle indépendant ; aucune cote bookmaker utilisée.')=>'<div class="prediction-case"><p><b>'+esc(label)+'</b> : <b>'+value+'</b></p><small class="prediction-calculation">'+esc(basis)+'</small></div>';
   const outcomeItems=Array.isArray(markets.result_1x2)?markets.result_1x2:(markets.result?[{selection:'1',probability_percent:markets.result.home_win_percent},{selection:'X',probability_percent:markets.result.draw_percent},{selection:'2',probability_percent:markets.result.away_win_percent}]:(probabilities.home_win!==undefined?[{selection:'1',probability_percent:probabilities.home_win},{selection:'X',probability_percent:probabilities.draw},{selection:'2',probability_percent:probabilities.away_win}]:[]));
   const outcomes=outcomeItems.map(x=>predictionCase(x.selection==='1'?m.home:x.selection==='2'?m.away:x.selection==='X'?'Match nul':x.selection,safePct(x.probability_percent??(x.probability!==undefined?Number(x.probability)*100:null)),'Probabilité 1N2 calculée par le modèle indépendant.')).join('')||predictionCase('Résultat 1N2','Pas assez de données fiables pour calculer');
   const doubleItems=Array.isArray(markets.double_chance)?markets.double_chance:(probabilities.home_or_draw!==undefined?[{selection:'1X',probability_percent:probabilities.home_or_draw},{selection:'X2',probability_percent:probabilities.draw_or_away},{selection:'12',probability_percent:Number(probabilities.home_win||0)+Number(probabilities.away_win||0)}]:[]);
   const doubleChance=doubleItems.map(x=>predictionCase('Double chance '+x.selection,safePct(x.probability_percent),'Probabilité dérivée des probabilités 1N2 du modèle indépendant.')).join('')||predictionCase('Double chance','Pas assez de données fiables pour calculer');
   const totalItems=Array.isArray(markets.total_goals_over)?markets.total_goals_over:(Array.isArray(markets.totals)?markets.totals:(probabilities.over_1_5!==undefined?[{line:'1.5',over_percent:probabilities.over_1_5,under_percent:probabilities.under_1_5},{line:'2.5',over_percent:probabilities.over_2_5,under_percent:probabilities.under_2_5},{line:'3.5',over_percent:probabilities.over_3_5,under_percent:probabilities.under_3_5}]:[]));
   const totals=totalItems.map(x=>predictionCase('Plus de '+x.line+' buts',safePct(x.over_percent),'Probabilité du seuil calculée par le simulateur de buts.')+predictionCase('Moins de '+x.line+' buts',safePct(x.under_percent),'Probabilité complémentaire du seuil calculée par le simulateur de buts.')).join('')||predictionCase('Totaux de buts','Pas assez de données fiables pour calculer');
   const bttsData=markets.both_teams_to_score||null;
   const btts=bttsData?predictionCase('Les deux équipes marquent : Oui',safePct(bttsData.yes_percent))+predictionCase('Les deux équipes marquent : Non',safePct(bttsData.no_percent)):(probabilities.both_teams_score!==undefined?predictionCase('Les deux équipes marquent : Oui',safePct(probabilities.both_teams_score))+predictionCase('Les deux équipes marquent : Non',safePct(100-Number(probabilities.both_teams_score))):predictionCase('BTTS','Pas assez de données fiables pour calculer'));
   const scoreItems=Array.isArray(markets.most_likely_scores)?markets.most_likely_scores:(Array.isArray(p.top_scores)?p.top_scores:[]);
   const scores=scoreItems.map(x=>predictionCase('Score exact '+x.score,safePct(x.probability_percent??x.probability),'Probabilité du score issue de la distribution de scores du modèle.')).join('')||predictionCase('Scores exacts','Pas assez de données fiables pour calculer');
   const teamTotalHtml=['home','away'].map(side=>{const rows=markets.team_total_goals?.[side]||markets.team_totals?.[side]||[];const teamName=side==='home'?m.home:m.away;return rows.map(x=>predictionCase(teamName+' · Plus de '+x.line+' buts',safePct(x.over_percent),'Seuil de buts de cette équipe calculé par le modèle.')+predictionCase(teamName+' · Moins de '+x.line+' buts',safePct(x.under_percent),'Seuil de buts de cette équipe calculé par le modèle.')).join('');}).join('')||predictionCase('Buts par équipe','Pas assez de données fiables pour calculer');
   const cleanSheetHtml=markets.clean_sheet?predictionCase(m.home+' sans encaisser',safePct(markets.clean_sheet.home_percent))+predictionCase(m.away+' sans encaisser',safePct(markets.clean_sheet.away_percent)):predictionCase('Clean sheet','Pas assez de données fiables pour calculer');
   const winToNilHtml=markets.win_to_nil?predictionCase(m.home+' gagne sans encaisser',safePct(markets.win_to_nil.home_percent))+predictionCase(m.away+' gagne sans encaisser',safePct(markets.win_to_nil.away_percent)):predictionCase('Victoire sans encaisser','Pas assez de données fiables pour calculer');
   const bandsHtml=(markets.total_goals_bands||[]).map(x=>predictionCase(x.range+' buts au total',safePct(x.probability_percent),'Probabilité de cette tranche calculée par le modèle de buts.')).join('')||predictionCase('Bandes de buts','Pas assez de données fiables pour calculer');
   const marginLabels={home_by_1:m.home+' par 1 but','home_by_2+':m.home+' par 2+',draw:'Match nul',away_by_1:m.away+' par 1 but','away_by_2+':m.away+' par 2+'};
   const winningMarginHtml=(markets.winning_margin||[]).map(x=>predictionCase(marginLabels[x.margin]||x.margin,safePct(x.probability_percent),'Probabilité de marge issue du modèle de scores.')).join('')||predictionCase('Marge de victoire','Pas assez de données fiables pour calculer');
   const drawNoBetHtml=markets.draw_no_bet?predictionCase('Draw no bet · '+m.home,safePct(markets.draw_no_bet.home_percent))+predictionCase('Draw no bet · '+m.away,safePct(markets.draw_no_bet.away_percent)):predictionCase('Draw no bet','Pas assez de données fiables pour calculer');
   const resultBttsHtml=(markets.result_and_btts||[]).map(x=>predictionCase(x.selection,safePct(x.probability_percent),'Probabilité combinée issue du modèle de résultats et de buts.')).join('')||predictionCase('Résultat + BTTS','Pas assez de données fiables pour calculer');
   const spreadsHtml=(markets.spreads||[]).map(x=>predictionCase(m.home+' handicap '+x.home_handicap,safePct(x.home_cover_percent))+predictionCase(m.away+' couvre le handicap',safePct(x.away_cover_percent))).join('')||predictionCase('Handicaps et spreads','Pas assez de données fiables pour calculer');
   const eventPredictionHtml=Array.isArray(markets.event_statistics)&&markets.event_statistics.length?markets.event_statistics.map(x=>{const cases=[];if(x.home?.expected!==null&&x.home?.expected!==undefined)cases.push(predictionCase(x.label+' · '+m.home+' attendu / match',safeMetric(x.home.expected),'Moyenne historique calculée sur '+(x.home.sample_size??'—')+' matchs disponibles.'));if(x.away?.expected!==null&&x.away?.expected!==undefined)cases.push(predictionCase(x.label+' · '+m.away+' attendu / match',safeMetric(x.away.expected),'Moyenne historique calculée sur '+(x.away.sample_size??'—')+' matchs disponibles.'));for(const [teamName,side] of [[m.home,x.home],[m.away,x.away]])for(const line of side?.lines||[]){cases.push(predictionCase(x.label+' · '+teamName+' plus de '+line.line,safePct(line.over_percent),'Probabilité calculée à partir des statistiques historiques disponibles.'));cases.push(predictionCase(x.label+' · '+teamName+' moins de '+line.line,safePct(line.under_percent),'Probabilité calculée à partir des statistiques historiques disponibles.'));}return cases.join('')||predictionCase(x.label,'Pas assez de données fiables pour calculer');}).join(''):predictionCase('Statistiques événementielles','Pas assez de données vérifiées pour calculer tirs, corners, cartons ou autres marchés.');
   const h2hRows=renderRows(h2h.matches,x=>'<p>'+esc(date(x.date))+' · '+esc(x.home)+' '+esc(x.home_score)+' — '+esc(x.away_score)+' '+esc(x.away)+'</p>');
   const stats={...(m.statistics||{}),...(m.verified_statistics||{})};if(row.kind==='basketball'&&!Object.keys(stats).length)Object.assign(stats,{scope:'historiques vérifiés disponibles',source:'ESPN + SportScore',verified_at:p.generated_at,home:p.home,away:p.away});const safeRate=v=>v===null||v===undefined?'Non disponible':pct(v);
   const teamStatsHtml=(name,s)=>{if(!s||Number(s.sample_size||0)<1)return '<p><b>'+esc(name)+'</b> : échantillon insuffisant ou indisponible.</p>';const verifiedMetrics=Object.entries(s.metrics||{}).map(([key,item])=>'<span>'+esc(key)+' : '+safeMetric(item.average)+' (n='+esc(item.sample_size??0)+')</span>').join(' · ');const venue=s.venue_split||{},record=s.draws===undefined?'V/D '+esc(s.wins??'—')+'/'+esc(s.losses??'—'):'V/N/D '+esc(s.wins??'—')+'/'+esc(s.draws??'—')+'/'+esc(s.losses??'—'),forAvg=s.average_goals_for??s.average_points_for,againstAvg=s.average_goals_against??s.average_points_against,totalAvg=s.average_total_goals??s.average_total_points;const recent=(s.recent_results||[]).slice(0,5).map(x=>'<p class="muted">'+esc(date(x.date))+' · '+esc(x.opponent||'Adversaire')+' · '+esc(x.points_for??x.goals_for??'—')+'–'+esc(x.points_against??x.goals_against??'—')+' · '+esc(x.result||'—')+'</p>').join('');const thresholds=(s.total_thresholds||[]).map(x=>'<span>'+esc(x.line)+' points : '+safeRate(x.over_rate)+'</span>').join(' · ');return '<p><b>'+esc(name)+'</b> · '+esc(s.sample_size)+' matchs · forme '+esc(s.last5?.form||s.form||'non communiquée')+' · '+record+' · victoire '+safeRate(s.win_rate)+' · marqués/match '+safeMetric(forAvg)+' · encaissés/match '+safeMetric(againstAvg)+(totalAvg!==undefined?' · total moyen '+safeMetric(totalAvg):'' )+(s.average_points_for!==undefined?'':' · clean sheets '+safeRate(s.clean_sheet_rate)+' · deux équipes marquent '+safeRate(s.both_teams_scored_rate)+' · plus de 2,5 buts '+safeRate(s.over_2_5_rate))+'</p><p class="muted">Domicile : '+esc(venue.home?.sample_size??'—')+' match(s), victoire '+safeRate(venue.home?.win_rate)+' · Extérieur : '+esc(venue.away?.sample_size??'—')+' match(s), victoire '+safeRate(venue.away?.win_rate)+'</p>'+(thresholds?'<p class="muted">Seuils de points : '+thresholds+'</p>':'')+(verifiedMetrics?'<p class="muted">Statistiques fournisseurs vérifiées : '+verifiedMetrics+'</p>':'')+recent;};
   const teamStats=stats.home||stats.away?'<p class="muted">Périmètre : '+esc(stats.scope||'historique disponible')+' · source : '+esc(stats.source||'non communiquée')+' · vérifié : '+esc(stats.verified_at?date(stats.verified_at):'non communiqué')+'</p>'+teamStatsHtml(m.home,stats.home)+teamStatsHtml(m.away,stats.away):'<p class="muted">Aucun historique statistique exploitable publié pour cette rencontre. Les valeurs manquantes ne sont pas estimées.</p>';
   const eventDataNames={shots:'Tirs',shots_on_target:'Tirs cadrés',corners:'Corners',yellow_cards:'Cartons jaunes',red_cards:'Cartons rouges',fouls:'Fautes',throw_ins:'Touches',offsides:'Hors-jeu',goalkeeper_saves:'Arrêts des gardiens',player_props:'Statistiques individuelles'};
   const playerStatNames={totalShots:'Tirs',shotsOnTarget:'Tirs cadrés',totalGoals:'Buts',assists:'Passes décisives',accuratePasses:'Passes réussies',totalPasses:'Passes',saves:'Arrêts',defensiveInterventions:'Interventions défensives',effectiveTackles:'Tacles réussis',goalsConceded:'Buts encaissés',shotsOnGoalAgainst:'Tirs cadrés subis',expectedGoals:'Buts attendus (xG)',expectedGoalsConceded:'xG concédés',bigChanceCreated:'Grosses occasions créées',duelsWon:'Duels gagnés'};
   const pendingEventData=row.kind==='basketball'?[]:(sd.coverage?.markets_waiting_for_event_data||[]).map(k=>eventDataNames[k]||k);
   const eventRows=row.kind==='basketball'?[...(p.home?.recent_results||[]).map(item=>({...item,team:m.home})),...(p.away?.recent_results||[]).map(item=>({...item,team:m.away}))]:(m.recent_results||[]).flatMap(section=>(section.results||[]).map(item=>({...item,team:section.team})));
   const eventSamples=eventRows.filter(item=>item.event_statistics&&Array.isArray(item.event_statistics.statistics)).slice(0,20);
   const eventDetails=eventSamples.map(item=>{const es=item.event_statistics;const stats=(es.statistics||[]).map(stat=>'<span><b>'+esc(stat.label||stat.name)+'</b> : '+esc(stat.display_value??stat.value??'—')+'</span>').join(' · ');const players=(es.player_statistics||[]).map(player=>'<p><b>'+esc(player.name)+'</b> · '+esc(player.category||'Statistiques')+' · '+(player.statistics||[]).map(stat=>esc(playerStatNames[stat.name]||stat.name)+' : '+esc(stat.display_value??stat.value??'—')).join(' · ')+'</p>').join('');return '<details class="detail"><summary><b>'+esc(es.team||item.team||'Équipe')+' · '+esc(date(item.date))+'</b><small> · '+esc(item.opponent||'Adversaire non communiqué')+' · '+(es.statistics||[]).length+' statistiques équipe · '+(es.player_statistics||[]).length+' lignes joueur</small></summary><p class="muted">Rencontre historique · ESPN · '+esc(item.opponent||'Adversaire non communiqué')+'</p><p>'+stats+'</p>'+(players?'<h4>Statistiques individuelles</h4>'+players:'<p class="muted">Aucune statistique individuelle publiée pour cette rencontre.</p>')+(es.source_url?'<p class="source"><a href="'+esc(es.source_url)+'" target="_blank" rel="noopener noreferrer">Consulter la feuille statistique ESPN</a></p>':'')+'</details>';}).join('');
   const normalizeTeam=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
   const metricDefs=row.kind==='basketball'?[
    ['Points marqués / match',null,'points_for'],['Points encaissés / match',null,'points_against'],
    ['Adresse générale (%)',['fieldGoalPct'],'percent'],['Adresse à 3 points (%)',['threePointFieldGoalPct'],'percent'],['Lancers francs (%)',['freeThrowPct'],'percent'],
    ['Rebonds totaux',['totalRebounds']],['Rebonds offensifs',['offensiveRebounds']],['Rebonds défensifs',['defensiveRebounds']],
    ['Passes décisives',['assists']],['Balles volées',['steals']],['Contres',['blocks']],['Pertes de balle',['turnovers','totalTurnovers']],['Fautes',['fouls']],
    ['Points dans la raquette',['pointsInPaint']],['Points en contre-attaque',['fastBreakPoints']],['1er quart-temps',['quarter1Points']],['2e quart-temps',['quarter2Points']],['3e quart-temps',['quarter3Points']],['4e quart-temps',['quarter4Points']]
   ]:[
    ['Buts marqués / match',null,'goals_for'],['Buts encaissés / match',null,'goals_against'],
    ['Tirs totaux',['totalShots']],['Tirs cadrés',['shotsOnTarget']],['Corners',['wonCorners']],['Fautes',['foulsCommitted']],['Cartons jaunes',['yellowCards']],['Cartons rouges',['redCards']],
    ['Possession (%)',['possessionPct'],'percent'],['Passes réussies',['accuratePasses']],['Passes tentées',['totalPasses']],['Précision des passes (%)',['passPct'],'ratio'],['Centres',['totalCrosses']],['Tacles',['totalTackles']],
    ['Interceptions',['interceptions']],['Dégagements',['totalClearance']],['Arrêts',['saves']],['Hors-jeu',['offsides']],['Buts en 1re mi-temps',['firstHalfGoals']],['Buts en 2e mi-temps',['secondHalfGoals']]
   ];
   const averageEventMetric=(teamName,definition)=>{
    const [label,aliases,resultKey,format]=definition;
    const teamRows=eventRows.filter(item=>normalizeTeam(item.team||item.event_statistics?.team)===normalizeTeam(teamName));
    const values=[];
    for(const item of teamRows){
     if(resultKey){const raw=item[resultKey];if(raw!==null&&raw!==undefined&&raw!==''&&Number.isFinite(Number(raw)))values.push(Number(raw));continue;}
     const found=(item.event_statistics?.statistics||[]).find(stat=>(aliases||[]).some(alias=>normalizeTeam(stat.name)===normalizeTeam(alias)||normalizeTeam(stat.label)===normalizeTeam(alias)));
     if(!found)continue;
     const raw=found.value??found.display_value??found.displayValue;
     if(raw!==null&&raw!==undefined&&raw!==''&&Number.isFinite(Number(String(raw).replace('%',''))))values.push(Number(String(raw).replace('%','')));
    }
    if(!values.length)return null;
    let average=values.reduce((sum,value)=>sum+value,0)/values.length;
    if(format==='ratio'&&average>0&&average<=1)average*=100;
    return {label,value:Number(average.toFixed(1)),sample:values.length};
   };
   const eventSummaryHtml=eventRows.some(item=>item.event_statistics)?'<section class="detail"><h3>Moyennes des statistiques récentes</h3><p class="muted">Calculées uniquement à partir des feuilles ESPN disponibles. Chaque moyenne indique son propre échantillon.</p>'+[m.home,m.away].map(teamName=>{
    const values=metricDefs.map(def=>averageEventMetric(teamName,def)).filter(Boolean);
    return '<p><b>'+esc(teamName)+'</b></p>'+(values.length?'<p>'+values.map(x=>esc(x.label)+' : <b>'+esc(x.value)+(x.label.includes('(%)')?'%':'')+'</b> <small>('+x.sample+' matchs)</small>').join(' · ')+'</p>':'<p class="muted">Pas encore de moyenne détaillée vérifiée.</p>');
   }).join('')+'</section>':'';
   const eventDataHtml=eventSummaryHtml+(eventDetails?eventDetails+'<p class="muted">Ces chiffres proviennent des dernières rencontres terminées des équipes. Ils décrivent leur historique et ne sont pas des statistiques annoncées pour le match à venir. Les blessures, rotations et compositions restent séparées tant qu’elles ne sont pas confirmées.</p>':(row.kind==='basketball'?'<p>Pas encore de statistiques détaillées attachées aux derniers matchs de ces équipes. Les blessures, rotations, rythme de jeu et temps de repos ne sont pas estimés.</p>':(pendingEventData.length?'<p>Le flux vérifié ne permet pas encore d’intégrer : '+pendingEventData.map(esc).join(' · ')+'. Aucun chiffre n’est inventé.</p>':'<p>Les données événementielles disponibles sont présentées uniquement lorsqu’elles sont confirmées par une source.</p>')));
   const inputText=Array.isArray(p.independence?.inputs)?p.independence.inputs.join(' · '):'Non communiqué';
   const limits=Array.isArray(p.limitations)?'<ul>'+p.limitations.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':'<p class="muted">Les statistiques absentes ne sont pas estimées.</p>';
   const recentSourceRows=[...(p.home?.recent_results||[]),...(p.away?.recent_results||[])];const recentSourceUrls=[...new Set(recentSourceRows.map(x=>x.source_url).filter(u=>typeof u==='string'&&/^https?:\/\//i.test(u)))];const recentDates=recentSourceRows.map(x=>Date.parse(x.date||'')).filter(Number.isFinite);const latestEvidenceDate=e.latest_result_date||(recentDates.length?new Date(Math.max(...recentDates)).toISOString():null);const sourceCount=e.source_count??recentSourceUrls.length;const sourceDomainCount=e.source_domain_count??new Set(recentSourceUrls.map(u=>new URL(u).hostname)).size;const model=p.model||modelPrediction?.model||'non communiqué';
   $('detailContent').innerHTML='<header class="report-hero"><div class="report-topline"><div class="report-brand"><span class="report-mark" aria-label="Logo Expert Coupon"><svg viewBox="0 0 48 48" role="img" aria-hidden="true"><path d="M8 13l8 7 8-12 8 12 8-7-4 22H12L8 13Z" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round"/><path d="M13 40h22" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/></svg></span><span><b>EXPERT COUPON</b><small>DOSSIER D’ANALYSE</small></span></div><span class="report-status">ANALYSE DISPONIBLE</span></div><div class="report-context"><span>'+esc(String(m.sport||row.kind||'SPORT').toUpperCase())+'</span><span>'+esc(m.competition||'Compétition non précisée')+'</span></div><div class="report-versus"><div class="report-team"><span class="report-badge">'+esc(initials(m.home))+'</span><strong>'+esc(m.home)+'</strong><small>DOMICILE</small></div><div class="report-middle"><span>VS</span><b>'+esc(new Intl.DateTimeFormat('fr-FR',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Africa/Algiers'}).format(new Date(m.date)))+'</b></div><div class="report-team"><span class="report-badge">'+esc(initials(m.away))+'</span><strong>'+esc(m.away)+'</strong><small>EXTÉRIEUR</small></div></div></header>'+
    groqPanelMarkup(m)+localAiBox+marketSection(row.kind==='basketball'?'Vainqueur basket':'Résultat 1X2',outcomes)+marketSection('Double chance',doubleChance)+marketSection(row.kind==='basketball'?'Totaux de points':'Total de buts',totals)+marketSection(row.kind==='basketball'?'Points par équipe':'Buts par équipe',teamTotalHtml)+marketSection('Handicaps et spreads',spreadsHtml)+marketSection('Pronostics des statistiques événementielles',eventPredictionHtml)+marketSection('Les deux équipes marquent',btts)+marketSection('Scores exacts les plus probables',scores)+marketSection('Bandes de buts',bandsHtml)+marketSection('Marge de victoire',winningMarginHtml)+marketSection('Draw no bet',drawNoBetHtml)+marketSection('Résultat combiné avec BTTS',resultBttsHtml)+marketSection('Clean sheet et victoire sans encaisser',cleanSheetHtml+winToNilHtml)+
    (p.expected_goals?marketSection('Buts attendus','<p>'+esc(m.home)+' : <b>'+esc(p.expected_goals.home)+'</b> · '+esc(m.away)+' : <b>'+esc(p.expected_goals.away)+'</b></p>'):'')+
    (p.projection?marketSection(row.kind==='basketball'?'Projection de points':'Projection',row.kind==='basketball'?'<p>'+esc(m.home)+' : <b>'+esc(p.projection.home_points)+'</b> points · '+esc(m.away)+' : <b>'+esc(p.projection.away_points)+'</b> points</p><p>Total estimé : <b>'+esc(p.projection.total_points)+'</b> points · écart domicile : '+esc(p.projection.home_margin)+' · '+esc(p.projection.lean)+'</p>':'<p>'+esc(JSON.stringify(p.projection))+'</p>'):'')+
    marketSection('Forme récente et statistiques des équipes',teamStats)+marketSection('Données événementielles',eventDataHtml)+marketSection('Échantillon et preuves','<p>Rencontres récentes utilisées : '+esc(e.home_recent_matches??p.sample?.home??'—')+' pour '+esc(m.home)+' · '+esc(e.away_recent_matches??p.sample?.away??'—')+' pour '+esc(m.away)+'.</p><p>URLs de preuve : '+esc(sourceCount)+' · domaines distincts : '+esc(sourceDomainCount)+'</p><p>Dernier résultat utilisé : '+esc(latestEvidenceDate?date(latestEvidenceDate):'Non communiqué')+'</p><p>Confiance : <b>'+esc(p.confidence||modelPrediction?.confidence||'non communiquée')+'</b></p><p>Modèle : '+esc(model)+'</p>')+
    marketSection('Confrontations historiques · contexte séparé','<p>Échantillon : '+esc(h2h.sample_size??0)+' · Influence sur les probabilités : '+(h2h.influence_on_probabilities===false?'Aucune':'Non précisée')+'</p>'+h2hRows)+
    marketSection('Indépendance et limites','<p>Données bookmaker utilisées : '+(p.independence?.bookmaker_data_used===false?'Non':'Non précisé')+'.</p><p>Entrées du modèle : '+esc(inputText)+'</p>'+limits+'<p class="muted">'+esc(p.note||p.message||modelPrediction?.note||modelPrediction?.message||'Les projections dépendent de la qualité et de la taille de l’échantillon.')+'</p>')+
    marketSection('Sources consultables',sourceLinks(m,p));
   $('detailContent').querySelectorAll('[data-section-ai]').forEach(button=>button.addEventListener('click',()=>{
    const section=button.closest('section.detail');if(!section)return;
    const output=section.querySelector('.section-ai-result');
    const clone=section.cloneNode(true);clone.querySelectorAll('.section-ai-button,.section-ai-result').forEach(node=>node.remove());
    const rubric=clone.innerText.trim().slice(0,300);
    const sport=String(row.kind||m.sport||'sport');
    const match=(m.home||'')+' - '+(m.away||'');
    const prompt='Tu es le calculateur indépendant d’Expert Coupon. Calcule uniquement le pronostic de la rubrique "'+section.querySelector('h3')?.innerText+'", pour '+match+' ('+sport+'). Utilise exclusivement les statistiques et nombres présents ci-dessous. Fais toi-même le calcul à partir des moyennes, fréquences et échantillons fournis; ne te limite pas à répéter les données. N’utilise aucune cote bookmaker. N’invente aucune statistique, probabilité ou confiance. Si les données ne suffisent pas, écris exactement : "Pas assez de données fiables pour calculer ce pronostic." Réponds uniquement pour cette rubrique, en format court : "Pronostic : ...\nConfiance : ...\nBase du calcul : ..." Ne parle d’aucune autre rubrique.\nDONNÉES DE LA RUBRIQUE : '+rubric;
    button.disabled=true;button.textContent='Calcul en cours…';output.hidden=false;output.textContent='Calcul du pronostic de cette rubrique…';
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),240000);
    fetch((()=>{try{const u=localStorage.getItem('ec_local_relay_url')||'http://127.0.0.1:5000';return u.endsWith('/')?u.slice(0,-1):u}catch{return'http://127.0.0.1:5000'}})()+'/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({match:prompt}),signal:controller.signal})
     .then(response=>{if(!response.ok)throw Error('Relais local indisponible');return response.json();})
     .then(data=>{output.textContent=String(data.analysis||data.response||'Aucun calcul retourné.').slice(0,700);})
     .catch(error=>{output.textContent=error?.name==='AbortError'?'Délai dépassé : aucune réponse du relais local.':'IA locale hors connexion. Vérifie que le relais Termux est actif.';})
     .finally(()=>{clearTimeout(timeout);button.disabled=false;button.textContent='Recalculer avec l’IA';});
   }));
    const aiButton=$('run-local-ai'),aiTarget=$('local-ai-result');
    if(aiButton)aiButton.addEventListener('click',()=>{
     aiButton.disabled=true;aiButton.textContent='ANALYSE EN COURS…';
     if(aiTarget)aiTarget.textContent='Lecture de la fiche complète et comparaison des marchés…';
     const pick=(o,ks)=>Object.fromEntries(ks.filter(k=>o&&o[k]!=null).map(k=>[k,o[k]]));
     const team=s=>s&&typeof s==='object'?{...pick(s,['sample_size','wins','draws','losses','win_rate','form','average_goals_for','average_goals_against','average_total_goals','average_points_for','average_points_against','average_total_points','average_margin','average_point_difference','clean_sheet_rate','both_teams_scored_rate','over_1_5_rate','over_2_5_rate','over_3_5_rate']),last5:s.last5?pick(s.last5,['sample_size','form','wins','draws','losses','win_rate','average_points_for','average_points_against']):null,venue_split:s.venue_split?{home:pick(s.venue_split.home||{},['sample_size','wins','draws','losses','win_rate','average_goals_for','average_goals_against','average_points_for','average_points_against']),away:pick(s.venue_split.away||{},['sample_size','wins','draws','losses','win_rate','average_goals_for','average_goals_against','average_points_for','average_points_against'])}:null,total_thresholds:Array.isArray(s.total_thresholds)?s.total_thresholds.slice(0,8):[],recent_results:Array.isArray(s.recent_results)?s.recent_results.slice(0,8).map(x=>pick(x,['date','opponent','venue','goals_for','goals_against','points_for','points_against','result','total_points'])):[]}:null;
     const mk=p.markets||p.probabilities||modelPrediction?.markets||modelPrediction?.probabilities||{};
     const shortMarkets=mk;
     const home=team(p.home&&typeof p.home==='object'?p.home:stats?.home),away=team(p.away&&typeof p.away==='object'?p.away:stats?.away);
     const compactEventRows=eventRows.slice(0,16).map(item=>({team:item.team||item.event_statistics?.team||null,date:item.date||item.event_statistics?.date||null,opponent:item.opponent||null,result:item.result||null,goals_for:item.goals_for??null,goals_against:item.goals_against??null,points_for:item.points_for??null,points_against:item.points_against??null,statistics:(item.event_statistics?.statistics||[]).slice(0,35).map(stat=>pick(stat,['name','label','value','display_value'])),players:(item.event_statistics?.player_statistics||[]).slice(0,8).map(player=>({name:player.name,team:player.team,category:player.category,statistics:(player.statistics||[]).slice(0,12).map(stat=>pick(stat,['name','value','display_value']))}))}));
     const fullMatchSheet={sport:row.kind||m.sport,competition:m.competition||m.league,match:(m.home||m.home_team||m.homeTeam||'')+' - '+(m.away||m.away_team||m.awayTeam||''),date:m.kickoff||m.date||m.kickoff_utc,venue:m.venue||null,home,away,statistics:{scope:stats.scope||null,source:stats.source||null,verified_at:stats.verified_at||null,home:team(stats.home),away:team(stats.away)},expected_goals:p.expected_goals,projection:pick(p.projection||{},['home_points','away_points','total_points','home_margin','lean']),markets:shortMarkets,sample:pick(p.sample||{},['home','away','home_at_home','away_away']),recent_results:compactEventRows,head_to_head:h2h.matches||[],evidence:pick(p.evidence||{},['home_recent_matches','away_recent_matches','minimum_sample','latest_result_date','source_count','source_domain_count','source_urls']),independence:p.independence||{},limitations:p.limitations||[],confidence:p.confidence||null,model:p.model||null};
     // Limiter la charge envoyée au modèle local sans tronquer le JSON ni les statistiques essentielles.
     const trimArray=(value,max)=>Array.isArray(value)?value.slice(0,max):value;
     fullMatchSheet.recent_results=trimArray(fullMatchSheet.recent_results,6);
     fullMatchSheet.head_to_head=trimArray(fullMatchSheet.head_to_head,4);
     const compactMarketObject=value=>{
      if(Array.isArray(value))return value.slice(0,5).map(item=>item&&typeof item==='object'?pick(item,['selection','label','probability_percent','over_percent','under_percent','threshold','line','home_cover_percent','away_cover_percent','confidence']):item);
      if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).slice(0,10).map(([key,item])=>[key,Array.isArray(item)?item.slice(0,5).map(row=>row&&typeof row==='object'?pick(row,['selection','label','probability_percent','over_percent','under_percent','threshold','line','home_cover_percent','away_cover_percent','confidence']):row):item]));
      return value;
     };
     const isFootball=/football|soccer|\bfoot\b/i.test(String(row.kind||m.sport||''));
     let sheetJson,aiPrompt;
     if(isFootball){
      const sourceMarkets=fullMatchSheet.markets&&typeof fullMatchSheet.markets==='object'?fullMatchSheet.markets:{};
      const wantedMarket=/1x2|match.?result|three.?way|match.?winner|full.?time.?result|btts|both.?teams.?to.?score|both.?teams.?scored|goal.?total|total.?goals|over.?under.?goals|goals?.?(over|under)/i;
      const selectedMarkets=Object.fromEntries(Object.entries(sourceMarkets).filter(([key,value])=>{
       const label=Array.isArray(value)?value.map(item=>item&&typeof item==='object'?(item.label||item.name||item.market||''):'').join(' '):value&&typeof value==='object'?[value.label,value.name,value.market].filter(Boolean).join(' '):'';
       return wantedMarket.test(String(key)+' '+label);
      }).map(([key,value])=>[key,compactMarketObject({[key]:value})[key]]));
      const totalGoals=p.expected_goals??p.projection?.total_goals??p.projection?.expected_total_goals??null;
      const footballSheet={home_team:m.home||m.home_team||m.homeTeam||null,away_team:m.away||m.away_team||m.awayTeam||null,markets:selectedMarkets,total_goals:totalGoals};
      sheetJson=JSON.stringify(footballSheet);
      aiPrompt='Analyse uniquement les éléments fournis. Les équipes et marchés autorisés sont : 1N2, BTTS, nombre total de buts et plus/moins de buts. Ne complète jamais une donnée absente et ne fabrique aucune probabilité. Si un marché manque, indique qu’il est indisponible. Pas de pari forcé. Réponse très courte. FICHE : '+sheetJson;
     }else if(/basketball|basket|\bnba\b/i.test(String(row.kind||m.sport||''))){
      const sourceMarkets=fullMatchSheet.markets&&typeof fullMatchSheet.markets==='object'?fullMatchSheet.markets:{};
      const basketMarket=/winner|moneyline|match.?winner|total.?points|points.?total|home.?points|away.?points|spread|handicap|over.?under/i;
      const selectedMarkets=Object.fromEntries(Object.entries(sourceMarkets).filter(([key,value])=>{
       const label=value&&typeof value==='object'?[value.label,value.name,value.market].filter(Boolean).join(' '):'';
       return basketMarket.test(String(key)+' '+label);
      }).map(([key,value])=>[key,compactMarketObject({[key]:value}[key])]));
      const projection=p.projection&&typeof p.projection==='object'?p.projection:{};
      const homePoints=projection.home_points??null,awayPoints=projection.away_points??null,totalPoints=projection.total_points??null;
      const lean=projection.lean??null;
      const basketSheet={sport:'basketball',home_team:m.home||m.home_team||m.homeTeam||null,away_team:m.away||m.away_team||m.awayTeam||null,projection:{winner_lean:lean,total_points:totalPoints,home_points:homePoints,away_points:awayPoints}};
      sheetJson=JSON.stringify(basketSheet);
      aiPrompt='Tu es uniquement un présentateur de projection basket. Les calculs sont déjà terminés par le simulateur : ne recalcule rien, ne déduis aucun score et ne remplace aucune valeur. Recopie exactement les valeurs reçues. Réponds en 4 lignes maximum : Vainqueur pressenti, Total projeté, Points domicile, Points extérieur. Si une valeur est null, écris « Non disponible ». Ajoute « Projection indicative » et n’annonce jamais un résultat certain. Données : '+sheetJson;
     }else{
      fullMatchSheet.markets=compactMarketObject(fullMatchSheet.markets);
      fullMatchSheet.evidence=pick(fullMatchSheet.evidence,['home_recent_matches','away_recent_matches','minimum_sample','latest_result_date','source_count','source_domain_count']);
      fullMatchSheet.independence=pick(fullMatchSheet.independence,['bookmaker_data_used','other_agent_predictions_used','inputs']);
      fullMatchSheet.limitations=trimArray(fullMatchSheet.limitations,4);
      const fitKeys=['recent_results','head_to_head','limitations'];
      sheetJson=JSON.stringify(fullMatchSheet);
      while(sheetJson.length>4000){
       const key=fitKeys.find(name=>Array.isArray(fullMatchSheet[name])&&fullMatchSheet[name].length>0);
       if(key){fullMatchSheet[key].pop();sheetJson=JSON.stringify(fullMatchSheet);continue;}
       const marketEntries=fullMatchSheet.markets&&typeof fullMatchSheet.markets==='object'?Object.entries(fullMatchSheet.markets):[];
       const marketArray=marketEntries.find(([,value])=>Array.isArray(value)&&value.length>1);
       if(marketArray){marketArray[1].pop();sheetJson=JSON.stringify(fullMatchSheet);continue;}
       if(fullMatchSheet.evidence?.source_urls){delete fullMatchSheet.evidence.source_urls;sheetJson=JSON.stringify(fullMatchSheet);continue;}
       break;
      }
      aiPrompt='Analyse ces seules données vérifiées. Jusqu’à 3 paris adaptés au sport. Ne rien inventer. Pas de pari forcé. Si preuves insuffisantes : PAS DE PRONOSTIC FIABLE. Réponds uniquement : Pari 1 — marché : sélection — Confiance : xx %. Maximum 3 lignes, sans explication. FICHE (JSON compact, '+sheetJson.length+' caractères, plafond 4000) : '+sheetJson;
     }
     const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),240000);
     fetch((()=>{try{const u=localStorage.getItem('ec_local_relay_url')||'http://127.0.0.1:5000';return u.endsWith('/')?u.slice(0,-1):u}catch{return'http://127.0.0.1:5000'}})()+'/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({match:aiPrompt}),signal:controller.signal})
      .then(response=>{if(!response.ok)throw Error('Relais local indisponible');return response.json();})
      .then(data=>{if(aiTarget)aiTarget.textContent=String(data.analysis||data.response||'Aucune réponse locale.').slice(0,900);})
      .catch(error=>{if(aiTarget)aiTarget.textContent=error?.name==='AbortError'?'Analyse interrompue : délai dépassé.':'IA locale hors connexion. Vérifie que le relais Termux est actif.';})
      .finally(()=>{clearTimeout(timeout);aiButton.disabled=false;aiButton.textContent='RECOMMENCER L’ANALYSE';});
    });

  }catch(detailError){detailContent.innerHTML='<section class="detail"><h3>Erreur dans le dossier</h3><p>'+esc(detailError&&detailError.message?detailError.message:String(detailError))+'</p></section>';}
  });
 }catch(e){$('state').textContent='Erreur de chargement : '+e.message;$('content').innerHTML='<div class="empty">Impossible de charger les analyses publiées.</div>';}
}
$('close').addEventListener('click',()=>$('detail').close());load();
})();
