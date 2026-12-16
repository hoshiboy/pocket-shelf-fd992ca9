"use strict";
const root=new URL(self.registration.scope);
const cacheName='reader:'+root.pathname+'v1';
const shell=['','icon.svg','pin.js','lock.css','key.js','argon2.min.js'];
const list=[...shell,'library.dat','access.dat'];
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const c=await caches.open(cacheName);
    await c.addAll(shell.map(file=>new Request(new URL(file,root).href,{cache:'reload'})));
    await Promise.all(['unlock.dat','lock.js'].map(file=>c.delete(new URL(file,root).href)));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||!req.url.startsWith(root.href))return;
  const path=req.url.slice(root.href.length);
  const file=(path==='?pin'||path==='index.html')?'':path;
  const asset=/^d\/[0-9a-f]{2}\/[0-9a-f]{34}\.dat$/.test(file);
  if(!list.includes(file)&&!asset)return;
  event.respondWith((async()=>{
    const c=await caches.open(cacheName);
    const saved=await c.match(file===''?root.href:req);
    if(saved&&(asset||file.endsWith('.dat')))return saved;
    try{
      const r=await fetch(req,(asset||file.endsWith('.dat'))?{}:{cache:'no-cache'});
      if(r.ok&&r.status===200){
        try{await c.put(req,r.clone());}catch{}
      }
      if(!r.ok&&saved)return saved;
      return r;
    }catch(e){if(saved)return saved;if(asset)return new Response(null,{status:204});throw e;}
  })());
});
