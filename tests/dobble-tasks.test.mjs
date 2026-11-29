import test from 'node:test';
import assert from 'node:assert/strict';
import { DobbleGame } from '../dobble/engine.mjs';
import { createProject, compactProject, taskSettingsDefaults } from '../dobble/project.mjs';
import { createTaskPolicy, encodeTaskMedia, decodeTaskMedia } from '../dobble/task-policy.mjs';

const recipe = (id, scope) => ({ id, kind: 'speech', enabled: true, scope, symbolIds: ['a'], instruction: 'Назови {символ}' });
const independent = { id: 'oral', kind: 'independent', enabled: true, content: { type: 'oral' } };
const symbols = ['a', 'b', 'c'].map(id => ({ id, kind: 'letter', text: id }));

test('task policy handles disabled, teacher, interval, and random triggers', () => {
  const tasks = [recipe('only-a', 'selected'), { ...recipe('disabled', 'all'), enabled: false }, independent];
  const policy = createTaskPolicy(() => .8);
  assert.equal(policy.choose(taskSettingsDefaults, tasks, 'match', symbols[0]), null);
  const teacher = { ...taskSettingsDefaults, mode: 'teacher' };
  assert.equal(policy.choose(teacher, tasks, 'match', symbols[0]), null);
  assert.equal(policy.choose(teacher, tasks, 'teacher'), independent);
  assert.equal(policy.choose(teacher, tasks, 'teacher', symbols[0]), tasks[0]);
  assert.equal(policy.choose(teacher, tasks, 'teacher', symbols[1]), independent);
  const interval = { ...taskSettingsDefaults, mode: 'match', frequency: 'interval', every: 2 };
  assert.equal(policy.choose(interval, tasks, 'match', symbols[0]), null);
  assert.equal(policy.choose(interval, tasks, 'match', symbols[0]), tasks[0]);
  const random = { ...taskSettingsDefaults, mode: 'match', frequency: 'random', chance: 50 };
  assert.equal(policy.choose(random, tasks, 'match', symbols[0]), null);
  assert.ok(createTaskPolicy(() => .1).choose(random, tasks, 'match', symbols[0]));
});

test('pause freezes the timed game and blocks both scoring and advancing', () => {
  let now = 0;
  const game = new DobbleGame(symbols, { size: 2, mode: 'timed', seconds: 2, now: () => now });
  now = 500;
  game.select(1, game.match);
  const resume = game.pause();
  const nested = game.pause();
  now = 4000;
  assert.equal(game.remaining, 1500);
  assert.equal(game.advance(), false);
  assert.equal(game.select(0, game.match).kind, 'ignored');
  assert.deepEqual(game.scores, [1, 0]);
  resume();
  assert.equal(game.remaining, 1500);
  nested();
  assert.equal(game.advance(), true);
  assert.equal(game.roundNumber, 2);
  now = 5500;
  assert.equal(game.tick(), 'finished');
});

test('teacher tasks cannot award extra points or change the active competitor', () => {
  const game = new DobbleGame(symbols, { size: 2, mode: 'competition', rounds: 2, answer: 'oral' });
  const resume = game.pause();
  assert.equal(game.confirmOral().kind, 'ignored');
  assert.equal(game.pass(), false);
  resume();
  game.confirmOral();
  const after = game.pause();
  assert.equal(game.advance(), false);
  assert.equal(game.player, 0);
  after();
  game.advance();
  assert.equal(game.player, 1);
  game.confirmOral();
  game.advance();
  assert.deepEqual(game.result, { scores: [1, 1], winner: null });
});

test('nested task audio and images are stored by reference alongside existing media', async () => {
  const project = createProject();
  const image = new Blob(['image'], { type: 'image/webp' });
  const audio = new Blob(['speech'], { type: 'audio/ogg' });
  const content = { type: 'oral', rounds: [{ images: [{ name: 'Кот', image }], audio: { file: audio } }] };
  const files = { image, audio };
  project.media = { ...files, removed: new Blob(['unused']) };
  project.tasks.push({ ...independent, content: await encodeTaskMedia(content, file => file === image ? 'image' : 'audio') });
  assert.deepEqual(compactProject(project).media, files);
  assert.deepEqual(decodeTaskMedia(project.tasks[0].content, project.media), content);
});
