'use strict';
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { resolve, sep } = require('node:path');
const root = resolve(__dirname, '..');
const id = '12345678-1234-1234-1234-123456789abc';
const base = process.env.BINGO_SITE || 'https://bingo.test/';
const caption = key => '[data-caption="caption:' + key + '"]';
const hit = key => '.caption-hit' + caption(key);
const img = key => '.field-caption' + caption(key) + ' img';

require('node:test')('Player graphics, resize, turns, autosave, copies and Pages fallback', async () => {
  const browser = await chromium.launch({ channel:'msedge' });
  try {
    const context = await browser.newContext({viewport:{width:1600,height:960}});
    context.setDefaultTimeout(process.env.BINGO_SITE ? 45000 : 6000);
    const errors = [];
    context.on('weberror', e => { errors.push(e.error().message); console.error(e.error().message); });
    let backup;
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (!url.href.startsWith(base)) return route.abort();
      const relative = url.href.slice(base.length).split('?')[0];
      if (relative === 'public-releases/' + id + '.json') return route.fulfill({ json:backup });
      if (relative.startsWith('public-releases/media/')) {
        const index = backup.hashes.indexOf(relative.split('/').pop().split('.')[0]);
        return route.fulfill({body:Buffer.from(backup.files[index])});
      }
      if (process.env.BINGO_SITE) return route.continue();
      const path = resolve(root, relative);
      if (path.startsWith(root + sep)) return route.fulfill({path}).catch(() => route.abort());
      return route.abort();
    });
    const page = await context.newPage();
    await page.goto(base + 'bingo.html#appearance');
    await page.waitForFunction(()=>projectsReady);
    const scene = page.frameLocator('[data-game-src]');
    const game = () => page.frame({url:/game-scene/});
    const loc = selector => page.locator(selector);
    const geometry = frame => frame.evaluate(()=>[...document.querySelectorAll('.board,.cell')].map(n=>{
      const {x,y,width,height}=n.getBoundingClientRect();
      return [x,y,width,height];
    }));
    const waitImg = (frame,key,w) => frame.waitForFunction(([sel,width]) =>
      document.querySelector(sel)?.naturalWidth === width,[img(key),w]);
    async function select(key) {
      await scene.locator(hit(key)).click();
      await page.waitForFunction(k=>selectedControl === 'caption:'+k,key);
      assert.equal(await scene.locator('[data-corner]:visible').count(),4);
    }
    async function upload(key,art,w) {
      const mode=loc('[name="'+art+'Mode"]');
      await mode.selectOption('image');
      const input=loc('[data-art="'+art+'"] input');
      const buffer=Buffer.from(await page.evaluate(width=>{
        const c=document.createElement('canvas');
        c.width=width;c.height=100;
        c.getContext('2d').fillRect(4,4,width-8,92);
        return c.toDataURL().split(',')[1];
      },w),'base64');
      await input.setInputFiles({name:art+'.png',mimeType:'image/png',buffer});
      await waitImg(game(),key,w);
      await loc('#image-dimensions').waitFor();
    }
    await select('player1');
    const before=await geometry(game());
    await upload('player1','player1',401);
    await loc('[data-coordinate=width]').fill('130');
    assert.equal(await loc('[data-coordinate=height]').inputValue(),'130');
    await loc('#keep-ratio').uncheck();
    await loc('[data-coordinate=height]').fill('80');
    await game().waitForFunction(()=>positions['caption:player1Image']?.height===.8);
    assert.equal(await loc('[data-coordinate=width]').inputValue(),'130');
    const grip=scene.locator(hit('player1')+' [data-corner=se]');
    const box=await grip.boundingBox();
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
    await page.mouse.down();
    await page.mouse.move(box.x+22,box.y+13,{steps:5});
    await page.mouse.up();
    await page.waitForFunction(()=>controlLayout['caption:player1Image'].width>1.3);
    await loc('#reset-position').click();
    await page.waitForFunction(()=>!controlLayout['caption:player1Image']);
    await loc('[data-graphic=player1] [type=checkbox]').check();
    await scene.locator(hit('player1')).waitFor({state:'detached'});
    await loc('[data-graphic=player1] [type=checkbox]').uncheck();
    await select('player2');
    await upload('player2','player2',402);
    await select('placeholder');
    await upload('placeholder','placeholder',103);
    await select('badge1');
    await upload('badge1','badgeActive',410);
    await loc('[data-coordinate=scale]').fill('125');
    await loc('[data-coordinate=x]').fill('20');
    await loc('#caption-variant').selectOption('idle');
    await upload('badge1','badgeIdle',420);
    assert.equal(await loc('[data-coordinate=scale]').inputValue(),'100');
    assert.equal(await loc('[data-coordinate=x]').inputValue(),'20');
    await loc('#caption-variant').selectOption('active');
    await waitImg(game(),'badge1',410);
    await page.waitForFunction(()=>selectedPosition.scale===1.25);
    await loc('#caption-variant').selectOption('idle');
    await waitImg(game(),'badge2',420);
    await loc('[name=badgeScope]').selectOption('individual');
    for(const n of [1,2]) {
      await select('badge'+n);
      for(const [variant,w] of [['Active',430+n],['Idle',440+n]]) {
        await loc('#caption-variant').selectOption(variant.toLowerCase());
        await upload('badge'+n,'badge'+n+variant,w);
      }
    }
    await loc('#play-layout').check();
    await waitImg(game(),'badge1',431);
    await waitImg(game(),'badge2',442);
    assert.equal(await scene.locator('.layout-handle,.preview-selected').count(),0);
    assert.deepEqual(await geometry(game()),before);
    await page.evaluate(()=>draftWrite);
    await page.reload();
    await page.waitForFunction(()=>projectsReady);
    await waitImg(game(),'badge1',431);
    await waitImg(game(),'placeholder',103);
    await page.evaluate(()=>saveCurrentProject(false));
    await loc('a[href="#projects"]').click();
    await page.getByText('Создать копию',{exact:true}).first().click();
    await page.waitForFunction(()=>savedProjects.length===2);
    assert.equal(await page.evaluate(()=>Object.keys(savedProjects[1].data.appearance.artwork).length),9);
    backup=await page.evaluate(async id=>{
      // Exercise the real publication packer against a local test transport.
      const files=[], hashes=[];
      const original=window.fetch;
      window.fetch=async (url,{body})=>{
        if(body instanceof FormData){
          const index=Number(new URL(url).pathname.split('/').pop());
          const bytes=await body.get('').arrayBuffer();
          files[index]=[...new Uint8Array(bytes)];
          hashes[index]=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
          return new Response('');
        }
        const {action,assets,manifest}=JSON.parse(body);
        if(action==='prepare') return Response.json({uploads:assets.map((_,i)=>publicationConfig.url+'/storage/v1/object/'+i),revision:id,publication:{generation:1}});
        return Response.json({manifest,revision:id,hashes,files,expiresAt:new Date(Date.now()+60000).toISOString()});
      };
      try { return await uploadPublishedProject(savedProjects[0],'test',()=>{}); }
      finally { window.fetch=original; }
    },id);
    const embed=await context.newPage();
    await embed.goto(base+'game-stage.js');
    await embed.setContent('<iframe width="740" height="490" src="'+base+'game.html?published='+id+'"></iframe>');
    await embed.frameLocator('iframe').frameLocator('#scene').locator(img('placeholder')).waitFor();
    const live=embed.frame({url:/game-scene/});
    for(const [key,w] of [['player1',401],['player2',402],['badge1',431],['badge2',442]]) await waitImg(live,key,w);
    assert.deepEqual(await geometry(live),before);
    await live.evaluate(()=>{
      game.tasksEnabled=false;
      game.decks[0]=[game.boards[0][0].card];
      document.querySelector('#draw').click();
    });
    await live.locator(img('placeholder')).waitFor({state:'detached'});
    // Inspect both indicators in the click task itself, before timers can run.
    assert.deepEqual(await live.evaluate(()=>{
      document.querySelector('.player-1 .cell').click();
      return [document.querySelector('#turn-notice') === null, drawButton.disabled,
        ...[...boards.children].map(board=>[board.classList.contains('active'),board.querySelector('.badge').textContent])];
    }),[true,false,[false,'Ожидает ход'],[true,'Сейчас ходит']]);
    await waitImg(live,'badge1',441);
    await waitImg(live,'badge2',432);
    const marker=await live.locator(img('badge1')).evaluate(node=>node.getBoundingClientRect().x + node.getBoundingClientRect().width/2);
    assert.ok(Math.abs(marker-256)<.1);
    assert.deepEqual(await geometry(live),before);
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
});
