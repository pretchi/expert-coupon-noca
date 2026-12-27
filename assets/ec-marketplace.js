(()=>{'use strict';
const init=()=>{
 const sports=document.getElementById('sports'),search=document.getElementById('matchSearch'),filters=document.getElementById('filters');
 const dashboard=document.getElementById('dashboard'),stats=document.querySelector('.stats'),bank=document.getElementById('dataBank');
 const heading=document.getElementById('matches-heading'),days=document.getElementById('calendarDays');
 const matchesHeading=document.getElementById('heading')?.parentElement,matches=document.getElementById('matches');
 if(!sports||!search||!matches||sports.closest('.ec-marketplace'))return;
 const shell=document.createElement('section');shell.className='ec-marketplace';shell.setAttribute('aria-label','Explorer les sports et les rencontres');
 const sidebar=document.createElement('aside');sidebar.className='ec-market-sidebar';sidebar.setAttribute('aria-label','Sports et compétitions');
 sidebar.innerHTML='<h2 class="ec-market-side-title"><span>EXPLORER LES SPORTS</span><span aria-hidden="true">⌄</span></h2><div class="ec-market-side-sub">Disciplines</div>';
 const compTitle=document.createElement('div');compTitle.className='ec-market-side-sub';compTitle.textContent='Compétitions disponibles';
 const compList=document.createElement('div');compList.className='ec-market-competition-list';compList.innerHTML='<div class="ec-market-competition-empty">Chargement des compétitions vérifiées…</div>';
 const links=document.createElement('div');links.className='ec-side-links';links.innerHTML='<a href="./calendar.html">▦ Calendrier complet</a><a href="./analysis.html">▥ Analyses disponibles</a>';
 const main=document.createElement('div');main.className='ec-market-main';
 const anchor=sports.parentElement;
 anchor.insertBefore(shell,sports);
 shell.append(sidebar,main);sidebar.append(sports,compTitle,compList,links);
 [search,filters,dashboard,stats,bank,heading,days,matchesHeading,matches].forEach(el=>{if(el)main.appendChild(el)});
 const title=document.createElement('div');title.className='ec-market-side-sub';title.textContent='Espace des rencontres';main.insertBefore(title,search);
 const input=document.getElementById('matchSearchInput');
 compList.addEventListener('click',event=>{
  const button=event.target.closest('[data-competition]');if(!button||!input)return;
  input.value=button.dataset.competition;
  input.dispatchEvent(new Event('input',{bubbles:true}));
  document.getElementById('matches-heading')?.scrollIntoView({behavior:'smooth',block:'start'});
 });
 fetch('./data/calendar.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('calendar');return r.json()}).then(data=>{
  const counts=new Map();
  for(const day of (Array.isArray(data.days)?data.days:[]))for(const m of (Array.isArray(day.matches)?day.matches:[])){
   if(String(m.status||'').toLowerCase()!=='upcoming'||!m.competition)continue;
   const name=String(m.competition).trim();if(!name)continue;
   counts.set(name,(counts.get(name)||0)+1);
  }
  const rows=[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'fr')).slice(0,18);
  compList.innerHTML=rows.length?rows.map(([name,count])=>'<button type="button" class="ec-market-competition" data-competition="'+name.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))+'"><span>'+name.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))+'</span><small>'+count+'</small></button>').join(''):'<div class="ec-market-competition-empty">Aucune compétition à afficher pour le moment.</div>';
 }).catch(()=>{compList.innerHTML='<div class="ec-market-competition-empty">Liste des compétitions indisponible. Utilise la recherche ou le calendrier.</div>'});
};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();