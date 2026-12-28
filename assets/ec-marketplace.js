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
 const normalizeCompetition=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr').replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
 const canonicalCompetition=(name,country)=>{const n=normalizeCompetition(name),c=normalizeCompetition(country);const map={'english league championship':'english championship','english championship':'english championship','premier league 2026 2027':'english premier league','english premier league':'english premier league','scottish premier league':'scottish premiership','ligue 1 mobilis':'algerian ligue 1','algerian ligue professionnelle 1':'algerian ligue 1','serie a':'italian serie a','italian serie a':'italian serie a','primeira liga':'portuguese primeira liga','portuguese primeira liga':'portuguese primeira liga','primera division':'spanish la liga','spanish la liga':'spanish la liga','nigerian premier league':'nigeria premier league','nigeria premier league':'nigeria premier league','saudi professional league':'saudi pro league','saudi pro league':'saudi pro league','australia a league':'australian a league men','australian a league men':'australian a league men'};if(n==='ligue 1'&&(!c||c==='france'))return 'french ligue 1';if(n==='premier league'&&c==='england')return 'english premier league';if(n==='national league'&&c==='england')return 'english national league';return map[n]||n;};
 const canonicalCountry=(name,country)=>{const n=canonicalCompetition(name,country),c=normalizeCompetition(country);if(n.startsWith('english ')||n.startsWith('eng national ')||/isthmian|southern football league|northern premier league/.test(n))return 'england';if(n.startsWith('scottish ')||n==='highland lowland')return 'scotland';if(n.startsWith('italian '))return 'italy';if(n.startsWith('spanish '))return 'spain';if(n.startsWith('saudi '))return 'saudi arabia';if(n.includes('nigeria'))return 'nigeria';if(n.startsWith('australian '))return 'australia';if(n.startsWith('french '))return 'france';if(n.startsWith('portuguese '))return 'portugal';const aliases={'angleterre':'england','ecosse':'scotland','espagne':'spain','italie':'italy','arabie saoudite':'saudi arabia','etats unis':'united states'};return aliases[c]||c;};
 const key=(sport,name,country)=>String(sport||'').toLowerCase()+'::'+canonicalCountry(name,country)+'::'+canonicalCompetition(name,country);
 let competitions=[],teams=[],activeSport=sports.querySelector('[data-sport].active')?.dataset.sport||'all';
 let favoriteCompetitions=[],favoriteTeams=[];
 const load=(name)=>{try{const v=JSON.parse(localStorage.getItem(name)||'[]');return Array.isArray(v)?v:[]}catch{return[]}};
 favoriteCompetitions=load('ec-favorite-competitions').map(v=>String(v));
 favoriteTeams=load('ec-favorite-teams').map(v=>String(v));
 const save=()=>{try{localStorage.setItem('ec-favorite-competitions',JSON.stringify(favoriteCompetitions));localStorage.setItem('ec-favorite-teams',JSON.stringify(favoriteTeams))}catch{}};
 const visibleSport=x=>activeSport==='all'||x.sport===activeSport;
 const chooseSearch=(value,sport,aliases=[])=>{
  const name=String(value||'').trim();if(!name)return;
  if(sport&&activeSport!==sport){activeSport=sport;const tab=[...sports.querySelectorAll('[data-sport]')].find(x=>x.dataset.sport===sport);if(tab)tab.click()}
  window.dispatchEvent(new CustomEvent('ec:competition-select',{detail:{name,sport,aliases}}));
 };
 const renderCompFavorites=()=>{
  const rows=competitions.filter(x=>favoriteCompetitions.includes(x.key));
  compFavList.innerHTML=rows.length?rows.map(x=>'<button type="button" class="ec-market-favorite" data-competition="'+esc(x.name)+'" data-sport="'+esc(x.sport)+'" data-competition-aliases="'+esc(JSON.stringify(x.aliases))+'"><span>★ '+esc(x.flag||'')+' '+esc(x.name)+'</span><small>'+x.count+'</small></button>').join(''):'<div class="ec-market-competition-empty">Utilise ☆ pour enregistrer une compétition.</div>';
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
  compList.innerHTML=rows.length?rows.map(x=>'<div class="ec-market-competition-row"><button type="button" class="ec-market-competition" data-competition="'+esc(x.name)+'" data-sport="'+esc(x.sport)+'" data-competition-aliases="'+esc(JSON.stringify(x.aliases))+'"><span>'+esc(x.flag||'')+' '+esc(x.name)+'</span><small>'+x.count+' matchs · '+esc(x.sourceLabel||'source non précisée')+'</small></button><button type="button" class="ec-market-fav-toggle" data-competition-favorite="'+esc(x.key)+'" aria-label="'+(favoriteCompetitions.includes(x.key)?'Retirer des':'Ajouter aux')+' favoris">'+(favoriteCompetitions.includes(x.key)?'★':'☆')+'</button></div>').join(''):'<div class="ec-market-competition-empty">Aucune compétition à venir pour ce sport.</div>';
  renderCompFavorites();renderTeamFavorites();renderTeamList();
 };
 sports.addEventListener('click',e=>{const tab=e.target.closest('[data-sport]');if(!tab)return;activeSport=tab.dataset.sport||'all';renderCompetitions()});
 teamSearch.addEventListener('input',renderTeamList);
 compList.addEventListener('click',e=>{
  const fav=e.target.closest('[data-competition-favorite]');
  if(fav){const k=fav.dataset.competitionFavorite;favoriteCompetitions=favoriteCompetitions.includes(k)?favoriteCompetitions.filter(x=>x!==k):[...favoriteCompetitions,k];save();renderCompetitions();return}
  const b=e.target.closest('[data-competition]');if(b){let aliases=[];try{aliases=JSON.parse(b.dataset.competitionAliases||'[]')}catch{}chooseSearch(b.dataset.competition,b.dataset.sport,aliases)}
 });
 compFavList.addEventListener('click',e=>{const b=e.target.closest('[data-competition]');if(b){let aliases=[];try{aliases=JSON.parse(b.dataset.competitionAliases||'[]')}catch{}chooseSearch(b.dataset.competition,b.dataset.sport,aliases)}});
 teamList.addEventListener('click',e=>{
  const fav=e.target.closest('[data-team-favorite]');
  if(fav){const k=fav.dataset.teamFavorite;favoriteTeams=favoriteTeams.includes(k)?favoriteTeams.filter(x=>x!==k):[...favoriteTeams,k];save();renderTeamFavorites();renderTeamList();return}
  const b=e.target.closest('[data-team]');if(b)chooseSearch(b.dataset.team,b.dataset.sport);
 });
 fetch('./data/calendar.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('calendar');return r.json()}).then(data=>{
  const cm=new Map(),tm=new Map(),aliasIndex=new Map();
  const now=Date.now();
  const normComp=normalizeCompetition;
  for(const day of(Array.isArray(data.days)?data.days:[]))for(const m of(Array.isArray(day.matches)?day.matches:[])){
   if(String(m.status||'').toLowerCase()!=='upcoming'||!Number.isFinite(Date.parse(m.date))||Date.parse(m.date)<=now)continue;
   const sport=String(m.sport||'').toLowerCase(),competition=String(m.competition||'').trim();if(!competition)continue;
   const country=String(m.country||m.competition_country||m.home_country||m.away_country||'').trim();
   const canonical=canonicalCompetition(competition,country),ck=key(sport,canonical,country);
   const originalAliases=[...new Set([competition,...(Array.isArray(m.competition_aliases)?m.competition_aliases:[])].map(x=>String(x||'').trim()).filter(Boolean))];
   const aliases=originalAliases.map(normComp).filter(Boolean);
   const aliasCountry=canonicalCountry(competition,country);const aliasKeys=aliases.map(a=>sport+'::'+aliasCountry+'::'+a);
   let group=aliasKeys.map(k=>aliasIndex.get(k)).find(Boolean);
   if(!group)group=cm.get(ck);
   if(!group){group={key:ck,name:canonical.replace(/\b\w/g,c=>c.toLocaleUpperCase('fr')),sport,count:0,country,flag:String(m.country_flag||''),aliases:new Set(),sources:new Set(),domains:new Set(),matchIds:new Set()};cm.set(ck,group);}
   if(!group.country&&country)group.country=country;
   if(!group.flag)group.flag=String(m.country_flag||m.home_flag||m.away_flag||'');
   for(const a of [...originalAliases,canonical])group.aliases.add(a);
   for(const k of aliasKeys)aliasIndex.set(k,group);
   const matchId=String(m.id||[m.home,m.away,m.date].join('|'));
   if(!group.matchIds.has(matchId)){group.matchIds.add(matchId);group.count++;}
   for(const source of [...(Array.isArray(m.sources)?m.sources:[]),m.source].filter(Boolean))group.sources.add(String(source));
   for(const domain of (Array.isArray(m.source_domains)?m.source_domains:[]))group.domains.add(String(domain));
   for(const record of (Array.isArray(m.source_records)?m.source_records:[])){
    if(record.source)group.sources.add(String(record.source));
    try{const host=new URL(record.source_url||record.url).hostname.replace(/^www\./,'');if(host)group.domains.add(host)}catch{}
   }
   for(const side of ['home','away']){
    const name=String(m[side]||'').trim();if(!name)continue;
    const tk=key(sport,name,country);if(!tm.has(tk))tm.set(tk,{key:tk,name,sport,country:String(m[side+'_country']||country),flag:String(m[side+'_flag']||''),sportLabel:sport==='football'?'Football':sport==='basketball'?'Basketball':sport||'Sport'});
   }
  }
  competitions=[...new Set(cm.values())].map(g=>({...g,aliases:[...g.aliases],sources:[...g.sources],sourceLabel:[...g.sources].sort((a,b)=>a.localeCompare(b,'fr')).join(', '),domains:[...g.domains]}));
  teams=[...tm.values()].sort((a,b)=>a.name.localeCompare(b.name,'fr'));
  renderCompetitions();
 }).catch(()=>{compList.innerHTML='<div class="ec-market-competition-empty">Calendrier indisponible. Utilise la recherche ou le calendrier complet.</div>';renderCompFavorites();teamFavList.innerHTML='<div class="ec-market-competition-empty">Favoris momentanément indisponibles.</div>';teamList.innerHTML='<div class="ec-market-competition-empty">Liste des équipes indisponible.</div>'});
};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();