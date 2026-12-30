
(() => {
'use strict';
const $=id=>document.getElementById(id);
const state={rows:[],selections:[],loading:false,validated:false,checkedIds:new Set(),confirmedLimit:null};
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
 // Basketball : ne pas convertir les projections en pourcentages.
 // Seule l'orientation explicite du modèle est retenue, avec confiance modérée.
 if(row.kind==='basketball'){
  const projection=p.projection||{},lean=projection.lean,margin=Number(projection.home_margin);
  const confidence=String(p.confidence||'').toLowerCase();
  if((lean==='avantage_domicile'||lean==='avantage_exterieur')&&Number.isFinite(margin)&&/modérée|moderate/.test(confidence)){
   out.push({market:'Vainqueur · orientation du modèle',selection:lean==='avantage_domicile'?m.home:m.away,probability:null,projectionMargin:margin,detail:'Orientation publiée par le modèle basketball. Projection de points : '+Number(projection.home_points).toFixed(1)+' – '+Number(projection.away_points).toFixed(1)+'. Aucune probabilité de victoire publiée.'});
  }
 }
 return out.sort((a,b)=>(Number(b.probability)||0)-(Number(a.probability)||0));
}
function analysisRows(md,sd,bd){
 const matches=Array.isArray(md)?md:(Array.isArray(md?.matches)?md.matches:[]);
 const byId=new Map(matches.map(m=>[String(m.id),m]));
 const published=p=>!!p&&typeof p==='object'&&!!(p.agent||p.model)&&(
  (p.markets&&Object.values(p.markets).some(v=>Array.isArray(v)?v.length>0:!!v&&typeof v==='object'&&Object.keys(v).length>0))||
  (p.probabilities&&Object.values(p.probabilities).some(v=>v!==null&&v!==''&&Number.isFinite(Number(v))))||
  (p.projection&&Object.values(p.projection).some(v=>v!==null&&v!==undefined&&String(v).trim()!==''))
 );
 const matchForPrediction=p=>{
  if(!p||!p.match_id)return null;
  const existing=byId.get(String(p.match_id));
  const kickoff=(existing&&matchDate(existing))||p.kickoff||p.date;
  const teamName=v=>typeof v==='string'?v:(v?.name||v?.displayName||v?.team_name||null);
  const home=existing?.home||teamName(p.home),away=existing?.away||teamName(p.away);
  if(!Number.isFinite(Date.parse(kickoff))||!home||!away)return null;
  return existing?{...existing,date:kickoff,home,away,sport:existing.sport||p.sport||'football',competition:existing.competition||p.competition||'',status:existing.status||'upcoming'}:
   {id:String(p.match_id),sport:p.sport||'football',competition:p.competition||'',date:kickoff,home,away,status:'upcoming'};
 };
 const rows=new Map(),football=Array.isArray(sd?.predictions)?sd.predictions:[],basketball=Array.isArray(bd?.predictions)?bd.predictions:[];
 for(const p of football){if(!published(p))continue;const m=matchForPrediction(p);if(m&&String(m.sport||p.sport||'football').toLowerCase()!=='basketball')rows.set(String(m.id),{match:m,prediction:p,kind:'football'});}
 for(const p of basketball){if(!published(p)||p.status!=='available'||!p.projection)continue;const m=matchForPrediction(p);if(m&&String(m.sport||p.sport).toLowerCase()==='basketball')rows.set(String(m.id),{match:m,prediction:p,kind:'basketball'});}
 for(const m of matches){const p=m.prediction||m.analysis||m.sport_analysis||m.basketball_analysis;if(published(p))rows.set(String(m.id),{match:m,prediction:p,kind:String(m.sport||'football').toLowerCase()});}
 const now=Date.now();
 return [...rows.values()].filter(r=>{const kickoff=Date.parse(matchDate(r.match));const status=String(r.match.status||'upcoming').toLowerCase();return status!=='finished'&&status!=='cancelled'&&Number.isFinite(kickoff)&&kickoff>now;})
  .sort((a,b)=>Date.parse(matchDate(a.match))-Date.parse(matchDate(b.match))).map(r=>({...r,options:optionsFor(r)}));
}
function sources(r){
 const a=[...(r.prediction?.evidence?.source_urls||[]),...(r.match.source_urls||[]),...(r.match.source_records||[]).map(x=>x.source_url)];
 return [...new Set(a.filter(u=>typeof u==='string'&&(u.startsWith('https://')||u.startsWith('http://'))))].slice(0,4);
}
function evidenceText(r){const p=r.prediction||{},e=p.evidence||{},s=p.sample||{};const home=s.home??e.home_recent_matches,away=s.away??e.away_recent_matches;const sample=home!=null||away!=null?'Échantillon : '+(home??'—')+' / '+(away??'—')+' matchs récents.':'Échantillon non communiqué.';const reason=p.note||p.message||p.projection?.method||p.model||'Motif détaillé non publié.';const limits=(p.limitations||[]).slice(0,2);return sample+' '+reason+(limits.length?' Limites : '+limits.join(' · '):'');}
function teamBadge(m,side){
 const name=m[side]||'Équipe',initials=String(name).trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase();
 const url=m[side+'_badge_url']||m[side+'_logo']||m[side+'_sportapi_logo']||m[side+'_team']?.logo_url||m[side+'_team']?.logo||'';
 let safe='';
 try{const u=new URL(String(url));if(u.protocol==='https:')safe=u.href;}catch{}
 return safe?'<span class="coupon-team-logo" style="display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;flex:none"><img class="team-crest" style="display:block!important;width:38px!important;height:38px!important;max-width:38px;object-fit:contain;flex:none" src="'+esc(safe)+'" alt="Logo '+esc(name)+'" loading="eager" decoding="async" referrerpolicy="no-referrer" onerror="this.style.display=\'none\';this.nextElementSibling.hidden=false"><span class="team-crest crest-fallback" style="width:38px;height:38px" aria-hidden="true" hidden>'+esc(initials)+'</span></span>':'<span class="team-crest crest-fallback" aria-hidden="true">'+esc(initials)+'</span>';
}
function countryLabel(m,side){const raw=m[side+'_country']??m[side+'_team']?.country??m[side+'_team']?.country_name??'';const code=String(m[side+'_country_code']??m[side+'_team']?.country_code??(typeof raw==='string'&&/^[A-Za-z]{2}$/.test(raw)?raw:'')).toUpperCase();const flag=/^[A-Z]{2}$/.test(code)?String.fromCodePoint(...[...code].map(c=>127397+c.charCodeAt(0))):'';const name=typeof raw==='object'?(raw.name||raw.display_name||''):raw;return [flag,name&&String(name).toUpperCase()!==code?name:''].filter(Boolean).join(' ')||'Pays non communiqué';}
function fixtureCard(m,statusText,footerText,extraHtml=''){const date=fmtDate(matchDate(m));return '<article class="match compact-match coupon-match" data-card-match="'+esc(m.id||'')+'" role="button" tabindex="0" aria-label="Ouvrir la fiche '+esc((m.home||'')+' contre '+(m.away||''))+'"><div class="matchtop"><div class="compact-competition"><span class="competition">'+esc(m.competition||m.sport||'Sport')+'</span></div><span class="compact-status">'+esc(statusText)+'</span></div><div class="teams"><div class="team"><span class="teamhead">'+teamBadge(m,'home')+'<span class="teamname">'+esc(m.home)+'</span></span><span class="teamcountry">'+esc(countryLabel(m,'home'))+'</span></div><div class="vs">VS</div><div class="team"><span class="teamhead">'+teamBadge(m,'away')+'<span class="teamname">'+esc(m.away)+'</span></span><span class="teamcountry">'+esc(countryLabel(m,'away'))+'</span></div></div><div class="matchmeta"><span class="matchtime">'+esc(date)+'</span></div><div class="compact-footer"><span class="compact-date">'+esc(footerText)+'</span><button type="button" class="action" data-match-open="'+esc(m.id||'')+'">Détails du match</button></div>'+extraHtml+'</article>';}
function showMatchDetails(m){if(!m)return;const details={...m,home:m.home||m.home_team,away:m.away||m.away_team,sport:m.sport||m.kind,source_urls:[...(Array.isArray(m.source_urls)?m.source_urls:[]),m.source_url].filter(Boolean)};if(window.ECMatchDossier)window.ECMatchDossier.open(details,{state:'Fiche du coupon'});else alert('La fiche détaillée est momentanément indisponible.');}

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
  const urls=['./data/calendar.json','./data/simulation-lab.json','./data/basketball-simulation-lab.json'],res=await Promise.all(urls.map(u=>fetch(u,{cache:'no-store'})));
  if(!res[0].ok||!res[1].ok)throw new Error('Calendrier ou fichiers des analyses indisponibles');
  const calendar=await res[0].json(),md=Array.isArray(calendar.matches)?calendar.matches:Array.isArray(calendar.days)?calendar.days.flatMap(day=>Array.isArray(day.matches)?day.matches:[]):[],sd=await res[1].json(),bd=res[2].ok?await res[2].json():{};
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
