'use strict';

const inspector = document.querySelector('#selection');
const positionFields = document.querySelector('#position-fields');
const previewMode = document.querySelector('#preview-mode');
const previewNote = document.querySelector('#preview-note');
const originalNote = previewNote.textContent;
let selectedControl;
let selectedPosition;
let savedGroups;

const selectionNames = {
  draw: 'Кнопка «Открыть»', reset: 'Кнопка «Начать заново»', sound: 'Кнопка звука',
  label: 'Надпись «Условие победы»', rule: 'Варианты условия победы',
  avatar1: 'Аватарка первого игрока', avatar2: 'Аватарка второго игрока',
  background: 'Фон игры', panel: 'Центральный блок', slot: 'Область карточки',
  board: 'Игровое поле', cell: 'Игровая ячейка', taskWindow: 'Окно задания',
};

function clearAppearanceSelection() {
  window.closeCaptionFields?.();
  selectedControl = null;
  selectedPosition = null;
  inspector.hidden = true;
  appearanceForm.querySelectorAll('.unrelated').forEach(node => node.classList.remove('unrelated'));
  if (savedGroups) for (const [group, open] of savedGroups) group.open = open;
  savedGroups = null;
  frame.contentWindow?.postMessage({ type: 'bingo:deselect' }, appearanceOrigin());
}

function displayPosition(position) {
  selectedPosition = position;
  positionFields.hidden = !position;
  if (!position) return;
  for (const input of positionFields.querySelectorAll('[data-coordinate]')) {
    const percent = Math.round((position[input.dataset.coordinate] ?? 1) * 1000) / 10;
    input.value = percent;
    positionValueSync.get(input)?.();
  }
}

// Keep the original form fields mounted so hidden settings still round-trip in FormData.
function showAppearanceSelection(id, position, caption) {
  const key = id.startsWith('part:') ? id.split(':')[1] : id;
  const name = caption?.name ?? selectionNames[key] ?? labelStyles[key]?.label;
  if (!name) return;
  const changed = selectedControl !== id;
  selectedControl = id;
  inspector.hidden = false;
  document.querySelector('#selection-title').textContent = name;
  displayPosition(position);
  window.openCaptionFields?.(key, caption);
  const type = ({ draw: 'button', reset: 'button', label: 'victory', rule: 'victory' })[key] ?? key;
  const names = new Set();
  const shared = { choiceOption: 'taskAnswer', sortingItem: 'taskAnswer', choiceCheck: 'taskControl' };
  const textControls = !caption && type !== 'button';
  for (const style of textControls ? [type, shared[type]] : []) {
    if (!labelStyles[style]) continue;
    names.add(labelColorKey(style, labelStyles[style]));
    for (const suffix of ['Font', 'Size', ...Object.keys(gameLabelEffects)]) names.add(style + suffix);
  }
  const patterns = {
    background: /^background/, board: /^(board|activeColor)/, cell: /^(cell|imageSize)/,
    panel: /^(drawPanel|panelArt)/, slot: /^drawSlot/, button: /^buttonColor$/,
    activeBadge: /^activeBadge/, idleBadge: /^idleBadge/,
    choiceOption: /^choiceOption/, choiceDrop: /^choiceDrop/, choiceCheck: /^choiceCheck/,
    sortingGroup: /^sortingGroup/, sortingItem: /^sortingItem/,
    taskWindow: /^task(Background|Opacity|Border|Radius|Backdrop)/, taskControl: /^taskButtonBackground$/,
  };
  const avatar = key === 'avatar1' || key === 'avatar2';
  if (avatar) {
    names.add(key + 'Mode');
    if (appearanceForm.elements[key + 'Mode'].value === 'default') patterns[type] = /^avatar[A-Z]/;
  }
  const groups = [...appearanceForm.querySelectorAll('details')];
  savedGroups ??= groups.map(group => [group, group.open]);
  const relevant = new Set();
  function include(node) {
    while (node && node !== appearanceForm) {
      relevant.add(node);
      node = node.parentElement;
    }
  }
  for (const field of appearanceForm.querySelectorAll('[name]')) {
    if (names.has(field.name) || patterns[type]?.test(field.name)) include(field);
  }
  for (const row of appearanceForm.querySelectorAll('[data-art]')) {
    if (row.dataset.art === key || (key === 'sound' && row.dataset.art.startsWith('sound'))) include(row);
  }
  if (avatar) include(appearanceForm.querySelector('[data-avatar-upload="' + (Number(key.at(-1)) - 1) + '"]'));
  if (key === 'panel') include(document.querySelector('#reset-draw-panel-layout'));
  if (key === 'background') include(imageControls);
  if (textControls && labelStyles[type]) include(document.querySelector('#project-fonts'));
  for (const node of appearanceForm.querySelectorAll(
    'details, .appearance-fields > *, .label-effect-fields > *, #control-images > *, :scope > button[type="reset"]'
  )) {
    if (node.closest('#selection, #project-fonts .appearance-fields')) continue;
    node.classList.toggle('unrelated', !relevant.has(node));
  }
  for (const group of groups) {
    if (relevant.has(group) && group.id !== 'project-fonts') group.open = true;
  }
  if (changed && (inspector.getBoundingClientRect().top < 0 || inspector.getBoundingClientRect().top > innerHeight - 160)) {
    inspector.scrollIntoView({ block: 'start' });
  }
}

function syncPreviewMode() {
  previewMode.hidden = appearanceForm.hidden;
  previewNote.textContent = appearanceForm.hidden ? originalNote : editLayout.checked
    ? 'Нажмите на элемент, чтобы открыть его настройки. Перетаскивайте элементы мышью, изменяйте размер за угловые маркеры или вводите точные значения на панели настроек'
    : 'Проверьте игру. Нажатия выполняют игровые действия.';
  clearAppearanceSelection();
  updateAppearance(false);
}
previewMode.addEventListener('change', syncPreviewMode);
window.addEventListener('hashchange', syncPreviewMode);
document.querySelector('#all-settings').onclick = clearAppearanceSelection;
function selectedLayoutKey() {
  return /^avatar[12]$/.test(selectedControl) && appearanceForm.elements[selectedControl+'Mode'].value === 'default'
    ? selectedControl+'Round' : selectedControl;
}
function selectedPlacement() {
  return placementKey(selectedLayoutKey(), selectedCaption);
}
positionFields.oninput = event => {
  if (!selectedPosition) return;
  const axis = event.target.dataset.coordinate;
  const next = { ...selectedPosition };
  if (axis) next[axis] = Number(event.target.value) / 100;
  else next.free = !event.target.checked;
  if (selectedControl !== 'rule' && !next.free && (axis === 'width' || axis === 'height' || !axis)) {
    next.width = next.height = next[axis || 'width'] ?? 1;
  }
  controlLayout = { ...controlLayout };
  setCaptionPosition(controlLayout, selectedLayoutKey(), selectedCaption, next);
  displayPosition(next);
  updateAppearance();
};
document.querySelector('#reset-position').onclick = () => {
  controlLayout = { ...controlLayout };
  delete controlLayout[selectedPlacement()];
  if (selectedControl === 'rule') delete controlLayout.label;
  if (selectedCaption?.badge) delete controlLayout[selectedControl + 'Anchor'];
  updateAppearance();
  refreshGraphicSelection();
};
appearanceForm.addEventListener('change', event => {
  if (selectedControl && event.target.name === selectedControl + 'Mode') {
    showAppearanceSelection(selectedControl, null);
    frame.contentWindow.postMessage({ type: 'bingo:reselect', key: selectedControl }, appearanceOrigin());
  }
});
window.addEventListener('message', ({ origin, source, data }) => {
  if (origin !== window.origin || source !== frame.contentWindow || !editLayout.checked ||
      appearanceForm.hidden || data?.session !== layoutSession) return;
  if (data.type === 'bingo:moving' && selectedControl === data.key) displayPosition(data.position);
  if (data.type === 'bingo:select') showAppearanceSelection(data.key, data.position, data.caption);
  if (data.type === 'bingo:layout' && data.layout[selectedPlacement()]) displayPosition(data.layout[selectedPlacement()]);
});
syncPreviewMode();
