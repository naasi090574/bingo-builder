'use strict';
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
require('node:test')('Exact values across Bingo editor panels, modal tasks and saved drafts',async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try {
    const page=await browser.newPage({viewport:{width:1540,height:940}});
    const errors=[];
    page.on('pageerror',err=>{errors.push(err.message);console.error(err.message)});
    page.setDefaultTimeout(process.env.BINGO_SITE?45000:6500);
    const open=section=>page.locator('a[href="#'+section+'"]').click();
    const number=sel=>page.locator(sel+' + .range-value input');
    const exact=async(sel,text,blur=false)=>{
      const range=page.locator(sel),field=number(sel);
      const old=await range.inputValue();
      await field.fill(text);
      assert.equal(await range.inputValue(),old,sel);
      assert.equal(await field.inputValue(),text);
      if(blur) await field.blur(); else await field.press('Enter');
      assert.equal(await range.inputValue(),text.replace(',','.'),sel);
      assert.equal(await field.inputValue(),text.replace('.',','),sel);
    };
    await page.goto(process.env.BINGO_SITE?process.env.BINGO_SITE+'bingo.html':pathToFileURL(resolve(__dirname,'../bingo.html')).href);
    await page.waitForFunction(()=>projectsReady);
    const scene=page.frame({url:/game-scene/});
    await scene.waitForFunction(()=>game && !drawButton.disabled);
    await scene.evaluate(()=>{drawButton.click();window.previousMatch=game;});
    const ranges=await page.locator('input[type=range]').evaluateAll(list=>list.map(r=>({
      name:r.id||r.name||r.dataset.coordinate,step:r.step,paired:!!r.nextElementSibling?.matches('.range-value')
    })));
    console.log(ranges.length,'initial sliders');
    assert.deepEqual(ranges.filter(r=>!r.paired||Number(r.step)!==.1),[]);
    await exact('#avatar-size-quick','61,7');
    assert.equal(await number('#avatarSize').inputValue(),'61,7');
    await open('appearance');
    await page.evaluate(()=>document.querySelectorAll('#appearance-settings details').forEach(d=>d.open=true));
    await exact('#boardDim','34.7',true);
    await exact('#boardBorderWidth','2,6');
    await exact('#drawPanelOffsetX','-3,4');
    await exact('#titleSpacing','-0.7');
    await exact('#titleSize','35,6');
    await number('#cellRadius').fill('7,');
    await page.locator('#boardDim').evaluate(r=>{r.value='41.3';r.dispatchEvent(new Event('input',{bubbles:true}));});
    assert.equal(await number('#cellRadius').inputValue(),'7,');
    assert.equal(await number('#boardDim').inputValue(),'41,3');
    await number('#cellRadius').fill('7,3');
    await number('#cellRadius').press('Enter');
    await page.locator('#caption-list').selectOption('caption:title');
    await page.locator('[name=titleMode]').selectOption('image');
    await page.locator('[data-art=title] input').setInputFiles(resolve(__dirname,'../assets/apple.png'));
    await exact('[data-coordinate=width]','121,4');
    assert.equal(await number('[data-coordinate=height]').inputValue(),'121,4');
    await page.locator('#keep-ratio').uncheck();
    await exact('[data-coordinate=height]','83.6');
    await exact('[data-coordinate=x]','53,8');
    await exact('[data-coordinate=scale]','106,1');
    await page.locator('#caption-list').selectOption('rule');
    await exact('#rule-RowGap','2,4');
    await exact('#caption-textSize','17,3');
    await open('tokens');
    await exact('#token-size-0','69,3');
    await exact('#token-opacity-0','85.4',true);
    await open('sound');
    await exact('#master-sound','44,3');
    await page.evaluate(()=>document.querySelectorAll('#sound-events details').forEach(d=>d.open=true));
    await exact('#sound-draw-volume','41.6');
    const win=page.locator('[data-sound=win]');
    for (const name of ['back_001.ogg','a_place_i_call_home.ogg']){
      await win.locator('input[type=file]').setInputFiles(resolve(__dirname,'../assets/audio/'+name));
      await page.waitForFunction(name=>editedSounds.events.win.upload?.name===name,name);
    }
    await exact('#sound-win-volume','37,5');
    await win.locator('[data-listen]').click();
    await page.waitForFunction(()=>!sampleSound.audio.paused && sampleSound.audio.currentTime>0);
    await win.locator('[data-stop]').click();
    assert.equal(await scene.evaluate(()=>game===window.previousMatch),true);
    await open('tasks');
    for(const type of ['count','memory','magic','missing','oral']){
      await page.evaluate(type=>openTaskEditor(null,type),type);
      if(type==='count'||type==='memory'){
        await exact(type==='count'?'#count-image-size':'#memory-size','77,3');
        assert.equal(await page.evaluate(()=>taskDraft.imageSize),77.3);
      }else if(type==='magic'){
        await exact('#magic-rounds input[type=range]','7');
        await page.locator('#magic-rounds select').first().selectOption('grow');
        await exact('#magic-rounds label:has-text("Исходный размер") input[type=range]','32,4');
        assert.equal(await page.evaluate(()=>taskDraft.rounds[0].beforeSize),32.4);
      }else if(type==='missing'){
        await page.locator('#missing-timing').selectOption('automatic');
        await page.locator('#missing-seconds').fill('3,8');
        await page.locator('#missing-seconds').press('Enter');
        assert.equal(await page.evaluate(()=>taskDraft.rounds[0].seconds),3.8);
      }else{
        await page.evaluate(()=>{individualTaskAppearance.open=true;taskAppearanceMode.value='individual';taskAppearanceMode.dispatchEvent(new Event('change'));
          for(const group of [individualTypographyFields[0],visualTaskFields[0]]) {
            group.group.open=true;group.checkbox.checked=false;group.checkbox.dispatchEvent(new Event('input',{bubbles:true}));
          }
        });
        await exact('#individual-taskSize','29.7');
        await exact('#task-custom-window-opacity','78,2');
        assert.deepEqual(await page.evaluate(()=>[taskDraft.typography.task.Size,taskDraft.design.window.opacity]),['29.7','78.2']);
      }
      await page.locator('#cancel-task-edit').click();
    }
    await page.evaluate(()=>draftWrite);
    await page.reload();
    await page.waitForFunction(()=>projectsReady);
    assert.equal(await number('#avatar-size-quick').inputValue(),'61,7');
    assert.equal(await number('#titleSpacing').inputValue(),'-0,7');
    assert.equal(await number('#token-size-0').inputValue(),'69,3');
    assert.equal(await number('#master-sound').inputValue(),'44,3');
    const saved=await page.evaluate(async()=>{
      const data=await importProjectFile(await exportProjectFile(captureProject()));
      if(data.sounds.events.win.upload?.name!=='a_place_i_call_home.ogg' || data.sounds.events.win.volume!==37.5) throw Error('Victory sound not restored');
      const {values,layout,captions}=data.appearance;
      const title=layout['caption:titleImage'];
      return [values.avatarSize,values.boardDim,values.titleSpacing,values.titleSize,values.drawPanelOffsetX,values.cellRadius,
        captions.rule.RowGap,captions.rule.Size,data.tokens.players[0].size,data.sounds.master,data.sounds.events.draw.volume,
        ...[title.width,title.height,title.scale,title.x].map(v=>Math.round(v*1000)/10)];
    });
    assert.deepEqual(saved,['61.7','41.3','-0.7','35.6','-3.4','7.3','2.4','17.3',69.3,44.3,41.6,121.4,83.6,106.1,53.8]);
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
});
