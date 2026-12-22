const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = vm.createContext({ assert });
for (const file of ['cards.js', 'game.js']) {
  const filename = path.join(__dirname, '..', file);
  vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
}

test('each board has unique card content in auto and manual deals, including redeals', () => {
  vm.runInContext(`
    for (const size of [2, 3, 4, 5]) {
      const cards = Array.from({ length: size ** 2 }, (_, index) => ({
        id: String(index), image: 'image', imageKey: String(index),
      }));
      const duplicate = { ...cards[0], id: 'duplicate', label: 'Другой файл' };
      cards.push(duplicate);
      for (const placements of [undefined, [['0', 'duplicate'], ['duplicate', '0']]]) {
        for (let attempt = 0; attempt < 50; attempt++) {
          const game = new BingoGame({ size, cards, placements, tasks: ['Задание'] });
          for (const board of game.boards) {
            assert.equal(board.length, size ** 2);
            assert.equal(new Set(board.map(cell => cardIdentity(cell.card))).size, size ** 2);
          }
          assert.equal(game.cardsInPlay.length, size ** 2);
          if (placements) {
            assert.equal(game.boards[0][0].card.id, '0');
            assert.equal(game.boards[1][0].card.id, 'duplicate');
            game.player = 1;
            game.drawn = cards[0];
            assert.equal(game.choose(1, 0), 'task');
          }
        }
      }
      assert.throws(() => new BingoGame({ size, cards: cards.slice(1, -1).concat(cards[1]) }), /Не хватает: 1/);
    }
  `, context);
});

test('both miss rules finish at every size and victory condition, including repeated deck cycles', () => {
  vm.runInContext(`
    for (const size of [2, 3, 4, 5]) {
      const count = size ** 2;
      const cards = Array.from({ length: 2 * count }, (_, index) => ({ id: String(index) }));
      const placements = [cards.slice(0, count), cards.slice(count)].map(field => field.map(card => card.id));
      for (const mode of ['horizontal', 'vertical', 'diagonal', 'line', 'full']) {
        for (const missedDraw of ['retry', 'pass']) {
          for (const random of [() => 0, () => 0.99, Math.random]) {
            const game = new BingoGame({ size, cards, placements, missedDraw, tasks: ['Задание'] }, mode, random);
            let draws = 0;
            while (!game.outcome) {
              const player = game.player;
              assert.ok(++draws <= cards.length * (4 * count), 'the deck must make progress');
              const drawn = game.draw();
              assert.ok(drawn);
              const target = game.boards[player].findIndex(cell => cell.card.id === drawn.id && !cell.marked);
              if (target < 0) {
                assert.equal(game.player, missedDraw === 'pass' ? 1 - player : player);
                assert.equal(game.lastMiss, missedDraw === 'pass' ? drawn : null);
                assert.ok(game.canDraw);
                continue;
              }
              assert.equal(game.player, player);
              assert.equal(game.canDraw, false);
              assert.equal(game.choose(player, target), 'task');
              game.completeTask();
              const cells = winningCells(game.boards[player], size, mode);
              if (cells.length && missedDraw === 'retry' && mode === 'full' && player === 0) {
                assert.equal(game.outcome, null);
                assert.equal(game.player, 1);
              } else if (cells.length) {
                assert.ok(game.outcome);
                assert.equal(game.outcome.winner, missedDraw === 'retry' && mode === 'full' ? null : player);
              }
            }
            assert.equal(game.canDraw, false);
            assert.equal(game.draw(), null);
          }
        }
      }
    }
  `, context);
});

test('a full-board lead wins after the second player finishes short, and a covered draw passes the turn', () => {
  vm.runInContext(`
    const cards = Array.from({ length: 4 }, (_, index) => ({ id: String(index) }));
    const game = new BingoGame({ size: 2, cards, tasks: ['Задание'] }, 'full');
    for (const cell of game.boards[0].slice(0, 3)) cell.marked = true;
    game.drawn = game.boards[0][3].card;
    assert.equal(game.choose(0, 3), 'task');
    game.completeTask();
    assert.equal(game.outcome, null);
    assert.equal(game.player, 1);
    game.drawn = game.boards[1][0].card;
    assert.equal(game.choose(1, 0), 'task');
    game.completeTask();
    assert.equal(game.outcome.winner, 0);

    const pass = new BingoGame({ size: 2, cards, missedDraw: 'pass' });
    const covered = pass.boards[0][0];
    covered.marked = true;
    pass.decks[0].push(covered.card);
    assert.equal(pass.draw(), covered.card);
    assert.equal(pass.player, 1);
    assert.equal(pass.drawn, null);
    assert.equal(pass.choose(1, 0), 'ignored');
    assert.ok(pass.canDraw);
  `, context);
});

test('a resampled copy shares an image identity when dealing and matching', () => {
  vm.runInContext(`{
    const original = { id: 'original', image: 'original.png', imageKey: 'original', imageSample: [20, 0, 0, 255] };
    const resized = { id: 'resized', image: 'resized.png', imageKey: 'resized', imageSample: [21, 0, 0, 255] };
    const other = [60, 100, 140].map(value => ({
      id: String(value), image: value + '.png', imageKey: String(value), imageSample: [value, 0, 0, 255],
    }));
    assert.equal(sameCardContent(original, resized), true);
    assert.equal(sameCardContent(original, other[0]), false);
    const recolored = { ...resized, imageKey: 'recolored', imageSample: [28, 0, 0, 255] };
    assert.equal(sameCardContent(original, recolored), false);
    const game = new BingoGame({
      size: 2, cards: [original, resized, ...other],
      placements: [['original', 'resized'], ['resized']], tasks: ['Задание'],
    });
    for (const field of game.boards) {
      assert.equal(new Set(field.map(({card}) => cardIdentity(card))).size, 4);
    }
    game.drawn = game.boards[0][0].card;
    game.player = 1;
    assert.equal(game.canDraw, false);
    assert.equal(game.choose(1, 0), 'task');
  }`, context);
});

test('oral tasks keep their media and selected order without affecting turn confirmation', () => {
  vm.runInContext(`{
    const cards = Array.from({ length: 4 }, (_, index) => ({ id: String(index) }));
    const audio = { id: 'audio', type: 'oral', text: '', images: [], audio: { name: 'voice.wav' } };
    const mixed = { id: 'mixed', type: 'oral', text: 'Первая строка\\nВторая строка', images: [{ name: 'image.png' }] };
    const game = new BingoGame({ size: 2, cards, tasks: [audio, mixed], taskOrder: 'sequential' });
    for (const task of [audio, mixed]) {
      const player = game.player;
      game.drawn = game.boards[player][0].card;
      assert.equal(game.choose(player, 0), 'task');
      assert.equal(game.pending.task, task);
      assert.equal(game.boards[player][0].marked, false);
      assert.equal(game.player, player);
      game.completeTask();
      assert.equal(game.boards[player][0].marked, true);
      assert.equal(game.player, 1 - player);
    }
    const empty = new BingoGame({ size: 2, cards, tasks: [] });
    empty.drawn = empty.boards[0][0].card;
    assert.equal(empty.choose(0, 0), 'marked');
    assert.equal(empty.boards[0][0].marked, true);
    assert.equal(empty.pending, null);
    assert.equal(empty.player, 1);

    const disabled = new BingoGame({ size: 2, cards, tasks: ['Задание'], tasksEnabled: false });
    disabled.drawn = disabled.boards[0][0].card;
    assert.equal(disabled.choose(0, 0), 'marked');
    assert.equal(disabled.boards[0][0].marked, true);
    assert.equal(disabled.pending, null);
    assert.equal(disabled.player, 1);
  }`, context);
});

test('incomplete saved 3×3 placements still produce two full boards without duplicates', () => {
  vm.runInContext(`{
    const cards = Array.from({ length: 9 }, (_, index) => ({ id: String(index) }));
    const library = {
      cards,
      manual: true,
      placements: { 3: [['0', '0', 'missing'], null], 4: { legacy: true } },
    };
    const placements = libraryBoards(library, 3);
    assert.deepEqual(JSON.stringify(placements), '[["0",null,null],[]]');
    assert.equal(libraryBoards(library, 4), undefined);
    const game = new BingoGame({ size: 3, cards, placements, tasks: ['Задание'] });
    assert.equal(game.boards[0][0].card.id, '0');
    for (const board of game.boards) {
      assert.equal(board.length, 9);
      assert.equal(new Set(board.map(cell => cell.card.id)).size, 9);
    }
  }`, context);
});

test('switching the victory condition preserves the match and uses the first qualifying move', () => {
  vm.runInContext(`{
    for (const size of [2, 3, 4, 5]) {
      const game = new BingoGame({
        size, cards: Array.from({ length: size ** 2 }, (_, index) => ({ id: String(index) })),
        tasks: ['Задание'],
      }, 'full');
      const mark = index => {
        const player = game.player;
        game.drawn = game.boards[player][index].card;
        assert.equal(game.choose(player, index), 'task');
        game.completeTask();
      };
      for (let i = 0; i < size; i++) {
        mark(i);
        mark(i * size);
      }
      const drawn = game.boards[0][size].card;
      game.drawn = drawn;
      const boards = game.boards;
      const decks = game.decks;
      game.setVictoryMode('line');
      assert.equal(game.outcome.winner, 0);
      assert.deepEqual([...game.outcome.cells], Array.from({ length: size }, (_, i) => i));
      assert.equal(game.drawn, drawn);
      assert.equal(game.boards, boards);
      assert.equal(game.decks, decks);
      assert.equal(game.canDraw, false);
      game.setVictoryMode('full');
      assert.equal(game.outcome, null);
      assert.equal(game.player, 0);
      assert.equal(game.drawn, drawn);
      mark(size);
    }
  }`, context);
});

test('a reopened game resumes the next turn and keeps full-board round and tie rules', () => {
  vm.runInContext(`{
    for (const missedDraw of ['retry', 'pass']) {
      const game = new BingoGame({
        size: 2, cards: Array.from({ length: 4 }, (_, index) => ({ id: String(index) })),
        tasks: ['Задание'], missedDraw,
      }, 'horizontal');
      const mark = index => {
        const player = game.player;
        game.drawn = game.boards[player][index].card;
        assert.equal(game.choose(player, index), 'task');
        game.completeTask();
      };
      mark(0);
      mark(0);
      mark(1);
      assert.equal(game.outcome.winner, 0);
      game.setVictoryMode('full');
      assert.equal(game.outcome, null);
      assert.equal(game.player, 1);
      mark(1);
      mark(2);
      mark(2);
      mark(3);
      if (missedDraw === 'retry') {
        assert.equal(game.outcome, null);
        assert.equal(game.player, 1);
        game.setVictoryMode('line');
        assert.equal(game.outcome.winner, 0);
        game.setVictoryMode('full');
        assert.equal(game.outcome, null);
        mark(3);
        assert.equal(game.outcome.winner, null);
      } else assert.equal(game.outcome.winner, 0);
      game.setVictoryMode('line');
      assert.equal(game.outcome.winner, 0);
      game.setVictoryMode('full');
      assert.equal(game.outcome.winner, missedDraw === 'retry' ? null : 0);
    }
  }`, context);
});
