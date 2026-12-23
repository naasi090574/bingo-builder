'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const {webcrypto,createHash}=require('node:crypto');
const hash=data=>createHash('sha256').update(data).digest('hex');
const id='12345678-1234-1234-1234-123456789abc';

for (const mode of ['normal','corrupt','blocked','older']) {
  test('Public image variants, duplicate references and cache: '+mode,async()=>{
    const original='original', small='webp', urls=[], store=new Map();
    const cache={
      match:async key=>store.get(key)?.clone(),
      put:async (key,r)=>store.set(key,r.clone()),
      keys:async ()=>[...store.keys()],
    };
    const manifest={format:'bingo-publication',version:1,
      assets:[0,1].map(()=>({type:'image/png',size:original.length})),
      data:{images:[{$asset:0},{$asset:1}]}};
    const webp={hash:hash(small),size:small.length,type:'image/webp'};
    const cloud='https://cloud.test/storage/v1/object/sign/game-publications/'+id+'/'+id+'/';
    const ctx=vm.createContext({crypto:webcrypto,Response,Blob,URL,URLSearchParams,AbortController,setTimeout,clearTimeout,
      document:{currentScript:{src:'https://test.invalid/publication-client.js'}},
      location:{pathname:'/',search:''},validateProjectData:x=>x,
      publicationConfig:{url:'https://cloud.test',publishableKey:'sb_publishable_test'},
      caches:{open:async()=>{if(mode==='blocked')throw Error('disabled');return cache}},
      fetch:async url=>{
        if(url.pathname.endsWith('.json'))return Response.json({manifest,hashes:[hash(original),hash(original)],
          webp:[webp,webp],revision:mode==='older'?id.replace('12','99'):id,expiresAt:new Date(Date.now()+60000).toISOString()});
        urls.push(url.pathname);
        return new Response(url.pathname.includes(hash(small))?(mode==='corrupt'?'oops':small):original);
      },live:{manifest,urls:[cloud+'0',cloud+'1']}});
    vm.runInContext(fs.readFileSync(require.resolve('../publication-client.js'),'utf8'),ctx);
    const run=()=>vm.runInContext("readPublishedProject('"+id+"',live).then(loadPublishedMedia)",ctx);
    for(let i=0;i<2;i++){
      const {images}=await run();
      for(const blob of images)assert.equal(await blob.text(),['normal','blocked'].includes(mode)?small:original);
    }
    assert.equal(urls.length,{normal:1,blocked:2,corrupt:3,older:2}[mode]);
  });
}