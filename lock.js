"use strict";
(async () => {
  const form=document.getElementById('unlock');
  const pin=document.getElementById('pin');
  const intro=document.getElementById('intro');
  const status=document.getElementById('status');
  const forget=document.getElementById('forget');
  const encoded=location.hash.match(/^#setup=([0-9A-Za-z_-]{43})$/);
  if(location.hash.startsWith('#setup='))history.replaceState(null,'',location.pathname);
  if(window.self!==window.top || !window.isSecureContext || !window.crypto?.subtle || !window.DecompressionStream){
    intro.textContent='Open the direct link in a current version of Safari or Chrome.';
    return;
  }
  if('serviceWorker' in navigator)navigator.serviceWorker.register('./cache.js',{scope:'./'}).catch(()=>{});
  const appID='private-reader:'+location.pathname.replace(/index\.html$/,'');
  const encoder = new TextEncoder(), decoder = new TextDecoder();
  let db=null;
  try {
    db=await new Promise((ok,fail)=>{
      const request=indexedDB.open(appID,1);
      request.onupgradeneeded=()=>request.result.createObjectStore('browser');
      request.onsuccess=()=>ok(request.result);
      request.onerror=()=>fail(request.error);
    });
  } catch {}
  function store(op,name,value){
    return new Promise((ok,fail)=>{
      if(!db){fail(Error('No local storage'));return;}
      const tx=db.transaction('browser',op==='get'?'readonly':'readwrite');
      const table=tx.objectStore('browser');
      const req=op==='get'?table.get(name):op==='remove'?table.delete(name):table.put(value,name);
      tx.oncomplete=()=>ok(req.result);
      tx.onabort=()=>fail(tx.error);
    });
  }
  let paired=await store('get','pair').catch(()=>null);
  if(encoded){
    const bytes=Uint8Array.from(atob(encoded[1].replaceAll('-','+').replaceAll('_','/')+'='),c=>c.charCodeAt(0));
    paired=await crypto.subtle.importKey('raw',bytes,'PBKDF2',false,['deriveKey']);
    bytes.fill(0);
    encoded[1]=encoded[0]='';
  }
  if(!paired){
    intro.textContent='Scan your private setup code to pair this browser. Once paired, you can unlock with your PIN.';
    return;
  }
  function concat(a,b){
    const out=new Uint8Array(a.length+b.length);
    out.set(a,0);out.set(b,a.length);return out;
  }
  const fetchBytes=async file=>{
    const r=await fetch(file,{credentials:'omit',referrerPolicy:'no-referrer',mode:'same-origin'});
    if(!r.ok)throw Error('Download failed');
    if(file==='library.dat'||file==='unlock.dat'){
      try{const c=await caches.open('reader:'+new URL('.',location.href).pathname+'v1');await c.put(new URL(file,location.href).href,r.clone());}catch{}
    }
    return new Uint8Array(await r.arrayBuffer());
  };
  function open(data,context,key){
    return crypto.subtle.decrypt({name:'AES-GCM',iv:data.subarray(0,12),additionalData:encoder.encode(context)},key,data.subarray(12));
  }
  async function unlock(code){
    const envelope=await fetchBytes('unlock.dat');
    if(envelope.byteLength!==80)throw Error('Invalid file');
    const wrap=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',
      salt:concat(envelope.subarray(0,20),encoder.encode(code)),iterations:740000},
      paired,{name:'AES-GCM',length:256},false,['decrypt']);
    let raw;
    try{raw=await open(envelope.subarray(20),'reader-v1',wrap);}
    catch{return null;}
    const content=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt','encrypt']);
    new Uint8Array(raw).fill(0);
    return content;
  }
  async function preferences(key){
    let memory=Object.create(null),revision=0;
    try{
      const data=await store('get','prefs');
      if(data)memory=JSON.parse(decoder.decode(await open(data,'preferences',key)));
    }catch{}
    return {
      getItem(k){return memory[k]??null;},
      setItem(k,value){
        memory[k]=String(value);
        const id=++revision;
        const iv=crypto.getRandomValues(new Uint8Array(12));
        const bytes=encoder.encode(JSON.stringify(memory));
        crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode('preferences')},key,bytes)
          .then(buf=>id===revision?store('put','prefs',concat(iv,new Uint8Array(buf))):undefined).catch(()=>{});
      }
    };
  }
  function blob(data,type){return URL.createObjectURL(new Blob([data],{type}));}
  async function start(key){
    const data=await open(await fetchBytes('library.dat'),'library',key);
    const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
    const app=await new Response(stream).json();
    window.preferences=await preferences(key);
    window.libraryCatalog=app.catalog;
    window.libraryBody=app.posts;
    window.libraryText=app.text;
    window.vault={
      manifest:app.manifest,
      async load(name,progress){
        const [type,total,refs]=app.manifest[name];
        const parts=[];let done=0;
        for(const ref of refs){
          if(!/^[a-f0-9]{36}$/.test(ref))throw Error('Invalid object');
          const bytes=await fetchBytes('d/'+ref.slice(0,2)+'/'+ref.slice(2)+'.dat');
          const part=await open(bytes,ref,key);
          done+=part.byteLength;
          if(progress)progress(done/total);
          parts.push(part);
        }
        if(done!==total)throw Error('Invalid length');
        return new Blob(parts,{type});
      }
    };
    const css=document.createElement('link');
    css.rel='stylesheet';css.href=blob(app.css,'text/css');
    await new Promise((ok,fail)=>{css.onload=ok;css.onerror=fail;document.head.appendChild(css);});
    document.body.innerHTML=app.shell;
    document.body.className='';
    const launch=document.createElement('script');
    launch.src=blob(app.program,'text/javascript');
    launch.onload=()=>{URL.revokeObjectURL(launch.src);launch.remove();};
    document.head.appendChild(launch);
  }
  function wipe(event){
    event?.stopPropagation?.();
    document.body.hidden=true;
    document.querySelectorAll('video,audio').forEach(el=>el.pause());
    document.title='Private reader';
    history.replaceState(null,'',location.pathname);
    location.reload();
  }
  forget.onclick=async()=>{
    if(!confirm('Forget this browser and its saved reading positions? You will need your private code to pair it again.'))return;
    await store('remove','pair');await store('remove','prefs');wipe();
  };
  form.hidden=false;
  forget.hidden=!db||!!encoded;
  intro.textContent='Enter your four-digit PIN to unlock.';
  pin.addEventListener('input',()=>{pin.value=pin.value.replace(/\D/g,'').slice(0,4);});
  let busy=false,bad=0;
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if(busy||!/^\d{4}$/.test(pin.value))return;
    busy=true;
    form.setAttribute('aria-busy','true');
    const code=pin.value;pin.value='';pin.disabled=true;
    form.querySelector('button').disabled=true;
    status.textContent='Unlocking…';
    try{
      const key=await unlock(code);
      if(key){
        if(encoded){
          try{await store('put','pair',paired);}
          catch{alert('This browser could not remember the setup. Keep your private code for your next visit.');}
        }
        status.textContent='Opening your library…';
        await start(key);
        let last=Date.now(),hidden=0;
        const playing=()=>[...document.querySelectorAll('.player')].some(e=>!e.paused&&!e.ended);
        const touch=()=>{last=Date.now();};
        for(const name of ['pointerdown','keydown','scroll','touchstart'])window.addEventListener(name,touch,{passive:true});
        document.addEventListener('visibilitychange',()=>{
          if(document.hidden){hidden=Date.now();return;}
          if(hidden && Date.now()-hidden>300000&&!playing()){wipe();return;}
          hidden=0;touch();
        });
        setInterval(()=>{
          if(playing())touch();
          else if(Date.now()-last>900000)wipe();
        },15000);
        window.addEventListener('pageshow',e=>{if(e.persisted)wipe();});
        document.getElementById('lock-now').addEventListener('click',wipe);
        return;
      }
      bad++;
      status.textContent='Couldn’t unlock. Check your PIN and setup link.';
      if(bad>=4)await new Promise(r=>setTimeout(r,Math.min(30000,1000*2**(bad-4))));
    }catch{
      status.textContent='Couldn’t load the library. Check your connection and retry.';
    }
    busy=false;form.removeAttribute('aria-busy');pin.disabled=false;
    form.querySelector('button').disabled=false;pin.focus();
  });
})();
