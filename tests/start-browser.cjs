'use strict';
const {chromium}=require('playwright-core');
const {resolve,sep}=require('node:path');
const assert=require('node:assert/strict');
const root=resolve(__dirname,'..');
const base=process.env.BINGO_SITE || 'https://bingo.test/';
require('node:test')('Game starts and restarts without optional graphics or unrelated task downloads',async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try {
    const context=await browser.newContext();
    const faults=[];
    for (const failure of ['canvas','victory.js','memory-game.js']) {
      const page=await context.newPage();
      page.setDefaultTimeout(process.env.BINGO_SITE ? 45000 : 4000);
      page.on('pageerror',err=>faults.push([failure,err.message]));
      if(failure==='canvas') await page.addInitScript(()=>{
        HTMLCanvasElement.prototype.getContext=()=>null;
      });
      await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(!url.href.startsWith(base)||url.pathname.endsWith('/'+failure)) return route.abort();
        if(process.env.BINGO_SITE) return route.continue();
        const path=resolve(root,url.pathname.slice(1));
        if(path.startsWith(root+sep)) return route.fulfill({path}).catch(()=>route.abort());
        return route.abort();
      });
      await page.goto(base+'game.html');
      const scene=page.frame({url:/game-scene/});
      try {
        await scene.waitForFunction(()=>game && boards.children.length===2);
        await scene.evaluate(()=>{
          game.tasksEnabled=false;
          game.decks[0]=[game.boards[0][0].card];
          drawButton.click();
          boards.querySelector('.cell').click();
        });
        assert.equal(await scene.evaluate(()=>game.player),1);
        await scene.evaluate(()=>{
          for(let i=0;i<game.size-1;i++) game.boards[1][i].marked=true;
          game.decks[1]=[game.boards[1][game.size-1].card];
          drawButton.click();
          boards.children[1].querySelectorAll('.cell')[game.size-1].click();
        });
        assert.equal(await scene.evaluate(()=>game.outcome?.winner===1 && status.dataset.message==='win'),true);
        await scene.locator('#reset').click();
        assert.equal(await scene.evaluate(()=>game.player===0 && !!drawSlot.querySelector('.placeholder') && !!status.textContent),true);
      } catch(e) {
        faults.push([failure,e.message,await scene.locator('.board').count()]);
      }
      await page.close();
    }
    assert.deepEqual(faults,[]);
  } finally {await browser.close();}
});
