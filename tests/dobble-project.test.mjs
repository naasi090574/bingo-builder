import test from 'node:test';
import assert from 'node:assert/strict';
import { activeFileIds, compactProject, createProject, defaults, ensureRoundPlan, formatCopy, usableSymbols } from '../dobble/project.mjs';
import { DobbleGame } from '../dobble/engine.mjs';
import { sections } from '../dobble/editor-fields.mjs';

test('Dobble project keeps unique active blob references and discards removed files', () => {
  const project = createProject();
  const picture = new Blob(['picture'], { type: 'image/webp' });
  project.media = { picture, removed: new Blob(['unused']) };
  project.symbols.push({ id: 'one', kind: 'image', file: 'picture', label: 'Яблоко' });
  project.files.cover = 'picture';
  project.files.hero1 = 'picture';
  assert.deepEqual([...activeFileIds(project)], ['picture']);
  assert.deepEqual(compactProject(project).media, { picture });
  assert.equal(project.media.removed.size, 6);
});

test('Dobble editor counts complete symbols and does not share new-project settings', () => {
  const project = createProject();
  project.settings.size = 15;
  project.text.turn = 'Сейчас ходит {name}';
  project.symbols.push(
    { id: 'empty', kind: 'word', text: '  ' },
    { id: 'image', kind: 'image', file: 'picture' },
    { id: 'mixed', kind: 'mixed', text: 'Кот' },
    { id: 'word', kind: 'word', text: 'Слово' },
  );
  assert.deepEqual(usableSymbols(project).map(item => item.id), ['image', 'word']);
  assert.equal(formatCopy(project, 'turn', { name: 'Аня' }), 'Сейчас ходит Аня');
  assert.equal(createProject().settings.size, defaults.size);
  assert.equal(formatCopy(createProject(), 'turn', { name: 'Аня' }), 'Ходит Аня');
});

test('all Dobble editor controls have independent defaults in their expected domains', () => {
  const used = new Set();
  for (const [, fields] of sections) for (const [key, , type, spec] of fields) {
    assert.equal(used.has(key), false, key);
    used.add(key);
    if (['image', 'font', 'audio'].includes(type)) continue;
    assert.ok(Object.hasOwn(defaults, key), key);
    if (type === 'range' || type === 'number') assert.ok(defaults[key] >= spec.min && defaults[key] <= spec.max, key);
    if (type === 'select') assert.ok(Object.hasOwn(spec, defaults[key]), key);
    if (type === 'checkbox') assert.equal(typeof defaults[key], 'boolean', key);
  }
});

test('editor file drop respects image, audio, and font accept rules', async () => {
  const { acceptsFile } = await import('../dobble/editor-ui.mjs');
  assert.equal(acceptsFile({ name: 'Картинка.PNG', type: '' }, 'image/*'), true);
  assert.equal(acceptsFile({ name: 'картинка', type: 'image/webp' }, 'image/*'), true);
  assert.equal(acceptsFile({ name: 'песня.ogg', type: 'application/ogg' }, 'audio/*,.mp3,.ogg,.wav'), true);
  assert.equal(acceptsFile({ name: 'Шрифт.WOFF2', type: 'font/woff2' }, '.woff,.woff2,.ttf,.otf'), true);
  assert.equal(acceptsFile({ name: 'документ.pdf', type: 'application/pdf' }, 'image/*'), false);
});

test('achievement artwork stays available when progress is hidden or uses shared artwork', () => {
  const project = createProject();
  const shared = new Blob(['shared'], { type: 'image/webp' });
  const individual = new Blob(['individual'], { type: 'image/webp' });
  project.media = { shared, individual };
  project.files.achievement = 'shared';
  project.achievements = ['individual', null, 'individual'];
  for (const mode of ['legacy', 'images', 'both', 'none']) {
    project.settings.progressMode = mode;
    assert.deepEqual(compactProject(project).media, { shared, individual });
  }
});

test('manual Dobble projects persist their combinations independently from appearance', () => {
  const project = createProject();
  project.placement = 'manual';
  project.settings.size = 2;
  project.symbols = ['A', 'B', 'C', 'D'].map(id => ({ id, text: id, kind: 'letter' }));
  project.symbols.push({ id: 'E', kind: 'image', file: 'picture' });
  assert.equal(ensureRoundPlan(project), true);
  const plan = project.roundPlan;
  project.settings.cardSize = 65;
  project.settings.matchColor = '#d55fa3';
  assert.equal(ensureRoundPlan(project), false);
  assert.equal(project.roundPlan, plan);

  const game = new DobbleGame(project.symbols, {
    ...project.settings, roundPlan: plan.rounds,
    random() { assert.fail('A stored round plan must bypass generation'); },
  });
  for (const round of plan.rounds) {
    assert.deepEqual(game.current, round);
    assert.equal(game.select(0, game.match).kind, 'correct');
    assert.equal(game.advance(), true);
  }
  assert.equal(game.state, 'finished');
});

test('the player can defer finale media without deferring an image shared with the game', () => {
  const project = createProject();
  project.files.finishArtwork = 'same-mascot';
  project.files.finishSoundFile = 'congratulations';
  project.files.finishTextFontFile = 'handwriting';
  project.files.hero1 = project.files.finishArtwork;
  assert.deepEqual([...activeFileIds(project, true)], ['same-mascot']);
  assert.deepEqual([...activeFileIds(project)], ['same-mascot', 'congratulations', 'handwriting']);
});

test('binary Dobble backup restores media and hand-adjusted rounds', async () => {
  const { exportDobble, importDobble } = await import('../dobble/backup.mjs');
  const project = createProject();
  const file = new Blob([Uint8Array.of(9, 8, 7)], { type: 'image/png' });
  const id = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())),
    byte => byte.toString(16).padStart(2, '0')).join('');
  project.files.cover = id;
  project.media[id] = file;
  project.roundLayouts.example = { 0: [{ id: 'symbol', x: 0.6, y: 0.45, angle: 15 }] };
  const backup = exportDobble(project);
  const restored = await importDobble(backup);
  assert.deepEqual(restored.roundLayouts, project.roundLayouts);
  assert.deepEqual(new Uint8Array(await restored.media[id].arrayBuffer()), Uint8Array.of(9, 8, 7));
  await assert.rejects(importDobble(new Blob([backup.slice(0, -1), Uint8Array.of(6)])));
});
