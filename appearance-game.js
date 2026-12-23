'use strict';

const appearanceSource = window.parent !== window ? window.parent : window.opener;
let activeImageVersion;
let activeImageUrl;

const appearanceColors = {
  doubleBackground: '--double-background',
  doubleBorder: '--double-border',
  missingOutlineColor: '--missing-outline-color',
  missingSlotColor: '--missing-slot-color',
  backgroundColor: '--chosen-background',
  boardColor: '--chosen-board',
  cellColor: '--chosen-cell',
  boardBorder: '--board-border-color',
  cellBorder: '--cell-border-color',
  activeBadgeBackground: '--active-badge-background',
  idleBadgeBackground: '--idle-badge-background',
  revealCoverColor: '--reveal-cover-color',
  revealMarkColor: '--reveal-mark-color',
  avatarBorder: '--avatar-border',
  avatarBackground: '--avatar-background',
  drawPanelColor: '--draw-panel-color',
  drawSlotColor: '--draw-slot-color',
  drawSlotBorder: '--draw-slot-border',
  buttonColor: '--chosen-button',
  activeColor: '--chosen-active',
  taskBackground: '--task-background',
  taskBorder: '--task-border',
  taskButtonBackground: '--task-button-background',
};

const appearanceScales = {
  doubleCardSize: ['--double-card-size', 25, 115, 'ratio'],
  doubleImageSize: ['--double-image-size', 25, 100, '%'],
  doubleFontSize: ['--double-font-size', 8, 44, 'px'],
  doubleGap: ['--double-gap', 0, 100, 'px'],
  doubleOpacity: ['--double-opacity', 0, 100, '%'],
  doubleBorderWidth: ['--double-border-width', 0, 12, 'px'],
  sortingPoolImageSize: ['--sorting-pool-image-size', 25, 100, '%'],
  sortingGroupImageSize: ['--sorting-group-image-size', 25, 100, '%'],
  sortingGroupHeight: ['--sorting-group-height', 35, 75, '%'],
  sortingGroupBorderOpacity: ['--sorting-group-border-opacity', 0, 100, '%'],
  sortingPoolColumns: ['--sorting-pool-columns', 0, 10, ''],
  sortingGroupColumns: ['--sorting-group-columns', 0, 10, ''],
  missingImageSize: ['--missing-image-size', 25, 100, '%'],
  missingColumns: ['--missing-columns', 0, 10, ''],
  missingOutlineWidth: ['--missing-outline-width', 0, 10, 'px'],
  missingSlotOpacity: ['--missing-slot-opacity', 0, 100, '%'],
  boardOpacity: ['--board-fill', 0, 100, '%'],
  boardDim: ['--board-dim', 0, 80, '%'],
  boardBorderWidth: ['--board-border-width', 0, 10, 'px'],
  boardBorderOpacity: ['--board-border-opacity', 0, 100, '%'],
  cellBorderWidth: ['--cell-border-width', 0, 10, 'px'],
  cellBorderOpacity: ['--cell-border-opacity', 0, 100, '%'],
  boardSize: ['--board-width', 65, 100, '%'],
  boardRadius: ['--board-radius', 0, 40, 'px'],
  cellOpacity: ['--cell-fill', 0, 100, '%'],
  imageSize: ['--image-size', 25, 100, '%'],
  cellRadius: ['--cell-radius', 0, 40, 'px'],
  activeBadgeOpacity: ['--active-badge-fill', 0, 100, '%'],
  idleBadgeOpacity: ['--idle-badge-fill', 0, 100, '%'],
  composeSampleSize: ['--compose-sample-size', 25, 100, 'ratio'],
  composeFontSize: ['--compose-font-size', 50, 150, 'ratio'],
  composeCardSize: ['--compose-card-size', 50, 125, 'ratio'],
  composeSlotSize: ['--compose-slot-size', 50, 125, 'ratio'],
  choiceDropImageSize: ['--choice-drop-image-size', 25, 100, '%'],
  choiceDropWidth: ['--choice-drop-width', 25, 65, '%'],
  choiceDropColumns: ['--choice-drop-columns', 0, 4, ''],
  revealCoverSize: ['--reveal-cover-size', 25, 100, '%'],
  revealAnswerSize: ['--reveal-answer-size', 25, 100, '%'],
  avatarSize: ['--avatar-size', 20, 180, 'px'],
  avatarBorderWidth: ['--avatar-border-width', 0, 8, 'px'],
  avatarOpacity: ['--avatar-opacity', 0, 100, '%'],
  avatarZoom: ['--avatar-zoom', 50, 160, '%'],
  drawPanelOpacity: ['--draw-panel-fill', 0, 100, '%'],
  drawPanelRadius: ['--draw-panel-radius', 0, 40, 'px'],
  drawPanelBorderWidth: ['--draw-panel-frame', 0, 20, 'px'],
  panelArtWidth: ['--panel-art-width', 10, 250, '%'],
  panelArtHeight: ['--panel-art-height', 10, 250, '%'],
  panelArtX: ['--panel-art-x', -100, 100, '%'],
  panelArtY: ['--panel-art-y', -100, 100, '%'],
  drawPanelOffsetX: ['--draw-panel-x', -24, 24, 'px'],
  drawPanelOffsetY: ['--draw-panel-y', -80, 80, 'px'],
  drawPanelHeight: ['--draw-panel-height', 60, 115, '%'],
  drawSlotOpacity: ['--draw-slot-fill', 0, 100, '%'],
  drawSlotWidth: ['--draw-slot-width', 0, 10, 'px'],
  drawSlotBorderOpacity: ['--draw-slot-border-opacity', 0, 100, '%'],
  drawSlotRadius: ['--draw-slot-radius', 0, 40, 'px'],
  taskOpacity: ['--task-opacity', 0, 100, '%'],
  taskBorderWidth: ['--task-border-width', 0, 16, 'px'],
  taskRadius: ['--task-radius', 0, 48, 'px'],
  taskBackdrop: ['--task-backdrop', 0, 100, '%'],
};

function applyLabelEffects(style, prefix, settings, font) {
  const read = field => settings(field) ?? gameLabelEffects[field].initial;
  const range = field => {
    const { min, max, initial } = gameLabelEffects[field];
    const value = Number(read(field));
    return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : Number(initial);
  };
  const length = field => `${range(field) / 16}rem`;
  const color = field => /^#[\da-f]{6}$/i.test(read(field)) ? read(field) : gameLabelEffects[field].initial;
  const decorative = ['gogono', 'itim', 'ruthless', 'solKol'].includes(font);
  const weight = read('Weight');
  if (decorative || weight === 'normal' || weight === 'bold') {
    style.setProperty(prefix + 'weight', decorative || weight === 'normal' ? '400' : '700');
  } else style.removeProperty(prefix + 'weight');
  style.setProperty(prefix + 'spacing', length('Spacing'));
  style.setProperty(prefix + 'stroke-width', read('Stroke') === 'on' ? length('StrokeWidth') : '0');
  style.setProperty(prefix + 'stroke-color', color('StrokeColor'));
  style.setProperty(prefix + 'shadow', read('Shadow') === 'on'
    ? `${length('ShadowX')} ${length('ShadowY')} ${length('ShadowBlur')} color-mix(in srgb, ${color('ShadowColor')} ${range('ShadowOpacity')}%, transparent)`
    : 'none');
}

function applyGameLabelEffects(style, values) {
  for (const key of gameLabelKeys) {
    applyLabelEffects(style, `--label-${key}-`, field => values[key + field], values[key + 'Font']);
  }
}

const loadingScreen = document.querySelector('#loading-screen');
let loadingUrl, loadingVersion;
function clearLoadingImage() {
  loadingScreen.querySelector('img')?.remove();
  if (loadingUrl) URL.revokeObjectURL(loadingUrl);
  loadingUrl = loadingVersion = undefined;
}

function showLoadingScreen(values, file, version) {
  document.documentElement.classList.add('starting');
  loadingScreen.style.backgroundColor = /^#[a-f0-9]{6}$/i.test(values.loadingColor)
    ? values.loadingColor : defaultAppearance.loadingColor;
  loadingScreen.querySelector('p').textContent = values.loadingLabel === 'no'
    ? '' : (values.loadingText ?? defaultAppearance.loadingText).slice(0,120);
  if (file && loadingVersion === version && loadingUrl) return;
  clearLoadingImage();
  if (!(file instanceof Blob)) return;
  loadingVersion = version;
  const image = new Image();
  image.alt = '';
  image.src = loadingUrl = URL.createObjectURL(file);
  const url = loadingUrl;
  image.decode().then(() => {
    if (url === loadingUrl && document.documentElement.classList.contains('starting')) loadingScreen.prepend(image);
  }).catch(() => { if (url === loadingUrl) clearLoadingImage(); });
}

function hideLoadingScreen(fade = false) {
  document.documentElement.classList.remove('starting');
  if (!fade) return clearLoadingImage();
  loadingScreen.classList.add('leaving');
  const finish = () => {
    loadingScreen.classList.remove('leaving');
    clearLoadingImage();
  };
  Promise.allSettled(loadingScreen.getAnimations().map(animation => animation.finished)).then(finish);
  window.parent.postMessage({type:'bingo:scene-ready'}, appearanceOrigin());
}

const artUrls = new Map();
let appliedArtVersion = null;
function applyArtwork(images, version) {
  if (version !== undefined && appliedArtVersion === version) return;
  appliedArtVersion = version;
  for (const key of [...Object.keys(captionArtNames), 'victory', 'panel', 'draw', 'reset', 'soundOn', 'soundOff']) {
    if (artUrls.has(key)) URL.revokeObjectURL(artUrls.get(key));
    artUrls.delete(key);
    const file = images?.[key];
    document.body.classList.toggle('art-' + key, file instanceof Blob);
    if (file instanceof Blob) {
      const url = URL.createObjectURL(file);
      artUrls.set(key, url);
      document.body.style.setProperty('--art-' + key, 'url("' + url + '")');
    } else document.body.style.removeProperty('--art-' + key);
  }
}

const layoutShell = document.querySelector('.shell');
const layoutControls = Object.entries({
  draw: '#draw', reset: '#reset', sound: '.game-controls .game-sound',
  rule: '#rule-control',
}).map(([key, selector]) => ({ key, node: document.querySelector(selector) }));
const avatarControls = [1, 2].map(player => {
  const node = document.createElement('img');
  node.className = 'player-avatar';
  node.alt = '';
  node.hidden = true;
  layoutShell.append(node);
  return { key: 'avatar' + player, node, player };
});
layoutControls.push(...avatarControls);

let avatarModes = {};
function updateAvatars(values) {
  const previous = avatarModes;
  avatarModes = values;
  avatarControls.forEach(({ key, player }) => {
    if (previous[key + 'Mode'] === values[key + 'Mode']) return;
    const heading = boards.children[player - 1]?.querySelector('.board-heading');
    if (heading) renderBoardAvatar(heading, player - 1);
  });
  for (const { key, node, player } of avatarControls) {
    const url = avatarUrls[player - 1];
    node.hidden = !url || values[key + 'Mode'] !== 'custom';
    if (!url) node.removeAttribute('src');
    else if (node.src !== url) node.src = url;
  }
  layoutShell.classList.toggle('has-avatars', avatarControls.some(({ node }) => !node.hidden));
}
let positions = {};
let editingLayout = false;
let editSession;
const limitPosition = (value, size) => Math.min(1 - size / 2, Math.max(size / 2, value));

const boardPortraits = [];
// Keep the old custom avatar coordinates dormant in round portrait mode.
function layoutKey(key) {
  return /^avatar[12]$/.test(key) && avatarModes[key+'Mode'] !== 'custom' ? key+'Round' : key;
}
// These nodes are recreated during a turn. Save their visual slot, not the card identity.
let activePart;
const placedParts = new Set();
const partSelectors = new Map();
function clearPart() {
  activePart?.handle.remove();
  activePart = null;
}
function placeParts() {
  document.body.classList.toggle('adjust-art', Boolean(positions['part:background:0'] || editingLayout && activeImageUrl));
  for (const node of placedParts) node.style.removeProperty('transform');
  placedParts.clear();
  const area = layoutShell.getBoundingClientRect();
  for (const [type, selector] of partSelectors) {
    const prefix = 'part:' + type + ':';
    if (!Object.keys(positions).some(k => k.startsWith(prefix))) continue;
    document.querySelectorAll(selector).forEach((node,index) => {
      const p = positions[prefix + index];
      if (!p || !node.offsetWidth) return;
      const rect = node.getBoundingClientRect();
      const parentScale = node.parentElement.closest('.board,.draw-panel,#task-choice,.task-sheet')?.style.transform ? rect.width / parseFloat(getComputedStyle(node).width) || 1 : 1;
      const dx = area.left + p.x * area.width - rect.left - rect.width / 2;
      const dy = area.top + p.y * area.height - rect.top - rect.height / 2;
      node.style.transform = `translate(${dx/parentScale}px,${dy/parentScale}px) scale(${p.scale})`;
      placedParts.add(node);
    });
  }
  if (!activePart) return;
  const {node,handle} = activePart;
  if (!editingLayout || !node.isConnected || !node.classList.contains('preview-selected')) return clearPart();
  const {left,top,width,height} = node.getBoundingClientRect();
  Object.assign(handle.style, {left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
}
function selectPart(type,node,event) {
  const selector = partSelectors.get(type);
  const index = [...document.querySelectorAll(selector)].indexOf(node);
  const key = 'part:' + type + ':' + index;
  if (activePart?.node !== node) {
    clearPart();
    const handle = layoutHandle({node,key});
    handle.classList.add('part-hit');
    node.closest('dialog')?.append(handle);
    activePart = {key,node,handle};
    selectPreviewElement(key,node,true);
    handle.classList.add('preview-selected');
    placeParts();
  }
  if (event) activePart.handle.onpointerdown(event);
}
// A moved button may be far outside its original flex row. Keep its pointer
// target in scene coordinates, independent of the panel and header layers.
const movedButtonHits = new Map();
function syncButtonHit(key, button, placed) {
  let hit = movedButtonHits.get(key);
  if (editingLayout || !placed || button.hidden) {
    hit?.remove();
    movedButtonHits.delete(key);
    return;
  }
  if (!hit) {
    hit = document.createElement('span');
    hit.dataset.playControl = key;
    hit.setAttribute('aria-hidden', 'true');
    Object.assign(hit.style, {position:'fixed', zIndex:'20', cursor:'pointer', pointerEvents:'auto'});
    hit.addEventListener('click', () => button.click());
    document.body.append(hit);
    movedButtonHits.set(key, hit);
  }
  const {left, top, width, height} = button.getBoundingClientRect();
  Object.assign(hit.style, {left:left+'px', top:top+'px', width:width+'px', height:height+'px'});
}
function placeControls() {
  placeParts();
  for (const {key, player, node: custom} of avatarControls) {
    const node = custom.hidden && boards.children[player-1]?.querySelector('.board-avatar');
    const old = boardPortraits.find(item => item.key === key);
    if (old && (old.node !== node || !!old.handle !== editingLayout)) {
      if (old.handle) old.handle.remove();
      boardPortraits.splice(boardPortraits.indexOf(old), 1);
    }
    if (node && !boardPortraits.some(item => item.key === key)) {
      boardPortraits.push({key, node, handle: editingLayout && layoutHandle({key,node})});
    }
  }
  const area = layoutShell.getBoundingClientRect();
  if (!area.width || !area.height) return;
  for (const { key, node, handle, player } of [...layoutControls,...boardPortraits]) {
    if (node.hidden) continue;
    if (player) {
      const board = layoutShell.querySelector('.player-' + player)?.getBoundingClientRect();
      node.style.left = (board ? (player === 1 ? board.left + 10 : board.right - node.offsetWidth - 10) - area.left : player * area.width / 4) + 'px';
      node.style.top = (board ? board.top - area.top + 6 : area.height / 4) + 'px';
    }
    node.style.removeProperty('transform');
    const position = positions[layoutKey(key)];
    node.classList.toggle('placed-control', Boolean(position));
    if (position) {
      const rect = node.getBoundingClientRect();
      const scale = Math.min(position.scale, area.width / rect.width, area.height / rect.height);
      const x = limitPosition(position.x, rect.width * scale / area.width);
      const y = limitPosition(position.y, rect.height * scale / area.height);
      const dx = area.left + x * area.width - rect.left - rect.width / 2;
      const dy = area.top + y * area.height - rect.top - rect.height / 2;
      const parentScale = node.closest('.board,.draw-panel')?.style.transform ? rect.width / parseFloat(getComputedStyle(node).width) || 1 : 1;
      node.style.transform = `translate(${dx/parentScale}px,${dy/parentScale}px) scale(${scale})`;
    }
    if (key === 'sound' || key === 'reset') syncButtonHit(key, node, position);
    if (handle) {
      const { left, top, width, height } = node.getBoundingClientRect();
      Object.assign(handle.style, { left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px' });
    }
  }
  window.placeFieldCaptions?.();
}

function selectPreviewElement(key, node, movable = false) {
  if (activePart?.key !== key) clearPart();
  window.endOtherCaptionPreview?.(key);
  const area = layoutShell.getBoundingClientRect();
  const box = node.getBoundingClientRect();
  const position = movable ? {
    x: (box.left + box.width / 2 - area.left) / area.width,
    y: (box.top + box.height / 2 - area.top) / area.height,
    ...captionSize(captionPosition(positions, layoutKey(key), captionInfo(key))),
  } : null;
  document.querySelectorAll('.preview-selected').forEach(item => item.classList.remove('preview-selected'));
  node.classList.add('preview-selected');
  const hit = [...boardPortraits,...layoutControls].find(control => control.key === key)?.handle ?? captionObjects.get(key)?.handle;
  if (hit) hit.classList.add('preview-selected');
  appearanceSource.postMessage({ type: 'bingo:select', key, position, session: editSession,
    caption: window.captionInfo?.(key) }, appearanceOrigin());
}

const previewTargets = [
  ['.board-avatar-slot', 'avatar'], ['#game-title', 'title'], ['.board-heading h2', 'player'],
  ['.winner-badge, #status, .card-text', 'text'], ['.active .badge', 'activeBadge'], ['.badge', 'idleBadge'],
  ['#draw-title', 'drawTitle'], ['.draw-slot', 'slot'], ['.draw-panel', 'panel'],
  ['.cell', 'cell'], ['.board', 'board'], ['.game-sound', 'sound'],
  ['.task-text', 'task'], ['.choice-feedback', 'taskFeedback'],
  ['.sorting-item', 'sortingItem'], ['.sorting-group', 'sortingGroup'],
  ['.choice-option, .pair-item', 'choiceOption'], ['.choice-drop', 'choiceDrop'],
  ['#check-choice', 'choiceCheck'], ['.task-action, .sorting-return, .sequence-return', 'taskControl'],
  ['#task-choice', 'taskAnswer'],
  ['#task', 'taskWindow'], ['body', 'background'],
];

partSelectors.set('background','.scene-art');
for (const type of ['board','panel','slot','cell','taskWindow','taskAnswer','task','taskFeedback','choiceDrop','choiceOption','choiceCheck','taskControl','sortingGroup','sortingItem']) {
  partSelectors.set(type, type === 'taskWindow' ? '#task .task-sheet' : previewTargets.find(item=>item[1]===type)[0]);
}
new MutationObserver(() => {
  if (activePart || Object.keys(positions).some(k=>k.startsWith('part:task') || k.startsWith('part:choice') || k.startsWith('part:sorting'))) placeParts();
}).observe(document.querySelector('#task'), {childList:true, subtree:true, attributes:true, attributeFilter:['open','hidden']});

// Use panel-relative coordinates. Neither the artwork nor its handles participate in grid sizing.
const panelTools = document.querySelector('.panel-art-tools');
const panelArtwork = document.querySelector('.panel-art');
function keepPanelArtInsideScene() {
  if (!panelArtwork.offsetWidth) return;
  drawPanel.style.removeProperty('--art-bound-x');
  drawPanel.style.removeProperty('--art-bound-y');
  const box = panelArtwork.getBoundingClientRect();
  const dx = Math.max(-box.left, Math.min(0, innerWidth - box.right));
  const dy = Math.max(-box.top, Math.min(0, innerHeight - box.bottom));
  if (dx) drawPanel.style.setProperty('--art-bound-x', dx + 'px');
  if (dy) drawPanel.style.setProperty('--art-bound-y', dy + 'px');
}
let panelDrag;
panelTools.addEventListener('pointerdown', event => {
  const action = event.target.dataset.artDrag;
  if (!editingLayout || !action || event.button !== 0) return;
  event.preventDefault();
  const style = getComputedStyle(document.body);
  const read = key => parseFloat(style.getPropertyValue(appearanceScales[key][0]) || defaultAppearance[key]);
  panelDrag = {
    action, session: editSession, id: event.pointerId, x: event.clientX, y: event.clientY,
    width: drawPanel.clientWidth, height: drawPanel.clientHeight,
    start: { panelArtWidth: read('panelArtWidth'), panelArtHeight: read('panelArtHeight'),
      panelArtX: read('panelArtX'), panelArtY: read('panelArtY') },
  };
  panelTools.setPointerCapture(event.pointerId);
  selectPreviewElement('panel', drawPanel);
});
panelTools.addEventListener('pointermove', event => {
  if (!panelDrag || event.pointerId !== panelDrag.id || panelDrag.session !== editSession || !editingLayout) return;
  const { action, start, x, y, width, height } = panelDrag;
  const dx = (event.clientX - x) * 100 / width;
  const dy = (event.clientY - y) * 100 / height;
  const values = {};
  function change(key, delta) {
    const [property, min, max] = appearanceScales[key];
    const value = Math.max(min, Math.min(max, Math.round((start[key] + delta) * 10) / 10));
    values[key] = value;
    document.body.style.setProperty(property, value + '%');
  }
  if (!panelDrag.values && Math.hypot(event.clientX-x,event.clientY-y)<3) return;
  if (/^[ns][ew]$/.test(action)) {
    change('panelArtWidth', dx * (action.endsWith('e') ? 2 : -2));
    change('panelArtHeight', dy * (action.startsWith('s') ? 2 : -2));
  }
  if (action === 'width') change('panelArtWidth', dx * 2);
  if (action === 'height') change('panelArtHeight', dy * 2);
  if (action === 'move') {
    change('panelArtX', dx);
    change('panelArtY', dy);
  }
  keepPanelArtInsideScene();
  panelDrag.values = values;
  appearanceSource.postMessage({type:'bingo:panel-moving', values, session:editSession}, appearanceOrigin());
});
panelTools.addEventListener('lostpointercapture', event => {
  if (panelDrag?.id !== event.pointerId) return;
  const { values, session } = panelDrag;
  panelDrag = null;
  if (values) appearanceSource.postMessage({ type: 'bingo:panel-art', values, session }, appearanceOrigin());
});

function interceptPreview(event) {
  if (!editingLayout || event.target.closest('#loading-screen, .layout-handle, [data-art-drag]')) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.type !== 'pointerdown' || event.button !== 0) return;
  if (selectSourceCaption(event.target)) return;
  for (const [selector, key] of previewTargets) {
    const node = event.target.closest(selector);
    if (!node) continue;
    if (key === 'background') {
      const art = document.querySelector('.scene-art');
      if (art.offsetWidth) return selectPart(key,art,event);
      selectPreviewElement(key,node);
      return;
    }
    if (partSelectors.has(key)) {
      const target = key === 'taskWindow' ? node.querySelector('.task-sheet') : node;
      return selectPart(key,target,event);
    }
    selectPreviewElement(key === 'avatar' ? (node.closest('.player-1') ? 'avatar1' : 'avatar2') : key, node);
    break;
  }
}
for (const type of ['pointerdown', 'mousedown', 'click', 'dblclick', 'dragstart']) {
  window.addEventListener(type, interceptPreview, true);
}

function layoutHandle({ node, key }) {
  const handle = document.createElement('div');
  handle.className = 'layout-handle';
  document.body.append(handle);
  handle.dataset.control = key;
  {
    if (key === 'rule') handle.classList.add('rule-hit');
    const grips = ['nw','ne','sw','se'];
    for (const corner of grips) {
      const grip = document.createElement('span');
      grip.dataset.corner = corner;
      handle.append(grip);
    }
    handle.classList.toggle('preview-selected', node.classList.contains('preview-selected'));
  }
  let drag;
  function center() {
    const box = node.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }
  function move(x, y, scale) {
    const info = captionInfo(key);
    const slot = placementKey(layoutKey(key), info);
    const area = layoutShell.getBoundingClientRect();
    setCaptionPosition(positions, layoutKey(key), info, { ...positions[slot], x: (x - area.left) / area.width,
      y: (y - area.top) / area.height, scale });
    placeControls();
    const actual = center();
    setCaptionPosition(positions, layoutKey(key), info, { ...positions[slot], x: (actual.x - area.left) / area.width,
      y: (actual.y - area.top) / area.height });
    appearanceSource.postMessage({type:'bingo:moving', key, position:positions[slot], session:editSession}, appearanceOrigin());
  }
  function save() {
    appearanceSource.postMessage({ type: 'bingo:layout', session: editSession, layout: positions }, appearanceOrigin());
  }
  handle.onpointerdown = event => {
    if (event.button !== 0) return;
    event.preventDefault();
    // Rebuilding an already open inspector can scroll the iframe mid-drag.
    if (!node.classList.contains('preview-selected')) selectPreviewElement(key, node, true);
    const point = center();
    const slot = placementKey(layoutKey(key), captionInfo(key));
    drag = { id:event.pointerId, screenX:event.screenX, screenY:event.screenY,
      zoom:window.frameElement?.getBoundingClientRect().width/innerWidth || 1, x: point.x - event.clientX, y: point.y - event.clientY, point, slot,
      corner: event.target.dataset.corner, ...captionSize(positions[slot]) };
    handle.setPointerCapture(event.pointerId);
  };
  handle.onpointermove = event => {
    if (drag && drag.id === event.pointerId) {
      const deltaX = (event.screenX-drag.screenX)/drag.zoom;
      const deltaY = (event.screenY-drag.screenY)/drag.zoom;
      if (!drag.moved && Math.hypot(deltaX,deltaY)<3) return;
      drag.moved = true;
      if (!drag.corner) return move(drag.point.x + deltaX, drag.point.y + deltaY, drag.scale);
      const dx = deltaX - drag.x;
      const dy = deltaY - drag.y;
      const resize = value => Math.max(.1, Math.min(5, value));
      if (drag.free && captionInfo(key)?.picture) {
        positions[drag.slot] = { ...positions[drag.slot], free: true,
          width: drag.corner === 's' ? drag.width : resize(drag.width * dx / (-drag.x || 1)),
          height: drag.corner === 'e' ? drag.height : resize(drag.height * dy / (-drag.y || 1)) };
        move(drag.point.x, drag.point.y, drag.scale);
      } else {
        const ratio = -(dx * drag.x + dy * drag.y) / Math.max(1, drag.x ** 2 + drag.y ** 2);
        move(drag.point.x, drag.point.y, Math.max(.3, resize(drag.scale * ratio)));
      }
    }
  };
  handle.onlostpointercapture = () => {
    if (drag?.moved) save();
    drag = null;
  };
  return handle;
}

const layoutObserver = new ResizeObserver(placeControls);
function refreshControlLayout() {
  if (editingLayout || layoutShell.classList.contains('has-avatars') || Object.keys(positions).length) placeControls();
  else window.placeFieldCaptions?.();
}
function applyLayout(layout, editing, session) {
  const hasAvatars = layoutShell.classList.contains('has-avatars');
  if (!hasAvatars && !editing && !editingLayout && !Object.keys(positions).length && !Object.keys(layout || {}).length) {
    layoutObserver.disconnect();
    return;
  }
  positions = {};
  for (const [key, p] of Object.entries(layout ?? {})) {
    if ((key === 'label' || key.startsWith('caption:') || key.startsWith('part:') || /^avatar[12]Round$/.test(key)) && p && [p.x, p.y, p.scale].every(Number.isFinite)
        && p.scale >= .3 && p.scale <= 5) positions[key] = { ...p };
  }
  editingLayout = Boolean(editing && appearanceSource);
  document.body.classList.toggle('editing-preview', editingLayout);
  if (!editingLayout) document.querySelectorAll('.preview-selected').forEach(item => item.classList.remove('preview-selected'));
  editSession = session;
  layoutObserver.disconnect();
  for (const control of layoutControls) {
    // Older projects could position just the heading. Use that anchor when no list was placed.
    const p = layout?.[control.key] ?? (control.key === 'rule' ? positions.label : undefined);
    if (p && [p.x, p.y, p.scale].every(Number.isFinite) && p.scale >= .3 && p.scale <= 5) {
      positions[control.key] = { ...p };
    }
    if (editingLayout && !control.node.hidden) control.handle ??= layoutHandle(control);
    else {
      control.handle?.remove();
      control.handle = null;
    }
  }
  if (editingLayout || hasAvatars || Object.keys(positions).length) {
    layoutObserver.observe(document.querySelector('.table'));
    layoutObserver.observe(layoutShell);
    for (const { node } of layoutControls) layoutObserver.observe(node);
  }
  placeControls();
}
window.addEventListener('scroll', () => { if (editingLayout) placeControls(); });

let currentFontVersion;
const loadedProjectFonts = new Map();
function applyProjectFonts(fonts = [], version) {
  if (version !== undefined && currentFontVersion === version) return;
  currentFontVersion = version;
  for (const [id, face] of loadedProjectFonts) {
    if (fonts.some(font => font.id === id)) continue;
    document.fonts.delete(face);
    loadedProjectFonts.delete(id);
  }
  for (const { id, file } of fonts) {
    if (!projectFontId(id) || !(file instanceof Blob) || loadedProjectFonts.has(id)) continue;
    const url = URL.createObjectURL(file);
    const face = new FontFace(id, 'url("' + url + '")');
    loadedProjectFonts.set(id, face);
    document.fonts.add(face);
    face.load().then(() => window.scheduleGameLabelFit?.()).catch(() => {
      document.fonts.delete(face);
      if (loadedProjectFonts.get(id) === face) loadedProjectFonts.delete(id);
    }).finally(() => URL.revokeObjectURL(url));
  }
}

function applyAppearance({ values, victoryPreview, image, imageVersion, artwork, artworkVersion, layout, editing, session, fonts, fontVersion, captions }) {
  if (!values || typeof values !== 'object') return;
  applyProjectFonts(fonts, fontVersion);
  const { body } = document;
  const set = (key, property, value) => {
    if (value && values[key] !== defaultAppearance[key]) body.style.setProperty(property, value);
    else body.style.removeProperty(property);
  };

  const setColor = (key, property) =>
    set(key, property, /^#[0-9a-f]{6}$/i.test(values[key]) ? values[key] : '');
  const setScale = (key, property, min, max, unit) => {
    const value = Number(values[key]);
    const clamped = Math.max(min, Math.min(max, value));
    const formatted = unit === 'ratio' ? String(clamped / 100) : clamped + unit;
    set(key, property, Number.isFinite(value) ? formatted : '');
  };

  for (const [key, property] of Object.entries(appearanceColors)) setColor(key, property);
  for (const [key, range] of Object.entries(appearanceScales)) setScale(key, ...range);
  for (const [prefix, { fields }] of Object.entries(interactiveAppearanceGroups)) {
    for (const [field, [, , max, unit]] of Object.entries(fields)) {
      const key = prefix + field;
      if (max) setScale(key, `--${key}`, 0, max, unit);
      else setColor(key, `--${key}`);
    }
  }
  for (const [key, style] of Object.entries(labelStyles)) {
    for (const field of ['Font', 'Size', 'Color']) {
      const setting = field === 'Color' ? labelColorKey(key, style) : key + field;
      set(setting, `--label-${key}-${field.toLowerCase()}`, typographyValue(key, field, values[setting]));
    }
  }

  if (imageVersion !== activeImageVersion) {
    if (activeImageUrl) URL.revokeObjectURL(activeImageUrl);
    activeImageUrl = image instanceof Blob ? URL.createObjectURL(image) : null;
    activeImageVersion = imageVersion;
    if (activeImageUrl) body.style.setProperty('--chosen-image', `url("${activeImageUrl}")`);
    else body.style.removeProperty('--chosen-image');
  }
  applyGameLabelEffects(body.style, values);
  if (body.dataset.background !== values.backgroundMode && window.parent !== window) {
    window.parent.postMessage({ type: 'bingo:scene-info', transparent: values.backgroundMode === 'transparent' }, appearanceOrigin());
  }
  body.dataset.background = values.backgroundMode;
  body.dataset.doubleShape = ['square', 'rectangle'].includes(values.doubleShape) ? values.doubleShape : 'circle';
  body.dataset.missingSlotStyle = ['outline', 'fill', 'question'].includes(values.missingSlotStyle)
    ? values.missingSlotStyle : 'transparent';
  applyArtwork(artwork, artworkVersion);
  body.classList.toggle('custom-panel-frame', Boolean(body.style.getPropertyValue('--draw-panel-frame')));
  const adjusted = ['width', 'height', 'x', 'y'].some(axis => body.style.getPropertyValue('--panel-art-' + axis));
  body.classList.toggle('separate-panel-art', Boolean(editing || adjusted));
  updateAvatars(values);
  setFieldCaptions(captions, values);
  applyLayout(layout, editing, session);
  window.victoryEffects?.configure(values, victoryPreview);
  window.scheduleGameLabelFit?.();

}

// Wait for app.js to initialize the game and avatar state before requesting a preview.
document.addEventListener('DOMContentLoaded', () => {
  if (!appearanceSource || new URLSearchParams(window.location.search).has('published')) return;
  window.addEventListener('message', event => {
    if (event.source !== appearanceSource || event.origin !== window.origin) return;
    if (event.data?.type === 'bingo:appearance') {
      if (event.data.loadingPreview) {
        showLoadingScreen(event.data.values, event.data.artwork?.loading, event.data.artworkVersion);
      } else if (document.documentElement.classList.contains('starting')) hideLoadingScreen();
      document.body.classList.toggle('title-shortcut', Boolean(event.data.captionShortcut));
      applyAppearance(event.data);
    }
    if (event.data?.type === 'bingo:deselect') {
      clearPart();
      document.querySelectorAll('.preview-selected').forEach(item => item.classList.remove('preview-selected'));
    }
    if (editingLayout && event.data?.type === 'bingo:reselect') {
      if (event.data.key?.startsWith('part:')) {
        const [,type,index] = event.data.key.split(':');
        const node = document.querySelectorAll(partSelectors.get(type))[index];
        clearPart();
        if (node) selectPart(type,node);
        return;
      }
      if (event.data.key === 'label') {
        selectPreviewElement('label',document.querySelector('#rule-label'));
        return;
      }
      const control = [...boardPortraits,...layoutControls].find(item => item.key === event.data.key);
      if (control?.handle) selectPreviewElement(control.key, control.node, true);
      else {
        captionPreview = event.data;
        placeFieldCaptions();
        requestCaption(event.data.key);
      }
    }
  });
  appearanceSource.postMessage({ type: 'bingo:appearance-ready' }, appearanceOrigin());
}, { once: true });
