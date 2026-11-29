import test from 'node:test';
import assert from 'node:assert/strict';
import { activeFileIds, compactProject, createProject, defaults, formatCopy, usableSymbols } from '../dobble/project.mjs';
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
    if (type === 'image' || type === 'font') continue;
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
