import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DobbleGame, classicMinimum, classicSizes, commonSymbols, createRoundGenerator,
  generateClassicDeck, minimumSymbols, validateSymbols,
} from '../dobble/engine.mjs';
import { arrangeSlots, fitRotated } from '../dobble/layout.mjs';

const materials = count => Array.from({ length: count }, (_, index) =>
  ({ id: `symbol-${index}`, kind: 'word', text: String(index) }));
function seeded(seed = 5) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

test('interactive cards work with minimum material for every size from 2 through 15', () => {
  for (let size = 2; size <= 15; size++) {
    const minimum = minimumSymbols(size);
    const generator = createRoundGenerator(materials(minimum), { size, opponents: 7, random: seeded(size) });
    for (let i = 0; i < 20; i++) {
      const { main, extras } = generator.next();
      assert.equal(extras.length, 7);
      for (const card of [main, ...extras]) {
        assert.equal(card.length, size);
        assert.equal(new Set(card).size, size);
      }
      extras.forEach(card => assert.equal(commonSymbols(main, card).length, 1));
    }
    assert.throws(() => createRoundGenerator(materials(minimum - 1), { size }), new RegExp(`минимум ${minimum}`));
  }
});

test('the sampler diversifies cards and uses available material evenly', () => {
  const symbols = materials(32);
  const generator = createRoundGenerator(symbols, { size: 5, random: seeded() });
  const rounds = Array.from({ length: 80 }, () => generator.next());
  const dealt = rounds.flatMap(round => [round.main, ...round.extras]);
  assert.ok(new Set(dealt.map(card => JSON.stringify([...card].sort()))).size >= 150);
  const counts = symbols.map(symbol => dealt.filter(card => card.includes(symbol.id)).length);
  assert.ok(Math.max(...counts) - Math.min(...counts) <= 4);
});

test('symbols have explicit identity across formats', () => {
  const formats = ['image', 'letter', 'syllable', 'word', 'digit', 'mixed'];
  const symbols = formats.map((kind, i) => ({ kind, id: String(i), src: 'picture.png', text: 'А' }));
  assert.deepEqual(validateSymbols(symbols), ['0', '1', '2', '3', '4', '5']);
  assert.throws(() => validateSymbols([...symbols, symbols[0]]), /уникальный идентификатор/);
  assert.throws(() => validateSymbols([{ id: 'broken', kind: 'mixed', text: 'А' }]), /Некорректный символ/);
});

test('every supported classical deck has exactly one common symbol between any two cards', () => {
  for (const size of classicSizes) {
    const minimum = classicMinimum(size);
    const deck = generateClassicDeck(materials(minimum), size, seeded());
    assert.equal(deck.length, minimum);
    deck.forEach((card, index) => {
      assert.equal(new Set(card).size, size);
      deck.slice(index + 1).forEach(other => assert.equal(commonSymbols(card, other).length, 1));
    });
  }
  assert.throws(() => generateClassicDeck(materials(20), 5), /минимум 21/);
  assert.throws(() => generateClassicDeck(materials(120), 7), /недоступна/);
});

test('classic mode supports retries and manual completion', () => {
  const game = new DobbleGame(materials(10), { size: 3, rounds: 1, random: seeded() });
  const wrong = game.pair[0].find(id => id !== game.match);
  assert.equal(game.select(0, wrong).kind, 'wrong');
  assert.deepEqual(game.scores, [0, 0]);
  assert.equal(game.advance(), false);
  assert.equal(game.select(1, game.match).kind, 'correct');
  assert.equal(game.select(0, game.match).kind, 'ignored');
  assert.equal(game.advance(), true);
  assert.equal(game.state, 'finished');
  assert.deepEqual(game.result.scores, [1, 0]);
});

test('two-click answers require both sides; oral answers require confirmation', () => {
  const both = new DobbleGame(materials(10), { answer: 'both' });
  assert.equal(both.select(0, both.match).kind, 'selected');
  assert.equal(both.select(1, both.pair[1].find(id => id !== both.match)).kind, 'wrong');
  assert.equal(both.select(1, both.match).kind, 'selected');
  assert.equal(both.select(0, both.match).kind, 'correct');
  assert.equal(both.confirmOral().kind, 'ignored');
  const oral = new DobbleGame(materials(10), { answer: 'oral' });
  assert.equal(oral.select(0, oral.match).kind, 'ignored');
  assert.equal(oral.confirmOral().kind, 'correct');
  assert.deepEqual(oral.scores, [1, 0]);
});

test('one against all keeps the main card, prepares the next round and respects holds', () => {
  const game = new DobbleGame(materials(25), { size: 5, mode: 'all', opponents: 3, rounds: 2 });
  const main = game.current.main;
  const prepared = game.prepareNext();
  assert.notEqual(prepared, game.current);
  game.select(0, game.match);
  const release = game.holdTransition();
  assert.equal(game.advance(), false);
  release();
  game.advance();
  assert.equal(game.opponent, 1);
  assert.equal(game.current.main, main);
  for (let step = 0; step < 2; step++) {
    game.select(1, game.match);
    game.advance();
  }
  assert.equal(game.roundNumber, 2);
  assert.equal(game.current, prepared);
  assert.deepEqual(game.scores, [3, 0]);
});

test('timed mode ends at its deadline and ignores late answers', () => {
  let elapsed = 0;
  const game = new DobbleGame(materials(10), { mode: 'timed', seconds: 2, now: () => elapsed });
  elapsed = 1500;
  assert.equal(game.remaining, 500);
  game.select(0, game.match);
  game.advance();
  elapsed = 2000;
  assert.equal(game.select(0, game.match).kind, 'ignored');
  assert.equal(game.state, 'finished');
  assert.deepEqual(game.result.scores, [1, 0]);
});

test('competition alternates players and reports a winner or tie', () => {
  for (const skip of [false, true]) {
    const game = new DobbleGame(materials(10), { mode: 'competition', rounds: 2, players: ['Аня', 'Петя'] });
    assert.equal(game.player, 0);
    game.select(0, game.match);
    game.advance();
    assert.equal(game.player, 1);
    if (skip) game.pass();
    else game.select(1, game.match);
    game.advance();
    assert.deepEqual(game.result, { winner: skip ? 0 : null, scores: skip ? [1, 0] : [1, 1] });
  }
});

test('rotated bounds fit disjoint slots across all card sizes', () => {
  for (let size = 2; size <= 15; size++) {
    const slots = arrangeSlots(size, 230, 157, 4);
    for (const slot of slots) {
      const fit = fitRotated(slot.width, slot.height, 3, 26);
      const angle = 26 * Math.PI / 180;
      assert.ok(fit.width * Math.cos(angle) + fit.height * Math.sin(angle) <= slot.width + 1e-8);
      assert.ok(fit.width * Math.sin(angle) + fit.height * Math.cos(angle) <= slot.height + 1e-8);
    }
  }
});

test('manual layout clamps rotated shapes and stores separate overrides for a shared symbol', async () => {
  const { fitManual, updateFieldAdjustment, overlapRatio, layoutRandom } = await import('../dobble/layout.mjs');
  for (let size = 2; size <= 15; size++) {
    const area = { width: 290, height: 170 };
    const slot = arrangeSlots(size, area.width, area.height, 4)[0];
    const base = { ...slot, ...fitRotated(slot.width, slot.height, 2.2, 23, .9) };
    for (const angle of [-180, -35, 0, 45, 90, 175]) {
      const result = fitManual(base, area, angle, { x: 1.3, y: -.4, scale: 200 });
      assert.ok(result.x + result.halfWidth <= area.width + 1e-8);
      assert.ok(result.y - result.halfHeight >= -1e-8);
      assert.ok(Math.abs(result.width / result.height - 2.2) < 1e-8);
      assert.ok(Math.abs(overlapRatio(result, result) - 1) < 1e-8);
    }
  }
  const left = updateFieldAdjustment({}, 0, 'same', { x: .3, angle: 45 });
  const both = updateFieldAdjustment(left, 1, 'same', { scale: 125 });
  assert.deepEqual(both, { 0: [{ id: 'same', x: .3, angle: 45 }], 1: [{ id: 'same', scale: 125 }] });
  assert.deepEqual(updateFieldAdjustment(both, 0, 'same', null), { 1: both[1] });
  assert.equal(layoutRandom('same seed')(), layoutRandom('same seed')());
});

test('circle placement reaches the curved edge and contains every rotated corner', async () => {
  const { fitManualCircle } = await import('../dobble/layout.mjs');
  const base = { x: 60, y: 60, width: 52, height: 38 };
  const area = { width: 120, height: 120 };
  const circle = { x: 60, y: 60, radius: 115 };
  for (const angle of [0, 35, 90, 170]) {
    const radians = angle * Math.PI / 180;
    for (const [x, y] of [[0, .5], [1, .5], [.5, 0], [.5, 1], [1, 1], [0, 0]]) {
      const result = fitManualCircle(base, area, circle, angle, { x, y, space: 'circle', scale: 100 });
      if (x === .5 || y === .5) assert.ok(result.x < 0 || result.x > area.width || result.y < 0 || result.y > area.height);
      for (const h of [-result.width / 2, result.width / 2]) for (const v of [-result.height / 2, result.height / 2]) {
        assert.ok(Math.hypot(result.x - circle.x + h * Math.cos(radians) - v * Math.sin(radians),
          result.y - circle.y + h * Math.sin(radians) + v * Math.cos(radians)) <= circle.radius + 1e-8);
      }
    }
  }
  const legacy = fitManualCircle(base, area, circle, 0, { x: .25, y: .7, scale: 100 });
  assert.equal(legacy.x, 30);
  assert.equal(legacy.y, 84);
});

test('round timer waits for rendering, pauses and resets only after the next round starts', () => {
  let now = 0;
  const game = new DobbleGame(materials(10), {
    seconds: 3, timerMode: 'on', timerScope: 'round', deferClock: true, now: () => now,
  });
  now = 4000;
  assert.equal(game.remaining, 3000);
  assert.equal(game.select(0, game.match).kind, 'ignored');
  game.startClock();
  now = 5000;
  const resume = game.pause();
  now = 9000;
  assert.equal(game.remaining, 2000);
  assert.equal(game.select(0, game.match).kind, 'ignored');
  resume();
  assert.equal(game.select(0, game.match).kind, 'correct');
  now = 14000;
  assert.equal(game.tick(), 'answered');
  assert.equal(game.remaining, 2000);
  assert.equal(game.advance(), true);
  assert.equal(game.clockPending, true);
  assert.equal(game.remaining, 3000);
});

test('timeout actions skip without scoring, continue without a clock, or retry the countdown', () => {
  for (const action of ['skip', 'continue', 'retry']) {
    let now = 0;
    const game = new DobbleGame(materials(10), {
      seconds: 2, timerMode: 'on', timerScope: action === 'skip' ? 'round' : 'game',
      timerAction: action, now: () => now,
    });
    now = 2000;
    assert.equal(game.select(0, game.match).kind, 'ignored');
    assert.equal(game.clockOutcome, action);
    assert.equal(game.roundNumber, action === 'skip' ? 2 : 1);
    assert.equal(game.remaining, action === 'continue' ? 0 : 2000);
    assert.deepEqual(game.scores, [0, 0]);
  }
});

test('a completed final challenge preserves time to press Finish', () => {
  let now = 0;
  const game = new DobbleGame(materials(10), { mode: 'timed', seconds: 2, rounds: 1, now: () => now });
  now = 1900;
  assert.equal(game.select(0, game.match).kind, 'correct');
  now = 9000;
  assert.equal(game.tick(), 'answered');
  assert.equal(game.remaining, 100);
  assert.equal(game.advance(), true);
  assert.equal(game.state, 'finished');
});
