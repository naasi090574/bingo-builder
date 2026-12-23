'use strict';
// Run from repository root with playwright-core and Edge. No production writes.
const {chromium}=require('playwright-core');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const id='12345678-1234-1234-1234-123456789abc',base='https://bingo.test/';
(async()=>{
 const browser=await chromium.launch({channel:'msedge'});
 try {
 const context=await browser.newContext();
 let backup,files={},bytes=0,count=0,total=0,end=0;
 await context.route('**/*',async route=>{
   const url=new URL(route.request().url()),name=url.pathname.slice(1);
   if(!url.href.startsWith(base))return route.abort();
   if(name==='public-releases/'+id+'.json'){
     const body=JSON.stringify(backup);total+=Buffer.byteLength(body);
     return route.fulfill({body,contentType:'application/json'});
   }
   if(name.startsWith('public-releases/media/')){
     const body=files[path.basename(name,'.bin')];
     bytes+=body.length;count++;total+=body.length;
     // Shared 10 Mbit/s simulated media link plus 60 ms latency.
     end=Math.max(Date.now()+60,end)+body.length/1250;
     await new Promise(r=>setTimeout(r,end-Date.now()));
     return route.fulfill({body});
   }
   if (name.includes('itimcyrillic')) await new Promise(r=>setTimeout(r,350));
   const file=path.resolve(name);
   if(!file.startsWith(process.cwd()+path.sep)||!fs.existsSync(file))return route.abort();
   total+=fs.statSync(file).size;
   return route.fulfill({path:file});
 });
 const editor=await context.newPage();
 await editor.goto(base+'bingo.html');
 await editor.waitForFunction(()=>projectsReady);
 await editor.exposeFunction('saveBytes',(hash,b64)=>{files[hash]=Buffer.from(b64,'base64')});
 backup=await editor.evaluate(async id=>{
   const data=structuredClone(captureProject());
   data.settings.size=4;
   Object.assign(data.appearance.values,{drawTitleFont:'itim',drawTitleSize:'27',drawTitleSpacing:'0.5',drawTitleWeight:'bold'});
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
   async function render(src,w,h){
     const img=new Image();img.src=src;await img.decode();
     canvas.width=w;canvas.height=h;ctx.drawImage(img,0,0,w,h);
     return new Promise(r=>canvas.toBlob(r));
   }
   data.cards.cards=data.cards.cards.slice(0,16);
   for(const c of data.cards.cards)c.image=await render(c.image,768,768);
   const art=await render('assets/apple.png',1536,768);
   data.appearance.artwork={panel:art,reset:art.slice(0,art.size,art.type),soundOn:art,soundOff:art};
   const hashes=[],original=window.fetch;
   window.fetch=async (url,{body})=>{
     if(body instanceof FormData){
       const i=Number(new URL(url).pathname.split('/').pop()),blob=body.get('');
       hashes[i]=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
       await window.saveBytes(hashes[i],await mediaAsDataUrl(blob));
       return new Response('');
     }
     const {action,assets,manifest}=JSON.parse(body);
     if(action==='prepare')return Response.json({uploads:assets.map((_,i)=>publicationConfig.url+'/storage/v1/object/'+i),revision:id,publication:{generation:1}});
     return Response.json({manifest,hashes,revision:id,expiresAt:new Date(Date.now()+600000).toISOString()});
   };
   try{return await uploadPublishedProject({data,id},'test',()=>{})}finally{window.fetch=original}
 },id);
 await editor.close();
 console.log('assets',backup.hashes.length,'stored',backup.manifest.assets.reduce((n,a)=>n+a.size,0),'unique',Object.keys(files).length);
 const page=await context.newPage();
 await page.route('https://presentation.invalid/',r=>r.fulfill({body:'<!doctype html><body></body>',contentType:'text/html'}));
 await page.goto('https://presentation.invalid/');
 for(let i=0;i<4;i++){
   await page.setContent('<body></body>');
   if(i%2===0){const tab=await context.newPage();await tab.goto(base+'game.html?published=invalid');await tab.evaluate(()=>caches.delete('bingo-published-media-v1'));await tab.close()}
   total=bytes=count=end=0;
   const start=Date.now();
   await page.setContent('<iframe width="940" height="530" src="'+base+'game.html?published='+id+'"></iframe>');
   const f=page.frame({url:/game-scene/});
   await f.waitForFunction(()=>document.querySelectorAll('.cell img').length===32,null,{timeout:15000});
   const result=await f.evaluate(async()=>{
     const until=performance.now()+15000;
     const nodes=[...document.querySelectorAll('.board,.cell,#draw-slot')];
     const rects=()=>JSON.stringify(nodes.map(n=>n.getBoundingClientRect()));
     const before=rects();let shifted=false;
     while([...document.querySelectorAll('.cell img')].some(n=>!n.naturalWidth)){
       if(performance.now()>until)throw Error("Image timeout");
       await new Promise(requestAnimationFrame);shifted ||= before!==rects();
     }
     await Promise.all([...document.querySelectorAll('.cell img')].map(img=>img.decode()));
     render();return shifted||before!==rects()||nodes.some(n=>!n.isConnected);
   });
   console.log(i%2?'warm':'cold',{ms:Date.now()-start,total,bytes,count,shift:result});
   assert.equal(result,false);
 }
 }finally{await browser.close()}
})();