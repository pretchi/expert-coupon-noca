(()=>{'use strict';
const init=()=>{
 const sports=document.getElementById('sports'),search=document.getElementById('matchSearch'),matches=document.getElementById('matches');
 const filters=document.getElementById('filters'),dashboard=document.getElementById('dashboard'),stats=document.querySelector('.stats'),bank=document.getElementById('dataBank');
 const heading=document.getElementById('matches-heading'),days=document.getElementById('calendarDays'),matchesHeading=document.getElementById('heading')?.parentElement;
 if(!sports||!search||!matches||sports.closest('.ec-marketplace'))return;
 const shell=document.createElement('section');shell.className='ec-marketplace';shell.setAttribute('aria-label','Explorer les sports et les rencontres');
 const sidebar=document.createElement('aside');sidebar.className='ec-market-sidebar';sidebar.setAttribute('aria-label','Sports et compétitions');
 sidebar.innerHTML='<h2 class="ec-market-side-title"><span>EXPLORER LES SPORTS</span><span aria-hidden="true">⌄</span></h2><div class="ec-market-side-sub">Disciplines</div>';
 const compTitle=document.createElement('div');compTitle.className='ec-market-side-sub';compTitle.textContent='Compétitions disponibles';
 const favTitle=document.createElement('div');favTitle.className='ec-market-side-sub';favTitle.textContent='Mes compétitions favorites';
 const favList=document.createElement('div');favList.className='ec-market-favorites';
 const compList=document.createElement('div');compList.className='ec-market-competition-list';compList.innerHTML='<div class="ec-market-competition-empty">Chargement des compétitions vérifiées…</div>';
 const links=document.createElement('div');links.className='ec-side-links';links.innerHTML='<a href="./calendar.html">▦ Calendrier complet</a><a href="./analysis.html">▥ Analyses disponibles</a>';
 const main=document.createElement('div');main.className='ec-market-main';
 sports.parentElement.insertBefore(shell,sports);shell.append(sidebar,main);sidebar.append(sports,compTitle,compList,favTitle,favList,links);
 [search,filters,dashboard,stats,bank,heading,days,matchesHeading,matches].forEach(el=>{if(el)main.appendChild(el)});
 const title=document.createElement('div');title.className='ec-market-side-sub';title.textContent='Espace des rencontres';main.insertBefore(title,search);
 const input=document.getElementById('matchSearchInput');
 const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let allMatches=[],activeSport=sports.querySelector('[data-sport].active')?.dataset.sport||'all';
 let favorites=[];try{favorites=JSON.parse(localStorage.getItem('ec-favorite-competitions')||'[]');if(!Array.isArray(favorites))favorites=[]}catch{favorites=[]}
 const save=()=>{try{localStorage.setItem('ec-favorite-competitions',JSON.stringify(favorites))}catch{}};
 const renderFavorites=()=>{
  const rows=allMatches.filter(x=>favorites.includes(x.name));
  favList.innerHTML=rows.length?rows.map(x=>'<button type="button" class="ec-market-favorite" data-competition="'+esc(x.name)+'"><span>★ '+esc(x.name)+'</span><small>'+x.count+'</small></button>').join(''):'<div class="ec-market-competition-empty">Ajoute une compétition avec ☆ pour la retrouver ici.</div>';
 };
 const renderCompetitions=()=>{
  const counts=new Map();
  for(const m of allMatches)if(activeSport==='all'||m.sport===activeSport)counts.set(m.name,(counts.get(m.name)||0)+1);
  const rows=[...counts].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'fr')).slice(0,30);
  compList.innerHTML=rows.length?rows.map(x=>'<div class="ec-market-competition-row"><button type="button" class="ec-market-competition" data-competition="'+esc(x.name)+'"><span>'+esc(x.name)+'</span><small>'+x.count+'</small></button><button type="button" class="ec-market-fav-toggle" data-favorite="'+esc(x.name)+'" aria-label="'+(favorites.includes(x.name)?'Retirer des':'Ajouter aux')+' favoris">'+(favorites.includes(x.name)?'★':'☆')+'</button></div>').join(''):'<div class="ec-market-competition-empty">Aucune compétition pour ce sport dans les rencontres à venir.</div>';
  renderFavorites();
 };
 sports.addEventListener('click',e=>{
  const tab=e.target.closest('[data-sport]');if(!tab)return;
  activeSport=tab.dataset.sport||'all';renderCompetitions();
 });
 const chooseCompetition=name=>{
  if(!input)return;input.value=name;input.dispatchEvent(new Event('input',{bubbles:true}));
  document.getElementById('matches-heading')?.scrollIntoView({behavior:'smooth',block:'start'});
 };
 compList.addEventListener('click',e=>{
  const fav=e.target.closest('[data-favorite]');
  if(fav){const name=fav.dataset.favorite;favorites=favorites.includes(name)?favorites.filter(x=>x!==name):[...favorites,name];save();renderCompetitions();return}
  const button=e.target.closest('[data-competition]');if(button)chooseCompetition(button.dataset.competition);
 });
 favList.addEventListener('click',e=>{const b=e.target.closest('[data-competition]');if(b)chooseCompetition(b.dataset.competition)});
 fetch('./data/calendar.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('calendar');return r.json()}).then(data=>{
  const counts=new Map();
  for(const day of (Array.isArray(data.days)?data.days:[]))for(const m of (Array.isArray(day.matches)?day.matches:[])){
   if(String(m.status||'').toLowerCase()!=='upcoming'||!m.competition)continue;
   const name=String(m.competition).trim(),sport=String(m.sport||'').toLowerCase();if(!name)continue;
   const key=sport+'::'+name;counts.set(key,{name,sport,count:(counts.get(key)?.count||0)+1});
  }
  allMatches=[...counts.values()];renderCompetitions();
 }).catch(()=>{compList.innerHTML='<div class="ec-market-competition-empty">Liste des compétitions indisponible. Utilise la recherche ou le calendrier.</div>';renderFavorites()});
};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();