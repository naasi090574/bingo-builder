'use strict';
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { resolve, sep } = require('node:path');
const root = resolve(__dirname, '..');
const id = '12345678-1234-1234-1234-123456789abc';
const base = process.env.BINGO_SITE || 'https://bingo.test/';
require('node:test')('Victory radios, all board sizes, custom font, placement and embedded publication', async () => {
  const browser = await chromium.launch({ channel:'msedge' });
  try {
    const context = await browser.newContext({viewport:{width:1600,height:960}});
    context.setDefaultTimeout(process.env.BINGO_SITE ? 45000 : 7000);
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
    await page.goto(base + 'bingo.html');
    await page.waitForFunction(()=>projectsReady);
    const scene = page.frameLocator('[data-game-src]');
    const game = () => page.frame({url:/game-scene/});
    const loc = selector => page.locator(selector);
    const geometry = frame => frame.evaluate(async ()=>{
      await document.fonts.ready;
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      return [...document.querySelectorAll('.board,.cell,.board-avatar,.board-heading h2,.badge,.draw-panel,.draw-slot,#game-title')]
        .map(n=>{const {x,y,width,height}=n.getBoundingClientRect();return [x,y,width,height]});
    });
    const box=frame=>frame.locator('#rule-control').evaluate(n=>{
      const {x,y,width,height}=n.getBoundingClientRect();
      return [x,y,width,height].map(v=>Math.round(v*1000)/1000);
    });
    const style=frame=>frame.evaluate(()=>{
      const a=getComputedStyle(ruleChoices),b=getComputedStyle(ruleRadios[0]);
      return [a.fontFamily,a.fontSize,a.letterSpacing,a.color,a.rowGap,b.width,b.borderColor,
        getComputedStyle(ruleRadios[0].parentNode).columnGap,a.getPropertyValue('--RadioActive')];
    });
    async function switchModes(frame) {
      const group=()=>frame.locator('#rule-label,.rule-row,.rule-row input').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()));
      const initial=await geometry(frame), rect=await box(frame), parts=await group();
      for(const mode of ['full','line']){
        const radio=frame.locator('#rule-'+mode);
        await (mode==='full'?frame.locator('#rule-full + span'):radio).click();
        await frame.waitForFunction(m=>game.mode===m,mode);
        assert.equal(await radio.isChecked(),true);
        assert.equal(await frame.locator('.rule-row input:checked').count(),1);
        assert.deepEqual(await geometry(frame),initial);
        assert.deepEqual(await box(frame),rect);
        assert.deepEqual(await group(),parts);
      }
    }
    for (const n of [0,1]) await loc('[data-player-avatar="'+n+'"] input').setInputFiles(resolve(root,'assets/apple.png'));
    await game().waitForFunction(()=>document.querySelectorAll('.board-avatar').length===2);
    await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    await page.evaluate(()=>{form.elements.victory.value='vertical';applySettings();});
    await game().waitForFunction(()=>game.mode==='vertical' && ruleRadios.every(n=>!n.checked));
    await game().locator('#rule-full + span').click();
    await game().waitForFunction(()=>game.mode==='full' && ruleRadios[0].checked);
    await page.evaluate(()=>{form.elements.victory.value='line';applySettings();});
    await game().waitForFunction(()=>game.mode==='line' && ruleRadios[1].checked);
    await game().locator('#rule-label').click();
    await page.waitForFunction(()=>selectedControl==='label');
    assert.equal(await loc('#rule-fields').isVisible(),false);
    const untouched=await geometry(game());
    for(const key of ['avatar1','avatar2','reset','sound','draw']){
      const handle=scene.locator('.layout-handle[data-control="'+key+'"]');
      await handle.click({position:{x:4,y:4}});
      await page.waitForFunction(k=>selectedControl===k,key);
      assert.equal(await handle.locator('[data-corner]:visible').count(),4);
      assert.equal(await game().evaluate(k=>!!positions[k],key),false);
    }
    await scene.locator('[data-control=avatar1]').click();
    await page.waitForFunction(()=>selectedControl==='avatar1');
    await loc('[data-coordinate=scale]').fill('90.5');
    await game().waitForFunction(()=>positions.avatar1Round?.scale===.905);
    await loc('#reset-position').click();
    await game().waitForFunction(()=>!positions.avatar1Round);
    await scene.locator('.cell').first().click({force:true,position:{x:6,y:6}});
    await page.waitForFunction(()=>selectedControl==='part:cell:0');
    assert.equal(await scene.locator('.part-hit [data-corner]:visible').count(),4);
    assert.deepEqual(await geometry(game()),untouched);
    const corner=scene.locator('.part-hit [data-corner=se]');
    await corner.hover();
    const pt=await corner.boundingBox();
    await page.mouse.down();
    await page.mouse.move(pt.x-8,pt.y-8,{steps:4});
    await page.mouse.up();
    await page.waitForFunction(()=>controlLayout['part:cell:0']?.scale<1);
    await loc('#reset-position').click();
    await game().waitForFunction(()=>!positions['part:cell:0']);
    assert.deepEqual(await geometry(game()),untouched);
    await scene.locator('.rule-hit').click();
    await loc('#rule-fields').waitFor();
    await loc('#caption-switch').click();
    await page.waitForFunction(()=>selectedControl==='label');
    await loc('#caption-switch').click();
    await page.waitForFunction(()=>selectedControl==='rule');
    const before=await geometry(game());
    const field = name=>loc('#caption-fields [data-field="'+name+'"]');
    assert.equal(await scene.locator('.rule-row:visible').count(),2);
    assert.ok(await game().evaluate(()=> {
      const [a,b]=ruleRadios.map(n=>n.getBoundingClientRect());
      return a.x===b.x && a.bottom<b.top && document.querySelector('#rule-label').getBoundingClientRect().bottom<=a.top;
    }));
    const chooser=page.waitForEvent('filechooser');
    await loc('#caption-upload').click();
    await (await chooser).setFiles(resolve(root,'assets/fonts/Sol-Kol.ttf'));
    await page.waitForFunction(()=>fieldCaptions.rule?.Font?.startsWith('bingoFont'));
    await field('Weight').selectOption('bold');
    for(const [name,value] of Object.entries({Size:'21',Spacing:'1',Color:'#fffabc',
      RadioSize:'18.5',RadioActive:'#12fabc',RadioBorder:'#fab123',RadioGap:'8.5',RowGap:'3.5'})) await field(name).fill(value);
    const manual=loc('[data-coordinate=scale] + .range-value input');
    await manual.fill('105,5');
    await manual.press('Enter');
    await game().waitForFunction(()=>positions.rule?.scale===1.055);
    const grip=scene.locator('.rule-hit [data-corner=se]');
    const drag = async (target,dx,dy)=>{
      await target.hover();
      const bounds=await target.boundingBox();
      await page.mouse.down();
      await page.mouse.move(bounds.x+bounds.width/2+dx,bounds.y+bounds.height/2+dy,{steps:5});
      await page.mouse.up();
    };
    await drag(grip,20,6);
    await page.waitForFunction(()=>controlLayout.rule.scale>1.055);
    await drag(scene.locator('.rule-hit'),90,10);
    await page.waitForFunction(()=>controlLayout.rule.x>.6);
    assert.deepEqual(await geometry(game()),before);
    const expected=await style(game()), moved=await box(game());
    assert.match(expected[0],/bingoFont/);
    assert.equal(expected[1],'21px');
    assert.deepEqual(expected.slice(2),['1px','rgb(255, 250, 188)','3.5px','18.5px','rgb(250, 177, 35)','8.5px','#12fabc']);
    await loc('#play-layout').check();
    await game().waitForFunction(()=>!editingLayout);
    assert.deepEqual(await geometry(game()),before);
    assert.deepEqual(await box(game()),moved);
    const sizes=new Map();
    for(const n of [2,3,4,5]){
      await page.evaluate(n=>{form.elements.size.value=n; applySettings();projectChanged();},n);
      await game().waitForFunction(n=>document.querySelectorAll('.cell').length===2*n*n,n);
      await loc('#edit-layout').check();
      await game().waitForFunction(()=>editingLayout);
      sizes.set(n,await geometry(game()));
      await loc('#play-layout').check();
      await game().waitForFunction(()=>!editingLayout);
      assert.deepEqual(await geometry(game()),sizes.get(n));
      await switchModes(game());
    }
    await game().locator('#rule-line').press('ArrowUp');
    await game().waitForFunction(()=>game.mode==='full');
    await page.evaluate(()=>draftWrite);
    await page.reload();
    await page.waitForFunction(()=>projectsReady);
    await game().waitForFunction(()=>positions.rule && game?.size===5);
    const restored=await geometry(game());
    assert.deepEqual(await style(game()),expected);
    assert.deepEqual(await box(game()),moved);
    await page.evaluate(()=>saveCurrentProject(false));
    const [popup]=await Promise.all([page.waitForEvent('popup'),loc('.launch').click()]);
    await popup.waitForLoadState();
    const separate=popup.frame({url:/game-scene/});
    await separate.waitForFunction(()=>positions.rule && game?.size===5 && document.querySelectorAll('.board-avatar').length===2);
    assert.deepEqual(await geometry(separate),restored);
    assert.deepEqual(await box(separate),moved);
    await popup.close();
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
    for (const [n, layout] of sizes) {
      backup.manifest.data.settings.size=n;
      await embed.setContent('<iframe width="740" height="490" src="'+base+'game.html?published='+id+'"></iframe>');
      await embed.frameLocator('iframe').frameLocator('#scene').locator('.board-avatar').first().waitFor();
      const live=embed.frame({url:/game-scene/});
      assert.deepEqual(await geometry(live),layout);
      assert.deepEqual(await box(live),moved);
      assert.deepEqual(await style(live),expected);
      await switchModes(live);
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
});
