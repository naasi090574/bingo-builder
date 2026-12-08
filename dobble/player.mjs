import { DobbleGame, classicMinimum, generateClassicDeck, minimumSymbols, shuffle } from './engine.mjs';
import { arrangeSlots, fitRotated, fitManual, fitManualCircle, layoutRandom, overlapRatio, updateFieldAdjustment } from './layout.mjs';
import { defaults, defaultCopy, fontFamilies, activeFileIds, formatCopy, readProject, usableSymbols, taskSettingsDefaults, roundPlanKey, finishFileKeys, finishSoundAssets, readMedia, taskMediaIds, dobbleId } from './project.mjs?v=final-replay';
import { createMediaUrls, createSoundPlayer } from './media.mjs';

const $ = selector => document.querySelector(selector);
const form = $('#settings');
const arena = $('#arena');
const table = $('#table');
const viewport = $('#arena-viewport');
// Layout uses the same logical canvas in every host. Only this transform follows the viewport.
const stageWidth = 1120;
const stageHeight = 630;
let stageScale = 1;
function scaleStage() {
  if (viewport.hidden) return;
  const width = viewport.clientWidth;
  const height = embedded ? window.innerHeight : projectTest
    ? Math.max(1, window.innerHeight - viewport.offsetTop - 16) : Infinity;
  stageScale = Math.min(width / stageWidth, height / stageHeight) || 1;
  viewport.style.height = stageHeight * stageScale + 'px';
  arena.style.left = (width - stageWidth * stageScale) / 2 + 'px';
  arena.style.transform = `scale(${stageScale})`;
}
new ResizeObserver(scaleStage).observe(viewport);
window.addEventListener('resize', scaleStage);
const feedback = $('#feedback');
const next = $('#next');
const setup = $('.setup');
const fields = form.elements;
const params = new URLSearchParams(location.search);
const publicationId = params.get('published');
const editorPreview = !publicationId && params.has('preview') && window.parent !== window;
const projectTest = !publicationId && params.has('test');
const embedded = window.parent !== window;
document.documentElement.toggleAttribute('data-embedded', embedded);
const gameAssets = createMediaUrls();
const audioPlayer = createSoundPlayer();
const finishAudio = createSoundPlayer();
const finishLayer = $('#finish-layer');
const finishParticles = $('#finish-particles');
const finishArtwork = $('#finish-artwork');
const finishMessage = $('#finish-message');
let finaleModule;
let finaleFiles;
let finaleGeneration = 0;
let finaleTimer;
let finishArtworkTimer;
let celebrating = false;
let project;
let sessionMuted = false;
let projectContentKey;
let projectClockKey;
let sourceFiles = {};
let publicMedia;
const mediaLoads = new Map();
const pendingImages = new WeakMap();
const publicDownloads = [];
let activeDownloads = 0;
function downloadPublicMedia(blob) {
  return new Promise((resolve, reject) => {
    const start = () => {
      activeDownloads++;
      loadPublishedMedia(blob).then(resolve, reject).finally(() => {
        activeDownloads--;
        publicDownloads.shift()?.();
      });
    };
    if (activeDownloads < 6) start();
    else publicDownloads.push(start);
  });
}
function loadPublicFiles(ids) {
  if (!publicMedia) return Promise.resolve();
  return Promise.all([...new Set(ids)].filter(id => publicMedia[id] && !sourceFiles[id]).map(id => {
    if (!mediaLoads.has(id)) mediaLoads.set(id, downloadPublicMedia(publicMedia[id]).then(blob => {
      sourceFiles[id] = blob;
    }).finally(() => mediaLoads.delete(id)));
    return mediaLoads.get(id);
  }));
}

async function loadPublicSymbol(symbol) {
  await loadPublicFiles([symbol.file]);
  symbol.src = gameAssets.get(symbol.file, sourceFiles);
  return symbol.src;
}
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
document.fonts.addEventListener('loadingdone', () => {
  textWidths.clear();
  refreshCards();
});
const resizeCards = new ResizeObserver(entries => {
  entries.forEach(entry => renderLayout(entry.target));
  if (entries.some(entry => Number(entry.target.dataset.field) === layoutSelection?.field)) showLayoutSelection();
});
const cardDetails = new WeakMap();
let game;
let symbols;
let options;
let objectUrls = [];
let autoTimer;
let frameId;
let resumeTimer;
let timeoutNotice = false;
let clockReady;
const timer = $('#timer');
const timerDigits = $('#timer-digits');
const timerToggle = $('#timer-toggle');
const timerProgress = $('#timer-progress');
let idleId;
let matched;
let matchStartedAt = -Infinity;
let earned = new Set();
let previewHighlight;
let previewAwards = false;
let previewButton;
let previewFinale = false;
let buttonExample = $('#button-example');
const achievements = $('#achievements');
let achievementSlots = [];
let achievementCount = 0;
let shownRound;
let cards;
let roundKey;
let previewRounds;
let previewCursor;
const roundLayout = () => project?.roundLayouts?.[roundKey] ??
  (game.roundNumber === 1 ? project?.manualLayout : undefined) ?? {};
function areaBounds(area) {
  const { left, top } = area.getBoundingClientRect();
  const style = getComputedStyle(area);
  return { left, top, width: parseFloat(style.width), height: parseFloat(style.height) };
}
let layoutSelection;
let drag;

const isManual = () => project?.placement === 'manual';
const isEditingLayout = () => editorPreview && isManual();

function layoutMessage(type, payload) {
  if (editorPreview) parent.postMessage({ type: 'dobble:' + type, roundKey, ...payload }, location.origin);
}

function fieldWarning(entry) {
  return entry?.nodes.some(node => node.constrained) ?? false;
}

function circleInArea(area, bounds) {
  if (options.shape !== 'circle') return null;
  const card = area.parentElement;
  const field = card.getBoundingClientRect();
  return {
    x: (field.left + field.width / 2 - bounds.left) / stageScale,
    y: (field.top + field.height / 2 - bounds.top) / stageScale,
    radius: Math.max(0, Math.min(field.width, field.height) / (2 * stageScale) - card.clientLeft - 1),
  };
}

function useCircularSpace() {
  return options.shape === 'circle' && options.innerSize >= 100 &&
    options.paddingX <= defaults.paddingX && options.paddingY <= defaults.paddingY;
}

function positionSpace(area, bounds) {
  const circle = useCircularSpace() ? circleInArea(area, bounds) : null;
  return circle ? {
    x: circle.x - circle.radius, y: circle.y - circle.radius, width: circle.radius * 2, height: circle.radius * 2,
    space: 'circle',
  } : { x: 0, y: 0, width: bounds.width, height: bounds.height };
}

function relativePosition(space, x, y) {
  return { x: (x - space.x) / space.width, y: (y - space.y) / space.height, space: space.space };
}

function showLayoutSelection() {
  if (!isEditingLayout() || !cards) return;
  for (const entry of cards) {
    for (const node of entry.nodes) node.button.toggleAttribute('data-layout-selected',
      entry.field === layoutSelection?.field && node.id === layoutSelection.id);
  }
  const entry = cards[layoutSelection?.field];
  const node = entry?.nodes.find(item => item.id === layoutSelection?.id);
  const position = node?.geometry ? relativePosition(positionSpace(entry.area, areaBounds(entry.area)),
    node.geometry.x, node.geometry.y) : {};
  layoutMessage('layout-selection', {
    field: entry?.field ?? 0, id: node?.id ?? null, label: node?.button.getAttribute('aria-label'),
    x: position.x, y: position.y,
    angle: node?.angle, warning: fieldWarning(entry),
    actualScale: node?.actualScale, requestedScale: node?.adjustment?.scale ?? 100,
  });
}

function selectLayout(field, id = null) {
  layoutSelection = { field, id };
  showLayoutSelection();
}

function attachLayoutDrag(button, area, field, id) {
  button.addEventListener('pointerdown', event => {
    if (!isEditingLayout() || event.button !== 0) return;
    const node = cardDetails.get(area).find(item => item.id === id);
    if (!node?.geometry) return;
    selectLayout(field, id);
    const bounds = areaBounds(area);
    const offsetX = (event.clientX - bounds.left) / stageScale - node.geometry.x;
    const offsetY = (event.clientY - bounds.top) / stageScale - node.geometry.y;
    const handle = event.target.dataset.handle;
    if (handle === 'reset') return;
    drag = { pointer: event.pointerId, roundKey, button, offsetX, offsetY, handle,
      x: node.geometry.x, y: node.geometry.y, adjustment: node.adjustment, actualScale: node.actualScale };
    button.setPointerCapture(event.pointerId);
  });

  button.addEventListener('pointermove', event => {
    if (drag?.button !== button || drag.pointer !== event.pointerId || drag.roundKey !== roundKey || !isEditingLayout()) return;
    const bounds = areaBounds(area);
    if (!bounds.width || !bounds.height) return;
    const x = (event.clientX - bounds.left) / stageScale;
    const y = (event.clientY - bounds.top) / stageScale;
    let value;
    if (drag.handle === 'size') {
      const ratio = Math.hypot(x - drag.x, y - drag.y) / Math.max(1, Math.hypot(drag.offsetX, drag.offsetY));
      value = { scale: Math.min(350, Math.max(25, Math.round((drag.actualScale ?? 100) * ratio))) };
    } else if (drag.handle === 'rotate') {
      const delta = (Math.atan2(y - drag.y, x - drag.x) - Math.atan2(drag.offsetY, drag.offsetX)) * 180 / Math.PI;
      const angle = Math.round((drag.adjustment?.angle ?? 0) + delta);
      value = { angle: ((angle + 180) % 360 + 360) % 360 - 180 };
    } else {
      value = relativePosition(positionSpace(area, bounds), x - drag.offsetX, y - drag.offsetY);
    }
    moveLayoutSymbol(field, id, value);
  });

  const finish = event => {
    if (drag?.button !== button || drag.pointer !== event.pointerId) return;
    if (drag.value) layoutMessage('layout-move', { roundKey: drag.roundKey, field, id, value: drag.value });
    drag = undefined;
  };
  button.addEventListener('pointerup', finish);
  button.addEventListener('pointercancel', finish);
  button.addEventListener('lostpointercapture', finish);
  button.addEventListener('keydown', event => {
    if (!isEditingLayout()) return;
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!direction) return;
    const node = cardDetails.get(area).find(item => item.id === id);
    if (!node?.geometry || !area.clientWidth || !area.clientHeight) return;
    event.preventDefault();
    selectLayout(field, id);
    const step = event.shiftKey ? .05 : .015;
    const space = positionSpace(area, areaBounds(area));
    moveLayoutSymbol(field, id, relativePosition(space,
      node.geometry.x + direction[0] * step * space.width, node.geometry.y + direction[1] * step * space.height));
  });
}

function moveLayoutSymbol(field, id, value) {
  const entry = cards[field];
  const node = entry.nodes.find(item => item.id === id);
  const previous = roundLayout();
  const save = value => { project.roundLayouts = { ...project.roundLayouts, [roundKey]: value }; };
  const saved = node.adjustment;
  save(updateFieldAdjustment(previous, field, id, { ...saved, ...value }));
  if (Object.hasOwn(value, 'scale') || Object.hasOwn(value, 'angle')) {
    renderLayout(entry.area);
    drag.value = value;
    showLayoutSelection();
    return;
  }
  renderLayout(entry.area);
  const bounds = areaBounds(entry.area);
  const position = relativePosition(positionSpace(entry.area, bounds), node.geometry.x, node.geometry.y);
  save(updateFieldAdjustment(previous, field, id, { ...saved, ...position }));
  if (drag) drag.value = position;
  else layoutMessage('layout-move', { field, id, value: position });
  showLayoutSelection();
}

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
  return project?.hiddenText?.[key] ? '' : formatCopy(project ?? fallbackCopy, key, values);
}

function sound(event) {
  const entry = project?.sounds[event];
  if (!entry || sessionMuted) return;
  const current = game;
  const play = () => {
    if (sessionMuted || game !== current) return;
    audioPlayer.play(entry.choice, gameAssets.get(entry.file, sourceFiles), entry.volume * options.volume / 10000).catch(() => {});
  };
  if (entry.choice === 'custom' && publicMedia?.[entry.file] && !sourceFiles[entry.file]) {
    loadPublicFiles([entry.file]).then(play).catch(console.error);
  } else play();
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
      if (!finishLayer.hidden) styleFinishMessage();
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
  const bounds = areaBounds(area);
  const { width, height } = bounds;
  if (!width || !height) return;
  const circle = isManual() ? circleInArea(area, bounds) : null;
  const field = Number(area.dataset.field);
  const adjustments = new Map((isManual() ? roundLayout()[field] ?? [] : []).map(item => [item.id, item]));
  const slots = arrangeSlots(nodes.length, width, height, options.symbolGap ?? 4);
  const baseline = slots.map((slot, i) => {
    const { symbol, rotation, variance } = nodes[i];
    const angle = options.rotate ? rotation * (options.angle ?? 27) : 0;
    const scale = options.scale * (options.randomSize ? variance : 1);
    const aspect = symbol.src ? (symbol.text ? 1.15 : 1) : Math.max(.65, textAspect(symbol) * 1.12);
    const box = fitRotated(slot.width, slot.height, aspect, angle, scale);
    const radians = angle * Math.PI / 180;
    const sine = Math.abs(Math.sin(radians));
    const cosine = Math.abs(Math.cos(radians));
    return { ...box, x: slot.x, y: slot.y, angle,
      halfWidth: (box.width * cosine + box.height * sine) / 2,
      halfHeight: (box.width * sine + box.height * cosine) / 2,
    };
  });
  const placed = [...baseline];
  for (const [index, node] of nodes.entries()) {
    const override = adjustments.get(node.id);
    const adjustment = !isManual() || override?.reset ? undefined : override ?? project.layoutTemplate?.[field]?.[index];
    node.adjustment = adjustment;
    node.constrained = false;
    if (!adjustment) continue;
    const original = baseline[index];
    const angle = original.angle + (adjustment.angle ?? 0);
    const manual = { scale: 100, ...adjustment };
    const circular = circle?.radius > 0 && useCircularSpace();
    if (!circular && circle && manual.space === 'circle') {
      if (manual.x !== undefined) manual.x = (circle.x - circle.radius + manual.x * circle.radius * 2) / width;
      if (manual.y !== undefined) manual.y = (circle.y - circle.radius + manual.y * circle.radius * 2) / height;
    }
    const fitAt = scale => circular
      ? fitManualCircle(original, bounds, circle, angle, { ...manual, scale })
      : fitManual(original, bounds, angle, { ...manual, scale });
    const available = fit => placed.every((other, i) => i === index || overlapRatio(fit, other) < .00001);
    let fit = fitAt(manual.scale);
    if (!options.manualOverlap && !available(fit)) {
      node.constrained = true;
      let low = Math.min(25, manual.scale);
      let high = manual.scale;
      fit = fitAt(low);
      if (!available(fit)) continue;
      for (let sample = 0; sample < 9; sample++) {
        const scale = (low + high) / 2;
        const candidate = fitAt(scale);
        if (available(candidate)) { low = scale; fit = candidate; }
        else high = scale;
      }
    }
    placed[index] = { ...fit, angle };
  }
  for (const [index, { button, symbol }] of nodes.entries()) {
    const fit = placed[index];
    const { angle } = fit;
    nodes[index].geometry = fit;
    nodes[index].actualScale = Math.round(100 * fit.width / baseline[index].width);
    nodes[index].angle = angle;
    const spacing = options.symbolSpacing ?? 0;
    const letters = Math.max(1, symbol.text?.length ?? 1);
    const safeSpacing = Math.min(spacing, fit.width * .4 / Math.max(1, letters));
    const fontSize = Math.min(fit.height * Math.min(symbol.src ? .27 : .95, (symbol.src ? .25 : .84) * (options.symbolSize ?? 100) / 100),
      (fit.width - Math.max(0, safeSpacing * letters)) / (textAspect(symbol) * 1.06));
    button.style.setProperty('--angle', angle + 'deg');
    Object.assign(button.style, {
      left: fit.x + 'px', top: fit.y + 'px', width: fit.width + 'px', height: fit.height + 'px',
      fontSize: fontSize + 'px', letterSpacing: safeSpacing + 'px',
    });
  }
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
  const field = side ? opponent + 1 : 0;
  area.dataset.field = field;
  card.addEventListener('click', event => {
    if (isEditingLayout() && !event.target.closest('.symbol')) selectLayout(field);
  });
  card.append(area);
  slot.append(card);
  const random = project ? layoutRandom(JSON.stringify([ids, field, project.shuffle])) : Math.random;
  const ordered = options.shuffle ? shuffle(ids, random) : [...ids].sort();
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
      if (symbol.src === 'pending') {
        const load = loadPublicSymbol(symbol).then(url => { if (url) img.src = url; }).catch(console.error);
        pendingImages.set(img, load);
      }
      else img.src = symbol.src;
      button.append(img);
    }
    if (symbol.text) {
      const text = document.createElement('span');
      text.textContent = symbol.text;
      button.append(text);
    }
    button.addEventListener('click', event => {
      if (isEditingLayout()) {
        if (event.target.dataset.handle === 'reset') layoutMessage('layout-reset', { field, id });
        selectLayout(field, id);
        return;
      }
      sound('click');
      handle(game.select(side, id));
    });
    if (editorPreview) {
      for (const [handle, corner, title] of [
        ['size', 'nw', 'Изменить размер'], ['size', 'ne', 'Изменить размер'],
        ['size', 'sw', 'Изменить размер'], ['size', 'se', 'Изменить размер'],
        ['rotate', 'top', 'Повернуть'], ['reset', 'bottom', 'Сбросить символ'],
      ]) {
        const grip = document.createElement('span');
        grip.className = 'symbol-grip ' + corner;
        grip.dataset.handle = handle;
        grip.title = title;
        grip.setAttribute('aria-hidden', 'true');
        if (handle === 'reset') grip.textContent = '↶';
        if (handle === 'rotate') grip.textContent = '⟳';
        button.append(grip);
      }
      attachLayoutDrag(button, area, field, id);
    }
    area.append(button);
    return { id, symbol, button, rotation: random() * 2 - 1, variance: .65 + random() * .35 };
  });
  cardDetails.set(area, nodes);
  resizeCards.observe(area);
  return { card, slot, area, nodes, field };
}

function renderTable() {
  resizeCards.disconnect();
  const { main, extras } = game.current;
  roundKey = JSON.stringify([game.roundNumber, main, extras]);
  if (editorPreview) {
    const hasMaterial = usableSymbols(project).length >= minimumSymbols(options.size);
    layoutMessage('preview-round', { number: game.roundNumber, total: game.total, hasMaterial });
  }
  cards = [makeCard(main, 0), ...extras.map((ids, i) => makeCard(ids, 1, i))];
  const opponents = document.createElement('div');
  opponents.className = 'opponents';
  opponents.style.setProperty('--columns', Math.min(4, Math.ceil(Math.sqrt(extras.length))));
  opponents.append(...cards.slice(1).map(card => card.slot));
  table.toggleAttribute('data-multiple', extras.length > 1);
  table.replaceChildren(cards[0].slot, opponents);
  refreshCards();
  if (isEditingLayout()) describeLayoutFields();
}

function describeLayoutFields() {
  layoutMessage('layout-fields', {
    fields: cards.map(entry => entry.card.getAttribute('aria-label')),
    slots: cards.map(entry => entry.nodes.map(node => node.id)),
  });
  selectLayout(Math.min(layoutSelection?.field ?? 0, cards.length - 1));
}

let fieldOffsetX = 0;
let fieldOffsetY = 0;
function positionFields() {
  const x = options.cardOffsetX;
  const y = options.cardOffsetY;
  if (x || y) {
    const stage = arena.getBoundingClientRect();
    const bounds = cards.map(({ card }) => card.getBoundingClientRect());
    const clamp = (value, lower, upper) => Math.max(Math.min(0, lower), Math.min(value, Math.max(0, upper)));
    fieldOffsetX = clamp(x, (stage.left - Math.min(...bounds.map(rect => rect.left))) / stageScale + fieldOffsetX,
      (stage.right - Math.max(...bounds.map(rect => rect.right))) / stageScale + fieldOffsetX);
    fieldOffsetY = clamp(y, (stage.top - Math.min(...bounds.map(rect => rect.top))) / stageScale + fieldOffsetY,
      (stage.bottom - Math.max(...bounds.map(rect => rect.bottom))) / stageScale + fieldOffsetY);
  } else {
    fieldOffsetX = 0;
    fieldOffsetY = 0;
  }
  table.style.translate = fieldOffsetX || fieldOffsetY ? `${fieldOffsetX}px ${fieldOffsetY}px` : '';
  arena.toggleAttribute('data-fields-shifted', Boolean(fieldOffsetX || fieldOffsetY));
}

function paintArenaBackground(settings, background) {
  const transparent = settings.transparent || settings.backgroundMode === 'transparent';
  arena.toggleAttribute('data-transparent', transparent);
  document.documentElement.toggleAttribute('data-transparent', transparent);
  arena.style.setProperty('--game-color', settings.gameColor);
  arena.style.backgroundImage = settings.backgroundMode === 'image' && background ? `url("${background}")` : '';
  arena.style.backgroundSize = settings.bgSize + '% auto';
  arena.style.backgroundPosition = settings.bgX + '% ' + settings.bgY + '%';
}

function refreshCards() {
  if (!cards) return;
  const percent = key => options[key] + '%';
  const px = key => options[key] + 'px';
  const set = (element, values) => {
    for (const [name, value] of Object.entries(values)) element.style.setProperty('--' + name, value);
  };
  arena.dataset.matchEffect = options.matchEffect;
  arena.toggleAttribute('data-large-fields', options.cardSize > 100);
  paintArenaBackground(options, project && gameAssets.get(project.files.gameBackground, sourceFiles));
  set(arena, {
    'game-color': options.gameColor, 'panel-color': options.panelColor, 'panel-opacity': percent('panelOpacity'),
    'match-shadow': options.matchGlowEnabled && options.matchGlow
      ? `drop-shadow(0 0 ${px('matchGlow')} var(--match-color))` : 'none',
    'match-scale': options.matchZoomEnabled ? 1 + options.matchZoom / 100 : 1,
    'match-duration': options.matchDuration + 'ms',
    'round-x': options.roundX, 'round-y': options.roundY,
    'timer-x': options.timerX, 'timer-y': options.timerY, 'timer-size': options.timerSize / 100,
    'timer-fill': options.timerFill, 'timer-button-fill': options.timerButtonFill, 'timer-bar': options.timerBarColor, 'timer-bar-track': options.timerBarTrack, 'timer-opacity': percent('timerOpacity'), 'timer-warning': options.timerWarningColor,
    'timer-backdrop': options.timerBackdrop ? `url("${options.timerBackdrop}")` : 'none',
    'mute-size': px('muteSize'), 'mute-color': options.muteColor, 'mute-x': percent('muteX'), 'mute-y': percent('muteY'),
    'button-color': options.buttonColor, 'button-text': options.buttonText, 'match-color': options.matchColor, 'wrong-color': options.wrongColor,
    'button-background-opacity': percent('buttonBackgroundOpacity'),
    'button-border-color': options.buttonBorderColor, 'button-border-width': px('buttonBorderWidth'),
    'button-border-opacity': percent('buttonBorderOpacity'), 'button-radius': px('buttonRadius'),
    'ui-font': fontFamily('ui'), 'ui-color': options.uiColor, 'ui-size': options.uiSize / 100, 'ui-weight': options.uiWeight,
    'ui-spacing': px('uiSpacing'), 'card-gap': px('cardGap'), 'card-size': options.cardSize / 100,
    'bar-width': percent('barWidth'), 'bar-side': options.barSide, 'controls-width': percent('controlsWidth'),
    'controls-side': options.controlsSide, 'controls-lift': px('controlsLift'), 'image-scale': options.imageScale / 100,
  });
  for (const [prefix, selector] of Object.entries({
    roundText: '#round', timerText: '#timer-digits', timerButtonText: '#timer-toggle', instructionText: '#feedback', buttonLabel: '.controls', correctText: '#correct-feedback',
  })) {
    const target = $(selector);
    if (options[prefix + 'Enabled']) {
      set(target, {
        'text-font': fontFamily(prefix), 'text-size': options[prefix + 'Size'] / 100,
        'text-color': options[prefix + 'Color'], 'text-weight': options[prefix + 'Weight'],
        'text-spacing': px(prefix + 'Spacing'),
      });
      target.setAttribute('data-own-text-style', '');
    } else {
      target.removeAttribute('data-own-text-style');
      for (const name of ['font', 'size', 'color', 'weight', 'spacing']) target.style.removeProperty('--text-' + name);
    }
  }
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
    const base = options.shape === 'circle' ? 14.65 : ['square', 'image'].includes(options.shape) ? 0 : options.radius * (1 - Math.SQRT1_2);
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
  positionFields();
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
    await loadPublicFiles(taskMediaIds(chosen));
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

function renderAchievements() {
  const visible = ['images', 'both'].includes(options.progressMode);
  achievements.hidden = !visible;
  if (!visible) return;
  const vertical = options.achievementDirection === 'vertical';
  const count = game.total;
  const gap = Math.min(options.achievementGap, Math.floor(88 / Math.ceil(Math.sqrt(count))));
  const maxWidth = vertical ? 650 : 875;
  const maxHeight = vertical ? 330 : 104;
  let size = options.achievementSize;
  let columns;
  let rows;
  do {
    columns = Math.max(1, Math.floor((maxWidth + gap) / (size + gap)));
    rows = Math.max(1, Math.floor((maxHeight + gap) / (size + gap)));
    if (columns * rows >= count || size <= 3) break;
    size--;
  } while (true);
  achievements.style.setProperty('--award-size', size + 'px');
  achievements.style.setProperty('--award-gap', gap + 'px');
  achievements.style.setProperty('--award-cols', vertical ? Math.ceil(count / rows) : Math.min(count, columns));
  achievements.style.setProperty('--award-rows', vertical ? Math.min(rows, count) : Math.ceil(count / columns));
  achievements.style.setProperty('--award-flow', vertical ? 'column' : 'row');
  const width = (vertical ? Math.ceil(count / rows) : Math.min(count, columns)) * (size + gap) - gap;
  const height = (vertical ? Math.min(rows, count) : Math.ceil(count / columns)) * (size + gap) - gap;
  achievements.style.left = Math.min(stageWidth - width, Math.max(0, stageWidth * options.achievementX / 100 - width / 2)) + 'px';
  achievements.style.top = Math.min(stageHeight - height, Math.max(0, stageHeight * options.achievementY / 100 - height / 2)) + 'px';
  achievements.toggleAttribute('data-animated', options.achievementAnimation);
  achievements.toggleAttribute('data-hide-empty', !options.achievementEmpty);
  if (achievementCount !== count) {
    achievementSlots = Array.from({ length: count }, () => document.createElement('span'));
    achievements.replaceChildren(...achievementSlots);
    achievementCount = count;
  }
  for (const [index, slot] of achievementSlots.entries()) {
    const unlocked = earned.has(index + 1);
    slot.toggleAttribute('data-earned', unlocked);
    const id = options.achievementSource === 'individual' ? project?.achievements?.[index] : project?.files.achievement;
    const src = unlocked || previewAwards ? gameAssets.get(id, sourceFiles) : '';
    if (src && slot.firstElementChild?.getAttribute('src') !== src) {
      const image = document.createElement('img');
      image.alt = '';
      image.decoding = 'async';
      image.src = src;
      slot.replaceChildren(image);
    } else if (!src && slot.hasChildNodes()) slot.replaceChildren();
  }
  achievements.setAttribute('aria-label', 'Завершено раундов: ' + earned.size + ' из ' + count);
}

function setButtonCopy(button, key, fallback) {
  const value = copy(key);
  button.textContent = value || fallback;
  button.setAttribute('aria-label', value || defaultCopy[key]);
}

function renderStatus() {
  const finished = game.state === 'finished';
  const editing = isEditingLayout();
  const active = game.state === 'playing' && !editing && !game.blocked;
  const competition = game.mode === 'competition';
  const { player, roundNumber, total, opponent, scores } = game;
  const roundCopy = copy('round', { round: roundNumber, total });
  const opponentCopy = game.mode === 'all' ? copy('opponents', { current: opponent + 1, total: game.current.extras.length }) : '';
  $('#round').textContent = [roundCopy, opponentCopy].filter(Boolean).join(' · ');
  $('#score').textContent = competition ? options.players.map((name, i) => copy('playerScore', { name, score: scores[i] })).filter(Boolean).join(' · ') : '';
  $('#round').hidden = options.hideRounds || ['images', 'none'].includes(options.progressMode) || !$('#round').textContent;
  $('#score').hidden = options.hideScore || !competition || !$('#score').textContent;
  renderAchievements();
  timer.hidden = !game.clockEnabled || options.hideTimer || Boolean(project?.hiddenText?.timer);
  timerProgress.hidden = !options.timerBar;
  const pauseVisible = project?.settings.timerPauseVisible ?? !project?.hiddenText?.timerPause;
  timerToggle.hidden = !pauseVisible || (game.state === 'finished' && !resumeTimer) || game.clockStopped !== undefined;
  timerToggle.disabled = editorPreview || game.clockPending || (game.pauses.size > 0 && !resumeTimer);
  const timerToggleKey = resumeTimer ? 'timerResume' : 'timerPause';
  const timerLabel = copy(timerToggleKey);
  timerToggle.textContent = timerToggle.hidden ? '' : timerLabel || defaultCopy[timerToggleKey];
  timerToggle.title = timerLabel;
  timerToggle.setAttribute('aria-label', timerLabel || defaultCopy[timerToggleKey]);
  timerToggle.setAttribute('aria-pressed', String(Boolean(resumeTimer)));
  renderTimer();
  $('#confirm').hidden = !active || game.answer !== 'oral';
  $('#pass').hidden = !active || !competition || options.hidePass;
  const teacher = $('#teacher-task');
  teacher.hidden = editing || finished || !hasTasks() || project.taskSettings.mode !== 'teacher';
  teacher.disabled = Boolean(taskOwner);
  next.hidden = editing || game.state !== 'answered';
  const example = previewFinale ? (options.finishReplay && !celebrating ? 'restart' : null) : previewButton;
  if (example && !buttonExample) {
    buttonExample = document.createElement('button');
    buttonExample.type = 'button';
    buttonExample.id = 'button-example';
    buttonExample.className = 'primary';
    buttonExample.disabled = true;
    next.parentElement.append(buttonExample);
  }
  if (buttonExample) {
    buttonExample.hidden = !example;
    buttonExample.parentElement.toggleAttribute('data-button-example', Boolean(example));
    if (example) setButtonCopy(buttonExample, example, example === 'restart' ? '↻' : '→');
  }
  next.disabled = !game.canAdvance;
  setButtonCopy(next, roundNumber === total && opponent + 1 === game.current.extras.length ? 'finish' : 'next', '→');
  $('#restart').hidden = editing || !finished || !options.finishReplay || (celebrating && finishLayer.hidden);
  setButtonCopy($('#confirm'), 'confirm', '✓');
  setButtonCopy($('#pass'), 'pass', '↠');
  setButtonCopy($('#restart'), 'restart', '↻');
  setButtonCopy(teacher, 'teacherTask', '✎');
  $('#mute').hidden = !project || options.hideSound;
  arena.toggleAttribute('data-layout-editing', editing);
  const muteKey = sessionMuted ? 'unmute' : 'mute';
  $('#mute').setAttribute('aria-label', copy(muteKey) || defaultCopy[muteKey]);
  $('#mute').title = copy(muteKey);
  $('#mute').setAttribute('aria-pressed', String(sessionMuted));
  const correctFeedback = $('#correct-feedback');
  const correct = matched.get(opponent);
  const solved = !editing && !finished && game.state === 'answered' && Boolean(correct);
  feedback.hidden = editing || solved || options.hideFeedback;
  correctFeedback.hidden = options.hideFeedback || !solved;
  correctFeedback.textContent = solved ? copy('correct') : '';
  const previewMatch = previewHighlight === 'correct' ? game.match : null;
  const previewWrong = previewHighlight === 'wrong' ? game.pair[0].find(id => id !== game.match) : null;
  for (const [index, entry] of cards.entries()) {
    const side = Number(index !== 0);
    const current = index === opponent + 1;
    entry.card.toggleAttribute('data-active', current && !finished);
    entry.card.toggleAttribute('data-completed', side === 1 && matched.has(index - 1));
    for (const { id, button } of entry.nodes) {
      button.disabled = !editing && (!active || game.answer === 'oral' || (side === 1 && !current));
      button.setAttribute('aria-pressed', String((!side || current) && game.selection?.side === side && game.selection.id === id));
      const highlighted = (!side || current) && ((!finished && correct === id) || id === previewMatch);
      button.toggleAttribute('data-match', highlighted);
      button.toggleAttribute('data-preview-wrong', !side && id === previewWrong);
    }
  }
  if (editing) {
    feedback.textContent = '';
  } else if (timeoutNotice && (!finished || !competition)) {
    feedback.textContent = copy('timerExpired');
  } else if (finished) {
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
  timeoutNotice = false;
  for (const button of table.querySelectorAll('[data-wrong]')) button.removeAttribute('data-wrong');
  if (result.kind === 'wrong') {
    renderStatus();
    feedback.textContent = copy('wrong');
    sound('wrong');
    for (const { side, id } of result.positions) {
      const button = cards[side ? game.opponent + 1 : 0].nodes.find(node => node.id === id).button;
      button.setAttribute('data-wrong', '');
    }
  } else if (result.kind === 'correct') {
    matched.set(game.opponent, result.id);
    matchStartedAt = performance.now();
    if (matched.size === game.current.extras.length) earned.add(game.roundNumber);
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

function finishAudioSource() {
  if (options.finishSound === 'custom') return gameAssets.get(project?.files.finishSoundFile, sourceFiles);
  if (options.finishSound === 'game' && project?.sounds.win.choice === 'custom') {
    return gameAssets.get(project.sounds.win.file, sourceFiles);
  }
  return finishSoundAssets[options.finishSound];
}

function prepareFinale() {
  if (options.finishEffect !== 'none') finaleModule ??= import('./finish.mjs').catch(() => null);
  if ((!projectTest && !publicationId) || !project) return Promise.resolve();
  const missing = finishFileKeys.map(key => project.files[key]).filter(id => id && !sourceFiles[id]);
  finaleFiles ??= (publicationId ? loadPublicFiles(missing)
    : readMedia(missing).then(files => Object.assign(sourceFiles, files))).then(() => {
    const image = gameAssets.get(project.files.finishArtwork, sourceFiles);
    if (image) {
      const preload = new Image();
      preload.src = image;
      preload.decode().catch(() => {});
    }
    if (!sessionMuted && options.finishVolume && options.volume) finishAudio.preload(finishAudioSource());
    if (options.finishMessageVisible && options.finishTextEnabled) fontFamily('finishText');
  }).catch(() => {});
  return finaleFiles;
}

function styleFinishMessage() {
  finishMessage.style.left = options.finishX + '%';
  finishMessage.style.top = options.finishY + '%';
  finishMessage.style.transform = `translate(-${options.finishX}%, -${options.finishY}%)`;
  finishMessage.toggleAttribute('data-own-text-style', options.finishTextEnabled);
  if (!options.finishTextEnabled) return;
  const style = finishMessage.style;
  style.setProperty('--text-font', fontFamily('finishText'));
  style.setProperty('--text-size', options.finishTextSize / 100);
  style.setProperty('--text-color', options.finishTextColor);
  style.setProperty('--text-weight', options.finishTextWeight);
  style.setProperty('--text-spacing', options.finishTextSpacing + 'px');
}

function paintFinale() {
  const image = gameAssets.get(project?.files.finishArtwork, sourceFiles);
  finishArtwork.hidden = !image;
  if (image) {
    if (finishArtwork.getAttribute('src') !== image) finishArtwork.src = image;
    finishArtwork.style.setProperty('--finish-art-size', options.finishArtworkSize + '%');
    finishArtwork.style.left = options.finishArtworkX + '%';
    finishArtwork.style.top = options.finishArtworkY + '%';
    finishArtwork.style.transform = `translate(-${options.finishArtworkX}%, -${options.finishArtworkY}%)`;
  } else finishArtwork.removeAttribute('src');
  finishMessage.hidden = !options.finishMessageVisible || !options.finishMessage.trim();
  finishMessage.textContent = finishMessage.hidden ? '' : options.finishMessage;
  if (!finishMessage.hidden) styleFinishMessage();
  finishLayer.hidden = false;
}

function stopFinale() {
  finaleGeneration++;
  clearTimeout(finaleTimer);
  clearTimeout(finishArtworkTimer);
  finishParticles.replaceChildren();
  finishLayer.hidden = true;
  celebrating = false;
  finishAudio.stop();
}

async function showFinale(preview = false) {
  stopFinale();
  const generation = finaleGeneration;
  celebrating = true;
  renderStatus();
  const play = () => {
    if (sessionMuted || options.finishSound === 'none') return;
    const legacy = options.finishSound === 'game' ? project?.sounds.win : null;
    const source = finishAudioSource();
    if (!source && (!legacy || legacy.choice === 'custom')) return;
    const volume = options.finishVolume * options.volume * (legacy?.volume ?? 100) / 1000000;
    finishAudio.play(legacy?.choice ?? 'custom', source, volume).catch(() => {});
  };
  const playAfterLoading = !finishAudioSource() &&
    (options.finishSound === 'custom' || project?.sounds.win.choice === 'custom' && options.finishSound === 'game');
  if (!playAfterLoading) play();
  await prepareFinale();
  const runtime = options.finishEffect === 'none' ? null : await finaleModule;
  if (generation !== finaleGeneration) return;
  if (playAfterLoading) play();
  const duration = runtime && !matchMedia('(prefers-reduced-motion: reduce)').matches ? options.finishDuration * 1000 : 0;
  paintFinale();
  renderStatus();
  if (!finishArtwork.hidden && options.finishArtworkTiming === 'timed') {
    finishArtwork.decode().catch(() => {}).then(() => {
      if (generation !== finaleGeneration) return;
      finishArtworkTimer = setTimeout(() => { finishArtwork.hidden = true; }, options.finishArtworkSeconds * 1000);
    });
  }
  finaleTimer = setTimeout(() => {
    finishParticles.replaceChildren();
    if (preview && !previewFinale) finishLayer.hidden = true;
    celebrating = false;
    renderStatus();
  }, preview ? Math.max(duration, 1500) : duration);
  if (duration) runtime.celebrate(finishParticles, options.finishEffect, duration, options.finishIntensity);
}

function advance() {
  if (!game.advance()) {
    renderStatus();
    return;
  }
  timeoutNotice = false;
  if (game.roundNumber !== shownRound) enterRound();
  else renderStatus();
  if (game.state === 'finished') {
    if (earned.size === game.total) showFinale();
    else sound('win');
  }
}

function scheduleAdvance() {
  clearTimeout(autoTimer);
  renderStatus();
  const finalVictory = game.roundNumber === game.total && earned.size === game.total;
  if (!isEditingLayout() && options.auto && game.canAdvance && !finalVictory) {
    const hasEffect = options.matchEffect !== 'none' &&
      (options.matchEffect !== 'glow' || options.matchGlowEnabled || options.matchZoomEnabled);
    const effectRemaining = hasEffect ? options.matchDuration - (performance.now() - matchStartedAt) : 0;
    autoTimer = setTimeout(advance, Math.max(options.delay ?? 650, effectRemaining));
  }
}

function prefetch() {
  const upcoming = game.prepareNext();
  if (!upcoming) return;
  for (const id of new Set([upcoming.main, ...upcoming.extras].flat())) {
    const symbol = symbols.get(id);
    if (symbol.src === 'pending') {
      loadPublicSymbol(symbol).catch(console.error);
      continue;
    }
    const url = symbol.src;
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
  timeoutNotice = false;
  matched = new Map();
  matchStartedAt = -Infinity;
  previewHighlight = false;
  renderTable();
  renderStatus();
  idleId = defer(() => {
    prefetch();
    warmTask();
    if (!editorPreview) prepareFinale();
    if (publicationId) {
      const upcoming = project.achievements?.[game.roundNumber - 1];
      loadPublicFiles([upcoming]).then(renderAchievements).catch(console.error);
    }
  });
  cancelAnimationFrame(frameId);
  if (!editorPreview && game.clockEnabled) {
    startClockWhenReady();
    frameId = requestAnimationFrame(updateTimer);
  }
}

function startClockWhenReady() {
  if (!game.clockPending || game === clockReady?.game && shownRound === clockReady?.round) return;
  const current = game;
  const ready = { game, round: shownRound };
  clockReady = ready;
  const images = [...table.querySelectorAll('img')];
  if (options.backdrop) {
    const image = new Image();
    image.src = options.backdrop;
    images.push(image);
  }
  Promise.allSettled(images.map(async image => { await pendingImages.get(image); await image.decode(); })).then(() => {
    requestAnimationFrame(() => {
      if (clockReady !== ready || game !== current || shownRound !== ready.round) return;
      clockReady = undefined;
      current.startClock();
      renderStatus();
    });
  });
}

function renderTimer() {
  if (timer.hidden) return;
  const seconds = Math.ceil(game.remaining / 1000);
  const time = [Math.floor(seconds / 60), seconds % 60].map(value => String(value).padStart(2, '0')).join(':');
  const label = copy('timer', { seconds, time });
  if (timerDigits.textContent !== label) {
    timerDigits.textContent = label;
    timerDigits.animate([{ opacity: .66 }, { opacity: 1 }], {
      duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 160,
    });
  }
  timer.toggleAttribute('data-warning', options.timerWarning && seconds <= Math.min(10, Math.max(1, Math.ceil(game.duration / 5000))));
  const ratio = Math.round(Math.min(1, game.remaining / game.duration) * 200) / 200;
  if (timerProgress.style.getPropertyValue('--remaining') !== String(ratio)) timerProgress.style.setProperty('--remaining', ratio);
}

function updateTimer() {
  game.tick();
  const expired = Boolean(game.clockOutcome);
  if (expired) {
    game.clockOutcome = undefined;
    clearTimeout(autoTimer);
    if (game.roundNumber !== shownRound) {
      enterRound();
      timeoutNotice = true;
      renderStatus();
      return;
    }
    timeoutNotice = true;
    if (game.state !== 'finished') {
      startClockWhenReady();
      scheduleAdvance();
    }
    renderStatus();
  }
  renderTimer();
  if (game.state === 'finished') {
    renderStatus();
    if (expired) sound('win');
  } else frameId = requestAnimationFrame(updateTimer);
}

timerToggle.addEventListener('click', () => {
  if (!game || editorPreview) return;
  if (resumeTimer) {
    resumeTimer();
    resumeTimer = undefined;
    scheduleAdvance();
  } else {
    resumeTimer = game.pause();
    clearTimeout(autoTimer);
    renderStatus();
  }
});

function start() {
  const data = new FormData(form);
  const urls = [];
  try {
    const nextOptions = readOptions(data, urls);
    const material = collectSymbols(data, urls);
    const instance = new DobbleGame(material, { ...nextOptions, deferClock: true });
    clearTimeout(autoTimer);
    cancelAnimationFrame(frameId);
    cancelDefer(idleId);
    objectUrls.forEach(url => {
      decoded.delete(url);
      URL.revokeObjectURL(url);
    });
    objectUrls = urls;
    options = { ...defaults, paddingX: nextOptions.padding, paddingY: nextOptions.padding, ...nextOptions };
    stopFinale();
    game = instance;
    resumeTimer = undefined;
    earned = new Set();
    symbols = new Map(material.map(symbol => [symbol.id, symbol]));
    document.documentElement.toggleAttribute('data-transparent', options.transparent);
    arena.toggleAttribute('data-transparent', options.transparent);
    viewport.hidden = false;
    arena.hidden = false;
    scaleStage();
    setup.open = false;
    $('#error').value = '';
    enterRound();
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
  if (sessionMuted) {
    audioPlayer.stop();
    finishAudio.stop();
  }
  renderStatus();
});

function applyProject(snapshot, replay = false) {
  const nextSettings = { ...defaults, ...snapshot.settings };
  const { mode, size, rounds, opponents, seconds, answer, first, second } = nextSettings;
  const players = [first.trim() || 'Игрок 1', second.trim() || 'Игрок 2'];
  let material = usableSymbols(snapshot)
    .map(item => ({ ...item, src: gameAssets.get(item.file, sourceFiles) || (publicationId && item.file ? 'pending' : '') }));
  const insufficient = material.length < minimumSymbols(size);
  if (insufficient && !editorPreview) {
    $('#project-error').textContent = 'Недостаточно игровых символов.';
    return;
  }
  if (insufficient) material = [...material, ...demo.filter(item => item.kind === 'letter')];
  // The persisted shuffle revision and material IDs reproduce the same sequence on restart.
  const seed = JSON.stringify(material.map(item => item.id));
  const key = JSON.stringify([mode, size, rounds, opponents, answer, players, material, snapshot.roundRevision]);
  const clockKey = [seconds, nextSettings.timerMode, nextSettings.timerScope, nextSettings.timerAction].join('|');
  const previousMuted = project?.settings.muted;
  const wasManual = isManual();
  project = snapshot;
  options = { ...nextSettings, players, scale: nextSettings.scale / 100, shuffle: true,
    auto: nextSettings.transition === 'auto', backdrop: gameAssets.get(snapshot.files.backdrop, sourceFiles),
    timerBackdrop: (nextSettings.timerMode === 'on' ||
      (nextSettings.timerMode === 'auto' && mode === 'timed')) && !nextSettings.hideTimer
      ? gameAssets.get(snapshot.files.timerBackdrop, sourceFiles) : '' };
  if (replay || previousMuted !== options.muted) sessionMuted = options.muted;
  if (sessionMuted) {
    audioPlayer.stop();
    finishAudio.stop();
  }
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
    stopFinale();
    taskWindow?.close();
    taskOwner = undefined;
    taskPolicy = undefined;
    clearTimeout(autoTimer);
    cancelAnimationFrame(frameId);
    projectContentKey = key;
    projectClockKey = clockKey;
    const clock = editorPreview ? () => 0 : undefined;
    const random = layoutRandom(snapshot.roundRevision ? JSON.stringify([seed, snapshot.roundRevision]) : seed);
    const roundPlan = snapshot.roundPlan?.key === roundPlanKey(snapshot) ? snapshot.roundPlan.rounds : undefined;
    game = new DobbleGame(material, { ...options, now: clock, random, roundPlan, deferClock: !editorPreview });
    resumeTimer = undefined;
    earned = new Set();
    symbols = new Map(material.map(item => [item.id, item]));
    viewport.hidden = false;
    arena.hidden = false;
    scaleStage();
    if (editorPreview) {
      previewRounds = [game.current];
      previewCursor = 1;
      const generator = game.generator;
      game.generator = { next() {
        const index = previewCursor++;
        return (previewRounds[index] ??= generator.next());
      } };
    }
    enterRound();
  } else {
    if (editorPreview && projectClockKey !== clockKey) {
      projectClockKey = clockKey;
      game.configureClock(options);
    }
    refreshCards();
    renderStatus();
    if (!wasManual && isEditingLayout()) describeLayoutFields();
    else showLayoutSelection();
  }
}

if (editorPreview || projectTest || publicationId) {
  setup.hidden = true;
  if (publicationId) $('.heading').hidden = true;
  document.documentElement.dataset.player = editorPreview ? 'preview' : publicationId ? 'published' : 'project';
}
if (editorPreview) {
  const announce = () => parent.postMessage({ type: 'dobble:ready' }, location.origin);
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.source !== parent) return;
    if (event.data?.type === 'dobble:ping') return announce();
    if (event.data?.type === 'dobble:preview-step' && game) {
      const number = event.data.number ?? (game.roundNumber + event.data.step);
      if (!Number.isInteger(number) || number < 1 || number > game.total || number === game.roundNumber) return;
      previewCursor = previewRounds.length;
      while (number > previewRounds.length) game.generator.next();
      clearTimeout(autoTimer);
      taskWindow?.close();
      game.current = previewRounds[number - 1];
      previewCursor = number;
      game.roundNumber = number;
      game.prepared = null;
      game.opponent = 0;
      game.selection = null;
      game.state = 'playing';
      enterRound();
      return;
    }
    if (event.data?.type === 'dobble:preview-finish' && game) {
      showFinale(true);
      return;
    }
    if (event.data?.type === 'dobble:preview-awards' && game) {
      previewAwards = event.data.shown === true;
      renderAchievements();
      return;
    }
    if (['dobble:preview-match', 'dobble:preview-wrong'].includes(event.data?.type) && game) {
      const sample = event.data.type === 'dobble:preview-match' ? 'correct' : 'wrong';
      previewHighlight = previewHighlight === sample ? false : sample;
      renderStatus();
      return;
    }
    if (event.data?.type === 'dobble:layout-field' && isEditingLayout() && cards?.[event.data.field]) {
      selectLayout(event.data.field);
      return;
    }
    if (event.data?.type === 'dobble:preview-task' && game) {
      const entry = event.data.task;
      const symbol = entry.kind === 'speech'
        ? [...symbols.values()].find(item => entry.scope !== 'selected' || entry.symbolIds.includes(item.id))
        : null;
      openTaskFor('preview', symbol, entry);
      return;
    }
    if (event.data?.type !== 'dobble:preview') return;
    const wasShowingFinale = previewFinale;
    previewButton = event.data.buttonExample;
    previewFinale = event.data.finaleExample === true || previewButton === 'restart';
    if (wasShowingFinale && !previewFinale) stopFinale();
    const snapshot = event.data.project;
    if (!Object.hasOwn(snapshot, 'roundPlan')) snapshot.roundPlan = project?.roundPlan;
    const ids = activeFileIds(snapshot);
    sourceFiles = Object.fromEntries(Object.entries({ ...sourceFiles, ...snapshot.media }).filter(([id]) => ids.has(id)));
    gameAssets.prune(ids, url => decoded.delete(url));
    applyProject(snapshot);
    if (previewFinale) paintFinale();
  });
  announce();
} else if (publicationId) {
  try {
    const { validateDobble } = await import('./validation.mjs');
    const loaded = validateDobble(await readPublishedProject(publicationId, undefined, { dobble: true }), { publish: true });
    if (roundPlanKey(loaded) !== loaded.roundPlan.key) throw new Error('Не удалось восстановить раунды.');
    publicMedia = loaded.media;
    const first = loaded.roundPlan.rounds[0];
    const firstIds = new Set([first.main, ...first.extras].flat());
    const immediate = loaded.symbols.filter(item => firstIds.has(item.id)).map(item => item.file);
    const settings = { ...defaults, ...loaded.settings };
    const files = loaded.files;
    setup.hidden = true;
    viewport.hidden = arena.hidden = false;
    arena.dataset.loadingField = '';
    arena.setAttribute('aria-busy', 'true');
    scaleStage();
    const backgroundId = settings.backgroundMode === 'image' ? files.gameBackground : null;
    const startingBackground = loadPublicFiles([backgroundId]).then(() => {
      paintArenaBackground(settings, gameAssets.get(backgroundId, sourceFiles));
    });
    paintArenaBackground(settings, '');

    const fonts = ['ui', 'symbol', 'roundText', 'timerText', 'timerButtonText', 'instructionText', 'buttonLabel', 'correctText']
      .filter(prefix => settings[prefix + 'Font'] === 'custom' && (['ui', 'symbol'].includes(prefix) || settings[prefix + 'Enabled']));
    await Promise.all([startingBackground, loadPublicFiles([...immediate, ...fonts.map(prefix => files[prefix + 'FontFile']),
      files.backdrop, files.hero1, files.hero2, !embedded ? files.cover : null,
      settings.timerMode !== 'off' && !settings.hideTimer ? files.timerBackdrop : null])]);
    delete arena.dataset.loadingField;
    arena.removeAttribute('aria-busy');
    applyProject(loaded, true);
    defer(() => loadPublicFiles([
      ...Object.values(loaded.sounds).filter(sound => sound.choice === 'custom').map(sound => sound.file),
      settings.achievementSource === 'shared' ? files.achievement : null,
    ]).then(renderAchievements).catch(console.error));
  } catch (error) {
    arena.removeAttribute('aria-busy');
    $('#project-error').textContent = error.message;
  }
} else if (projectTest) {
  try {
    const loaded = await readProject(params.get('test') === '1' ? 'test' : params.get('test'), { deferFinish: true });
    if (!loaded) throw new Error();
    sourceFiles = loaded.media;
    applyProject(loaded, true);
  } catch (error) {
    console.error('Dobble test startup failed', error);
    $('#project-error').textContent = 'Не удалось открыть тестовую игру. Запустите её из редактора.';
  }
} else displaySettings();
