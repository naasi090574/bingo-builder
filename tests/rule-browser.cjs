'use strict';
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { resolve, sep } = require('node:path');
const root = resolve(__dirname, '..');
const id = '12345678-1234-1234-1234-123456789abc';
const base = process.env.BINGO_SITE || 'https://bingo.test/';
require('node:test')('Victory menu, all board sizes, custom font, placement and embedded publication', async () => {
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
      return [...document.querySelectorAll('.board,.cell,.board-avatar,.board-heading h2,.badge,.draw-panel,.draw-slot,#game-title,#rule-label')]
        .map(n=>{const {x,y,width,height}=n.getBoundingClientRect();return [x,y,width,height]});
    });
    const button = frame => frame.locator('#rule-button');
    const box = frame => button(frame).evaluate(n=>{
      const {x,y,width,height}=n.getBoundingClientRect();
      return [x,y,width,height].map(v=>Math.round(v*1000)/1000);
    });
    const style = frame => button(frame).evaluate(n=>{
      const css=getComputedStyle(n);
      return [css.fontFamily,css.fontSize,css.color,css.fontWeight,css.letterSpacing,css.backgroundColor,
        css.borderColor,css.borderWidth,css.borderRadius,css.boxShadow,getComputedStyle(n,'::after').borderRightColor,css.textAlign];
    });
    async function checkCenter(frame) {
      const centered=await button(frame).evaluate(n=>{
        const rect=n.getBoundingClientRect(), span=n.firstElementChild;
        const line=span.getBoundingClientRect();
        const range=document.createRange();
        range.selectNodeContents(span);
        const text=range.getBoundingClientRect();
        const arrow=getComputedStyle(n,'::after');
        return getComputedStyle(span).textAlign==='center' &&
          Math.abs(line.top+line.bottom-rect.top-rect.bottom)<.1 &&
          Math.abs(text.left+text.right-rect.left-rect.right)<1 &&
          arrow.position==='absolute' && parseFloat(arrow.right)<=10;
      });
      assert.equal(centered,true);
    }
    async function switchModes(frame) {
      const initial=await geometry(frame), rect=await box(frame);
      for(const mode of ['full','line']){
        await button(frame).click();
        await frame.locator('#rule-options').waitFor();
        assert.deepEqual(await geometry(frame),initial);
        assert.equal(await frame.evaluate(()=>{
          const a=getComputedStyle(ruleButton),b=getComputedStyle(ruleOptions);
          return b.textAlign==='center' && b.borderColor==='rgb(195, 139, 80)' && b.borderRadius==='12px' &&
            getComputedStyle(ruleItems.find(n=>n.getAttribute('aria-selected')==='true')).backgroundColor==='rgb(242, 220, 189)' &&
            ['fontFamily','fontSize','fontWeight','letterSpacing'].every(k=>a[k]===b[k]);
        }),true);
        await frame.locator('#rule-'+mode).click();
        await frame.waitForFunction(m=>game.mode===m,mode);
        assert.deepEqual(await geometry(frame),initial);
        assert.deepEqual(await box(frame),rect);
      }
    }
    for (const n of [0,1]) await loc('[data-player-avatar="'+n+'"] input').setInputFiles(resolve(root,'assets/apple.png'));
    await game().waitForFunction(()=>document.querySelectorAll('.board-avatar').length===2);
    await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    await game().locator('#rule-label').click();
    await page.waitForFunction(()=>selectedControl==='label');
    assert.equal(await loc('#rule-fields').isVisible(),false);
    const untouched=await geometry(game());
    for(const key of ['label','avatar1','avatar2','reset','sound','draw']){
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
    const before=await geometry(game());
    const field = name=>loc('#caption-fields [data-field="'+name+'"]');
    await checkCenter(game());
    await loc('#caption-variant').selectOption('full');
    await game().waitForFunction(()=>ruleButton.title===victoryLabels.full);
    await checkCenter(game());
    await loc('#caption-variant').selectOption('line');
    const original=await box(game());
    for (const alignment of ['left','right']) {
      await field('BoxAlign').selectOption(alignment);
      await game().waitForFunction(a=>getComputedStyle(ruleButton.firstElementChild).textAlign===a,alignment);
      assert.deepEqual(await box(game()),original);
    }
    await field('BoxFrame').selectOption('off');
    await game().waitForFunction(()=>getComputedStyle(ruleButton).borderStyle==='none');
    assert.deepEqual(await box(game()),original);
    await field('BoxFrame').selectOption('on');
    await loc('#ginger-menu').click();
    await scene.locator('#rule-options').waitFor();
    await game().waitForFunction(()=>getComputedStyle(ruleOptions).borderColor==='rgb(195, 139, 80)' && getComputedStyle(ruleItems[0]).textAlign==='center');
    await scene.locator('.rule-hit').click();
    await scene.locator('#rule-options').waitFor({state:'hidden'});
    await loc('#preview-menu').click();
    await scene.locator('#rule-options').waitFor();
    await loc('#preview-menu').click();
    await scene.locator('#rule-options').waitFor({state:'hidden'});
    const chooser=page.waitForEvent('filechooser');
    await loc('#caption-upload').click();
    await (await chooser).setFiles(resolve(root,'assets/fonts/Sol-Kol.ttf'));
    await page.waitForFunction(()=>fieldCaptions.rule?.Font?.startsWith('bingoFont'));
    await field('Weight').selectOption('bold');
    for(const [name,value] of Object.entries({Size:'21',Spacing:'1',Color:'#fffabc',BoxFill:'#331155',BoxOpacity:'86',
      BoxBorder:'#fab123',BoxBorderOpacity:'70',BoxThickness:'3',BoxRadius:'13',BoxArrow:'#12fabc',
      BoxShadowOpacity:'66',BoxShadow:'#110022',BoxBlur:'7',BoxOffset:'4'})) await field(name).fill(value);
    const manualWidth=loc('[data-coordinate=width] + .range-value input');
    await manualWidth.fill('120,3');
    await manualWidth.press('Enter');
    await loc('[data-coordinate=height]').fill('150.5');
    await game().waitForFunction(()=>positions.rule?.height===1.505 && positions.rule.width===1.203);
    assert.deepEqual(await geometry(game()),before);
    const previous=await box(game());
    assert.ok(previous[2]>400 && previous[3]>45);
    const grip=scene.locator('.rule-hit [data-corner=se]');
    const drag = async (target,dx,dy)=>{
      await target.hover();
      const bounds=await target.boundingBox();
      await page.mouse.down();
      await page.mouse.move(bounds.x+bounds.width/2+dx,bounds.y+bounds.height/2+dy,{steps:5});
      await page.mouse.up();
    };
    await drag(grip,20,6);
    await page.waitForFunction(()=>controlLayout.rule.width>1.203 && controlLayout.rule.height>1.505);
    const resized=await box(game());
    await drag(scene.locator('.rule-hit [data-corner=e]'),12,0);
    const wider=await box(game());
    assert.ok(wider[2]>resized[2] && wider[3]===resized[3]);
    await drag(scene.locator('.rule-hit [data-corner=s]'),0,8);
    const taller=await box(game());
    assert.ok(taller[2]===wider[2] && taller[3]>wider[3]);
    await drag(scene.locator('.rule-hit'),90,10);
    await page.waitForFunction(()=>controlLayout.rule.x>.6);
    assert.deepEqual(await geometry(game()),before);
    const expected=await style(game()), moved=await box(game());
    assert.match(expected[0],/bingoFont/);
    assert.equal(expected[1],'21px');
    assert.equal(expected[7],'3px');
    assert.equal(expected[8],'13px');
    assert.equal(expected[10],'rgb(18, 250, 188)');
    assert.equal(expected[11],'right');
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
    await button(game()).press('Enter');
    await button(game()).press('ArrowDown');
    await button(game()).press('Enter');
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
