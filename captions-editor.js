'use strict';

const captionFields = document.querySelector('#caption-fields');
const rulePanel = document.querySelector('#rule-fields');
const menuPanel = document.querySelector('#menu-fields');
const menuPreview = document.querySelector('#preview-menu');
menuPreview.onclick = () => sendCaptionAction('toggle-menu', 'rule');
window.addEventListener('message', ({source,origin,data}) => {
  if (source !== frame.contentWindow || origin !== window.origin || data?.type !== 'bingo:menu-state') return;
  menuPreview.textContent = data.open ? 'Скрыть список' : 'Показать список';
});
document.querySelector('#ginger-menu').onclick = () => {
  const palette = { MenuFill: '#fffaf1', MenuOpacity: '100', MenuBorder: '#c38b50',
    MenuThickness: '1', MenuText: '#78451f', MenuArrow: '#78451f', MenuSelected: '#f2dcbd', MenuRadius: '12' };
  for (const [field, value] of Object.entries(palette)) {
    const input = captionInput(field);
    input.value = value;
    if (input.type === 'range') input.previousElementSibling.value = value + input.dataset.unit;
  }
  fieldCaptions = { ...fieldCaptions, rule: { ...fieldCaptions.rule, ...palette } };
  updateAppearance();
  sendCaptionAction('show-menu', 'rule');
};
function syncRuleBorder() {
  const off = captionInput('BoxFrame').value === 'off';
  for (const field of ['BoxBorder', 'BoxThickness', 'BoxBorderOpacity']) {
    captionInput(field).closest('label').hidden = off;
  }
}
for (const [field, [label, initial, max, unit]] of Object.entries(ruleFields)) {
  const id = 'rule-' + field;
  const control = max
    ? `<output for="${id}"></output><input type="range" min="0" max="${max}" data-unit="${unit || ' пкс'}"`
    : '<input type="color"';
  const kind = max ? 'range-setting' : 'color-setting';
  const panel = field.startsWith('Menu') ? menuPanel : rulePanel;
  panel.insertAdjacentHTML('beforeend', `<label class="${kind}"><span>${label}</span> ${control} id="${id}" data-field="${field}" value="${initial}"></label>`);
}
const formats = document.querySelector('#caption-formats');
const dimensions = document.querySelector('#image-dimensions');
const badgeScope = document.querySelector('#badge-scope');
function editCaption(key) {
  editLayout.checked = true;
  const select = () => sendCaptionAction('reselect', key);
  if (appearanceForm.hidden) {
    window.addEventListener('hashchange', select, { once: true });
    location.hash = 'appearance';
  } else {
    syncPreviewMode();
    updateCaptionPicker();
    select();
  }
}
document.querySelector('#edit-title').onclick = () => editCaption('caption:title');
window.addEventListener('message', ({ origin, source, data }) => {
  if (origin === window.origin && source === frame.contentWindow && data?.type === 'bingo:edit-caption'
      && appearanceForm.hidden) editCaption(data.key);
});
function refreshGraphicSelection() {
  sendCaptionAction('reselect', selectedControl, selectedCaption?.badge ? captionVariant.value : undefined);
}
formats.addEventListener('change', event => {
  if (event.target.matches('select')) refreshGraphicSelection();
});
badgeScope.onchange = refreshGraphicSelection;
const captionList = document.querySelector('#caption-list');
const captionSwitch = document.querySelector('#caption-switch');
const captionVariant = document.querySelector('#caption-variant');
const captionTypography = captionFields.querySelector('.caption-typography');
const captionFontStatus = document.querySelector('#caption-font-status');
let selectedCaption;
let uploadingForCaption;
const captionVariantNames = {
  soundOn: 'Звук включён', soundOff: 'Звук выключен', active: 'Сейчас ходит', idle: 'Ожидает ход',
  win: 'Победа', tie: 'Ничья', draw: 'Начало хода', clearDraw: 'Начало хода с очисткой',
  miss: 'Переход хода после промаха', clearMiss: 'Промах с очисткой',
  imageFind: 'Поиск картинки', imageWrong: 'Ошибка при поиске картинки', imageAbsent: 'Картинки нет',
  cardFind: 'Поиск карточки', cardWrong: 'Ошибка при поиске карточки', cardAbsent: 'Карточки нет',
};

captionTypography.innerHTML = typographyFields('text', 'caption-') + gameLabelEffectFields('text', 'caption-');
for (const control of captionTypography.querySelectorAll('[name]')) {
  control.dataset.field = control.name.slice('text'.length);
  control.removeAttribute('name');
}
const captionInput = field => captionFields.querySelector('[data-field="' + field + '"]');
captionInput('Size').min = 6;
captionInput('Size').max = 180;
const captionTextKey = () => selectedCaption?.variants ? 'text_' + captionVariant.value : 'text';

function sendCaptionAction(type, key, variant) {
  frame.contentWindow.postMessage({ type: 'bingo:' + type, key, variant }, appearanceOrigin());
}
function closeCaptionFields() {
  for (const group of formats.children) group.hidden = true;
  badgeScope.hidden = dimensions.hidden = captionVariant.parentElement.hidden = true;
  captionFields.hidden = true;
  captionSwitch.hidden = true;
  captionList.value = '';
  selectedCaption = null;
}
function updateCaptionEffects() {
  for (const group of captionTypography.querySelectorAll('[data-label-effect]')) {
    group.hidden = captionInput(group.dataset.labelEffect.slice(4)).value !== 'on';
  }
  for (const output of captionTypography.querySelectorAll('output')) {
    const input = document.getElementById(output.htmlFor.value);
    output.value = input.value + input.dataset.unit;
  }
}
function syncCaptionText() {
  const fallback = selectedCaption.variants?.[captionVariant.value] ?? selectedCaption.text;
  const input = captionInput('text');
  input.value = fieldCaptions[selectedControl]?.[captionTextKey()] ?? fallback;
  input.placeholder = fallback || 'Введите текст поверх кнопки';
  document.querySelector('#caption-hint').hidden = !fallback.includes('{игрок}');
}
function openCaptionFields(key, info) {
  closeCaptionFields();
  if (!info) {
    if (['draw', 'reset', 'sound'].includes(key)) {
      captionSwitch.hidden = false;
      captionSwitch.textContent = 'Редактировать надпись на кнопке';
      captionSwitch.onclick = () => sendCaptionAction('reselect', 'caption:' + key);
    }
    return;
  }
  selectedCaption = info;
  captionList.value = key;
  const rule = key === 'rule';
  rulePanel.hidden = menuPanel.hidden = !rule;
  if (rule) captionFields.before(positionFields);
  else if (positionFields.nextElementSibling === captionFields) captionFields.after(positionFields);
  document.querySelector('#keep-ratio').parentElement.hidden = rule;
  if (rule) {
    dimensions.hidden = false;
    captionInput('BoxAlign').value = fieldCaptions.rule?.BoxAlign ?? 'center';
    captionInput('BoxFrame').value = fieldCaptions.rule?.BoxFrame ?? 'on';
    syncRuleBorder();
    for (const [field, [, fallback]] of Object.entries(ruleFields)) {
      const input = captionInput(field);
      input.value = fieldCaptions.rule?.[field] ?? fallback;
      if (input.type === 'range') input.previousElementSibling.value = input.value + input.dataset.unit;
    }
  }
  badgeScope.hidden = !info.badge;
  if (info.art) {
    const group = formats.querySelector('[data-graphic="' + info.art + '"]');
    group.hidden = false;
    group.querySelector('.caption-art').hidden = !info.picture;
    group.querySelector('[type=checkbox]').checked = appearanceForm.elements[info.art + 'Visible'].value === 'no';
    dimensions.hidden = !info.picture;
    document.querySelector('#keep-ratio').checked = !selectedPosition?.free;
    if (info.picture) positionFields.hidden = !artwork[info.art];
  }
  captionFields.hidden = Boolean(info.picture);
  captionFontStatus.textContent = '';
  if (info.button) {
    captionSwitch.hidden = false;
    captionSwitch.textContent = 'Изображение и положение кнопки';
    captionSwitch.onclick = () => sendCaptionAction('reselect', info.button);
  }
  captionVariant.parentElement.hidden = !info.variants;
  captionVariant.replaceChildren(...Object.entries(info.variants ?? {}).map(([id, value]) =>
    new Option(captionVariantNames[id] ?? value, id)));
  if (info.variant) captionVariant.value = info.variant;
  const data = fieldCaptions[key] ?? {};
  for (const input of captionTypography.querySelectorAll('[data-field]')) {
    const field = input.dataset.field;
    input.value = data[field] ?? info.defaults[field];
  }
  captionInput('hidden').checked = data.hidden ?? !!info.imageOnly;
  syncCaptionText();
  updateCaptionEffects();
}
captionList.onchange = () => {
  if (captionList.value) sendCaptionAction('reselect', captionList.value);
  else clearAppearanceSelection();
};
captionVariant.onchange = () => {
  if (selectedCaption?.badge) return refreshGraphicSelection();
  syncCaptionText();
  sendCaptionAction('caption-preview', selectedControl, captionVariant.value);
};
captionFields.oninput = event => {
  const input = event.target;
  const field = input.dataset.field;
  if (!field || !selectedCaption) return;
  if (field === 'BoxFrame') syncRuleBorder();
  const name = field === 'text' ? captionTextKey() : field;
  const next = { ...fieldCaptions[selectedControl], [name]: input.type === 'checkbox' ? input.checked : input.value };
  if (field === 'text' && input.value) captionInput('hidden').checked = false;
  next.hidden = captionInput('hidden').checked;
  fieldCaptions = { ...fieldCaptions, [selectedControl]: next };
  updateCaptionEffects();
  updateAppearance();
};
document.querySelector('#caption-reset').onclick = () => {
  fieldCaptions = { ...fieldCaptions };
  controlLayout = { ...controlLayout };
  delete fieldCaptions[selectedControl];
  delete controlLayout[selectedControl];
  updateAppearance();
  refreshGraphicSelection();
};
document.querySelector('#caption-upload').onclick = () => {
  uploadingForCaption = selectedControl;
  fontInput.click();
};
fontInput.addEventListener('cancel', () => { uploadingForCaption = null; });
fontInput.addEventListener('change', () => {
  const key = uploadingForCaption;
  uploadingForCaption = null;
  if (!key) return;
  const before = projectFonts.length;
  const watch = new MutationObserver(() => {
    if (fontInput.disabled) return;
    watch.disconnect();
    if (selectedControl !== key || !selectedCaption) return;
    captionFontStatus.textContent = fontStatus.textContent;
    if (projectFonts.length > before) {
      const select = captionInput('Font');
      select.value = projectFonts[before].id;
      select.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  watch.observe(fontInput, { attributes: true, attributeFilter: ['disabled'] });
});

window.addEventListener('message', ({ origin, source, data }) => {
  if (origin !== window.origin || source !== frame.contentWindow ||
      data?.type !== 'bingo:captions' || data.session !== layoutSession) return;
  captionList.options.length = 1;
  for (const [key, name, hidden] of data.menu) {
    captionList.add(new Option(name + (hidden ? ' · скрыто' : ''), key));
  }
  captionList.value = selectedCaption ? selectedControl : '';
});
function updateCaptionPicker() {
  document.querySelector('#caption-picker').hidden = !editLayout.checked;
}
previewMode.addEventListener('change', updateCaptionPicker);
updateCaptionPicker();
