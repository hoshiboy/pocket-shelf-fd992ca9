"use strict";
const root=new URL(self.registration.scope);
const cacheName='reader:'+root.pathname+'v1';
const list=['','icon.svg','lock.js','lock.css','library.dat','unlock.dat'];
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const c=await caches.open(cacheName);
    await c.addAll(['','icon.svg','lock.js','lock.css'].map(file=>new URL(file,root).href));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||!req.url.startsWith(root.href))return;
  const file=req.url.slice(root.href.length);
  const asset=/^d\/[0-9a-f]{2}\/[0-9a-f]{34}\.dat$/.test(file);
  if(!list.includes(file)&&!asset)return;
  event.respondWith((async()=>{
    const c=await caches.open(cacheName);
    const saved=await c.match(req);
    if(saved&&(asset||file.endsWith('.dat')))return saved;
    try{
      const r=await fetch(req);
      if(r.ok&&r.status===200){
        try{await c.put(req,r.clone());}catch{}
      }
      if(!r.ok&&saved)return saved;
      return r;
    }catch(e){if(saved)return saved;throw e;}
  })());
});
