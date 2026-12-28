
(() => {
'use strict';
const $=id=>document.getElementById(id);
const state={rows:[],selections:[],loading:false,validated:false,checkedIds:new Set(),confirmedLimit:null};
let couponTeamLogoRegistry={};
const normalizeCouponTeam=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').replace(/\b(?:f c|c f|s c|a f c|fc|cf|sc|afc|club)\b/g,' ').replace(/\s+/g,' ').trim();
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtDate=v=>{const d=new Date(v);return Number.isFinite(+d)?new Intl.DateTimeFormat('fr-FR',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Algiers'}).format(d):'Date indisponible'};
const matchDate=m=>m?.date||m?.kickoff_utc||m?.kickoff||m?.start_time||null;
const pct=v=>v===null||v===undefined||v===''?'—':Number.isFinite(Number(v))?Number(v).toFixed(1)+' %':'Non disponible';
const choiceMetric=c=>c.probability!==null&&c.probability!==undefined?pct(c.probability):'Écart projeté : '+Math.abs(Number(c.projectionMargin)||0).toFixed(1)+' pts';
const rate=v=>{const n=Number(v);return Number.isFinite(n)?(n>1?n/100:n):null};
function optionsFor(row){
 const p=row.prediction||{},m=row.match,markets=p.markets||{},out=[];
 const add=(market,selection,probability,detail='')=>{const n=Number(probability);if(Number.isFinite(n)&&n>0&&n<=100)out.push({market,selection,probability:n,detail});};
 for(const x of markets.result_1x2||[])add('Résultat 1X2',x.selection==='1'?m.home:x.selection==='2'?m.away:'Match nul',x.probability_percent??(Number(x.probability)*100),'Probabilité publiée dans l’analyse.');
 for(const x of markets.double_chance||[])add('Double chance',x.selection,x.probability_percent,'Probabilité publiée dans l’analyse.');
 for(const x of markets.total_goals_over||[]){add('Total buts', 'Plus de '+x.line,x.over_percent,'Estimation publiée dans l’analyse.');add('Total buts','Moins de '+x.line,x.under_percent,'Estimation publiée dans l’analyse.');}
 if(markets.both_teams_to_score){add('Les deux équipes marquent','Oui',markets.both_teams_to_score.yes_percent);add('Les deux équipes marquent','Non',markets.both_teams_to_score.no_percent);}
 // Basketball : lire les marchés probabilisés du modèle, sans convertir les projections en pourcentages.
 if(row.kind==='basketball'){
  const result=markets.result||{};
  add('Vainqueur basket',m.home,result.home_win_percent);
  add('Vainqueur basket',m.away,result.away_win_percent);
  for(const x of markets.totals||[]){add('Total points','Plus de '+x.line,x.over_percent);add('Total points','Moins de '+x.line,x.under_percent);}
  for(const x of markets.spreads||[]){add('Handicap basket',m.home+' ('+x.home_handicap+')',x.home_cover_percent);add('Handicap basket',m.away,x.away_cover_percent);}
  for(const side of ['home','away'])for(const x of markets.team_totals?.[side]||[]){add('Points par équipe',(side==='home'?m.home:m.away)+' · plus de '+x.line,x.over_percent);add('Points par équipe',(side==='home'?m.home:m.away)+' · moins de '+x.line,x.under_percent);}
  const projection=p.projection||{},lean=projection.lean,margin=Number(projection.home_margin),confidence=String(p.confidence||'').toLowerCase();
  if(!out.length&&(lean==='avantage_domicile'||lean==='avantage_exterieur')&&Number.isFinite(margin)&&/modérée|moderate|élevée|elevee|high/.test(confidence)){
   out.push({market:'Vainqueur · orientation du modèle',selection:lean==='avantage_domicile'?m.home:m.away,probability:null,projectionMargin:margin,detail:'Orientation publiée par le modèle basketball. Projection de points : '+Number(projection.home_points).toFixed(1)+' – '+Number(projection.away_points).toFixed(1)+'. Aucune probabilité de victoire publiée.'});
  }
 }
 return out.sort((a,b)=>(Number(b.probability)||0)-(Number(a.probability)||0));
}
function analysisRows(md,sd,bd){
 const matches=Array.isArray(md)?md:(md.matches||[]),byId=new Map(matches.map(m=>[String(m.id),m]));
 const basketball=Array.isArray(bd.predictions)?bd.predictions:[];
 for(const p of basketball){const m=byId.get(String(p.match_id));if(m&&m.sport==='basketball'&&p.status==='available'&&p.projection)m.basketball_analysis=p;}
 const rows=new Map(),predictions=Array.isArray(sd.predictions)?sd.predictions:[];
 for(const p of predictions){const m=byId.get(String(p.match_id));if(m)rows.set(String(m.id),{match:m,prediction:p,kind:'football'});}
 for(const m of matches){
  const b=m.basketball_analysis||{};
  if(b.status==='available'&&b.projection)rows.set(String(m.id),{match:m,prediction:b,kind:'basketball'});
  else if(m.prediction?.status==='available'){const old=rows.get(String(m.id));if(old)old.matchPrediction=m.prediction;else rows.set(String(m.id),{match:m,prediction:m.prediction,kind:'football'});}
  else if(m.analysis_status==='available'||m.analysis?.status==='available'||m.sport_analysis?.status==='available')rows.set(String(m.id),{match:m,prediction:m.analysis||m.sport_analysis||{},kind:m.sport||'sport'});
 }
 const now=Date.now();
 return [...rows.values()].filter(r=>String(r.match.status||'').toLowerCase()==='upcoming'&&Number.isFinite(Date.parse(matchDate(r.match)))&&Date.parse(matchDate(r.match))>now)
  .sort((a,b)=>Date.parse(matchDate(a.match))-Date.parse(matchDate(b.match))).map(r=>({...r,options:optionsFor(r)}));
}
function sources(r){
 const a=[...(r.prediction?.evidence?.source_urls||[]),...(r.match.source_urls||[]),...(r.match.source_records||[]).map(x=>x.source_url)];
 return [...new Set(a.filter(u=>typeof u==='string'&&(u.startsWith('https://')||u.startsWith('http://'))))].slice(0,4);
}
function evidenceText(r){const p=r.prediction||{},e=p.evidence||{},s=p.sample||{};const home=s.home??e.home_recent_matches,away=s.away??e.away_recent_matches;const sample=home!=null||away!=null?'Échantillon : '+(home??'—')+' / '+(away??'—')+' matchs récents.':'Échantillon non communiqué.';const reason=p.note||p.message||p.projection?.method||p.model||'Motif détaillé non publié.';const limits=(p.limitations||[]).slice(0,2);return sample+' '+reason+(limits.length?' Limites : '+limits.join(' · '):'');}
function teamBadge(m,side){
 const name=m[side]||'Équipe',initials=String(name).trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase();
 const sport=String(m.sport||'football').toLowerCase()==='basketball'?'basketball':'football';
 const id=m['sportapi_'+side+'_team_id']||m[side+'_team_id']||(m.source_records||[]).find(record=>String(record.source||'').toLowerCase()==='sportapi.ai'&&record[side+'_team_id'])?.[side+'_team_id'];
 const entry=id?couponTeamLogoRegistry[sport+':'+String(id)]:null;
 const exact=Object.values(couponTeamLogoRegistry).filter(team=>team.sport===sport&&team.url&&team.file&&team.status!=='generic_logo_rejected'&&normalizeCouponTeam(team.name)===normalizeCouponTeam(name));
 const url=(entry&&entry.url&&entry.file&&entry.status!=='generic_logo_rejected'&&normalizeCouponTeam(entry.name)===normalizeCouponTeam(name)?entry.url:exact.length===1?exact[0].url:m[side+'_badge_url']||m[side+'_logo']||m[side+'_sportapi_logo']||m[side+'_team']?.logo_url||m[side+'_team']?.logo||'');
 let safe='';
 try{const u=new URL(String(url));if(u.protocol==='https:')safe=u.href;}catch{}
 return safe?'<span class="coupon-team-logo" style="display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;flex:none"><img class="team-crest" style="display:block!important;width:38px!important;height:38px!important;max-width:38px;object-fit:contain;flex:none" src="'+esc(safe)+'" alt="Logo '+esc(name)+'" loading="eager" decoding="async" referrerpolicy="no-referrer" onerror="this.style.display=\'none\';this.nextElementSibling.hidden=false"><span class="team-crest crest-fallback" style="width:38px;height:38px" aria-hidden="true" hidden>'+esc(initials)+'</span></span>':'<span class="team-crest crest-fallback" aria-hidden="true">'+esc(initials)+'</span>';
}
function fixtureCard(m,statusText,footerText,extraHtml=''){const date=fmtDate(matchDate(m));return '<article class="match compact-match coupon-match" data-card-match="'+esc(m.id||'')+'" role="button" tabindex="0" aria-label="Ouvrir la fiche '+esc((m.home||'')+' contre '+(m.away||''))+'"><div class="matchtop"><div class="compact-competition"><span class="competition">'+esc(m.competition||m.sport||'Sport')+'</span></div><span class="compact-status">'+esc(statusText)+'</span></div><div class="teams"><div class="team"><span class="teamhead">'+teamBadge(m,'home')+'<span class="teamname">'+esc(m.home)+'</span></span><span class="teamcountry">Pays à confirmer</span></div><div class="vs">VS</div><div class="team"><span class="teamhead">'+teamBadge(m,'away')+'<span class="teamname">'+esc(m.away)+'</span></span><span class="teamcountry">Pays à confirmer</span></div></div><div class="matchmeta"><span class="matchtime">'+esc(date)+'</span></div><div class="compact-footer"><span class="compact-date">'+esc(footerText)+'</span><button type="button" class="action" data-match-open="'+esc(m.id||'')+'">Détails du match</button></div>'+extraHtml+'</article>';}
function showMatchDetails(m){if(!m)return;const verified=m.verified_statistics||null;const metricLabels={totalShots:'Tirs',shotsOnTarget:'Tirs cadrés',wonCorners:'Corners',foulsCommitted:'Fautes',yellowCards:'Cartons jaunes',redCards:'Cartons rouges',possessionPct:'Possession',totalPasses:'Passes',passPct:'Précision des passes',fieldGoalPct:'Réussite tirs',threePointFieldGoalPct:'Réussite à 3 points',totalRebounds:'Rebonds',assists:'Passes décisives',steals:'Interceptions',blocks:'Contres',turnovers:'Ballons perdus'};const statsHtml=verified?['home','away'].map(side=>{const row=verified[side]||{};const metrics=row.metrics||{};const entries=Object.entries(metrics);return '<h3>'+esc(side==='home'?m.home:m.away)+' · '+Number(row.sample_size||0)+' matchs vérifiés</h3>'+(entries.length?'<ul>'+entries.map(([key,value])=>'<li>'+esc(metricLabels[key]||key.replace(/([A-Z])/g,' $1'))+' : <b>'+esc(value.average)+'</b> <small>(échantillon '+esc(value.sample_size||0)+')</small></li>').join('')+'</ul>':'<p>Pas de statistique vérifiée disponible pour cette équipe.</p>');}).join(''):'<p>Les statistiques vérifiées ne sont pas encore disponibles pour ce match.</p>';let d=$('couponMatchDetails');if(!d){d=document.createElement('dialog');d.id='couponMatchDetails';d.style.cssText='width:min(94vw,460px);max-height:85dvh;padding:18px;border:1px solid #8b6b35;border-radius:16px;background:#17130d;color:#f7f0df;box-shadow:0 20px 60px #000b';d.addEventListener('click',e=>{if(e.target===d)d.close();});document.body.appendChild(d);}const close='<button type="button" data-detail-close style="float:right">Fermer</button>';d.innerHTML=close+'<h2 style="margin:12px 0">'+esc(m.home||'Équipe domicile')+' — '+esc(m.away||'Équipe extérieure')+'</h2><p><b>Compétition :</b> '+esc(m.competition||m.sport||'Non précisée')+'</p><p><b>Date :</b> '+esc(fmtDate(matchDate(m)))+'</p><p><b>Sport :</b> '+esc(m.sport||'Non précisé')+'</p><p><b>Statut :</b> '+esc(m.status||'Non précisé')+'</p><p><b>Lieu :</b> '+esc(m.venue||'Non communiqué')+'</p><section style="margin-top:16px;padding-top:12px;border-top:1px solid #66563d"><h3>Statistiques vérifiées récentes</h3>'+statsHtml+'</section><p><b>Source :</b> '+esc(m.source||'Non précisée')+'</p>'+(m.source_url?'<p><a href="'+esc(m.source_url)+'" target="_blank" rel="noopener noreferrer">Consulter la source</a></p>':'');d.showModal();d.querySelector('[data-detail-close]').addEventListener('click',()=>d.close());}
function renderAnalyses(){
 $('analysisCount').textContent=state.rows.length;
 const usable=state.rows.filter(r=>r.options.length);
 $('marketCount').textContent=usable.reduce((n,r)=>n+r.options.length,0);
 $('eligibleLabel').textContent=state.rows.length+' match(s)';
 $('analyses').innerHTML=state.rows.length?state.rows.map(r=>{
  const m=r.match,opts=r.options;
  return fixtureCard(m,String(m.sport||r.kind).toUpperCase(),(opts.length?opts.length+' marché(s) publiés':'Aucun marché exploitable')+' · Confiance : '+String(r.prediction?.confidence||'non précisée'),'<div class="coupon-match-extra"><label style="display:flex;align-items:center;gap:9px;padding:9px 0;font-weight:800;color:var(--green)"><input type="checkbox" data-pick-match="'+esc(m.id||'')+'" '+(state.checkedIds.has(String(m.id||''))?'checked':'')+' '+(!opts.length?'disabled':'')+' style="width:20px;height:20px;accent-color:#c49a50"> Ajouter ce match au coupon</label><p class="'+(opts.length?'market':'warning')+'">'+(opts.length?opts.length+' marché(s) publiés':'Analyse recensée, aucun marché exploitable')+'</p><p class="note">'+esc(evidenceText(r))+'</p></div>');
 }).join(''):'<div class="empty">Aucun match futur avec analyse disponible n’est recensé.</div>';
 $('build').disabled=!usable.length||state.confirmedLimit===null;
 $('addChecked').textContent='Ajouter les matchs cochés ('+state.checkedIds.size+')';
 $('addChecked').disabled=!state.checkedIds.size||state.confirmedLimit===null||state.validated;
}
function renderCoupon(){
 $('couponCount').textContent=state.selections.length;
 $('couponState').textContent=state.validated?'Validé localement':state.selections.length?'Brouillon · '+state.selections.length+' sélection(s)':'En attente';
 $('validate').disabled=!state.selections.length||state.validated;
 $('build').disabled=!state.rows.some(r=>r.options.length)||state.confirmedLimit===null||state.validated;
 $('addChecked').textContent='Ajouter les matchs cochés ('+state.checkedIds.size+')';
 $('addChecked').disabled=!state.checkedIds.size||state.confirmedLimit===null||state.validated;
 $('clear').disabled=state.validated;
 $('coupon').innerHTML=state.selections.length?state.selections.map((s,i)=>{
  const m=s.match,src=sources(s);
  return fixtureCard(m,String(m.sport||s.kind).toUpperCase(),(m.competition||'')+' · '+fmtDate(matchDate(m)),'<div class="coupon-match-extra"><div class="selection-actions"><button data-remove="'+i+'" '+(state.validated?'disabled':'')+' aria-label="Retirer cette sélection">Retirer</button></div><div class="market">'+esc(s.choice.market)+' : '+esc(s.choice.selection)+'</div><div class="between"><b>'+choiceMetric(s.choice)+'</b></div><label class="edit-choice">Modifier la sélection <select data-choice="'+i+'" '+(state.validated?'disabled':'')+'>'+s.options.map((o,j)=>'<option value="'+j+'" '+(o===s.choice?'selected':'')+'>'+esc(o.market+' · '+o.selection+(o.probability!=null?' · '+pct(o.probability):' · projection '+Math.abs(Number(o.projectionMargin)||0).toFixed(1)+' pts'))+'</option>').join('')+'</select></label><p class="meta">Confiance du modèle : '+esc(s.prediction?.confidence||'non précisée')+'</p><p class="note">'+esc(s.choice.detail||'Marché issu de l’analyse publiée.')+' '+esc(evidenceText(s))+(src.length?' · Sources : '+src.map((u,j)=>'<a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">Source '+(j+1)+'</a>').join(' · '):'')+'</p></div>');
 }).join(''):'<div class="empty">Aucune sélection dans le coupon pour le moment.</div>';

}
async function load(){
 if(state.loading)return;state.loading=true;$('connection').textContent='Actualisation des analyses…';$('build').disabled=true;
 try{
  const urls=['./data/calendar.json','./data/simulation-lab.json','./data/basketball-simulation-lab.json','./data/sportapi-team-logos.json?v=3'],res=await Promise.all(urls.map(u=>fetch(u,{cache:'no-store'}).catch(()=>null)));
  if(!res[0].ok||!res[1].ok)throw new Error('Calendrier ou fichiers des analyses indisponibles');
  const calendar=await res[0].json(),md=Array.isArray(calendar.matches)?calendar.matches:Array.isArray(calendar.days)?calendar.days.flatMap(day=>Array.isArray(day.matches)?day.matches:[]):[],sd=await res[1].json(),bd=res[2]?.ok?await res[2].json():{},logoData=res[3]?.ok?await res[3].json().catch(()=>({})):{};couponTeamLogoRegistry=logoData&&logoData.teams&&typeof logoData.teams==='object'?logoData.teams:{};
  state.rows=analysisRows(md,sd,bd);
  $('connection').textContent='Analyses actualisées · '+new Date().toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
  renderAnalyses();
 }catch(e){$('connection').textContent='Lecture impossible : '+e.message;$('analyses').innerHTML='<div class="empty">Impossible de lire les données d’Analyses. Aucune sélection n’a été créée.</div>';}
 finally{state.loading=false;}
}
function openMatchCard(id){const row=state.rows.find(r=>String(r.match.id||'')===String(id));const selected=state.selections.find(s=>String(s.match.id||'')===String(id));showMatchDetails(selected?.match||row?.match);}
function handleMatchCardClick(event,root){
 const card=event.target.closest('[data-card-match]');
 if(!card||!root.contains(card)||event.target.closest('button,a,input,select,label,textarea'))return;
 openMatchCard(card.dataset.cardMatch);
}
$('analyses').addEventListener('click',event=>handleMatchCardClick(event,$('analyses')));
$('coupon').addEventListener('click',event=>{
 handleMatchCardClick(event,$('coupon'));
 const open=event.target.closest('[data-match-open]');if(open){event.preventDefault();openMatchCard(open.dataset.matchOpen);return;}
 const button=event.target.closest('[data-remove]');if(!button||state.validated)return;
 event.preventDefault();event.stopPropagation();const index=Number(button.dataset.remove);
 if(Number.isInteger(index)&&index>=0&&index<state.selections.length){state.selections.splice(index,1);renderCoupon();}
});

function handleMatchCardKey(event,root){const card=event.target.closest('[data-card-match]');if(!card||!root.contains(card)||event.target!==card)return;if(event.key==='Enter'||event.key===' '){event.preventDefault();openMatchCard(card.dataset.cardMatch);}}
$('analyses').addEventListener('keydown',event=>handleMatchCardKey(event,$('analyses')));
$('coupon').addEventListener('keydown',event=>handleMatchCardKey(event,$('coupon')));
$('coupon').addEventListener('change',event=>{
 const select=event.target.closest('[data-choice]');if(!select||state.validated)return;
 const index=Number(select.dataset.choice),item=state.selections[index],choice=item?.options?.[Number(select.value)];
 if(item&&choice){item.choice=choice;renderCoupon();}
});
$('matchLimit').addEventListener('input',e=>{$('rangeValue').textContent=e.target.value;state.confirmedLimit=null;$('limitState').textContent='À confirmer';$('build').disabled=true;$('addChecked').disabled=true;});
$('confirmLimit').addEventListener('click',()=>{state.confirmedLimit=Math.min(50,Math.max(1,Number($('matchLimit').value)||1));$('limitState').textContent='Nombre confirmé : '+state.confirmedLimit+' match(s)';renderAnalyses();});
$('analyses').addEventListener('change',event=>{const box=event.target.closest('[data-pick-match]');if(!box)return;const id=String(box.dataset.pickMatch);if(box.checked)state.checkedIds.add(id);else state.checkedIds.delete(id);$('addChecked').textContent='Ajouter les matchs cochés ('+state.checkedIds.size+')';$('addChecked').disabled=!state.checkedIds.size||state.confirmedLimit===null||state.validated;});
function candidateRank(r){
 const confidence=String(r.prediction?.confidence||'').toLowerCase();
 const level=/élevée|high|forte/.test(confidence)?3:/modérée|moderate/.test(confidence)?2:/limitée|limited/.test(confidence)?1:0;
 const signal=r.choice.probability!==null&&r.choice.probability!==undefined?Number(r.choice.probability)/100:Math.min(1,Math.abs(Number(r.choice.projectionMargin)||0)/10);
 return level*10+signal;
}
$('build').addEventListener('click',()=>{
 if(state.confirmedLimit===null)return;
 const limit=state.confirmedLimit;
 const groups=new Map();
 for(const row of state.rows.filter(r=>r.options.length)){
  const item={...row,choice:row.options[0]},sport=String(row.match.sport||row.kind||'autre');
  if(!groups.has(sport))groups.set(sport,[]);
  groups.get(sport).push(item);
 }
 const buckets=[...groups.entries()].map(([sport,items])=>({sport,items:items.sort((a,b)=>candidateRank(b)-candidateRank(a)||Date.parse(a.match.date)-Date.parse(b.match.date))}))
  .sort((a,b)=>candidateRank(b.items[0])-candidateRank(a.items[0]));
 const candidates=[];
 while(candidates.length<limit&&buckets.length){
  for(const bucket of buckets){if(candidates.length>=limit)break;const next=bucket.items.shift();if(next)candidates.push(next);}
  for(let i=buckets.length-1;i>=0;i--)if(!buckets[i].items.length)buckets.splice(i,1);
 }
 state.validated=false;state.selections=candidates;renderCoupon();
});
$('addChecked').addEventListener('click',()=>{
 if(state.confirmedLimit===null||state.validated)return;
 const chosen=state.rows.filter(r=>state.checkedIds.has(String(r.match.id||''))&&r.options.length).slice(0,state.confirmedLimit);
 state.validated=false;
 state.selections=chosen.map(row=>({...row,choice:row.options[0]}));
 renderCoupon();
 if(state.checkedIds.size>state.confirmedLimit){$('coupon').insertAdjacentHTML('afterbegin','<div class="empty">La limite confirmée est de '+state.confirmedLimit+' matchs : seuls les '+state.confirmedLimit+' premiers matchs cochés ont été ajoutés.</div>');}
});
$('refresh').addEventListener('click',load);
$('clear').addEventListener('click',()=>{if(state.validated)return;state.selections=[];renderCoupon();});
$('validate').addEventListener('click',()=>{if(!state.selections.length||state.validated)return;state.validated=true;renderCoupon();$('coupon').insertAdjacentHTML('afterbegin','<div class="empty">Coupon validé localement. Aucune mise ni aucun pari n’est transmis à un bookmaker.</div>');});
load();
})();
