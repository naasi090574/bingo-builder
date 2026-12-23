'use strict';
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge'});
 try {
 const context=await browser.newContext({viewport:{width:1440,height:900}});
 await context.addInitScript(()=>{
   if (!location.pathname.endsWith('/game-scene.html') || !location.search.includes('published=')) return;
   window.coverCheck={hiddenFrames:0,earlyReveal:false};
   function inspectFrame(){
     const shell=document.querySelector('.shell');
     if(shell && getComputedStyle(shell).visibility==='visible'){
       const cards=[...document.querySelectorAll('.cell img')];
       window.coverCheck.earlyReveal=document.querySelectorAll('.board').length!==2 ||
         cards.some(img=>!img.naturalWidth) || !document.querySelector('#loading-screen');
       return;
     }
     if(shell)window.coverCheck.hiddenFrames++;
     requestAnimationFrame(inspectFrame);
   }
   requestAnimationFrame(inspectFrame);
 });
 const page=await context.newPage();
 let t,media=0,bytes=0,start;
 const host=process.env.GENIALLY_URL;
 page.on('request',req=>{if(req.url().includes('game.html?published='))start=Date.now()});
 page.on('response',async r=>{
   if(r.url().includes('public-releases/')&&r.url().includes('.json'))console.log('pages',r.status());
   if(r.url().includes('/functions/v1/read-game'))console.log('cloud',r.status(),Date.now()-start);
   if(/storage\/v1\/object|public-releases\/media/.test(r.url())&&r.ok()){
     const len=Number(r.headers()['content-length'])||(await r.body().catch(()=>[])).length;
     media++;bytes+=len;
   }
 });
 await page.goto(host,{waitUntil:'domcontentloaded',timeout:45000});
 await page.getByText('Page 1 of 2',{exact:true}).first().waitFor({state:'attached',timeout:8000}).catch(()=>{});
 await page.waitForTimeout(3500);
 await page.mouse.click(931,795);
 for(let i=0;i<2;i++){
   if(i){media=bytes=0;const game=page.frame({url:/game.html\?published=/});await game.goto(game.url(),{waitUntil:'commit'})}
   const root=page.frameLocator('iframe[src*="game.html?published"]').first().frameLocator('#scene');
   await root.locator('.cell img').first().waitFor({timeout:60000});
   t=Date.now()-start;
   const f=page.frame({url:/game-scene.html\?published=/});
   console.log('version',new URL(f.url()).searchParams.get('sceneVersion'));
   await f.evaluate(()=>{
     const nodes=[...document.querySelectorAll('.board,.cell,#draw-slot')];
     const geometry=()=>JSON.stringify(nodes.map(n=>n.getBoundingClientRect()));
     const initial=geometry();
     window.shifted=false;
     function check(){
       if(!window.shifted && geometry()!==initial)window.shifted=nodes.map((n,i)=>[n.className,JSON.parse(initial)[i],n.getBoundingClientRect().toJSON()]).filter(([,a,b])=>JSON.stringify(a)!==JSON.stringify(b)).slice(0,3);
       window.shifted ||= nodes.some(n=>!n.isConnected);
       if(!window.done) requestAnimationFrame(check);
     }
     check();
   });
   await f.waitForFunction(()=>[...document.querySelectorAll('.cell img,.field-caption img,.board-avatar img')].every(n=>n.naturalWidth),null,{timeout:45000});
   await f.locator('#loading-screen').waitFor({state:'hidden'});
   const check=await f.evaluate(()=>window.coverCheck);
   console.log('cover',check);
   assert.equal(check.earlyReveal,false);
   const shifted=await f.evaluate(()=>{window.done=true;return window.shifted});
   assert.equal(shifted,false,JSON.stringify(shifted));
   console.log(i,'boards',t,'ready',Date.now()-start,'media',media,'bytes',bytes,await f.evaluate(()=>[document.querySelectorAll('.cell img').length,performance.getEntriesByType('resource').reduce((n,r)=>n+r.transferSize,0)]));
   await page.waitForTimeout(1100);
 }
 }finally{await browser.close()}
})();
