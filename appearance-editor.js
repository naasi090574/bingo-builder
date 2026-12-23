'use strict';

const imageInput = document.querySelector('#background-image');
const imageControls = document.querySelector('#background-image-controls');
const removeBackground = document.querySelector('#remove-background');
const backgroundStatus = document.querySelector('#background-status');
const backgroundMode = appearanceForm.elements.backgroundMode;
const backgroundColor = appearanceForm.elements.backgroundColor;
const quickAvatarSize = document.querySelector('#avatar-size-quick');
const quickAvatarSizeValue = document.querySelector('#avatar-size-quick-value');
let backgroundImage = null;
let originalBackgroundSize;
let imageRequest = 0;
let imageVersion = 0;

const editLayout = document.querySelector('#edit-layout');
let artwork = {};
let controlLayout = {};
let artworkVersion = 0;
let layoutSession = 0;
const artFields = new Map();
let projectFonts = [];
let fieldCaptions = {};
let fontVersion = 0;
const fontInput = document.querySelector('#font-files');
const fontStatus = document.querySelector('#font-status');

function restoreFonts(fonts = []) {
  projectFonts = fonts;
  fontVersion++;
  fontStatus.textContent = '';
  fontInput.disabled = false;
  const list = document.querySelector('#font-list');
  list.replaceChildren();
  for (const select of document.querySelectorAll('select[name$="Font"], #caption-fields [data-field="Font"]')) {
    const saved = select.value;
    for (const option of select.querySelectorAll('[data-project-font]')) option.remove();
    for (const { id, name } of fonts) {
      const option = new Option(name, id);
      option.dataset.projectFont = '';
      select.add(option);
    }
    select.value = [...select.options].some(option => option.value === saved) ? saved : 'system';
  }
  for (const font of fonts) {
    const row = document.createElement('div');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'secondary';
    remove.textContent = 'Удалить';
    remove.onclick = () => {
      if (Object.values(fieldCaptions).some(item => item.Font === font.id) ||
          taskList.some(task => Object.values(task?.typography ?? {}).some(style => style?.Font === font.id))) {
        fontStatus.textContent = 'Сначала замените этот шрифт в надписях или заданиях.';
        return;
      }
      if ([...appearanceForm.querySelectorAll('select')].some(select => select.value === font.id)
          && !confirm('Заменить этот шрифт системным и удалить его из игры?')) return;
      restoreFonts(projectFonts.filter(item => item !== font));
      updateAppearance();
    };
    row.append(font.name, remove);
    list.append(row);
  }
}

fontInput.onchange = async () => {
  const version = fontVersion;
  const files = [...fontInput.files];
  fontInput.value = '';
  fontInput.disabled = true;
  fontStatus.textContent = 'Проверяем шрифты…';
  const added = [];
  const errors = [];
  for (const file of files) {
    try {
      if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) throw new Error();
      const id = 'bingoFont' + Array.from(crypto.getRandomValues(new Uint8Array(12)),
        byte => byte.toString(16).padStart(2, '0')).join('');
      await new FontFace(id, await file.arrayBuffer()).load();
      const name = file.name.replace(/\.[^.]+$/, '');
      added.push({ id, name, file: file.slice(0, file.size, 'application/octet-stream') });
    } catch { errors.push(file.name); }
  }
  if (version !== fontVersion) return;
  restoreFonts([...projectFonts, ...added]);
  if (added.length) updateAppearance();
  fontStatus.textContent = errors.length ? 'Не удалось прочитать файлы — ' + errors.join(', ') : 'Шрифты добавлены в списки надписей.';
};

const panelArtFields = document.querySelector('#panel-art-fields');
const panelArtKeys = ['panelArtWidth', 'panelArtHeight', 'panelArtX', 'panelArtY'];
document.querySelector('#reset-panel-art').onclick = () => {
  for (const key of panelArtKeys) appearanceForm.elements[key].value = defaultAppearance[key];
  updateAppearance();
};

window.addEventListener('message', ({ origin, source, data }) => {
  if (origin !== window.origin || source !== frame.contentWindow || !['bingo:panel-art','bingo:panel-moving'].includes(data?.type)
      || data.session !== layoutSession || !editLayout.checked || appearanceForm.hidden || !artwork.panel) return;
  for (const key of panelArtKeys) {
    if (Number.isFinite(data.values?.[key])) appearanceForm.elements[key].value = data.values[key];
  }
  if (data.type === 'bingo:panel-moving') {
    for (const key of panelArtKeys) {
      const input = appearanceForm.elements[key];
      input.closest('label').querySelector('output').value = input.value + '%';
    }
    return;
  }
  updateAppearance();
});

async function loadingArtwork(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if ((file.type === 'image/png' || file.type === 'image/webp') && hasAnimation(bytes, file.type === 'image/png')) {
    throw new Error('animated');
  }
  return withDecodedImage(file, async source => {
    const w = source.naturalWidth, h = source.naturalHeight;
    const unit = Math.min(bingoImageLimit('loading') / 16, Math.max(1, Math.floor(Math.min(w / 16, h / 9))));
    const canvas = document.createElement('canvas');
    canvas.width = unit * 16;
    canvas.height = unit * 9;
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    const scale = Math.max(canvas.width / w, canvas.height / h);
    context.drawImage(source, (canvas.width - w * scale) / 2, (canvas.height - h * scale) / 2, w * scale, h * scale);
    const encoded = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', .86));
    if (!encoded) throw new Error();
    const image = w * 9 === h * 16 && w <= 1280 && file.size <= encoded.size ? file : encoded;
    await withDecodedImage(image, () => {});
    return new File([image], file.name, {type:image.type, lastModified:file.lastModified});
  });
}

for (const [key, title] of Object.entries({
  ...captionArtNames,
  loading: 'Заставка (PNG, JPEG или WebP)',
  victory: 'Победная надпись (PNG)',
  panel: 'Фон центрального блока (PNG)', draw: 'Открыть (достать карточку)',
  reset: 'Начать заново', soundOn: 'Звук включён', soundOff: 'Звук выключен',
})) {
  const graphic = Object.hasOwn(captionArtNames, key);
  const pngOnly = key === 'panel' || key === 'victory' || graphic;
  const row = document.createElement('div');
  row.className = 'art-field';
  row.dataset.art = key;
  row.innerHTML = `<strong>${title}</strong>
    <label class="secondary image-picker">Загрузить<input type="file" aria-label="${title}"></label>
    <button class="secondary" type="button">Убрать</button><small role="status"></small>`;
  if (graphic) {
    const group = document.querySelector('#caption-format').content.firstElementChild.cloneNode(true);
    group.dataset.graphic = key;
    group.querySelector('select').name = key + 'Mode';
    const opacity = group.querySelector('[type=range]');
    opacity.name = key + 'Opacity';
    opacity.id = key + '-opacity';
    group.querySelector('output').setAttribute('for', opacity.id);
    const visible = group.querySelector('[type=hidden]');
    visible.name = key + 'Visible';
    group.querySelector('[type=checkbox]').oninput = event => {
      visible.value = event.target.checked ? 'no' : 'yes';
    };
    group.querySelector('.caption-art').prepend(row);
    document.querySelector('#caption-formats').append(group);
  }
  else if (key === 'loading') document.querySelector('#loading-upload').append(row);
  else if (key === 'victory') document.querySelector('#victory-upload').append(row);
  else if (key === 'panel') panelArtFields.before(row);
  else document.querySelector('#control-images').append(row);
  const input = row.querySelector('input');
  const remove = row.querySelector('button');
  const message = row.querySelector('small');
  input.accept = pngOnly ? 'image/png' : 'image/png,image/jpeg,image/webp';
  function refresh() {
    if (graphic || key === 'victory' || key === 'loading') {
      input.parentNode.firstChild.nodeValue = artwork[key] ? 'Заменить' : 'Загрузить';
      remove.textContent = 'Удалить';
    }
    if (key === 'panel') panelArtFields.hidden = !artwork.panel;
    input.value = '';
    input.disabled = false;
    remove.disabled = !artwork[key];
    message.textContent = artwork[key]?.name || (artwork[key] ? 'Изображение проекта' : '');
  }
  artFields.set(key, refresh);
  function change(file) {
    artwork = { ...artwork };
    if (file) artwork[key] = file;
    else delete artwork[key];
    artworkVersion++;
    refresh();
    if (graphic) appearanceForm.elements[key + 'Mode'].value = file ? 'image' : 'text';
    updateAppearance();
    if (graphic && selectedCaption?.art === key) refreshGraphicSelection();
  }
  remove.onclick = () => change(null);
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    input.disabled = true;
    try {
      if (!input.accept.split(',').includes(file.type)) throw new Error();
      if (key === 'loading') {
        const splash = await loadingArtwork(file);
        if (input.files[0] === file) change(splash);
        return;
      }
      if (graphic || key === 'victory') {
        const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
        if (header.join() !== '137,80,78,71,13,10,26,10') throw new Error();
      }
      const { image } = await readCardImage(file, bingoImageLimit(key), false);
      if (input.files[0] === file) change(image.size < file.size
        ? new File([image], file.name, {type:image.type, lastModified:file.lastModified}) : file);
    } catch (error) {
      if (input.files[0] !== file) return;
      refresh();
      if (error.message === 'animated') {
        message.textContent = 'Для заставки выберите неподвижное изображение.';
        return;
      }
      message.textContent = 'Не удалось открыть файл. Выберите ' + (pngOnly ? 'PNG.' : 'PNG, JPEG или WebP.');
    }
  };
}

function restoreControls({ artwork: images = {}, layout = {}, captions = {} } = {}) {
  setVictoryPreview(false);
  setLoadingPreview(false);
  fieldCaptions = captions;
  window.clearAppearanceSelection?.();
  layoutSession++;
  artwork = images || {};
  artworkVersion++;
  controlLayout = layout || {};
  for (const refresh of artFields.values()) refresh();
}

document.querySelector('#reset-layout').onclick = () => {
  controlLayout = {};
  layoutSession++;
  updateAppearance();
};
window.addEventListener('message', ({ source, origin, data }) => {
  if (source !== frame.contentWindow || origin !== window.origin || data?.type !== 'bingo:layout'
      || data.session !== layoutSession) return;
  controlLayout = data.layout;
  window.projectChanged?.();
  for (const popup of appearancePopups) {
    if (!popup.closed) sendAppearance(popup, Object.fromEntries(new FormData(appearanceForm)));
  }
});

const victoryButton = document.querySelector('#preview-victory');
const victoryDesign = document.querySelector('#victory-design');
const loadingDesign = document.querySelector('#loading-design');
const loadingButton = document.querySelector('#preview-loading');
function setLoadingPreview(active) {
  loadingButton.setAttribute('aria-pressed', String(active));
  loadingButton.textContent = active ? 'Скрыть заставку' : 'Показать заставку';
}
loadingButton.onclick = () => {
  setVictoryPreview(false);
  setLoadingPreview(loadingButton.getAttribute('aria-pressed') !== 'true');
  updateAppearance(false);
};
loadingDesign.ontoggle = () => {
  if (!loadingDesign.open && loadingButton.getAttribute('aria-pressed') === 'true') {
    setLoadingPreview(false);
    updateAppearance(false);
  }
};
function setVictoryPreview(active) {
  victoryButton.setAttribute('aria-pressed', String(active));
  victoryButton.textContent = active ? 'Скрыть победу' : 'Показать победу';
}
victoryButton.onclick = () => {
  setLoadingPreview(false);
  setVictoryPreview(victoryButton.getAttribute('aria-pressed') !== 'true');
  updateAppearance(false);
};
victoryDesign.ontoggle = () => {
  if (!victoryDesign.open && victoryButton.getAttribute('aria-pressed') === 'true') {
    setVictoryPreview(false);
    updateAppearance(false);
  }
};
function sendAppearance(target, values) {
  if (appearanceForm.hidden || loadingDesign.classList.contains('unrelated')) setLoadingPreview(false);
  if (appearanceForm.hidden || victoryDesign.classList.contains('unrelated')) setVictoryPreview(false);
  target.postMessage({ type: 'bingo:appearance', values, image: backgroundImage, imageVersion,
    artwork, artworkVersion, layout: controlLayout, session: layoutSession,
    fonts: projectFonts, fontVersion, captions: fieldCaptions,
    loadingPreview: target === frame.contentWindow && loadingButton.getAttribute('aria-pressed') === 'true',
    victoryPreview: target === frame.contentWindow && victoryButton.getAttribute('aria-pressed') === 'true',
    captionShortcut: target === frame.contentWindow && appearanceForm.hidden,
    editing: target === frame.contentWindow && !appearanceForm.hidden && editLayout.checked }, appearanceOrigin());
}

function updateAppearance(trackChange = true) {
  const values = Object.fromEntries(new FormData(appearanceForm));
  appearanceForm.elements.loadingText.closest('label').hidden = values.loadingLabel === 'no';
  quickAvatarSize.value = values.avatarSize;
  quickAvatarSizeValue.value = `${values.avatarSize} пкс`;
  imageControls.hidden = values.backgroundMode !== 'image';
  backgroundColor.closest('label').hidden = values.backgroundMode !== 'color';
  removeBackground.disabled = !backgroundImage;
  for (const output of appearanceForm.querySelectorAll('output')) {
    const slider = document.getElementById(output.htmlFor.value);
    output.value = slider.value + slider.dataset.unit;
  }
  for (const group of appearanceForm.querySelectorAll('[data-label-effect]')) {
    if (group.closest('#caption-fields')) continue;
    group.hidden = values[group.dataset.labelEffect] !== 'on';
  }
  stage.classList.toggle('transparent-preview', values.backgroundMode === 'transparent');
  sendAppearance(frame.contentWindow, values);
  for (const popup of appearancePopups) {
    if (popup.closed) appearancePopups.delete(popup);
    else sendAppearance(popup, values);
  }
  if (trackChange) window.projectChanged?.();
}

function clearBackgroundImage() {
  imageRequest++;
  backgroundImage = null;
  originalBackgroundSize = undefined;
  imageVersion++;
  imageInput.value = '';
  imageInput.disabled = false;
  backgroundStatus.textContent = '';
}

function resetAppearance() {
  for (const [key, value] of Object.entries(defaultAppearance)) {
    appearanceForm.elements[key].value = value;
  }
  clearBackgroundImage();
  restoreControls();
  updateAppearance();
}

appearanceForm.addEventListener('input', event => {
  if (event.target.type !== 'file' && !event.target.dataset.coordinate && !event.target.closest('#caption-fields, #caption-picker')) updateAppearance();
});
quickAvatarSize.addEventListener('input', event => {
  event.stopPropagation();
  appearanceForm.elements.avatarSize.value = quickAvatarSize.value;
  updateAppearance();
});
appearanceForm.addEventListener('submit', event => event.preventDefault());
appearanceForm.addEventListener('reset', event => {
  event.preventDefault();
  resetAppearance();
});

imageInput.addEventListener('change', async () => {
  const file = imageInput.files[0];
  if (!file) return;
  const request = ++imageRequest;
  imageInput.disabled = true;
  try {
    const optimized = /^image\/(png|jpeg|webp)$/i.test(file.type)
      ? (await readCardImage(file, 1920)).image
      : await withDecodedImage(file, () => file);
    if (request !== imageRequest) return;
    backgroundImage = new File([optimized], file.name, { type: optimized.type, lastModified: file.lastModified });
    originalBackgroundSize = file.size;
    imageVersion++;
    backgroundStatus.textContent = file.name;
    updateAppearance();
  } catch {
    if (request === imageRequest) {
      imageInput.value = '';
      backgroundStatus.textContent = 'Не удалось открыть изображение.';
    }
  } finally {
    if (request === imageRequest) imageInput.disabled = false;
  }
});

removeBackground.addEventListener('click', () => {
  clearBackgroundImage();
  updateAppearance();
});

window.addEventListener('message', event => {
  if (event.origin !== window.origin || event.data?.type !== 'bingo:appearance-ready') return;
  if (event.source !== frame.contentWindow && !appearancePopups.has(event.source)) return;
  sendAppearance(event.source, Object.fromEntries(new FormData(appearanceForm)));
});

launch.addEventListener('click', event => {
  // Keep an editor connection for live styling of this same-origin game.
  const popup = window.open(launch.href, '_blank');
  if (!popup) return;
  event.preventDefault();
  appearancePopups.add(popup);
});

function addInteractiveAppearance(selector, groups) {
  const parent = document.querySelector(selector);
  return Object.fromEntries(Object.entries(groups).map(([prefix, { title, fields }]) => {
    const group = document.createElement('details');
    group.className = 'appearance-group appearance-subgroup';
    const summary = document.createElement('summary');
    summary.textContent = title;
    const formFields = document.createElement('div');
    formFields.className = 'appearance-fields';
    formFields.innerHTML = Object.entries(fields).map(([field, [label, , max, unit]]) => {
      const key = prefix + field;
      if (!max) return `<label class="color-setting">${label}<input name="${key}" type="color"></label>`;
      return `<label class="range-setting"><span>${label}</span><output for="${key}"></output>
        <input id="${key}" name="${key}" type="range" min="0" max="${max}" data-unit="${unit === 'px' ? ' пкс' : unit}">
      </label>`;
    }).join('');
    if (prefix === 'choiceDrop') {
      formFields.insertAdjacentHTML('beforeend', `
        <label class="range-setting"><span>Размер изображений в области ответов</span><output for="choiceDropImageSize"></output>
          <input id="choiceDropImageSize" name="choiceDropImageSize" type="range" min="25" max="100" data-unit="%">
        </label>
        <label class="range-setting"><span>Ширина области ответов</span><output for="choiceDropWidth"></output>
          <input id="choiceDropWidth" name="choiceDropWidth" type="range" min="25" max="65" data-unit="%">
        </label>
        <label>Столбцы в области ответов
          <select name="choiceDropColumns">
            <option value="0">Автоматически</option>
            <option value="1">1</option><option value="2">2</option>
            <option value="3">3</option><option value="4">4</option>
          </select>
        </label>`);
    }
    group.append(summary, formFields);
    parent.append(group);
    return [prefix, group];
  }));
}

function typographyFields(key, idPrefix = '') {
  const style = labelStyles[key];
  const id = `${idPrefix}${key}Size`;
  const fonts = Object.entries(appearanceFonts).map(([id, font]) =>
    `<option value="${id}">${font.label}</option>`
  ).join('');
  return `
    <label>Шрифт <select name="${key}Font">${fonts}</select></label>
    <label class="range-setting"><span>Размер текста</span><output for="${id}"></output>
      <input id="${id}" name="${key}Size" type="range" min="${style.min}" max="${style.max}" data-unit=" пкс">
    </label>
    <label class="color-setting">Цвет текста<input type="color" name="${labelColorKey(key, style)}"></label>`;
}

function gameLabelEffectFields(key, idPrefix = '', simpleEffects = ['Spacing', 'Weight'], detailedEffects = ['Stroke', 'Shadow']) {
  function field(name) {
    const { label, choices, min, max, step, unit } = gameLabelEffects[name];
    const nameKey = key + name;
    const id = idPrefix + nameKey;
    if (choices) {
      const options = Object.entries(choices).map(([value, text]) => `<option value="${value}">${text}</option>`).join('');
      return `<label>${label}<select name="${nameKey}">${options}</select></label>`;
    }
    if (min === undefined) return `<label class="color-setting">${label}<input type="color" name="${nameKey}"></label>`;
    return `<label class="range-setting"><span>${label}</span><output for="${id}"></output>
      <input type="range" id="${id}" name="${nameKey}" min="${min}" max="${max}" step="${step ?? 1}" data-unit="${unit ?? ' пкс'}">
    </label>`;
  }
  return simpleEffects.map(field).join('') + detailedEffects.map(effect =>
    field(effect) + `<div class="label-effect-fields" data-label-effect="${key + effect}" hidden>${
      Object.keys(gameLabelEffects).filter(name => name !== effect && name.startsWith(effect)).map(field).join('')
    }</div>`).join('');
}

function addLabelControls(choiceGroups) {
  const typography = document.querySelector('#typography-settings');
  const turns = document.querySelector('#turn-settings');
  const task = document.querySelector('#task-appearance');
  for (const [key, style] of Object.entries(labelStyles)) {
    const turn = key === 'activeBadge' || key === 'idleBadge';
    const group = document.createElement('details');
    group.className = 'appearance-group appearance-subgroup';
    const summary = document.createElement('summary');
    summary.textContent = style.label;
    const fields = document.createElement('div');
    fields.className = 'appearance-fields';
    fields.innerHTML = typographyFields(key) + (gameLabelKeys.includes(key) ? gameLabelEffectFields(key) : '');
    if (key === 'task') {
      const help = document.createElement('p');
      help.className = 'task-field-help';
      help.textContent = 'Применяется к заданиям с общим оформлением. Чтобы применить эти параметры к конкретному заданию, включите «Использовать общие настройки» в его индивидуальном оформлении.';
      fields.append(help);
    }
    if (turn) {
      fields.insertAdjacentHTML('beforeend', `
        <label class="color-setting">Цвет фона<input type="color" name="${key}Background"></label>
        <label class="range-setting"><span>Непрозрачность фона</span><output for="${key}Opacity"></output>
          <input id="${key}Opacity" name="${key}Opacity" type="range" min="0" max="100" data-unit="%">
        </label>`);
    }
    group.append(summary, fields);
    const category = taskTypographyKeys.includes(key) || key === 'taskButton'
      ? task : choiceGroups[key] ?? (turn ? turns : typography);
    category.append(group);
  }
}

addLabelControls({
  ...addInteractiveAppearance('#choice-appearance', choiceAppearanceGroups),
  ...addInteractiveAppearance('#sorting-appearance', sortingAppearanceGroups),
});
resetAppearance();

document.querySelector('#reset-draw-panel-layout').addEventListener('click', () => {
  for (const field of ['drawPanelOffsetX', 'drawPanelOffsetY', 'drawPanelHeight']) {
    appearanceForm.elements[field].value = defaultAppearance[field];
  }
  updateAppearance();
});
