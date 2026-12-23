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
    async function victorySetup() {
      await loc('#victory-design summary').click();
      const upload=loc('[data-art=victory] input');
      await upload.setInputFiles(resolve(root,'assets/apple.png'));
      await page.waitForFunction(()=>artwork.victory?.name==='apple.png');
      await loc('[data-art=victory] button').click();
      await page.waitForFunction(()=>!artwork.victory);
      await upload.setInputFiles(resolve(root,'assets/apple.png'));
      await page.waitForFunction(()=>artwork.victory?.name==='apple.png');
      const buffer=Buffer.from(await page.evaluate(()=>{
        const c=document.createElement('canvas');
        c.width=600;c.height=150;
        const g=c.getContext('2d');
        g.fillStyle='gold';g.font='bold 112px sans-serif';g.fillText('Ура!',190,110);
        return c.toDataURL().split(',')[1];
      }),'base64');
      await upload.setInputFiles({name:'win.png',mimeType:'image/png',buffer});
      await page.waitForFunction(()=>artwork.victory?.name==='win.png');
      await loc('#preview-victory').click();
      await game().waitForFunction(()=>victoryDemo && !game.outcome && victoryImage.naturalWidth===600);
      for(const [key,n] of [['ArtSize','48,5'],['X','42,5'],['Y','38,5']]){
        const field=loc('#victory'+key+' + .range-value input');
        await field.fill(n); await field.press('Enter');
      }
      for(const effect of ['none','fireworks','confetti','both']){
        await loc('[name=victoryEffect]').selectOption(effect);
        await game().waitForFunction(e=>victoryStyle.victoryEffect===e,effect);
        await game().waitForFunction(expected=>victoryCanvas.getContext('2d').getImageData(0,0,1280,720).data.some(v=>v)!==expected,effect==='none');
      }
      await loc('#preview-victory').click();
      await game().waitForFunction(()=>victoryShow.hidden && !game.outcome);
      await loc('#victory-design summary').click();
      await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    }
    async function checkControls(frame) {
      const sound=frame.locator('.game-controls .game-sound');
      const reset=frame.locator('#reset');
      const initial=await frame.evaluateHandle(()=>({game,settings,positions,theme:captionTheme}));
      const target = async (button,key) => {
        const hit=frame.locator('[data-play-control="'+key+'"]');
        if(!await hit.count()) return button;
        const a=await hit.boundingBox(), b=await button.boundingBox();
        for(const k of Object.keys(a)) assert.ok(Math.abs(a[k]-b[k])<.1);
        return hit;
      };
      const soundTarget=await target(sound,'sound');
      const resetTarget=await target(reset,'reset');
      for (const button of [soundTarget,resetTarget]) {
        assert.equal(await button.evaluate(el=>{
          const r=el.getBoundingClientRect();
          const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
          return el.contains(hit) || hit?.outerHTML.slice(0,120);
        }),true);
      }
      for(const muted of [true,false]){
        assert.equal(await sound.getAttribute('aria-pressed'),String(muted));
        assert.equal(await frame.evaluate(()=>playbackGain()===0),muted);
        assert.equal(await sound.getAttribute('title'),muted?'Включить звук':'Выключить звук');
        const art=await frame.evaluate(()=>artUrls.get(gameAudioMuted()?'soundOff':'soundOn'));
        if(art) assert.ok(await sound.evaluate((el,url)=>getComputedStyle(el).backgroundImage.includes(url),art));
        else assert.equal(await sound.locator('.sound-slash').isVisible(),muted);
        await soundTarget.click();
      }
      assert.equal(await sound.getAttribute('aria-pressed'),'true');
      await resetTarget.click();
      assert.equal(await initial.evaluate(old=>old.game!==game && old.settings===settings &&
        old.positions===positions && old.theme===captionTheme && !game.outcome && !game.pending &&
        !game.drawn && !game.lastMiss && game.player===0 && game.canDraw &&
        !game.boards.flat().some(cell=>cell.marked) && !boards.querySelector('.chip,.winning')),true);
      await initial.dispose();
    }
    async function checkStart(frame) {
      const layout=await frame.evaluate(()=>positions);
      await frame.evaluate(()=>applyLayout({...positions,'part:panel:0':{x:.5,y:.7,scale:1}},false,editSession));
      await checkControls(frame);
      await frame.evaluate(layout=>applyLayout({...layout,
        sound:{x:.243,y:.17,scale:1.45},reset:{x:.747,y:.17,scale:1.35}
      },false,editSession),layout);
      await checkControls(frame);
      await frame.evaluate(()=>{
        for(const key of ['soundOn','soundOff']){
          const url=artUrls.get(key==='soundOn'?'badge1Active':'badge1Idle');
          if(!url) throw Error('Missing test icon');
          artUrls.set(key,url);
          document.body.classList.add('art-'+key);
          document.body.style.setProperty('--art-'+key,'url("'+url+'")');
        }
      });
    }
    async function checkFinish(frame) {
      await frame.evaluate(()=>{
        restart();
        game.tasksEnabled=false;
        window.winCount=0;
        const play=playGameSounds;
        playGameSounds=(...keys)=>{if(keys.includes('win')) window.winCount++;play(...keys);};
        for(let i=0;i<game.size-1;i++) game.boards[0][i].marked=true;
        game.decks[0]=[game.boards[0][game.size-1].card];
        drawButton.click();
      });
      const positions=()=>frame.evaluate(()=>[...document.querySelectorAll('.board,.cell,.board-heading,h2,.board-avatar,.badge,.draw-slot')]
        .map(n=>n.getBoundingClientRect().toJSON()));
      await frame.waitForFunction(()=>game.drawn && !game.outcome);
      const initial=await positions();
      await frame.evaluate(()=>boards.children[0].querySelectorAll('.cell')[game.size-1].click());
      await frame.waitForFunction(()=>game.outcome?.winner===0 && status.dataset.message==='win');
      await frame.waitForFunction(()=>victoryImage.naturalWidth===600 && !victoryShow.hidden);
      assert.deepEqual(await frame.evaluate(()=>{
        const anim= victoryContent.getAnimations()[0];
        render();
        return [window.winCount,anim===victoryContent.getAnimations()[0],victoryGreeting.textContent.includes(playerNames[0]),
          victoryStyle.victoryEffect,victoryStyle.victoryArtSize,victoryStyle.victoryX,victoryStyle.victoryY,
          Math.round(victoryImage.offsetWidth/victoryImage.offsetHeight)];
      }),[1,true,true,'both',48.5,42.5,38.5,4]);
      assert.equal(await frame.locator('.badge:visible,[data-caption^="caption:badge"]:visible,.winner-badge').count(),0);
      assert.equal(await frame.locator('.cell.winning').count(),await frame.evaluate(()=>game.size));
      assert.deepEqual(await positions(),initial);
      await checkControls(frame);
      await frame.waitForFunction(()=>!game.outcome && status.dataset.message==='clearDraw');
      assert.equal(await frame.evaluate(()=>victoryShow.hidden && victoryContent.getAnimations().length===0 &&
        !victoryCanvas.getContext('2d').getImageData(0,0,1280,720).data.some(v=>v)),true);
      assert.equal(await frame.locator('.badge:visible').count(),2);
      await waitImg(frame,'badge1',431);
      await waitImg(frame,'badge2',442);
      assert.equal(await frame.locator('.field-caption[data-caption^="caption:badge"]:visible').count(),2);
    }
    async function checkMiss(frame) {
      const stableNodes = await frame.evaluateHandle(() =>
        [...document.querySelectorAll('.board,.cell,.board-avatar,.board-heading,.badge,.draw-slot,#status,#draw')]
          .map(node=>({node,rect:node.getBoundingClientRect().toJSON()})));
      const checkStable = async () => assert.deepEqual(await stableNodes.evaluate(list=>list.flatMap(({node,rect})=>{
        const current=node.getBoundingClientRect().toJSON();
        return node.isConnected && JSON.stringify(current)===JSON.stringify(rect) ? [] : [[node.className,node.isConnected,rect,current]];
      })),[]);
      const result=await frame.evaluate(async()=>{
        const card=game.boards[0][0].card;
        game.boards[0][0].marked=true;
        game.decks[0]=[card];
        const state=()=>[game.player,drawButton.disabled,status.dataset.message,
          drawSlot.dataset.captionCard===card.id,!!drawSlot.querySelector('.placeholder'),
          ...[...boards.children].map(b=>b.classList.contains('active'))];
        const start=performance.now();
        drawButton.click();
        const initial=state();
        drawButton.click();
        const blocked=game.draw()===null;
        await new Promise(resolve=>setTimeout(resolve,2400));
        const during=state();
        const missText=captionObjects.get('caption:status')?.node.textContent;
        while(game.waitingForPass && performance.now()-start<5000) await new Promise(r=>setTimeout(r,20));
        return {initial,blocked,during,missText,after:state(),elapsed:performance.now()-start};
      });
      assert.deepEqual(result.initial,[0,true,'clearMiss',true,false,true,false]);
      assert.equal(result.blocked,true);
      await checkStable();
      assert.equal(result.missText,'Проверка промаха');
      assert.deepEqual(result.during,result.initial);
      assert.ok(result.elapsed>=2995 && result.elapsed<5000);
      assert.deepEqual(result.after,[1,false,'clearDraw',false,true,false,true]);
      await waitImg(frame,'placeholder',103);
      await waitImg(frame,'badge1',441);
      await waitImg(frame,'badge2',432);
      await frame.waitForFunction(()=>captionObjects.get('caption:status')?.node.textContent==='Проверка начала хода');
      await frame.evaluate(()=>{
        game.tasksEnabled=false;
        game.decks[1]=[game.boards[1][0].card];
        drawButton.click();
        document.querySelector('.player-2 .cell').click();
      });
      await frame.waitForFunction(()=>game.boards[1][0].marked && game.player===0 &&
        status.dataset.message==='clearDraw' && captionObjects.get('caption:status')?.node.textContent==='Проверка начала хода');
      await waitImg(frame,'placeholder',103);
      await checkStable();
      await stableNodes.dispose();
      await checkControls(frame);
      await waitImg(frame,'badge1',431);
    }
    for (const n of [0,1]) await loc('[data-player-avatar="'+n+'"] input').setInputFiles(resolve(root,'assets/apple.png'));
    await game().waitForFunction(()=>document.querySelectorAll('.board-avatar').length===2);
    await victorySetup();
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
    await page.evaluate(()=>{
      fieldCaptions['caption:status']={text_clearMiss:'Проверка промаха',text_clearDraw:'Проверка начала хода'};
      updateAppearance();
      form.elements.missedDraw.value='pass';
      form.elements.clearCardOnTurn.checked=true;
      applySettings();
      projectChanged();
    });
    await game().waitForFunction(()=>game.clearCardOnTurn && game.passOnMiss);
    const checkBoard = async frame=>{
      await frame.waitForFunction(()=>boards.children.length===2 && document.querySelectorAll('.board-avatar').length===2 &&
        boards.querySelectorAll('.cell').length===2*game.size**2 && status.dataset.message==='clearDraw' && !drawButton.disabled);
      for(const [key,w] of [['placeholder',103],['player1',401],['player2',402],['badge1',431],['badge2',442]]) await waitImg(frame,key,w);
      assert.deepEqual(await geometry(frame),before);
    };
    await game().evaluate(()=>window.runningMatch=game);
    for(const mode of ['edit','play','edit','play']){
      await loc('#'+mode+'-layout').check();
      await game().waitForFunction(flag=>editingLayout===flag,mode==='edit');
      await checkBoard(game());
      assert.equal(await game().evaluate(()=>game===window.runningMatch),true);
    }
    const [popup]=await Promise.all([page.waitForEvent('popup'),loc('.launch').click()]);
    await popup.waitForLoadState();
    const separate=popup.frame({url:/game-scene/});
    await checkBoard(separate);
    await checkStart(separate);
    await checkMiss(separate);
    await checkFinish(separate);
    await popup.close();
    await checkStart(game());
    await checkMiss(game());
    await checkFinish(game());
    await page.evaluate(()=>draftWrite);
    await page.reload();
    await page.waitForFunction(()=>projectsReady);
    await waitImg(game(),'badge1',431);
    await waitImg(game(),'placeholder',103);
    await page.evaluate(()=>saveCurrentProject(false));
    await loc('a[href="#projects"]').click();
    await page.getByText('Создать копию',{exact:true}).first().click();
    await page.waitForFunction(()=>savedProjects.length===2);
    assert.equal(await page.evaluate(()=>Object.keys(savedProjects[1].data.appearance.artwork).length),10);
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
    // Serve a local host page with a different origin, as in a presentation embed.
    await embed.route('https://presentation.invalid/', route=>route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'}));
    await embed.goto('https://presentation.invalid/');
    await embed.setContent('<iframe width="740" height="490" src="'+base+'game.html?published='+id+'"></iframe>');
    await embed.frameLocator('iframe').frameLocator('#scene').locator(img('placeholder')).waitFor();
    const live=embed.frame({url:/game-scene/});
    for(const [key,w] of [['player1',401],['player2',402],['badge1',431],['badge2',442]]) await waitImg(live,key,w);
    assert.deepEqual(await geometry(live),before);
    await checkStart(live);
    await checkMiss(live);
    await checkFinish(live);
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
    await waitImg(live,'placeholder',103);
    assert.deepEqual(await live.evaluate(()=>[status.dataset.message, game.boards[0][0].marked,game.lastMiss]),['clearDraw',true,null]);
    const marker=await live.locator(img('badge1')).evaluate(node=>node.getBoundingClientRect().x + node.getBoundingClientRect().width/2);
    assert.ok(Math.abs(marker-256)<.1);
    assert.deepEqual(await geometry(live),before);
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
});
