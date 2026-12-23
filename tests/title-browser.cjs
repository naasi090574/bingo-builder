'use strict';
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { resolve, sep } = require('node:path');
const root = resolve(__dirname, '..');
const title = '.field-caption[data-caption="caption:title"]';
const handle = '.caption-hit[data-caption="caption:title"]';
const id = '12345678-1234-1234-1234-123456789abc';

require('node:test')('PNG title, editing, project round-trip and embedded publication', async () => {
  const browser = await chromium.launch({ channel: 'msedge' });
  try {
    const context = await browser.newContext({ viewport: { width: 1500, height: 900 } });
    context.setDefaultTimeout(4500);
    const errors = [];
    context.on('weberror', e => { errors.push(e.error().message); console.error(e.error().message); });
    let publication, png;
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      const headers = { 'Access-Control-Allow-Origin': '*' };
      if (url.pathname === '/functions/v1/read-game') return route.fulfill({ json: publication, headers });
      if (url.pathname === '/storage/v1/object/test') return route.fulfill({ body: Buffer.from(publication.image,'base64'), contentType: publication.manifest.assets[0].type, headers });
      const path = resolve(root, '.' + url.pathname);
      if (url.host === 'bingo.test' && path.startsWith(root + sep) && !url.pathname.includes('public-releases')) {
        return route.fulfill({ path }).catch(() => route.abort());
      }
      return route.abort();
    });
    const page = await context.newPage();
    await page.goto('https://bingo.test/bingo.html');
    const scene = page.frameLocator('[data-game-src]');
    await page.waitForFunction(() => projectsReady);
    await scene.locator('body.title-shortcut').waitFor();
    await page.evaluate(() => window.scrollTo({top:0,behavior:'instant'}));
    const heading = await scene.locator('#game-title').boundingBox();
    await page.mouse.click(heading.x + heading.width/2, heading.y + heading.height/2);
    const mode = page.locator('[name=titleMode]');
    await mode.waitFor();
    await page.locator('#caption-fields textarea').fill('Старое название');
    await mode.selectOption('image');
    const input = page.locator('[data-art=title] input');
    const makePng = async width => Buffer.from(await page.evaluate(w => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = 100;
      canvas.getContext('2d').fillRect(5, 5, w - 10, 90);
      return canvas.toDataURL().split(',')[1];
    }, width), 'base64');
    const upload = buffer => input.setInputFiles({ name: 'title.png', mimeType: 'image/png', buffer });
    await upload(await makePng(50));
    await scene.locator(title + ' img').waitFor();
    png = await makePng(400);
    await upload(png);
    const game = page.frame({url:/game-scene/});
    await game.waitForFunction(sel => document.querySelector(sel + ' img')?.naturalWidth === 400, title);
    assert.deepEqual(await page.evaluate(async () => {
      const file=artwork.title;
      const a=await readCardImage(file), b=await readCardImage(file.slice(0,file.size,file.type));
      return [file.type, a.image===b.image, await withDecodedImage(file,img=>{
        const {context}=imageCanvas(img);
        return [context.getImageData(0,0,1,1).data[3],context.getImageData(20,20,1,1).data[3]];
      })];
    }),['image/webp',true,[0,255]]);
    await page.locator('#title-opacity').fill('63');
    await page.locator('[data-coordinate=scale]').fill('120');
    await game.waitForFunction(sel => document.querySelector(sel).style.transform === 'scale(1.2)', title);
    const target = scene.locator(handle);
    await target.hover();
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(150);
    assert.equal(await game.locator(title).evaluate(n=>n.style.transform),'scale(1.2)');
    const box = await target.boundingBox();
    await target.hover();
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 120, {steps: 6});
    await page.mouse.up();
    await page.waitForFunction(() => controlLayout['caption:titleImage']?.y > .2);
    const state = frame => frame.locator(title).evaluate(node => {
      const {x,y,width,height} = node.getBoundingClientRect();
      return {x,y,width,height,opacity: node.style.opacity,hidden: getComputedStyle(document.querySelector('#game-title')).opacity};
    });
    const expected = await state(game);
    function compare(actual) {
      for (const key of ['x','y','width','height']) assert.ok(Math.abs(actual[key] - expected[key]) < .05, key);
      assert.equal(actual.opacity,expected.opacity);
      assert.equal(actual.hidden,expected.hidden);
    }
    assert.equal(expected.opacity, '0.63');
    assert.equal(expected.hidden, '0');
    assert.ok(Math.abs(expected.width / expected.height - 4) < .001);
    const [popup] = await Promise.all([page.waitForEvent('popup'), page.click('.launch')]);
    const standalone = popup.frameLocator('#scene');
    await standalone.locator(title + ' img').waitFor();
    compare(await state(standalone));
    await popup.close();
    publication = await page.evaluate(async () => {
      const data = await importProjectFile(await exportProjectFile(captureProject()));
      restoreProject({data, dirty:false});
      const {size,type} = data.appearance.artwork.title;
      const image = await mediaAsDataUrl(data.appearance.artwork.title);
      data.appearance.artwork.title = {$asset:0};
      for (const card of data.cards.cards) {
        if (card.imageSample) card.imageSample = {$pixels:Array.from(card.imageSample)};
      }
      return {image,manifest:{format:'bingo-publication',version:1,data,assets:[{size,type}]},
        urls:[publicationConfig.url + '/storage/v1/object/test']};
    });
    await game.waitForFunction(sel => document.querySelector(sel + ' img')?.naturalWidth === 400, title);
    compare(await state(game));
    const embed = await context.newPage();
    await embed.setContent('<iframe width="740" height="490" src="https://bingo.test/game.html?published=' + id + '"></iframe>');
    const nested = embed.frameLocator('iframe').frameLocator('#scene');
    await nested.locator(title + ' img').waitFor();
    compare(await state(nested));
    await target.click();
    await mode.selectOption('text');
    await page.locator('#caption-fields textarea').waitFor();
    assert.equal(await scene.locator(title).textContent(),'Старое название');
    await mode.selectOption('image');
    await scene.locator(title + ' img').waitFor();
    compare(await state(game));
    await page.locator('[data-art=title] button').click();
    await page.locator('#caption-fields textarea').waitFor();
    assert.equal(await mode.inputValue(),'text');
    assert.equal(await scene.locator(title).textContent(),'Старое название');
    const legacy = publication.manifest.data.appearance;
    delete legacy.values.titleMode;
    delete legacy.values.titleOpacity;
    delete legacy.layout['caption:titleImage'];
    delete legacy.artwork.title;
    publication.manifest.assets = [];
    publication.urls = [];
    await embed.goto('https://bingo.test/game.html?published=' + id);
    const oldGame = embed.frameLocator('#scene');
    await oldGame.locator(title).waitFor();
    assert.equal(await oldGame.locator(title).textContent(),'Старое название');
    assert.equal(await oldGame.locator(title + ' img').count(),0);
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
});
