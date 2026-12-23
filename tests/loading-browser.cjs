'use strict';
const {chromium}=require('playwright-core');
const {resolve,sep}=require('node:path');
const assert=require('node:assert/strict');
const root=resolve(__dirname,'..');
const base='https://bingo.test/';
const id='12345678-1234-1234-1234-123456789abc';

require('node:test')('Splash preview, slow iframe, reload and legacy publications',async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try {
    const context=await browser.newContext({viewport:{width:1500,height:940}});
    context.setDefaultTimeout(9000);
    const errors=[];
    context.on('weberror',e=>errors.push(e.error().message));
    let manifest, image, releaseCard, releaseSettings;
    const headers={'Access-Control-Allow-Origin':'*'};
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.pathname==='/functions/v1/read-game'){
        await new Promise(resolve=>{releaseSettings=resolve});
        return route.fulfill({json:manifest,headers});
      }
      if(url.pathname==='/storage/v1/object/cover')return route.fulfill({body:image,headers});
      if(url.href==='https://presentation.invalid/')return route.fulfill({body:'<!doctype html><body></body>',contentType:'text/html'});
      if(!url.href.startsWith(base)||url.pathname.includes('public-releases'))return route.abort();
      if(manifest && url.pathname.endsWith('/apple.png'))await new Promise(resolve=>{releaseCard=resolve});
      const file=resolve(root,'.'+url.pathname);
      if(!file.startsWith(root+sep))return route.abort();
      return route.fulfill({path:file}).catch(()=>route.abort());
    });
    const editor=await context.newPage();
    await editor.goto(base+'bingo.html#appearance');
    await editor.waitForFunction(()=>projectsReady);
    await editor.click('#loading-design summary');
    const scene=editor.frame({url:/game-scene/});
    const cover=scene.locator('#loading-screen');
    const input=editor.locator('[data-art=loading] input');
    await editor.click('#preview-loading');
    await cover.waitFor();
    assert.equal(await cover.innerText(),'Загрузка игры…');
    await editor.selectOption('[name=loadingLabel]','no');
    await scene.waitForFunction(()=>!loadingScreen.textContent);
    await editor.selectOption('[name=loadingLabel]','yes');
    await editor.fill('[name=loadingText]','Готовим карточки');
    await editor.locator('[name=loadingColor]').evaluate(el=>{
      el.value='#64382a';el.dispatchEvent(new Event('input',{bubbles:true}));
    });
    for(const name of ['apple','pear']){
      await input.setInputFiles(resolve(root,'assets/'+name+'.png'));
      await editor.waitForFunction(n=>artwork.loading?.name===n+'.png',name);
      await cover.locator('img').waitFor();
    }
    await editor.click('[data-art=loading] button');
    await cover.locator('img').waitFor({state:'detached'});
    await input.setInputFiles(resolve(root,'assets/pear.png'));
    await cover.locator('img').waitFor();
    assert.equal(await cover.locator('img').evaluate(n=>n.naturalWidth*9===n.naturalHeight*16),true);
    await editor.click('#preview-loading');
    await cover.waitFor({state:'hidden'});
    const packed=await editor.evaluate(async()=>{
      const data=await importProjectFile(await exportProjectFile(captureProject()));
      const file=data.appearance.artwork.loading;
      data.appearance.artwork.loading={$asset:0};
      data.cards=initialCardLibrary();
      data.cards.cards=data.cards.cards.slice(0,16);
      return {image:await mediaAsDataUrl(file),manifest:{format:'bingo-publication',version:1,data,
        assets:[{type:file.type,size:file.size}]},urls:[publicationConfig.url+'/storage/v1/object/cover']};
    });
    image=Buffer.from(packed.image,'base64');
    manifest={manifest:packed.manifest,urls:packed.urls};
    const page=await context.newPage();
    await page.goto('https://presentation.invalid/');
    for(let i=0;i<3;i++){
      if(i===2){
        manifest.urls=[];manifest.manifest.assets=[];
        const a=manifest.manifest.data.appearance;
        delete a.artwork.loading;
        for(const key of ['loadingText','loadingColor','loadingLabel'])delete a.values[key];
      }
      releaseSettings=releaseCard=null;
      if(!i)await page.setContent('<iframe width="740" height="490" src="'+base+'game.html?published='+id+'"></iframe>');
      else {
        const player=page.frame({url:/game\.html/});
        await player.goto(player.url());
      }
      const f=page.frame({url:/game-scene/});
      const splash=f.locator('#loading-screen');
      await splash.waitFor();
      assert.equal(await f.locator('.shell').isVisible(),false);
      assert.equal(await splash.evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(245, 244, 241)');
      await f.waitForFunction(()=>!!document.querySelector('#reset:disabled'));
      for(let attempts=0;!releaseSettings && attempts<100;attempts++)await page.waitForTimeout(20);
      releaseSettings();
      await f.locator('.cell').first().waitFor({state:'attached'});
      if(i!==2)await splash.locator('img').waitFor();
      assert.equal(await splash.innerText(),i===2?'Загрузка игры…':'Готовим карточки');
      assert.equal(await splash.evaluate(n=>getComputedStyle(n).backgroundColor),i===2?'rgb(245, 244, 241)':'rgb(100, 56, 42)');
      await page.waitForTimeout(500);
      assert.equal(await f.locator('#draw').isVisible(),false);
      assert.equal(await f.locator('.cell').first().isVisible(),false);
      releaseCard();
      await splash.waitFor({state:'hidden'});
      assert.equal(await f.locator('.cell img').evaluateAll(nodes=>nodes.length===32&&nodes.every(n=>n.naturalWidth>0)),true);
      assert.equal(await f.locator('#draw').isEnabled(),true);
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
});