'use strict';
// Run with Node and playwright-core on a machine with Edge installed.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');

require('node:test')('Bingo preview and popup share a scalable scene and live title', async () => {
  const browser = await chromium.launch({ channel: 'msedge' });
  try {
    const editor = await browser.newPage();
    const errors = [];
    editor.context().on('weberror', event => errors.push(event.error().message));
    await editor.goto(pathToFileURL(resolve(__dirname, '../bingo.html')).href);
    const [game] = await Promise.all([editor.waitForEvent('popup'), editor.click('.launch')]);
    await game.waitForLoadState();
    await editor.locator('[name=boardTitle]').first().fill('StageCheck');
    await game.waitForFunction(() => document.title === 'StageCheck');
    for (const page of [editor, game]) {
      const scene = page.frame({ url: /game-scene\.html/ });
      await scene.waitForFunction(() => document.title === 'StageCheck');
      assert.deepEqual(await scene.evaluate(() => [innerWidth, innerHeight]), [1280, 720]);
    }
    for (const [width, height] of [[360, 800], [1600, 600], [1280, 720]]) {
      await game.setViewportSize({ width, height });
      await game.waitForFunction(() => {
        const rect = document.querySelector('#scene').getBoundingClientRect();
        const scale = Math.min(innerWidth / 1280, innerHeight / 720);
        return Math.abs(rect.width - scale * 1280) < 0.1 &&
          Math.abs(rect.height - scale * 720) < 0.1 &&
          Math.abs(rect.left + rect.right - innerWidth) < 0.1 &&
          Math.abs(rect.top + rect.bottom - innerHeight) < 0.1;
      });
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
