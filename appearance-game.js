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

function applyAppearance({ values, image, imageVersion }) {
  if (!values || typeof values !== 'object') return;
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
  body.dataset.background = values.backgroundMode;
  body.dataset.doubleShape = ['square', 'rectangle'].includes(values.doubleShape) ? values.doubleShape : 'circle';
  body.dataset.missingSlotStyle = ['outline', 'fill', 'question'].includes(values.missingSlotStyle)
    ? values.missingSlotStyle : 'transparent';
  window.scheduleGameLabelFit?.();

}

if (appearanceSource && !new URLSearchParams(window.location.search).has('published')) {
  window.addEventListener('message', event => {
    if (event.source !== appearanceSource || event.origin !== window.origin) return;
    if (event.data?.type === 'bingo:appearance') applyAppearance(event.data);
  });
  appearanceSource.postMessage({ type: 'bingo:appearance-ready' }, appearanceOrigin());
}
