(()=>{'use strict';
const theme=document.createElement('link');theme.rel='stylesheet';theme.href='./assets/ec-professional.css?v=1';document.head.appendChild(theme);
const links=[['./index.html','⌂','Accueil'],['./live.html','●','En direct'],['./calendar.html','▦','Calendrier'],['./analysis.html','▥','Analyses'],['./coupon.html','▤','Coupon'],['./sportscore.html','◈','Scores'],['./status.html','◉','Pilotage'],['./local-ai.html','✦','IA locale']];
const path=location.pathname.split('/').pop()||'index.html';
const header=document.querySelector('.top,header.top,.site-header');const siteNav=document.querySelector('.site-nav');
const make=(href,icon,label)=>{const a=document.createElement('a');a.href=href;a.setAttribute('aria-label',label);a.innerHTML='<span aria-hidden="true">'+icon+'</span><span>'+label+'</span>';if(path===href.replace('./','')){a.classList.add('active');a.setAttribute('aria-current','page')}return a};
const trigger=document.createElement('button');trigger.type='button';trigger.className='ec-menu-trigger';trigger.setAttribute('aria-label','Ouvrir le menu');trigger.setAttribute('aria-expanded','false');trigger.innerHTML='<span class="ec-bars">☰</span><span>Menu</span>';if(header)header.insertBefore(trigger,header.firstChild);else if(siteNav&&siteNav.parentElement)siteNav.parentElement.insertBefore(trigger,siteNav);
const backdrop=document.createElement('div');backdrop.className='ec-drawer-backdrop';
const drawer=document.createElement('aside');drawer.className='ec-drawer';drawer.setAttribute('aria-label','Menu principal');
const head=document.createElement('div');head.className='ec-drawer-head';head.innerHTML='<div class="ec-drawer-brand">EXPERT <span>COUPON</span></div><button type="button" class="ec-drawer-close" aria-label="Fermer le menu">✕</button>';
const label=document.createElement('div');label.className='ec-drawer-label';label.textContent='Navigation principale';
const drawerNav=document.createElement('nav');drawerNav.setAttribute('aria-label','Toutes les rubriques');links.forEach(x=>drawerNav.appendChild(make(...x)));
const note=document.createElement('div');note.className='ec-drawer-note';note.textContent='Analyses indépendantes • Statistiques vérifiées • Pronostics fondés sur les données disponibles.';
drawer.append(head,label,drawerNav,note);document.body.append(backdrop,drawer);
const mobile=document.createElement('nav');mobile.className='ec-mobile-nav';mobile.setAttribute('aria-label','Navigation mobile principale');links.slice(0,5).forEach(x=>{const link=make(...x);link.setAttribute('aria-label',x[2]);link.title=x[2];mobile.appendChild(link)});document.body.appendChild(mobile);
const labelCompetitionFilters=root=>{
 root.querySelectorAll('button[data-competition],button[data-league],button.competition-filter,button.league-filter').forEach(button=>{
  const name=String(button.dataset.competition||button.dataset.league||button.textContent||'').trim();
  if(!name)return;
  let count=Number(button.dataset.matchCount||button.dataset.count);
  if(!Number.isFinite(count)){
   const key=name.toLocaleLowerCase('fr');
   count=[...root.querySelectorAll('[data-competition-name],[data-competition],[data-league]')].filter(node=>String(node.dataset.competitionName||node.dataset.competition||node.dataset.league||'').trim().toLocaleLowerCase('fr')===key).length;
  }
  button.setAttribute('aria-label','Filtrer '+name+(Number.isFinite(count)&&count>0?', '+count+' rencontres':''));
 });
};
labelCompetitionFilters(document);
new MutationObserver(()=>labelCompetitionFilters(document)).observe(document.body,{childList:true,subtree:true});
const close=()=>{document.body.classList.remove('ec-drawer-open');trigger.setAttribute('aria-expanded','false')};
trigger.addEventListener('click',()=>{const open=!document.body.classList.contains('ec-drawer-open');document.body.classList.toggle('ec-drawer-open',open);trigger.setAttribute('aria-expanded',String(open))});
backdrop.addEventListener('click',close);head.querySelector('button').addEventListener('click',close);drawerNav.addEventListener('click',e=>{if(e.target.closest('a'))close()});document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
})();