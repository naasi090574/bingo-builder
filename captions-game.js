'use strict';

// The original elements keep their space and game interactions. Moved text lives
// outside the board and card clipping regions, anchored to the game viewport.
const captionObjects = new Map();
document.addEventListener('click', event => {
  if (!document.body.classList.contains('title-shortcut')) return;
  if (event.target.closest('#rule-label')) {
    event.preventDefault();
    appearanceSource.postMessage({ type: 'bingo:edit-caption', key: 'label' }, appearanceOrigin());
    return;
  }
  const target = event.target.closest('.field-caption[data-graphic], #game-title, .board-heading h2, .badge, .placeholder');
  if (!target || target.classList.contains('caption-source')) return;
  const player = target.closest('.player-1') ? 1 : 2;
  const key = target.dataset.caption || 'caption:' + (target.id === 'game-title' ? 'title'
    : target.matches('.placeholder') ? 'placeholder' : (target.matches('.badge') ? 'badge' : 'player') + player);
  appearanceSource.postMessage({ type: 'bingo:edit-caption', key }, appearanceOrigin());
});
const captionCatalog = new Map();
let captionData = {};
let captionTheme = {};
let lastCaptionMenu = '';
let captionSession;
let captionPreview;
const originalRuleLabel = document.querySelector('.game-rules label').textContent;
const messageTexts = {
  draw: '{игрок}, достань карточку.', clearDraw: 'Достань карточку.',
  miss: 'Совпадения нет. Ход переходит игроку «{игрок}».',
  clearMiss: 'Совпадения нет. Достань карточку.',
  imageFind: 'Найди такую же картинку на своём поле.',
  imageAbsent: 'Этой картинки нет на твоём поле. Достань следующую.',
  imageWrong: 'Попробуй ещё раз. Найди такую же картинку.',
  cardFind: 'Найди такую же карточку на своём поле.',
  cardAbsent: 'Этой карточки нет на твоём поле. Достань следующую.',
  cardWrong: 'Попробуй ещё раз. Найди такую же карточку.',
  win: 'Победа — {игрок}!', tie: 'Ничья! Оба игрока закрыли всё поле.',
};
const badgeTexts = { active: 'Сейчас ходит', idle: 'Ожидает ход', win: 'Бинго!', tie: 'Ничья' };

function setFieldCaptions(captions, values) {
  captionData = captions ?? {};
  captionTheme = values;
}
function captionInfo(key) {
  return captionCatalog.get(key);
}
function captionDefaults(type, node) {
  const style = getComputedStyle(node);
  const base = labelStyles[type];
  const defaults = {
    Font: captionTheme[type + 'Font'] ?? 'system',
    Size: Math.round(parseFloat(style.fontSize) * 160 / parseFloat(getComputedStyle(document.documentElement).fontSize)) / 10,
    Color: captionTheme[labelColorKey(type, base)] || base.color,
  };
  if (style.color.startsWith('rgb(')) {
    defaults.Color = '#' + style.color.match(/\d+/g).slice(0, 3).map(n => (+n).toString(16).padStart(2, '0')).join('');
  }
  for (const [field, effect] of Object.entries(gameLabelEffects)) {
    defaults[field] = captionTheme[type + field] ?? effect.initial;
  }
  return defaults;
}

function applyCaptionStyle(node, data, defaults) {
  const style = node.style;
  const settings = { ...defaults, ...data };
  const size = Math.min(180, Math.max(6, Number(settings.Size) || 16));
  style.fontSize = 'var(--fit-size, ' + size / 16 + 'rem)';
  style.fontFamily = typographyValue('text', 'Font', settings.Font) || 'system-ui';
  style.color = typographyValue('text', 'Color', settings.Color) || defaults.Color;
  applyLabelEffects(style, '--caption-', field => settings[field]);
  style.fontWeight = 'var(--caption-weight, var(--caption-original-weight, 400))';
  style.fontSynthesis = 'weight';
  style.letterSpacing = 'var(--caption-spacing)';
  style.webkitTextStroke = 'var(--caption-stroke-width) var(--caption-stroke-color)';
  style.textShadow = 'var(--caption-shadow)';
}

function captionText(data, info) {
  const variant = info.variant;
  const text = variant ? data?.['text_' + variant] ?? info.variants[variant] : data?.text ?? info.text;
  const player = game?.outcome?.winner ?? game?.player ?? 0;
  const name = captionData['caption:player' + (player + 1)]?.text || playerNames[player];
  return String(text).replaceAll('{игрок}', () => name);
}

function endOtherCaptionPreview(key) {
  if (captionPreview && captionPreview.key !== key) {
    captionPreview = null;
    placeFieldCaptions();
  }
}
function requestCaption(key) {
  const item = captionObjects.get(key);
  if (item) selectPreviewElement(key, item.node, true);
}
function selectSourceCaption(target) {
  for (const [key, item] of captionObjects) {
    if (!item.source.contains(target) || item.source.classList.contains('caption-source')) continue;
    requestCaption(key);
    return true;
  }
  return false;
}

function nativeCaption(key, node, info) {
  const data = captionData[key];
  const style = node.style;
  if (node.dataset.customCaption) {
    for (const prop of ['font-size','font-family','font-weight','font-synthesis','color','letter-spacing',
      '-webkit-text-stroke','text-shadow','visibility']) style.removeProperty(prop);
    delete node.dataset.customCaption;
  }
  info.defaults = captionDefaults('victory', node);
  captionCatalog.set(key, info);
  if (data) {
    style.setProperty('--caption-original-weight', getComputedStyle(node).fontWeight);
    applyCaptionStyle(node, data, info.defaults);
    if (data.hidden) style.visibility = 'hidden';
    node.dataset.customCaption = 'yes';
  }
  if (key === 'rule') {
    for (const option of victoryRule.options) {
      const mode = option.value || (game?.mode ?? settings.victory);
      if (!option.value && ['line','full'].includes(mode)) continue;
      const text = data?.['text_' + mode] ?? victoryLabels[mode];
      if (text !== undefined && option.textContent !== text) option.textContent = text;
    }
    syncRuleControl(data, captionPreview?.key === key && captionPreview.variant);
  } else {
    const text = captionText(data, info);
    if (node.textContent !== text) node.textContent = text;
  }
}

function captionSize(position) {
  const size = value => Number.isFinite(value) ? Math.min(5, Math.max(.1, value)) : 1;
  return { scale: position?.scale ?? 1, width: size(position?.width), height: size(position?.height), free: position?.free === true };
}
function drawCaptionImage(node, art, id, position) {
  const url = artUrls.get(art);
  if (!url) return node.replaceChildren();
  let img = node.firstElementChild;
  if (img?.src !== url) {
    img = new Image();
    img.alt = '';
    img.onload = () => { if (img.parentNode === node) placeFieldCaptions(); };
    img.src = url;
    node.replaceChildren(img);
  }
  if (!img.naturalWidth) return;
  const [maxWidth, maxHeight] = id === 'title' ? [256, 144] : id === 'placeholder' ? [140, 140]
    : id.startsWith('badge') ? [168, 36] : [220, 42];
  const fit = Math.min(maxWidth / img.naturalWidth, maxHeight / img.naturalHeight);
  const size = captionSize(position);
  img.style.width = img.naturalWidth * fit * size.width + 'px';
  img.style.height = img.naturalHeight * fit * (size.free ? size.height : size.width) + 'px';
}

function placeFieldCaptions() {
  const customized = Object.keys(captionArtNames).some(key => captionTheme[key + 'Mode'] === 'image') || Object.keys(captionData).length || Object.keys(positions).some(key => key.startsWith('caption:'));
  if (!editingLayout && !customized && !captionObjects.size && !captionCatalog.size) return;
  if (captionSession !== editSession || !editingLayout) {
    captionPreview = null;
    captionSession = editSession;
    lastCaptionMenu = '';
  }
  const area = layoutShell.getBoundingClientRect();
  if (!area.width || !area.height) return;
  captionCatalog.clear();
  nativeCaption('label', document.querySelector('.game-rules label'), { name: 'Условие победы', text: originalRuleLabel });
  nativeCaption('rule', ruleControl, { name: 'Список условий победы', variants: victoryLabels, variant: game?.mode ?? settings.victory });
  if (!customized && !editingLayout) captionCatalog.clear();
  const active = new Set();
  function add(id, source, name, type, options = {}) {
    if (!source) return;
    const key = 'caption:' + id;
    const data = captionData[key];
    const preview = editingLayout && captionPreview?.key === key;
    const variant = preview && captionPreview.variant || options.variant;
    const art = captionArtKey(key, variant, captionTheme.badgeScope);
    const picture = Boolean(art && captionTheme[art + 'Mode'] === 'image');
    const position = captionPosition(positions, key, { picture, badge: options.badge, art });
    if (!picture && !editingLayout && !data && !position && !(options.dynamic &&
        (captionData['caption:player1']?.text || captionData['caption:player2']?.text))) return;
    const info = { name, type, text: source.textContent, ...options, variant, art, picture };
    const button = options.button;
    const notice = options.notice;
    const parentScale = button ? positions[button]?.scale ?? 1 : 1;
    source.classList.remove('caption-source');
    const defaults = captionDefaults(type, source);
    info.defaults = defaults;
    captionCatalog.set(key, info);
    active.add(key);
    let item = captionObjects.get(key);
    if (!item) {
      const node = document.createElement('span');
      node.className = 'field-caption';
      node.setAttribute('aria-hidden', 'true');
      node.dataset.caption = key;
      document.body.append(node);
      item = { node, key };
      captionObjects.set(key, item);
    }
    const { node } = item;
    if (item.source !== source) item.source?.classList.remove('caption-source');
    item.source = source;
    const original = getComputedStyle(source);
    const box = source.getBoundingClientRect();
    const text = captionText(data, info);
    const imageButton = button && document.body.classList.contains('art-' + (button === 'sound' ? variant : button));
    info.imageOnly = Boolean((imageButton || options.unavailable) && !data && !position);
    const show = picture ? artUrls.has(art) && !options.unavailable && captionTheme[art + 'Visible'] !== 'no'
      : !data?.hidden && Boolean(text) && !info.imageOnly && (!notice || !turnNotice.hidden || preview);
    const changed = Boolean(picture || data || position || preview && (notice || variant !== options.variant)
      || (options.dynamic && (!notice || !turnNotice.hidden) && text !== source.textContent));
    node.classList.toggle('notice-caption', Boolean(notice));
    info.hidden = !show;
    node.toggleAttribute('data-graphic', Boolean(art || options.badge));
    if (picture) drawCaptionImage(node, art, id, position);
    else if (node.firstElementChild || node.textContent !== text) node.textContent = text;
    node.style.setProperty('--caption-original-weight', original.fontWeight);
    applyCaptionStyle(node, data, defaults);
    node.style.background = options.badge && !picture ? original.backgroundColor : '';
    node.style.padding = options.badge && !picture ? original.padding : '';
    node.style.borderRadius = options.badge && !picture ? original.borderRadius : '';
    const requestedScale = position?.scale ?? parentScale;
    const width = position || data?.Size || button ? area.width * .92 : Math.max(box.width + 2, area.width * .18);
    node.style.maxWidth = picture ? 'none' : Math.max(10, Math.min(area.width / requestedScale, width)) + 'px';
    if (notice && turnNotice.hidden) node.style.background = '#182235';
    const scale = Math.min(requestedScale, area.width / Math.max(1, node.offsetWidth),
      area.height / Math.max(1, node.offsetHeight));
    const x = Number.isFinite(position?.x) ? position.x * area.width
      : box.width ? box.left - area.left + box.width / 2 : area.width / 2;
    const y = Number.isFinite(position?.y) ? position.y * area.height
      : box.height ? box.top - area.top + box.height / 2 : area.height / 2;
    const cx = limitPosition(x / area.width, Math.min(1, node.offsetWidth * scale / area.width));
    const cy = limitPosition(y / area.height, Math.min(1, node.offsetHeight * scale / area.height));
    node.style.left = area.left + scrollX + cx * area.width + 'px';
    node.style.top = area.top + scrollY + cy * area.height + 'px';
    node.style.transform = 'scale(' + scale + ')';
    node.style.opacity = changed && show ? (picture ? String((captionTheme[art + 'Opacity'] ?? 100) / 100) : '1') : '0';
    node.toggleAttribute('data-invisible', node.style.opacity === '0');
    if (button === 'sound') source.classList.toggle('sound-with-caption', Boolean(changed && show));
    if (changed && button !== 'sound') source.classList.add('caption-source');
    if (changed && show && button !== 'sound') source.setAttribute('aria-label', text);
    else if (item.renamed) source.removeAttribute('aria-label');
    item.renamed = changed && show && button !== 'sound';
    if (editingLayout && show) {
      item.handle ??= layoutHandle(item);
      item.handle.classList.add('caption-hit');
      item.handle.dataset.caption = key;
      const rect = node.getBoundingClientRect();
      Object.assign(item.handle.style, { left: rect.left + 'px', top: rect.top + 'px',
        width: rect.width + 'px', height: rect.height + 'px' });
    } else {
      item.handle?.remove();
      item.handle = null;
    }
  }
  add('title', document.querySelector('#game-title'), 'Название игры', 'title',
    { unavailable: settings.showBoardTitle === 'no' });
  for (let i = 1; i <= 2; i++) {
    const board = boards.querySelector('.player-' + i);
    if (!board) continue;
    add('player' + i, board.querySelector('h2'), 'Имя игрока ' + i, 'player');
    const badge = board.querySelector('.badge');
    const variant = Object.keys(badgeTexts).find(k => badgeTexts[k] === badge.textContent) || 'idle';
    add('badge' + i, badge, 'Индикатор игрока ' + i, variant === 'active' ? 'activeBadge' : 'idleBadge',
      { badge: true, variants: badgeTexts, variant });
  }
  add('drawTitle', document.querySelector('#draw-title'), 'Заголовок центрального блока', 'drawTitle');
  add('placeholder', drawSlot.querySelector('.placeholder'), 'Знак вопроса', 'text');
  if (status.dataset.message) add('status', status, 'Сообщения игры', 'text',
    { variant: status.dataset.message, variants: messageTexts, dynamic: true });
  for (const text of layoutShell.querySelectorAll('.card-text')) {
    const owner = text.closest('[data-caption-card]');
    const side = text.closest('.player-1') ? 1 : text.closest('.player-2') ? 2 : 0;
    add('card' + side + ':' + owner.dataset.captionCard, text,
      (side ? 'Поле ' + side : 'Выпавшая карточка') + ' · ' + text.textContent.slice(0, 40), 'text');
  }
  add('draw', drawButton, 'Надпись «Открыть»', 'button', { button: 'draw' });
  add('reset', document.querySelector('#reset'), 'Надпись «Начать заново»', 'button',
    { button: 'reset', text: 'Начать заново' });
  const sound = document.querySelector('.game-controls .game-sound');
  const soundPreview = captionPreview?.key === 'caption:sound' && captionPreview.variant;
  if (soundPreview && artUrls.has(soundPreview)) sound.dataset.previewArt = soundPreview;
  else delete sound.dataset.previewArt;
  add('sound', sound, 'Надпись кнопки звука', 'button', { button: 'sound',
    variants: { soundOn: '', soundOff: '' }, variant: sound.getAttribute('aria-pressed') === 'true' ? 'soundOff' : 'soundOn' });
  add('turn', turnNotice.querySelector('strong'), 'Переход хода', 'activeBadge', { notice: true });
  add('next', nextPlayer, 'Следующий игрок', 'player', { notice: true, text: 'Ходит {игрок}', dynamic: true });
  for (const [key, item] of captionObjects) {
    if (active.has(key)) continue;
    item.source.classList.remove('caption-source');
    item.source.classList.remove('sound-with-caption');
    if (item.renamed) item.source.removeAttribute('aria-label');
    item.node.remove();
    item.handle?.remove();
    captionObjects.delete(key);
  }
  if (editingLayout) {
    const menu = [...captionCatalog].map(([key, info]) => [key, info.name,
      info.hidden ?? !!captionData[key]?.hidden]);
    const fingerprint = JSON.stringify([editSession, menu]);
    if (lastCaptionMenu !== fingerprint) {
      lastCaptionMenu = fingerprint;
      appearanceSource.postMessage({ type: 'bingo:captions', menu, session: editSession }, appearanceOrigin());
    }
  }
}

window.addEventListener('message', event => {
  if (!editingLayout || event.source !== appearanceSource || event.origin !== window.origin) return;
  const data = event.data;
  if (data?.type === 'bingo:caption-preview' || data?.type === 'bingo:deselect' || data?.type === 'bingo:reselect') {
    captionPreview = data.type === 'bingo:deselect' ? null : data;
    placeFieldCaptions();
  }
});
new MutationObserver(() => window.scheduleGameLabelFit?.()).observe(
  document.querySelector('.game-controls .game-sound'), { attributes: true, attributeFilter: ['aria-pressed'] }
);
