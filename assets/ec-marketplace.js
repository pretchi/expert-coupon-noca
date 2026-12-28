(()=>{'use strict';
const init=()=>{
 const sports=document.getElementById('sports'),search=document.getElementById('matchSearch'),matches=document.getElementById('matches');
 const filters=document.getElementById('filters'),dashboard=document.getElementById('dashboard'),stats=document.querySelector('.stats'),bank=document.getElementById('dataBank');
 const heading=document.getElementById('matches-heading'),days=document.getElementById('calendarDays'),matchesHeading=document.getElementById('heading')?.parentElement;
 if(!sports||!search||!matches||sports.closest('.ec-marketplace'))return;
 const shell=document.createElement('section');shell.className='ec-marketplace';shell.setAttribute('aria-label','Explorer les sports et les rencontres');
 const sidebar=document.createElement('aside');sidebar.className='ec-market-sidebar';sidebar.setAttribute('aria-label','Sports, compétitions et favoris');
 sidebar.innerHTML='<h2 class="ec-market-side-title"><span>EXPLORER & PERSONNALISER</span></h2>';
 const sportsPanel=document.createElement('section');sportsPanel.className='ec-market-sports-panel';sportsPanel.setAttribute('aria-label','Explorer les sports');
 sportsPanel.innerHTML='<div class="ec-market-sports-heading"><div><span class="ec-market-eyebrow">CHOISIR UNE DISCIPLINE</span><h2>Explorer les sports</h2><p>Filtre les rencontres par sport pour afficher les événements correspondants.</p></div><span class="ec-market-sports-mark" aria-hidden="true">◎</span></div>';
 const compTitle=document.createElement('div');compTitle.className='ec-market-side-sub';compTitle.textContent='Compétitions disponibles';
 const compList=document.createElement('div');compList.className='ec-market-competition-list';compList.innerHTML='<div class="ec-market-competition-empty">Chargement des compétitions vérifiées…</div>';
 const compFavTitle=document.createElement('div');compFavTitle.className='ec-market-side-sub';compFavTitle.textContent='Compétitions favorites';
 const compFavList=document.createElement('div');compFavList.className='ec-market-favorites';
 const teamTitle=document.createElement('div');teamTitle.className='ec-market-side-sub';teamTitle.textContent='Équipes favorites';
 const teamFavList=document.createElement('div');teamFavList.className='ec-market-team-favorites';
 const addTeamTitle=document.createElement('div');addTeamTitle.className='ec-market-side-sub';addTeamTitle.textContent='Ajouter une équipe';
 const teamSearch=document.createElement('input');teamSearch.className='ec-market-team-search';teamSearch.type='search';teamSearch.placeholder='Rechercher une équipe…';teamSearch.setAttribute('aria-label','Rechercher une équipe à ajouter aux favoris');
 const teamList=document.createElement('div');teamList.className='ec-market-team-list';teamList.innerHTML='<div class="ec-market-competition-empty">Chargement des équipes…</div>';
 const links=document.createElement('div');links.className='ec-side-links';links.innerHTML='<a href="./calendar.html">▦ Calendrier complet</a><a href="./live.html">● Rencontres en direct</a><a href="./analysis.html">▥ Analyses disponibles</a>';
 const main=document.createElement('div');main.className='ec-market-main';
 sports.parentElement.insertBefore(shell,sports);shell.append(sidebar,main);sidebar.append(sportsPanel,compTitle,compList,compFavTitle,compFavList,teamTitle,teamFavList,addTeamTitle,teamSearch,teamList,links);
 sportsPanel.appendChild(sports);
 [search,filters,dashboard,stats,heading,days,matchesHeading,matches,bank].forEach(el=>{if(el)main.appendChild(el)});
 const title=document.createElement('div');title.className='ec-market-side-sub';title.textContent='RENCONTRES & CALENDRIER';main.insertBefore(title,search);
 const input=document.getElementById('matchSearchInput');
 const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const key=(sport,name)=>String(sport||'').toLowerCase()+'::'+String(name||'').trim().toLocaleLowerCase('fr');
 let competitions=[],teams=[],activeSport=sports.querySelector('[data-sport].active')?.dataset.sport||'all';
 let favoriteCompetitions=[],favoriteTeams=[];
 const load=(name)=>{try{const v=JSON.parse(localStorage.getItem(name)||'[]');return Array.isArray(v)?v:[]}catch{return[]}};
 favoriteCompetitions=load('ec-favorite-competitions').map(v=>String(v));
 favoriteTeams=load('ec-favorite-teams').map(v=>String(v));
 const save=()=>{try{localStorage.setItem('ec-favorite-competitions',JSON.stringify(favoriteCompetitions));localStorage.setItem('ec-favorite-teams',JSON.stringify(favoriteTeams))}catch{}};
 const visibleSport=x=>activeSport==='all'||x.sport===activeSport;
 const chooseSearch=(value,sport)=>{\n  const name=String(value||'').trim();if(!name)return;\n  if(sport&&activeSport!==sport){activeSport=sport;const tab=[...sports.querySelectorAll('[data-sport]')].find(x=>x.dataset.sport===sport);if(tab)tab.click()}\n  window.dispatchEvent(new CustomEvent('ec:competition-select',{detail:{name,sport}}));\n };\n const renderCompFavorites=()=>{
  const rows=competitions.filter(x=>favoriteCompetitions.includes(x.key));
  compFavList.innerHTML=rows.length?rows.map(x=>'<button type="button" class="ec-market-favorite" data-competition="'+esc(x.name)+'" data-sport="'+esc(x.sport)+'"><span>★ '+esc(x.flag||'')+' '+esc(x.name)+'</span><small>'+x.count+'</small></button>').join(''):'<div class="ec-market-competition-empty">Utilise ☆ pour enregistrer une compétition.</div>';
 };
 const renderTeamFavorites=()=>{
  const rows=teams.filter(x=>favoriteTeams.includes(x.key));
  teamFavList.innerHTML=rows.length?rows.map(x=>'<div class="ec-market-team-row"><button type="button" class="ec-market-team-name" data-team="'+esc(x.name)+'" data-sport="'+esc(x.sport)+'"><span>★ '+esc(x.flag||'🏅')+' '+esc(x.name)+'</span><small>'+esc(x.sportLabel)+'</small></button><button type="button" class="ec-market-fav-toggle" data-team-favorite="'+esc(x.key)+'" aria-label="Retirer des favoris">★</button></div>').join(''):'<div class="ec-market-competition-empty">Ajoute tes équipes avec ☆ dans la liste ci-dessous.</div>';
 };
 const renderTeamList=()=>{
  const q=teamSearch.value.trim().toLocaleLowerCase('fr');
  const rows=teams.filter(x=>visibleSport(x)&&( !q||x.name.toLocaleLowerCase('fr').includes(q)||x.country.toLocaleLowerCase('fr').includes(q))).slice(0,28);
  teamList.innerHTML=rows.length?rows.map(x=>'<div class="ec-market-team-row"><button type="button" class="ec-market-team-name" data-team="'+esc(x.name)+'" data-sport="'+esc(x.sport)+'"><span>'+esc(x.flag||'🏅')+' '+esc(x.name)+'</span><small>'+esc(x.sportLabel)+'</small></button><button type="button" class="ec-market-fav-toggle" data-team-favorite="'+esc(x.key)+'" aria-label="'+(favoriteTeams.includes(x.key)?'Retirer des':'Ajouter aux')+' favoris">'+(favoriteTeams.includes(x.key)?'★':'☆')+'</button></div>').join(''):'<div class="ec-market-competition-empty">Aucune équipe trouvée pour ce sport.</div>';
 };
 const renderCompetitions=()=>{
  const rows=competitions.filter(visibleSport).slice().sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'fr'));
  compList.innerHTML=rows.length?rows.map(x=>'<div class="ec-market-competition-row"><button type="button" class="ec-market-competition" data-competition="'+esc(x.name)+'" data-sport="'+esc(x.sport)+'"><span>'+esc(x.flag||'')+' '+esc(x.name)+'</span><small>'+x.count+' matchs · '+esc(x.sourceLabel||'source non précisée')+'</small></button><button type="button" class="ec-market-fav-toggle" data-competition-favorite="'+esc(x.key)+'" aria-label="'+(favoriteCompetitions.includes(x.key)?'Retirer des':'Ajouter aux')+' favoris">'+(favoriteCompetitions.includes(x.key)?'★':'☆')+'</button></div>').join(''):'<div class="ec-market-competition-empty">Aucune compétition à venir pour ce sport.</div>';
  renderCompFavorites();renderTeamFavorites();renderTeamList();
 };
 sports.addEventListener('click',e=>{const tab=e.target.closest('[data-sport]');if(!tab)return;activeSport=tab.dataset.sport||'all';renderCompetitions()});
 teamSearch.addEventListener('input',renderTeamList);
 compList.addEventListener('click',e=>{
  const fav=e.target.closest('[data-competition-favorite]');
  if(fav){const k=fav.dataset.competitionFavorite;favoriteCompetitions=favoriteCompetitions.includes(k)?favoriteCompetitions.filter(x=>x!==k):[...favoriteCompetitions,k];save();renderCompetitions();return}
  const b=e.target.closest('[data-competition]');if(b)chooseSearch(b.dataset.competition,b.dataset.sport);
 });
 compFavList.addEventListener('click',e=>{const b=e.target.closest('[data-competition]');if(b)chooseSearch(b.dataset.competition,b.dataset.sport)});
 teamList.addEventListener('click',e=>{
  const fav=e.target.closest('[data-team-favorite]');
  if(fav){const k=fav.dataset.teamFavorite;favoriteTeams=favoriteTeams.includes(k)?favoriteTeams.filter(x=>x!==k):[...favoriteTeams,k];save();renderTeamFavorites();renderTeamList();return}
  const b=e.target.closest('[data-team]');if(b)chooseSearch(b.dataset.team,b.dataset.sport);
 });
 fetch('./data/calendar.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('calendar');return r.json()}).then(data=>{
  const cm=new Map(),tm=new Map(),aliasIndex=new Map();
  const now=Date.now();
  const normComp=v=>String(v||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLocaleLowerCase('fr').replace(/[^a-z0-9]+/g,' ').trim();
  for(const day of(Array.isArray(data.days)?data.days:[]))for(const m of(Array.isArray(day.matches)?day.matches:[])){
   if(String(m.status||'').toLowerCase()!=='upcoming'||!Number.isFinite(Date.parse(m.date))||Date.parse(m.date)<=now)continue;
   const sport=String(m.sport||'').toLowerCase(),competition=String(m.competition||'').trim();if(!competition)continue;
   const country=String(m.country||m.competition_country||'').trim();
   const flag=String(m.country_flag||'');
   const aliases=[...new Set([competition,...(Array.isArray(m.competition_aliases)?m.competition_aliases:[])].map(normComp).filter(Boolean))];
   const possible=[...new Set(aliases.flatMap(a=>aliasIndex.has(sport+'::'+a)?[aliasIndex.get(sport+'::'+a)]:[]))];
   let group=possible.find(g=>!country||!g.country||normComp(country)===normComp(g.country));
   if(!group){
    const ck=key(sport,competition)+'::'+(country?normComp(country):'');
    group={key:ck,name:competition,sport,count:0,country,flag,aliases:new Set(),sources:new Set(),domains:new Set()};
    cm.set(ck,group);
   }
   group.count++;
   if(!group.country&&country)group.country=country;
   if(!group.flag&&flag)group.flag=flag;
   for(const a of aliases){group.aliases.add(a);aliasIndex.set(sport+'::'+a,group)}
   for(const source of [...(Array.isArray(m.sources)?m.sources:[]),m.source].filter(Boolean))group.sources.add(String(source));
   for(const domain of (Array.isArray(m.source_domains)?m.source_domains:[]))group.domains.add(String(domain));
   for(const record of (Array.isArray(m.source_records)?m.source_records:[])){
    const source=String(record.source||'').trim();if(source)group.sources.add(source);
    try{const host=new URL(record.source_url||record.url).hostname.replace(/^www\\./,'');if(host)group.domains.add(host)}catch{}
   }
   for(const side of ['home','away']){
    const name=String(m[side]||'').trim();if(!name)continue;
    const tk=key(sport,name);if(!tm.has(tk))tm.set(tk,{key:tk,name,sport,country:String(m[side+'_country']||country),flag:String(m[side+'_flag']||''),sportLabel:sport==='football'?'Football':sport==='basketball'?'Basketball':sport||'Sport'});
   }
  }
  competitions=[...cm.values()].map(g=>({...g,key:g.key,name:g.name,aliases:[...g.aliases],sources:[...g.sources],sourceLabel:[...g.sources].join(', '),domains:[...g.domains]}));
  teams=[...tm.values()].sort((a,b)=>a.name.localeCompare(b.name,'fr'));
  renderCompetitions();
 }).catch(()=>{compList.innerHTML='<div class="ec-market-competition-empty">Calendrier indisponible. Utilise la recherche ou le calendrier complet.</div>';renderCompFavorites();teamFavList.innerHTML='<div class="ec-market-competition-empty">Favoris momentanément indisponibles.</div>';teamList.innerHTML='<div class="ec-market-competition-empty">Liste des équipes indisponible.</div>'});
};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();