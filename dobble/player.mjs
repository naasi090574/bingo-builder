import { DobbleGame, classicMinimum, generateClassicDeck, minimumSymbols, shuffle } from './engine.mjs';
import { arrangeSlots, fitRotated } from './layout.mjs';

const $ = selector => document.querySelector(selector);
const form = $('#settings');
const arena = $('#arena');
const table = $('#table');
const feedback = $('#feedback');
const next = $('#next');
const setup = $('.setup');
const fields = form.elements;
const imageNames = {
  airplane: 'Самолёт', apple: 'Яблоко', balloon: 'Шар', bear: 'Медведь', bee: 'Пчела',
  boat: 'Лодка', butterfly: 'Бабочка', car: 'Машина', carrot: 'Морковь', cat: 'Кот',
  dog: 'Собака', drum: 'Барабан', duck: 'Утка', fish: 'Рыба', fox: 'Лиса', frog: 'Лягушка',
  guitar: 'Гитара', lemon: 'Лимон', mushroom: 'Гриб', pear: 'Груша', rabbit: 'Заяц',
  snail: 'Улитка', strawberry: 'Клубника', train: 'Поезд', turtle: 'Черепаха', umbrella: 'Зонт',
};
const textSymbols = (kind, words, prefix = kind) => words.map((text, index) => ({ id: `${prefix}-${index}`, kind, text }));
const pictures = Object.entries(imageNames).map(([id, label]) =>
  ({ id, kind: 'image', src: `../assets/${id}.png`, label }));
const demo = [
  ...pictures,
  ...textSymbols('letter', [...'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ']),
  ...textSymbols('syllable', 'МА МО МУ МЫ МИ БА БО БУ БЫ БИ ПА ПО ПУ ПЫ ПИ РА РО РУ РЫ РИ ЛА ЛО ЛУ ЛЫ ЛИ ТА ТО ТУ ТЫ ТИ СА СО СУ СЫ СИ'.split(' ')),
  ...textSymbols('word', 'дом лес рука море река рыба зима лето осень весна ветер туча небо звезда снег лёд цветок трава лист дуб сосна кукла мяч корабль гусь аист слон кит волк луна сон чай мел хлеб'.split(' ')),
  ...textSymbols('digit', [...'0123456789']),
  ...pictures.map(symbol => ({ ...symbol, id: `mixed-${symbol.id}`, kind: 'mixed', text: symbol.label })),
];
const decoded = new Map();
const measurement = document.createElement('canvas').getContext('2d');
const textWidths = new Map();
const resizeCards = new ResizeObserver(entries => entries.forEach(entry => renderLayout(entry.target)));
const cardDetails = new WeakMap();
let game;
let symbols;
let options;
let objectUrls = [];
let autoTimer;
let frameId;
let idleId;
let matched;
let shownRound;
let cards;

function fileUrl(file, urls) {
  const url = URL.createObjectURL(file);
  urls.push(url);
  return url;
}

function selectedDemo(type) {
  return demo.filter(symbol => type === 'all' ? symbol.kind !== 'mixed' : symbol.kind === type);
}

function uploadedText(value, builtIn) {
  const existing = new Set(builtIn.map(symbol => symbol.text));
  return [...new Set(value.normalize().split(/\r?\n/).map(text => text.trim())
    .filter(text => text && !existing.has(text)))];
}

function collectSymbols(data, urls) {
  const type = data.get('material');
  const builtIn = selectedDemo(type);
  const uploads = data.getAll('images').filter(file => file.size).map((file, index) =>
    ({ id: `upload-${index}`, kind: 'image', label: file.name, src: fileUrl(file, urls) }));
  const lines = uploadedText(data.get('text'), builtIn);
  const customKind = ['word', 'letter', 'digit', 'syllable'].includes(type) ? type : 'word';
  return [...builtIn, ...uploads, ...textSymbols(customKind, lines, 'text-upload')];
}

function displaySettings() {
  for (const label of form.querySelectorAll('[data-mode]')) {
    label.hidden = label.dataset.mode !== fields.mode.value;
    label.querySelector('input').disabled = label.hidden;
  }
  $('#scale-value').value = fields.scale.value + '%';
  $('#padding-value').value = fields.padding.value + '%';
  const builtIn = selectedDemo(fields.material.value);
  const count = builtIn.length + fields.images.files.length + uploadedText(fields.text.value, builtIn).length;
  try {
    const needed = minimumSymbols(fields.size.valueAsNumber);
    $('#minimum').value = `Доступно ${count} · Нужно минимум ${needed}`;
    $('#minimum').toggleAttribute('data-error', count < needed);
  } catch {
    $('#minimum').value = 'Выберите от 2 до 15 символов на карточке.';
    $('#minimum').setAttribute('data-error', '');
  }
}

function readOptions(data, urls) {
  return {
    size: Number(data.get('size')), rounds: Number(data.get('rounds')), mode: data.get('mode'),
    opponents: Number(data.get('opponents') ?? 1), seconds: Number(data.get('seconds') ?? 45), answer: data.get('answer'),
    players: ['first', 'second'].map((name, i) => data.get(name)?.trim() || `Игрок ${i + 1}`),
    shape: data.get('shape'), scale: Number(data.get('scale')) / 100, padding: Number(data.get('padding')),
    backdrop: data.get('background')?.size ? fileUrl(data.get('background'), urls) : '',
    randomSize: data.has('randomSize'), rotate: data.has('rotate'), shuffle: data.has('shuffle'),
    auto: data.get('transition') === 'auto', transparent: data.has('transparent'),
    hideRounds: data.has('hideRounds'), hideScore: data.has('hideScore'), hideTimer: data.has('hideTimer'),
  };
}

function textAspect(symbol) {
  if (!symbol.text) return 1;
  if (!textWidths.has(symbol.text)) {
    measurement.font = '700 100px system-ui';
    textWidths.set(symbol.text, measurement.measureText(symbol.text).width / 100);
  }
  return textWidths.get(symbol.text);
}

function renderLayout(area) {
  const nodes = cardDetails.get(area);
  const slots = arrangeSlots(nodes.length, area.clientWidth, area.clientHeight, 4);
  slots.forEach((slot, i) => {
    const { button, symbol, angle, scale } = nodes[i];
    const aspect = symbol.src ? (symbol.text ? 1.15 : 1) : Math.max(.65, textAspect(symbol) * 1.12);
    const fit = fitRotated(slot.width, slot.height, aspect, angle, scale);
    Object.assign(button.style, {
      left: slot.x + 'px', top: slot.y + 'px', width: fit.width + 'px', height: fit.height + 'px',
      fontSize: Math.min(fit.height * (symbol.src ? .25 : .84), fit.width / (textAspect(symbol) * 1.06)) + 'px',
    });
  });
}

function makeCard(ids, side, opponent = -1) {
  const slot = document.createElement('div');
  slot.className = 'card-slot';
  const card = document.createElement('section');
  card.className = 'card';
  card.dataset.shape = options.shape;
  card.setAttribute('aria-label', side ? `Карточка ${opponent + 1}` : 'Основная карточка');
  card.style.setProperty('--card-padding', options.padding + '%');
  if (options.backdrop) card.style.backgroundImage = `url("${options.backdrop}")`;
  const area = document.createElement('div');
  area.className = 'symbols';
  card.append(area);
  slot.append(card);
  const ordered = options.shuffle ? shuffle(ids) : [...ids].sort();
  const nodes = ordered.map(id => {
    const symbol = symbols.get(id);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'symbol';
    button.setAttribute('aria-label', symbol.text || symbol.label || id);
    button.setAttribute('aria-pressed', 'false');
    button.toggleAttribute('data-mixed', Boolean(symbol.src && symbol.text));
    if (symbol.src) {
      const img = document.createElement('img');
      img.alt = '';
      img.draggable = false;
      img.decoding = 'async';
      img.src = symbol.src;
      button.append(img);
    }
    if (symbol.text) {
      const text = document.createElement('span');
      text.textContent = symbol.text;
      button.append(text);
    }
    const angle = options.rotate ? (Math.random() - .5) * 54 : 0;
    const scale = options.scale * (options.randomSize ? .65 + Math.random() * .35 : 1);
    button.style.setProperty('--angle', angle + 'deg');
    button.addEventListener('click', () => handle(game.select(side, id)));
    area.append(button);
    return { id, symbol, button, angle, scale };
  });
  cardDetails.set(area, nodes);
  resizeCards.observe(area);
  return { card, slot, nodes };
}

function renderTable() {
  resizeCards.disconnect();
  const { main, extras } = game.current;
  cards = [makeCard(main, 0), ...extras.map((ids, i) => makeCard(ids, 1, i))];
  const opponents = document.createElement('div');
  opponents.className = 'opponents';
  opponents.style.setProperty('--columns', Math.min(4, Math.ceil(Math.sqrt(extras.length))));
  opponents.append(...cards.slice(1).map(card => card.slot));
  table.toggleAttribute('data-multiple', extras.length > 1);
  table.replaceChildren(cards[0].slot, opponents);
}

function renderStatus() {
  const finished = game.state === 'finished';
  const active = game.state === 'playing';
  const competition = game.mode === 'competition';
  const { player, roundNumber, total, opponent, scores } = game;
  $('#round').textContent = `Раунд ${roundNumber} из ${total}${game.mode === 'all' ? ` · Карточка ${opponent + 1} из ${game.current.extras.length}` : ''}`;
  $('#score').textContent = competition ? options.players.map((name, i) => `${name}: ${scores[i]}`).join(' · ') : `Совпадения: ${scores[0]}`;
  $('#round').hidden = options.hideRounds;
  $('#score').hidden = options.hideScore;
  $('#timer').hidden = game.mode !== 'timed' || options.hideTimer;
  $('#confirm').hidden = !active || game.answer !== 'oral';
  $('#pass').hidden = !active || !competition;
  next.hidden = game.state !== 'answered';
  next.disabled = !game.canAdvance;
  next.textContent = roundNumber === total && opponent + 1 === game.current.extras.length ? 'Завершить' : 'Далее';
  $('#restart').hidden = !finished;
  const correct = matched.get(opponent);
  for (const [index, entry] of cards.entries()) {
    const side = Number(index !== 0);
    const current = index === opponent + 1;
    entry.card.toggleAttribute('data-active', current && !finished);
    entry.card.toggleAttribute('data-completed', side === 1 && matched.has(index - 1));
    for (const { id, button } of entry.nodes) {
      button.disabled = !active || game.answer === 'oral' || (side === 1 && !current);
      button.setAttribute('aria-pressed', String((!side || current) && game.selection?.side === side && game.selection.id === id));
      const highlighted = side === 0 ? correct === id : matched.get(index - 1) === id;
      button.toggleAttribute('data-match', highlighted);
    }
  }
  if (finished) {
    const winner = game.result.winner;
    feedback.textContent = competition
      ? (winner === null ? 'Ничья' : `Победитель: ${options.players[winner]}`)
      : `Игра завершена. Совпадений: ${scores[0]}`;
  } else if (active) {
    feedback.textContent = competition ? `Ходит ${options.players[player]}` : 'Найдите общий символ.';
  }
}

function handle(result) {
  if (result.kind === 'ignored') return;
  if (result.kind === 'wrong') {
    renderStatus();
    feedback.textContent = 'Попробуйте ещё раз.';
    for (const { side, id } of result.positions) {
      const button = cards[side ? game.opponent + 1 : 0].nodes.find(node => node.id === id).button;
      button.removeAttribute('data-wrong');
      void button.offsetWidth;
      button.setAttribute('data-wrong', '');
      setTimeout(() => button.removeAttribute('data-wrong'), 260);
    }
  } else if (result.kind === 'correct') {
    matched.set(game.opponent, result.id);
    feedback.textContent = 'Верно!';
    renderStatus();
    const current = game;
    const hold = () => {
      const release = current.holdTransition();
      return () => {
        release();
        if (game === current) scheduleAdvance();
      };
    };
    arena.dispatchEvent(new CustomEvent('dobble:solved', {
      detail: { ...result, round: current.roundNumber, opponent: current.opponent + 1, hold },
    }));
    scheduleAdvance();
  } else renderStatus();
}

function advance() {
  if (!game.advance()) {
    renderStatus();
    return;
  }
  if (game.roundNumber !== shownRound) enterRound();
  else renderStatus();
}

function scheduleAdvance() {
  clearTimeout(autoTimer);
  renderStatus();
  if (options.auto && game.canAdvance) autoTimer = setTimeout(advance, 650);
}

function prefetch() {
  const upcoming = game.prepareNext();
  if (!upcoming) return;
  for (const id of new Set([upcoming.main, ...upcoming.extras].flat())) {
    const url = symbols.get(id).src;
    if (url && !decoded.has(url)) {
      const image = new Image();
      image.src = url;
      decoded.set(url, image);
      image.decode().catch(() => {});
    }
  }
}

const defer = window.requestIdleCallback?.bind(window) ?? (callback => setTimeout(callback, 40));
const cancelDefer = window.cancelIdleCallback?.bind(window) ?? clearTimeout;
function enterRound() {
  cancelDefer(idleId);
  shownRound = game.roundNumber;
  matched = new Map();
  renderTable();
  renderStatus();
  idleId = defer(prefetch);
}

function updateTimer() {
  const label = `Время: ${Math.ceil(game.remaining / 1000)} с`;
  const timer = $('#timer');
  if (timer.textContent !== label) timer.textContent = label;
  if (game.tick() === 'finished') renderStatus();
  else frameId = requestAnimationFrame(updateTimer);
}

function start() {
  const data = new FormData(form);
  const urls = [];
  try {
    const nextOptions = readOptions(data, urls);
    const material = collectSymbols(data, urls);
    const instance = new DobbleGame(material, nextOptions);
    clearTimeout(autoTimer);
    cancelAnimationFrame(frameId);
    cancelDefer(idleId);
    objectUrls.forEach(url => {
      decoded.delete(url);
      URL.revokeObjectURL(url);
    });
    objectUrls = urls;
    options = nextOptions;
    game = instance;
    symbols = new Map(material.map(symbol => [symbol.id, symbol]));
    document.documentElement.toggleAttribute('data-transparent', options.transparent);
    arena.toggleAttribute('data-transparent', options.transparent);
    arena.hidden = false;
    setup.open = false;
    $('#error').value = '';
    enterRound();
    if (game.mode === 'timed') updateTimer();
    arena.scrollIntoView({ block: 'nearest' });
  } catch (error) {
    urls.forEach(url => URL.revokeObjectURL(url));
    $('#error').value = error.message;
    setup.open = true;
  }
}

form.addEventListener('input', () => {
  displaySettings();
  $('#deck-result').value = '';
});
form.addEventListener('submit', event => {
  event.preventDefault();
  start();
});
$('#classic-deck').addEventListener('click', () => {
  const output = $('#deck-result');
  const urls = [];
  try {
    const size = fields.size.valueAsNumber;
    const minimum = classicMinimum(size);
    const deck = generateClassicDeck(collectSymbols(new FormData(form), urls), size);
    output.value = `Колода: ${deck.length} карточек, ${minimum} символов в наборе.`;
    output.removeAttribute('data-error');
  } catch (error) {
    output.value = error.message;
    output.setAttribute('data-error', '');
  } finally {
    urls.forEach(url => URL.revokeObjectURL(url));
  }
});
next.addEventListener('click', advance);
$('#confirm').addEventListener('click', () => handle(game.confirmOral()));
$('#pass').addEventListener('click', () => {
  if (game.pass()) {
    feedback.textContent = 'Ход пропущен.';
    scheduleAdvance();
  }
});
$('#restart').addEventListener('click', start);
displaySettings();
