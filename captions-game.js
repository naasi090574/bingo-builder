'use strict';

// The original elements keep their space and game interactions. Moved text lives
// outside the board and card clipping regions, anchored to the game viewport.
const captionObjects = new Map();
document.addEventListener('click', event => {
  if (!document.body.classList.contains('title-shortcut')) return;
  if (!event.target.closest('#game-title:not(.caption-source), .field-caption[data-caption="caption:title"]')) return;
  appearanceSource.postMessage({ type: 'bingo:edit-title' }, appearanceOrigin());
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
    Size: Math.round(parseFloat(style.fontSize) * 16 / parseFloat(getComputedStyle(document.documentElement).fontSize)),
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
    for (const option of node.options) {
      const mode = option.value || (game?.mode ?? settings.victory);
      if (!option.value && ['line','full'].includes(mode)) continue;
      const current = option.selected && captionPreview?.key === key && captionPreview.variant || mode;
      const text = data?.['text_' + current] ?? victoryLabels[current];
      if (text !== undefined && option.textContent !== text) option.textContent = text;
    }
  } else {
    const text = captionText(data, info);
    if (node.textContent !== text) node.textContent = text;
  }
}

function placeFieldCaptions() {
  const imageTitle = captionTheme.titleMode === 'image';
  const customized = imageTitle || Object.keys(captionData).length || Object.keys(positions).some(key => key.startsWith('caption:'));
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
  nativeCaption('rule', victoryRule, { name: 'Список условий победы', variants: victoryLabels, variant: game?.mode ?? settings.victory });
  if (!customized && !editingLayout) captionCatalog.clear();
  const active = new Set();
  function add(id, source, name, type, options = {}) {
    if (!source) return;
    const key = 'caption:' + id;
    const data = captionData[key];
    const picture = id === 'title' && imageTitle;
    const position = positions[placementKey(key, captionTheme.titleMode)];
    if (!picture && !editingLayout && !data && !position && !(options.dynamic &&
        (captionData['caption:player1']?.text || captionData['caption:player2']?.text))) return;
    const preview = editingLayout && captionPreview?.key === key;
    const variant = preview && captionPreview.variant || options.variant;
    const info = { name, type, text: source.textContent, ...options, variant };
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
    const show = picture ? artUrls.has('title') && settings.showBoardTitle !== 'no'
      : !data?.hidden && Boolean(text) && !info.imageOnly && (!notice || !turnNotice.hidden || preview);
    const changed = Boolean(picture || data || position || preview && (notice || variant !== options.variant)
      || (options.dynamic && (!notice || !turnNotice.hidden) && text !== source.textContent));
    node.classList.toggle('notice-caption', Boolean(notice));
    if (picture) {
      const url = artUrls.get('title');
      if (url && node.firstElementChild?.src !== url) {
        const img = new Image();
        img.alt = '';
        img.onload = () => {
          if (img.parentNode !== node) return;
          img.style.width = Math.min(20, 20 * innerHeight / innerWidth * img.naturalWidth / img.naturalHeight) + 'vw';
          placeFieldCaptions();
        };
        img.src = url;
        node.replaceChildren(img);
      } else if (!url) node.replaceChildren();
    } else if (node.firstElementChild || node.textContent !== text) node.textContent = text;
    node.style.setProperty('--caption-original-weight', original.fontWeight);
    applyCaptionStyle(node, data, defaults);
    node.style.background = options.badge ? original.backgroundColor : '';
    node.style.padding = options.badge ? original.padding : '';
    node.style.borderRadius = options.badge ? original.borderRadius : '';
    const requestedScale = position?.scale ?? parentScale;
    const width = position || data?.Size || button ? area.width * .92 : Math.max(box.width + 2, area.width * .18);
    node.style.maxWidth = picture ? 'none' : Math.max(10, Math.min(area.width / requestedScale, width)) + 'px';
    if (notice && turnNotice.hidden) node.style.background = '#182235';
    const scale = Math.min(requestedScale, area.width / Math.max(1, node.offsetWidth),
      area.height / Math.max(1, node.offsetHeight));
    const x = position ? position.x * area.width
      : box.width ? box.left - area.left + box.width / 2 : area.width / 2;
    const y = position ? position.y * area.height
      : box.height ? box.top - area.top + box.height / 2 : area.height / 2;
    const cx = limitPosition(x / area.width, Math.min(1, node.offsetWidth * scale / area.width));
    const cy = limitPosition(y / area.height, Math.min(1, node.offsetHeight * scale / area.height));
    node.style.left = area.left + scrollX + cx * area.width + 'px';
    node.style.top = area.top + scrollY + cy * area.height + 'px';
    node.style.transform = 'scale(' + scale + ')';
    node.style.opacity = changed && show ? (picture ? String((captionTheme.titleOpacity ?? 100) / 100) : '1') : '0';
    if (id === 'title') node.toggleAttribute('data-invisible', node.style.opacity === '0');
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
  add('placeholder', drawSlot.querySelector('.placeholder'), 'Знак пустой карточки', 'text');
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
      key === 'caption:title' && imageTitle ? !artUrls.has('title') || info.unavailable : !!captionData[key]?.hidden]);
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
