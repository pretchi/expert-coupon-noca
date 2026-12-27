const CACHE='expert-coupon-shell-v2';
const SHELL=[
 './','./index.html','./calendar.html','./analysis.html','./status.html',
 './local-ai.html','./live.html','./coupon.html','./sportscore.html',
 './assets/expert-coupon-design-system.css','./assets/expert-coupon-theme.css',
 './assets/ec-features.css','./assets/ec-features.js','./assets/ec-gold-refine.css',
 './assets/ec-match-glow.css','./assets/ec-navigation.css','./assets/ec-navigation.js',
 './assets/ec-professional.css','./assets/ec-marketplace.css','./assets/ec-marketplace.js',
 './manifest.webmanifest'
];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==location.origin)return;
 e.respondWith(fetch(e.request).then(r=>{
  if(r.ok&&SHELL.some(p=>u.pathname.endsWith(p.replace('./',''))))caches.open(CACHE).then(c=>c.put(e.request,r.clone()));
  return r;
 }).catch(()=>caches.match(e.request).then(r=>r||caches.match('./index.html'))));
});
