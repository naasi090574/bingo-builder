import { DobbleGame, classicMinimum, generateClassicDeck, minimumSymbols, shuffle } from './engine.mjs';
import { arrangeSlots, fitRotated } from './layout.mjs';
import { defaults, defaultCopy, fontFamilies, activeFileIds, formatCopy, readProject, usableSymbols, taskSettingsDefaults } from './project.mjs';
import { createMediaUrls, createSoundPlayer } from './media.mjs';

const $ = selector => document.querySelector(selector);
const form = $('#settings');
const arena = $('#arena');
const table = $('#table');
const feedback = $('#feedback');
const next = $('#next');
const setup = $('.setup');
const fields = form.elements;
const params = new URLSearchParams(location.search);
const editorPreview = params.has('preview') && window.parent !== window;
const projectTest = params.has('test');
const gameAssets = createMediaUrls();
const audioPlayer = createSoundPlayer();
let project;
let sessionMuted = false;
let projectContentKey;
let sourceFiles = {};
const customFonts = new Map();
const fallbackCopy = { text: defaultCopy };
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

function copy(key, values) {
  return formatCopy(project ?? fallbackCopy, key, values);
}

function sound(event) {
  const entry = project?.sounds[event];
  if (!entry || sessionMuted) return;
  audioPlayer.play(entry.choice, gameAssets.get(entry.file, sourceFiles), entry.volume * options.volume / 10000).catch(() => {});
}

function fontFamily(prefix) {
  const key = options[prefix + 'Font'];
  if (key !== 'custom' || !project) return fontFamilies[key] ?? fontFamilies.system;
  const id = project.files[prefix + 'FontFile'];
  const url = gameAssets.get(id, sourceFiles);
  if (!url) return fontFamilies.system;
  if (!customFonts.has(id)) {
    const family = new FontFace('dobble-' + id, `url("${url}")`, { weight: '100 900' });
    customFonts.set(id, family);
    family.load().then(loaded => {
      if (customFonts.get(id) !== loaded) return;
      document.fonts.add(loaded);
      textWidths.clear();
      refreshCards();
    }).catch(() => {});
  }
  return customFonts.get(id).status === 'loaded' ? `"dobble-${id}", system-ui` : fontFamilies.system;
}

function textAspect(symbol) {
  if (!symbol.text) return 1;
  if (!textWidths.has(symbol.text)) {
    measurement.font = `${options.symbolWeight ?? 700} 100px ${fontFamily('symbol')}`;
    const metrics = measurement.measureText(symbol.text);
    textWidths.set(symbol.text, Math.max(metrics.width, metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight) / 100);
  }
  return textWidths.get(symbol.text);
}

function renderLayout(area) {
  const nodes = cardDetails.get(area);
  const { width, height } = area.getBoundingClientRect();
  const slots = arrangeSlots(nodes.length, width, height, options.symbolGap ?? 4);
  slots.forEach((slot, i) => {
    const { button, symbol, rotation, variance } = nodes[i];
    const angle = options.rotate ? rotation * (options.angle ?? 27) : 0;
    const scale = options.scale * (options.randomSize ? variance : 1);
    const aspect = symbol.src ? (symbol.text ? 1.15 : 1) : Math.max(.65, textAspect(symbol) * 1.12);
    const fit = fitRotated(slot.width, slot.height, aspect, angle, scale);
    const spacing = options.symbolSpacing ?? 0;
    const letters = Math.max(1, symbol.text?.length ?? 1);
    const safeSpacing = Math.min(spacing, fit.width * .4 / Math.max(1, letters));
    const fontSize = Math.min(fit.height * (symbol.src ? .25 : .84) * (options.symbolSize ?? 100) / 100,
      (fit.width - Math.max(0, safeSpacing * letters)) / (textAspect(symbol) * 1.06));
    button.style.setProperty('--angle', angle + 'deg');
    Object.assign(button.style, {
      left: slot.x + 'px', top: slot.y + 'px', width: fit.width + 'px', height: fit.height + 'px',
      fontSize: fontSize + 'px', letterSpacing: safeSpacing + 'px',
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
    button.addEventListener('click', () => {
      sound('click');
      handle(game.select(side, id));
    });
    area.append(button);
    return { id, symbol, button, rotation: Math.random() * 2 - 1, variance: .65 + Math.random() * .35 };
  });
  cardDetails.set(area, nodes);
  resizeCards.observe(area);
  return { card, slot, area, nodes };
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
  refreshCards();
}

function refreshCards() {
  if (!cards) return;
  const percent = key => options[key] + '%';
  const px = key => options[key] + 'px';
  const set = (element, values) => {
    for (const [name, value] of Object.entries(values)) element.style.setProperty('--' + name, value);
  };
  const transparent = options.transparent || options.backgroundMode === 'transparent';
  arena.toggleAttribute('data-transparent', transparent);
  document.documentElement.toggleAttribute('data-transparent', transparent);
  const background = project ? gameAssets.get(project.files.gameBackground, sourceFiles) : '';
  arena.style.backgroundImage = options.backgroundMode === 'image' && background ? `url("${background}")` : '';
  arena.style.backgroundSize = percent('bgSize') + ' auto';
  arena.style.backgroundPosition = percent('bgX') + ' ' + percent('bgY');
  set(arena, {
    'game-color': options.gameColor, 'panel-color': options.panelColor, 'panel-opacity': percent('panelOpacity'),
    'button-color': options.buttonColor, 'button-text': options.buttonText, 'match-color': options.matchColor,
    'ui-font': fontFamily('ui'), 'ui-color': options.uiColor, 'ui-size': options.uiSize / 100, 'ui-weight': options.uiWeight,
    'ui-spacing': px('uiSpacing'), 'card-gap': px('cardGap'), 'card-size': options.cardSize / 100,
    'bar-width': percent('barWidth'), 'bar-side': options.barSide, 'controls-width': percent('controlsWidth'),
    'controls-side': options.controlsSide, 'image-scale': options.imageScale / 100,
  });
  for (const number of [1, 2]) {
    const hero = $('#hero-' + number);
    const src = project ? gameAssets.get(project.files['hero' + number], sourceFiles) : '';
    hero.hidden = !src;
    if (src && hero.getAttribute('src') !== src) hero.src = src;
    if (!src) hero.removeAttribute('src');
    hero.style.width = percent(`hero${number}Size`);
    hero.style.left = percent(`hero${number}X`);
    hero.style.top = percent(`hero${number}Y`);
  }
  const family = fontFamily('symbol');
  for (const { card, area } of cards) {
    card.dataset.shape = options.shape;
    card.style.backgroundImage = options.backdrop ? `url("${options.backdrop}")` : '';
    const inner = (100 - options.innerSize) / 2;
    const base = options.shape === 'circle' ? 14.65 : 0;
    set(card, {
      'card-fill': options.noCardFill ? 'transparent' : `color-mix(in srgb, ${options.cardColor} ${options.cardOpacity}%, transparent)`,
      'card-border': options.cardBorder, 'border-width': options.noCardBorder ? '0px' : px('borderWidth'),
      'card-radius': percent('radius'), 'card-shadow': px('shadow'), 'symbol-font': family,
      'symbol-color': options.symbolColor, 'symbol-weight': options.symbolWeight,
      'inset-x': Math.min(46, base + inner + options.paddingX) + '%',
      'inset-y': Math.min(46, base + inner + options.paddingY) + '%',
    });
    renderLayout(area);
  }
}

let taskRuntime;
let taskWindow;
let taskPolicy;
let taskOwner;

function hasTasks() {
  return Boolean(project?.taskSettings?.mode && project.taskSettings.mode !== 'off' &&
    project.tasks?.some(task => task.enabled));
}

async function getTaskRuntime() {
  taskRuntime ??= Promise.all([import('./task-policy.mjs'), import('./task-window.mjs')]).catch(error => {
    taskRuntime = undefined;
    throw error;
  });
  return taskRuntime;
}

async function getTaskWindow() {
  const [, runtime] = await getTaskRuntime();
  taskWindow ??= runtime.createTaskWindow({
    asset: id => gameAssets.get(id, sourceFiles), media: () => sourceFiles,
    appearance: () => ({ ...project?.taskWindow, backdrop: project?.files.taskBackdrop }), uiFont: () => fontFamily('ui'),
    onAnswer: correct => sound(correct ? 'correct' : 'wrong'),
  });
  return taskWindow;
}

function warmTask() {
  if (!hasTasks()) return;
  const entries = project.tasks.filter(task => task.enabled && task.kind === 'independent' && task.content);
  if (!entries.length) return;
  const upcoming = entries[(game.roundNumber - 1) % entries.length];
  getTaskWindow().then(window => window.warm(upcoming)).catch(() => {});
}

async function openTaskFor(trigger, symbol, explicit) {
  if (!game || game.tick() === 'finished' || taskOwner) return;
  if (!explicit && (!hasTasks() || project.taskSettings.mode !== trigger)) return;
  const current = game;
  const resume = current.pause();
  taskOwner = current;
  clearTimeout(autoTimer);
  let message;
  try {
    const [runtime] = await getTaskRuntime();
    if (game !== current) return;
    taskPolicy ??= runtime.createTaskPolicy();
    const chosen = explicit ?? taskPolicy.choose({ ...taskSettingsDefaults, ...project.taskSettings }, project.tasks, trigger, symbol);
    if (!chosen) {
      if (trigger === 'teacher') message = 'Нет подходящего задания. Для речевого задания сначала найдите символ.';
      return;
    }
    const window = await getTaskWindow();
    if (game === current) await window.open(chosen, symbol, Boolean(explicit));
  } catch {
    message = 'Не удалось загрузить задание.';
  } finally {
    resume();
    if (taskOwner === current) taskOwner = undefined;
    if (game === current) {
      scheduleAdvance();
      if (message) feedback.textContent = message;
    }
  }
}

function renderStatus() {
  const finished = game.state === 'finished';
  const active = game.state === 'playing';
  const competition = game.mode === 'competition';
  const { player, roundNumber, total, opponent, scores } = game;
  $('#round').textContent = copy('round', { round: roundNumber, total }) +
    (game.mode === 'all' ? ' · ' + copy('opponents', { current: opponent + 1, total: game.current.extras.length }) : '');
  $('#score').textContent = competition ? options.players.map((name, i) => `${name}: ${scores[i]}`).join(' · ') : copy('score', { score: scores[0] });
  $('#round').hidden = options.hideRounds;
  $('#score').hidden = options.hideScore;
  $('#timer').hidden = game.mode !== 'timed' || options.hideTimer;
  $('#confirm').hidden = !active || game.answer !== 'oral';
  $('#pass').hidden = !active || !competition || options.hidePass;
  const teacher = $('#teacher-task');
  teacher.hidden = finished || !hasTasks() || project.taskSettings.mode !== 'teacher';
  teacher.disabled = Boolean(taskOwner);
  next.hidden = game.state !== 'answered';
  next.disabled = !game.canAdvance;
  next.textContent = roundNumber === total && opponent + 1 === game.current.extras.length ? copy('finish') : copy('next');
  $('#restart').hidden = !finished;
  $('#confirm').textContent = copy('confirm');
  $('#pass').textContent = copy('pass');
  $('#restart').textContent = copy('restart');
  $('#mute').hidden = !project || options.hideSound;
  $('#mute').textContent = copy(sessionMuted ? 'unmute' : 'mute');
  $('#mute').setAttribute('aria-pressed', String(sessionMuted));
  feedback.hidden = options.hideFeedback && !finished;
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
      ? (winner === null ? copy('tie') : copy('win', { name: options.players[winner] }))
      : copy('complete', { score: scores[0] });
  } else if (active) {
    feedback.textContent = competition ? copy('turn', { name: options.players[player] }) : copy('find');
  }
}

function handle(result) {
  if (result.kind === 'ignored') return;
  if (result.kind === 'wrong') {
    renderStatus();
    feedback.textContent = copy('wrong');
    sound('wrong');
    for (const { side, id } of result.positions) {
      const button = cards[side ? game.opponent + 1 : 0].nodes.find(node => node.id === id).button;
      button.removeAttribute('data-wrong');
      void button.offsetWidth;
      button.setAttribute('data-wrong', '');
      setTimeout(() => button.removeAttribute('data-wrong'), 260);
    }
  } else if (result.kind === 'correct') {
    matched.set(game.opponent, result.id);
    openTaskFor('match', symbols.get(result.id));
    feedback.textContent = copy('correct');
    sound('correct');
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
  if (game.state === 'finished') sound('win');
}

function scheduleAdvance() {
  clearTimeout(autoTimer);
  renderStatus();
  if (options.auto && game.canAdvance) autoTimer = setTimeout(advance, options.delay ?? 650);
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
  idleId = defer(() => { prefetch(); warmTask(); });
}

function updateTimer() {
  const label = copy('timer', { seconds: Math.ceil(game.remaining / 1000) });
  const timer = $('#timer');
  if (timer.textContent !== label) timer.textContent = label;
  if (game.tick() === 'finished') { renderStatus(); sound('win'); }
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
    options = { ...defaults, paddingX: nextOptions.padding, paddingY: nextOptions.padding, ...nextOptions };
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
    feedback.textContent = copy('skipped');
    scheduleAdvance();
  }
});
$('#teacher-task').addEventListener('click', () => {
  const id = [...matched.values()].at(-1);
  openTaskFor('teacher', symbols.get(id));
});
$('#restart').addEventListener('click', () => project ? applyProject(project, true) : start());
$('#mute').addEventListener('click', () => {
  sessionMuted = !sessionMuted;
  if (sessionMuted) audioPlayer.stop();
  renderStatus();
});

function applyProject(snapshot, replay = false) {
  const nextSettings = { ...defaults, ...snapshot.settings };
  const { mode, size, rounds, opponents, seconds, answer, first, second } = nextSettings;
  const players = [first.trim() || 'Игрок 1', second.trim() || 'Игрок 2'];
  let material = usableSymbols(snapshot)
    .map(item => ({ ...item, src: gameAssets.get(item.file, sourceFiles) }));
  const insufficient = material.length < minimumSymbols(size);
  if (insufficient && !editorPreview) {
    $('#project-error').textContent = 'Недостаточно игровых символов.';
    return;
  }
  if (insufficient) material = [...material, ...demo.filter(item => item.kind === 'letter')];
  const key = JSON.stringify([mode, size, rounds, opponents, seconds, answer, players, material]);
  const rearrange = project && project.shuffle !== snapshot.shuffle;
  const previousMuted = project?.settings.muted;
  project = snapshot;
  options = { ...nextSettings, players, scale: nextSettings.scale / 100, shuffle: true,
    auto: nextSettings.transition === 'auto', backdrop: gameAssets.get(snapshot.files.backdrop, sourceFiles) };
  if (replay || previousMuted !== options.muted) sessionMuted = options.muted;
  if (sessionMuted) audioPlayer.stop();
  for (const [id, family] of customFonts) if (!activeFileIds(snapshot).has(id)) {
    document.fonts.delete(family);
    customFonts.delete(id);
  }
  textWidths.clear();
  document.title = options.title || 'Доббль';
  $('.heading h1').textContent = options.title || 'Доббль';
  $('#project-description').textContent = options.description;
  const cover = gameAssets.get(snapshot.files.cover, sourceFiles);
  $('#project-cover').hidden = !cover;
  if (cover && $('#project-cover').getAttribute('src') !== cover) $('#project-cover').src = cover;
  taskWindow?.refreshStyle();
  if (replay || key !== projectContentKey) {
    taskWindow?.close();
    taskOwner = undefined;
    taskPolicy = undefined;
    clearTimeout(autoTimer);
    cancelAnimationFrame(frameId);
    projectContentKey = key;
    const clock = editorPreview ? () => 0 : undefined;
    game = new DobbleGame(material, { ...options, now: clock });
    symbols = new Map(material.map(item => [item.id, item]));
    arena.hidden = false;
    enterRound();
    if (mode === 'timed') updateTimer();
  } else {
    if (rearrange) for (const { nodes } of cards) nodes.splice(0, nodes.length, ...shuffle(nodes));
    refreshCards();
    renderStatus();
  }
}

if (editorPreview || projectTest) {
  setup.hidden = true;
  document.documentElement.dataset.player = editorPreview ? 'preview' : 'project';
}
if (editorPreview) {
  const announce = () => parent.postMessage({ type: 'dobble:ready' }, location.origin);
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.source !== parent) return;
    if (event.data?.type === 'dobble:ping') return announce();
    if (event.data?.type === 'dobble:preview-task' && game) {
      const entry = event.data.task;
      const symbol = entry.kind === 'speech'
        ? [...symbols.values()].find(item => entry.scope !== 'selected' || entry.symbolIds.includes(item.id))
        : null;
      openTaskFor('preview', symbol, entry);
      return;
    }
    if (event.data?.type !== 'dobble:preview') return;
    const snapshot = event.data.project;
    const ids = activeFileIds(snapshot);
    sourceFiles = Object.fromEntries(Object.entries({ ...sourceFiles, ...snapshot.media }).filter(([id]) => ids.has(id)));
    gameAssets.prune(ids, url => decoded.delete(url));
    applyProject(snapshot);
  });
  announce();
} else if (projectTest) {
  try {
    const loaded = await readProject(params.get('test') === '1' ? 'test' : params.get('test'));
    if (!loaded) throw new Error();
    sourceFiles = loaded.media;
    applyProject(loaded, true);
  } catch {
    $('#project-error').textContent = 'Не удалось открыть тестовую игру. Запустите её из редактора.';
  }
} else displaySettings();
