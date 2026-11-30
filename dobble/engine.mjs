export const symbolKinds = ['image', 'letter', 'syllable', 'word', 'digit', 'mixed'];

function integer(value, min, max, label) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${label}: допустимы целые числа от ${min} до ${max}.`);
  }
  return value;
}

export function validateSymbols(symbols) {
  const ids = new Set();
  for (const symbol of symbols) {
    const { id, kind, text, src } = symbol;
    if (typeof id !== 'string' || !id.trim() || ids.has(id)) {
      throw new TypeError('У каждого символа должен быть уникальный идентификатор.');
    }
    const hasImage = typeof src === 'string' && Boolean(src.trim());
    const hasText = typeof text === 'string' && Boolean(text.trim());
    if (!symbolKinds.includes(kind) || (kind === 'image' ? !hasImage : !hasText) ||
        (kind === 'mixed' && !hasImage)) throw new TypeError(`Некорректный символ: ${id}.`);
    ids.add(id);
  }
  return [...ids];
}

export function minimumSymbols(size) {
  return 2 * integer(size, 2, 15, 'Символы на карточке') - 1;
}

function requireMaterial(ids, minimum) {
  if (ids.length < minimum) throw new RangeError(`Нужно минимум ${minimum} символов. Доступно: ${ids.length}.`);
}

export function shuffle(values, random = Math.random) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const combinationKey = card => JSON.stringify([...card].sort());
export function commonSymbols(first, second) {
  const other = new Set(second);
  return first.filter(id => other.has(id));
}

export function createRoundGenerator(symbols, { size, opponents = 1, random = Math.random }) {
  const ids = validateSymbols(symbols);
  requireMaterial(ids, minimumSymbols(size));
  integer(opponents, 1, 12, 'Дополнительные карточки');
  const use = new Map(ids.map(id => [id, 0]));
  const matches = new Map(ids.map(id => [id, 0]));
  const history = new Map();
  const leastUsed = (pool, count) => shuffle(pool, random)
    .sort((a, b) => use.get(a) - use.get(b)).slice(0, count);

  function chooseCard(propose) {
    let chosen;
    let best = Infinity;
    for (let attempt = 0; attempt < 12; attempt++) {
      const card = propose();
      const key = combinationKey(card);
      const score = history.get(key) ?? 0;
      if (score < best) {
        chosen = { card, key };
        best = score;
      }
      if (score === 0) break;
    }
    history.set(chosen.key, (history.get(chosen.key) ?? 0) + 1);
    for (const id of chosen.card) use.set(id, use.get(id) + 1);
    return shuffle(chosen.card, random);
  }

  return {
    next() {
      const main = chooseCard(() => leastUsed(ids, size));
      const outsiders = ids.filter(id => !main.includes(id));
      const targets = new Set();
      const extras = Array.from({ length: opponents }, () => {
        const available = main.filter(id => !targets.has(id));
        const shared = shuffle(available.length ? available : main, random)
          .sort((a, b) => matches.get(a) - matches.get(b))[0];
        targets.add(shared);
        matches.set(shared, matches.get(shared) + 1);
        return chooseCard(() => [shared, ...leastUsed(outsiders, size - 1)]);
      });
      return { main, extras };
    },
  };
}

// Polynomial coefficients are encoded in base p. Extensions use irreducible polynomials.
const primeFields = new Set([2, 3, 5, 7, 11, 13]);
const extensions = new Map([[4, [2, [1, 1]]], [8, [2, [1, 1, 0]]], [9, [3, [1, 0]]]]);
export const classicSizes = [2, ...[...primeFields, ...extensions.keys()].sort((a, b) => a - b).map(q => q + 1)];

function field(order) {
  if (primeFields.has(order)) return {
    add: (a, b) => (a + b) % order,
    multiply: (a, b) => a * b % order,
  };
  const [prime, modulus] = extensions.get(order);
  const degree = modulus.length;
  const coefficients = value => Array.from({ length: degree }, (_, i) => Math.floor(value / prime ** i) % prime);
  const encode = values => values.reduce((sum, value, i) => sum + ((value % prime + prime) % prime) * prime ** i, 0);
  return {
    add(a, b) {
      const right = coefficients(b);
      return encode(coefficients(a).map((value, i) => value + right[i]));
    },
    multiply(a, b) {
      const product = new Array(2 * degree - 1).fill(0);
      coefficients(a).forEach((left, i) => coefficients(b).forEach((right, j) => { product[i + j] += left * right; }));
      for (let i = product.length - 1; i >= degree; i--) {
        modulus.forEach((coefficient, j) => { product[i - degree + j] -= product[i] * coefficient; });
      }
      return encode(product.slice(0, degree));
    },
  };
}

export function classicMinimum(size) {
  if (!classicSizes.includes(size)) throw new RangeError('Для такого размера классическая колода недоступна.');
  const order = size - 1;
  return order ** 2 + order + 1;
}

export function generateClassicDeck(symbols, size, random = Math.random) {
  const minimum = classicMinimum(size);
  const ids = validateSymbols(symbols);
  requireMaterial(ids, minimum);
  const pool = shuffle(ids, random).slice(0, minimum);
  if (size === 2) return [[pool[0], pool[1]], [pool[0], pool[2]], [pool[1], pool[2]]];
  const q = size - 1;
  const { add, multiply } = field(q);
  const coordinates = Array.from({ length: q }, (_, i) => i);
  const directions = pool.slice(q ** 2);
  const lines = coordinates.flatMap(slope => coordinates.map(intercept => [
    ...coordinates.map(x => pool[x * q + add(multiply(slope, x), intercept)]), directions[slope],
  ]));
  const verticals = coordinates.map(x => [...coordinates.map(y => pool[x * q + y]), directions[q]]);
  return shuffle([...lines, ...verticals, directions], random).map(card => shuffle(card, random));
}

export class DobbleGame {
  constructor(symbols, { size = 5, rounds = 8, opponents = 3, seconds = 45,
    mode = 'classic', answer = 'single', players = ['Игрок 1', 'Игрок 2'], random = Math.random,
    now = () => performance.now(), roundPlan, timerMode = 'auto', timerScope = 'game',
    timerAction = 'finish', deferClock = false } = {}) {
    if (!['classic', 'all', 'timed', 'competition'].includes(mode) || !['single', 'both', 'oral'].includes(answer)) {
      throw new RangeError('Неизвестный режим игры или проверки.');
    }
    this.mode = mode;
    this.answer = answer;
    this.players = players;
    this.total = integer(rounds, 1, 1000, 'Раунды');
    this.now = now;
    let roundIndex = 0;
    this.generator = roundPlan?.length === this.total
      ? { next: () => roundPlan[roundIndex++] }
      : createRoundGenerator(symbols, { size, opponents: mode === 'all' ? opponents : 1, random });
    this.scores = [0, 0];
    this.roundNumber = 1;
    this.opponent = 0;
    this.current = this.generator.next();
    this.selection = null;
    this.state = 'playing';
    this.deferClock = deferClock;
    this.holds = new Set();
    this.pauses = new Set();
    this.configureClock({ seconds, timerMode, timerScope, timerAction });
  }

  get player() { return this.mode === 'competition' ? (this.roundNumber - 1) % 2 : 0; }
  get pair() { return [this.current.main, this.current.extras[this.opponent]]; }
  get match() { return commonSymbols(...this.pair)[0]; }
  get remaining() {
    if (this.clockStopped !== undefined) return this.clockStopped;
    if (this.clockPending) return this.duration;
    return Math.max(0, this.deadline - (this.pausedAt ?? this.now()));
  }
  get blocked() { return this.clockPending || this.pauses.size > 0 || Boolean(this.clockOutcome); }

  configureClock({ seconds, timerMode, timerScope, timerAction }) {
    this.duration = integer(seconds, 1, 3600, 'Время') * 1000;
    this.clockEnabled = timerMode === 'on' || (timerMode === 'auto' && this.mode === 'timed');
    this.timerScope = timerScope;
    this.timerAction = timerAction;
    this.clockOutcome = undefined;
    this.#resetClock();
  }

  #resetClock() {
    this.clockStopped = undefined;
    this.deadline = Infinity;
    this.clockPending = this.clockEnabled;
    if (!this.deferClock) this.startClock();
  }

  startClock() {
    if (!this.clockPending || this.state === 'finished') return;
    // An existing pause shifts the deadline when its final owner releases it.
    this.deadline = (this.pausedAt ?? this.now()) + this.duration;
    this.clockPending = false;
  }

  #stopRoundClock() {
    if (this.clockEnabled && (this.timerScope === 'round' || this.roundNumber === this.total) &&
        this.opponent + 1 === this.current.extras.length) {
      this.clockStopped = this.remaining;
      this.deadline = Infinity;
    }
  }
  get canAdvance() { return this.state === 'answered' && !this.holds.size && !this.pauses.size; }
  get result() {
    if (this.state !== 'finished') return null;
    const [first, second] = this.scores;
    return { scores: [...this.scores], winner: this.mode !== 'competition' || first === second ? null : Number(second > first) };
  }

  holdTransition() {
    const hold = Symbol();
    this.holds.add(hold);
    return () => this.holds.delete(hold);
  }

  pause() {
    const pause = Symbol();
    if (!this.pauses.size) this.pausedAt = this.now();
    this.pauses.add(pause);
    return () => {
      if (!this.pauses.delete(pause) || this.pauses.size) return;
      this.deadline += this.now() - this.pausedAt;
      this.pausedAt = undefined;
    };
  }

  tick() {
    if (this.state === 'finished' || !this.clockEnabled || this.clockPending || this.clockStopped !== undefined ||
        this.pauses.size || this.remaining > 0) return this.state;
    this.clockOutcome = this.timerAction;
    this.selection = null;
    if (this.timerAction === 'continue') {
      this.clockStopped = 0;
      this.deadline = Infinity;
    } else if (this.timerAction === 'retry') {
      this.#resetClock();
    } else if (this.timerAction === 'skip' && this.timerScope === 'round' && this.roundNumber < this.total) {
      this.#nextRound();
      this.state = 'playing';
    } else {
      this.state = 'finished';
    }
    return this.state;
  }

  prepareNext() {
    if (this.state === 'finished' || this.roundNumber >= this.total || this.prepared) return;
    this.prepared = this.generator.next();
    return this.prepared;
  }

  select(side, id) {
    if (this.tick() !== 'playing' || this.blocked || this.answer === 'oral' || !this.pair[side]?.includes(id)) return { kind: 'ignored' };
    if (this.answer === 'both' && (!this.selection || this.selection.side === side)) {
      if (this.selection?.side === side && this.selection.id === id) {
        this.selection = null;
        return { kind: 'selected' };
      }
      this.selection = { side, id };
      return { kind: 'selected' };
    }
    const selected = this.selection;
    this.selection = null;
    if (id !== this.match || (selected && selected.id !== this.match)) {
      return { kind: 'wrong', positions: [...(selected ? [selected] : []), { side, id }] };
    }
    return this.#correct();
  }

  confirmOral() {
    if (this.tick() !== 'playing' || this.blocked || this.answer !== 'oral') return { kind: 'ignored' };
    return this.#correct();
  }

  #correct() {
    this.scores[this.player]++;
    this.state = 'answered';
    this.#stopRoundClock();
    return { kind: 'correct', id: this.match, player: this.player };
  }

  pass() {
    if (this.mode !== 'competition' || this.tick() !== 'playing' || this.blocked) return false;
    this.selection = null;
    this.state = 'answered';
    this.#stopRoundClock();
    return true;
  }

  advance() {
    this.tick();
    if (!this.canAdvance || this.clockOutcome) return false;
    if (this.opponent + 1 < this.current.extras.length) this.opponent++;
    else if (this.roundNumber === this.total) {
      this.state = 'finished';
      return true;
    } else this.#nextRound();
    this.state = 'playing';
    return true;
  }

  #nextRound() {
    this.roundNumber++;
    this.opponent = 0;
    this.current = this.prepared ?? this.generator.next();
    this.prepared = null;
    if (this.timerScope === 'round') this.#resetClock();
  }
}
