/* Chip Compass: Offline-Cache. Liefert sofort aus dem Cache und holt im Hintergrund die neueste Version. */
const CACHE='chip-compass-2';
const FILES=['./','index.html','manifest.webmanifest','logo.svg','logo-192.png','logo-512.png','maske-192.png','maske-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  const req=e.request; if(req.method!=='GET'||new URL(req.url).origin!==location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c=>{
    const hit=await c.match(req,{ignoreSearch:true})||(req.mode==='navigate'?await c.match('index.html'):undefined);
    const net=fetch(req).then(r=>{if(r&&r.ok) c.put(req,r.clone()); return r;}).catch(()=>hit);
    return hit||net;
  }));
});
