"use strict";
importScripts('./argon2.min.js');
self.onmessage=async({data})=>{
  try{
    const bytes=await hashwasm.argon2id({
      password:data.code,salt:data.salt,memorySize:65536,
      iterations:4,parallelism:1,hashLength:32,outputType:'binary'
    });
    const key=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['decrypt']);
    bytes.fill(0);
    self.postMessage(key);
  }catch{
    self.postMessage(null);
  }
};
