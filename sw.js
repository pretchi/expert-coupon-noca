const CACHE='expert-coupon-shell-v3';
const SHELL=[
  './','./index.html','./calendar.html','./analysis.html','./status.html',
  './local-ai.html','./live.html','./coupon.html','./sportscore.html',
  './assets/ec-features.css','./assets/ec-features.js',
  './assets/expert-coupon-design-system.css','./assets/expert-coupon-theme.css',
  './assets/ec-gold-refine.css','./assets/ec-professional.css',
  './assets/ec-navigation.css','./assets/ec-navigation.js',
  './assets/ec-marketplace.css','./assets/ec-marketplace.js','./assets/ec-match-glow.css',
  './manifest.webmanifest'
];
const SHELL_PATHS=new Set(SHELL.map(path=>new URL(path,self.registration.scope).pathname));
const SHELL_PATHS=new Set(SHELL.map(path=>new URL(path,self.location.origin).pathname));
self.addEventListener('install',event=>event.waitUntil(
  caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting())
));
self.addEventListener('activate',event=>event.waitUntil(
  caches.keys()
    .then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key))))
    .then(()=>self.clients.claim())
));
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin||!SHELL_PATHS.has(url.pathname))return;
  event.respondWith(
    fetch(request).then(response=>{
      if(response.ok)caches.open(CACHE).then(cache=>cache.put(request,response.clone()));
      return response;
    }).catch(()=>caches.match(request).then(cached=>cached||caches.match(new URL('./index.html',self.registration.scope).href)))
  );
});
