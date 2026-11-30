import { minimumSymbols, symbolKinds } from './engine.mjs';
import { createProject, defaults, defaultCopy, activeFileIds, compactProject, readProject, saveProject,
  soundEvents, soundChoices, initialSounds, usableSymbols, textStyleGroups, ensureRoundPlan, finishSoundAssets, dobbleId, newDobbleId } from './project.mjs?v=final-artwork';
import { initTasksEditor } from './tasks-editor.mjs';
import { sections } from './editor-fields.mjs?v=final-artwork';
import { updateFieldAdjustment } from './layout.mjs';
import { icon, acceptsFile } from './editor-ui.mjs';
import { optimizeImage, createMediaUrls, createSoundPlayer } from './media.mjs';

const $ = selector => document.querySelector(selector);
const settings = $('#settings');
const frame = $('iframe');
const status = $('#status');
const sectionNav = $('.section-nav');
const sectionIcons = {
  'Игровой материал': 'material', 'О проекте': 'project', 'Правила игры': 'rules', 'Дизайн карточек (символов)': 'material', 'Дизайн игровых полей': 'cards',
  'Оформление игры': 'palette', 'Прогресс раундов': 'cards', 'Положение счётчика раундов': 'text', 'Таймер': 'rules', 'Нижние кнопки игры': 'text', 'Подсветка ответов': 'palette', 'Завершение игры': 'rules',
  ...Object.fromEntries(Object.values(textStyleGroups).map(title => [title, 'type'])), 'Шрифт символов': 'type', 'Шрифт интерфейса': 'type',
  'Игровые надписи': 'text', 'Звук': 'audio', 'Задания': 'tasks',
};
for (const node of document.querySelectorAll('[data-icon]')) node.prepend(icon(node.dataset.icon));
const masthead = $('.masthead');
const trackStickySizes = new ResizeObserver(() => {
  const style = document.documentElement.style;
  style.setProperty('--header-height', masthead.offsetHeight + 'px');
  style.setProperty('--nav-height', sectionNav.offsetHeight + 'px');
});
trackStickySizes.observe(masthead);
trackStickySizes.observe(sectionNav);
const mediaUrls = createMediaUrls();
const sounds = createSoundPlayer();
const kindLabels = { image: 'Изображение', letter: 'Буква', syllable: 'Слог', word: 'Слово', digit: 'Число', mixed: 'Картинка с текстом' };
const labels = {
  find: 'Подсказка', correct: 'Правильный ответ', wrong: 'Ошибка', turn: 'Чей ход', next: 'Далее', finish: 'Завершить',
  confirm: 'Подтверждение', pass: 'Пропуск', restart: 'Повтор игры', mute: 'Выключение звука', unmute: 'Включение звука',
  round: 'Счётчик раундов', opponents: 'Счётчик карточек', playerScore: 'Счёт игрока', timer: 'Цифры таймера', timerPause: 'Пауза таймера', timerResume: 'Продолжение таймера', timerExpired: 'Сообщение об истечении времени', win: 'Победитель',
  tie: 'Ничья', complete: 'Конец игры', skipped: 'Ход пропущен', teacherTask: 'Кнопка задания педагога',
};
const project = createProject();
const editorParams = new URLSearchParams(location.search);
const requestedId = editorParams.get('project');
let projectKey = dobbleId.test(requestedId) ? requestedId : editorParams.has('new') ? newDobbleId() : 'draft';
if (editorParams.has('new')) history.replaceState(null, '', '?project=' + projectKey);
let taskEditor;
const controls = new Map();
const sentFiles = new Set();
let sentRoundPlan;
let previewUpdate;
let previewReady = false;
let activeSection = '';
let buttonExample;
let finalePanel;
const gameButtonKeys = ['next', 'finish', 'confirm', 'pass', 'restart', 'teacherTask'];

function element(tag, props = {}) {
  return Object.assign(document.createElement(tag), props);
}

function button(title, action, label = title) {
  const control = element('button', { type: 'button', textContent: title });
  control.setAttribute('aria-label', label);
  if (title.startsWith('Сбросить')) {
    control.replaceChildren(icon('reset'));
    control.title = label;
    control.classList.add('reset-button');
  }
  control.addEventListener('click', action);
  return control;
}

function options(values) {
  const control = element('select');
  for (const [value, label] of Object.entries(values)) control.add(new Option(label, value));
  return control;
}

function panel(title, open = false) {
  const block = element('details', { open, id: 'section-' + sectionIcons[title] + '-' + settings.children.length });
  const content = element('div', { className: 'panel' });
  const heading = element('summary', { className: 'section-heading' });
  heading.append(icon(sectionIcons[title]), element('span', { textContent: title }), icon('chevron'));
  const link = element('a', { href: '#' + block.id });
  link.append(icon(sectionIcons[title]), element('span', { textContent: title }));
  function markActive() {
    sectionNav.querySelector('[aria-current]')?.removeAttribute('aria-current');
    link.setAttribute('aria-current', 'location');
    activeSection = title;
    updatePreview();
  }
  link.addEventListener('click', event => {
    event.preventDefault();
    block.open = true;
    markActive();
    heading.focus({ preventScroll: true });
    block.scrollIntoView({ block: 'start' });
  });
  heading.addEventListener('click', markActive);
  sectionNav.append(link);
  if (!sectionNav.querySelector('[aria-current]')) markActive();
  block.append(heading, content);
  settings.append(block);
  return content;
}

function report(message = '', error = false) {
  status.textContent = message;
  status.toggleAttribute('data-error', error);
}

function updatePreview() {
  if (!previewReady || previewUpdate) return;
  previewUpdate = requestAnimationFrame(() => {
    previewUpdate = null;
    const media = {};
    const active = activeFileIds(project);
    for (const id of active) if (!sentFiles.has(id) && project.media[id]) {
      media[id] = project.media[id];
      sentFiles.add(id);
    }
    for (const id of sentFiles) if (!active.has(id)) sentFiles.delete(id);
    const { media: ignored, roundPlan, ...metadata } = project;
    const snapshot = { ...metadata, media };
    if (sentRoundPlan !== roundPlan) snapshot.roundPlan = roundPlan;
    sentRoundPlan = roundPlan;
    frame.contentWindow.postMessage({ type: 'dobble:preview', project: snapshot,
      buttonExample: activeSection === 'Нижние кнопки игры' && buttonExample?.closest('details').open
        ? buttonExample.value : null,
      finaleExample: activeSection === 'Завершение игры' && Boolean(finalePanel?.open) }, location.origin);
  });
}

function refreshInfo() {
  const count = usableSymbols(project).length;
  const minimum = minimumSymbols(project.settings.size);
  const capacity = $('#capacity');
  capacity.textContent = `Символов: ${count}. Нужно минимум: ${minimum}.${count < minimum ? ' Добавьте материал для запуска.' : ''}`;
  capacity.toggleAttribute('data-error', count < minimum);
  $('#test').disabled = count < minimum;
  const total = Object.values(compactProject(project).media).reduce((sum, file) => sum + file.size, 0);
  $('#weight').textContent = `Вес медиа: ${(total / 1024).toLocaleString('ru', { maximumFractionDigits: 1 })} КБ`;
}

let draftRevision = 0;
let savedRevision = 0;
let pendingDraft;
let replaceDraftKey;
const autosaveStatus = $('#autosave-status');

function saveDraft() {
  draftRevision++;
  pendingDraft ??= (async () => {
    autosaveStatus.textContent = 'Сохраняем черновик…';
    autosaveStatus.removeAttribute('data-error');
    try {
      while (savedRevision < draftRevision) {
        const revision = draftRevision;
        await saveProject(projectKey, { ...project, modified: Date.now() }, { replaceKey: replaceDraftKey });
        replaceDraftKey = undefined;
        savedRevision = revision;
      }
      autosaveStatus.textContent = 'Черновик сохранён';
      return true;
    } catch {
      autosaveStatus.textContent = 'Не удалось сохранить черновик. Проверьте свободное место в браузере.';
      autosaveStatus.setAttribute('data-error', '');
      return false;
    } finally {
      pendingDraft = undefined;
    }
  })();
  return pendingDraft;
}

window.addEventListener('beforeunload', event => {
  if (savedRevision === draftRevision) return;
  event.preventDefault();
  event.returnValue = '';
});

function changed(persist = true) {
  ensureRoundPlan(project);
  project.media = compactProject(project).media;
  mediaUrls.prune(activeFileIds(project));
  refreshInfo();
  refreshVisibility();
  updatePreview();
  if (persist) saveDraft();
}

async function addFile(file, limit) {
  const optimized = limit ? await optimizeImage(file, limit) : file;
  const digest = await crypto.subtle.digest('SHA-256', await optimized.arrayBuffer());
  const id = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  project.media[id] ??= optimized;
  return id;
}

function filePicker(label, accept, action, multiple = false, compact = false) {
  const area = element('label', { className: compact ? 'drop-zone compact-drop' : 'drop-zone' });
  const input = element('input', { type: 'file', accept, multiple });
  input.setAttribute('aria-label', label);
  const description = element('span', { className: 'drop-copy' });
  description.append(element('strong', { textContent: label }));
  if (!compact) description.append(element('small', { textContent: multiple ? 'Перетащите файлы или выберите их' : 'Перетащите файл или выберите его' }));
  area.append(icon('upload'), description, input);

  async function upload(files) {
    if (!files.length || input.disabled) return;
    const valid = files.filter(file => acceptsFile(file, accept));
    if (!valid.length) { report('Этот формат файла не поддерживается.', true); return; }
    input.disabled = true;
    area.setAttribute('aria-busy', 'true');
    try {
      await action(multiple ? valid : valid.slice(0, 1));
      if (valid.length !== files.length) report('Файлы неподдерживаемых форматов пропущены.', true);
    } catch (error) { report(error.message || 'Не удалось открыть файл.', true); }
    finally { input.disabled = false; area.removeAttribute('aria-busy'); }
  }
  input.addEventListener('change', () => {
    const files = [...input.files];
    input.value = '';
    upload(files);
  });
  area.addEventListener('dragover', event => {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    area.classList.toggle('is-dragging', !input.disabled);
    event.dataTransfer.dropEffect = input.disabled ? 'none' : 'copy';
  });
  area.addEventListener('dragleave', () => area.classList.remove('is-dragging'));
  area.addEventListener('drop', event => {
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault();
    area.classList.remove('is-dragging');
    upload([...event.dataTransfer.files]);
  });
  return area;
}

function refreshVisibility() {
  const values = project.settings;
  const conditions = {
    opponents: values.mode === 'all',
    first: values.mode === 'competition', second: values.mode === 'competition', hidePass: values.mode === 'competition',
    delay: values.transition === 'auto', angle: values.rotate,
    gameColor: values.backgroundMode !== 'transparent', gameBackground: values.backgroundMode === 'image',
    bgSize: values.backgroundMode === 'image', bgX: values.backgroundMode === 'image', bgY: values.backgroundMode === 'image',
    radius: ['rounded', 'rectangle'].includes(values.shape),
    noCardFill: values.shape !== 'image', cardColor: values.shape !== 'image', cardOpacity: values.shape !== 'image',
    noCardBorder: values.shape !== 'image', cardBorder: values.shape !== 'image',
    borderWidth: values.shape !== 'image', shadow: values.shape !== 'image',
    symbolFontFile: values.symbolFont === 'custom', uiFontFile: values.uiFont === 'custom',
    hideScore: values.mode === 'competition',
    muteSize: !values.hideSound, muteColor: !values.hideSound, muteX: !values.hideSound, muteY: !values.hideSound,
    matchGlowEnabled: values.matchEffect === 'glow', matchZoomEnabled: ['glow', 'grow'].includes(values.matchEffect),
    matchGlow: values.matchEffect === 'glow' && values.matchGlowEnabled,
    matchZoom: ['glow', 'grow'].includes(values.matchEffect) && values.matchZoomEnabled,
    matchDuration: values.matchEffect !== 'none',
  };
  for (const number of [1, 2]) for (const suffix of ['Size', 'X', 'Y']) {
    conditions[`hero${number}${suffix}`] = Boolean(project.files['hero' + number]);
  }
  const finishImage = Boolean(project.files.finishArtwork);
  for (const key of ['finishArtworkSize', 'finishArtworkX', 'finishArtworkY', 'finishArtworkTiming']) conditions[key] = finishImage;
  conditions.finishArtworkSeconds = finishImage && values.finishArtworkTiming === 'timed';
  conditions.finishDuration = conditions.finishIntensity = values.finishEffect !== 'none';
  for (const key of ['finishMessage', 'finishX', 'finishY', 'finishTextEnabled']) conditions[key] = values.finishMessageVisible;
  conditions.finishSoundFile = values.finishSound === 'custom';
  conditions.finishVolume = values.finishSound !== 'none';
  $('#listen-finish').hidden = values.finishSound === 'none';
  const time = values.timerMode !== 'off';
  for (const key of ['hideTimer', 'timerMinutes', 'timerSecondPart', 'timerScope', 'timerAction', 'timerSize',
    'timerX', 'timerY', 'timerFill', 'timerOpacity', 'timerBackdrop', 'timerBar', 'timerWarning']) conditions[key] = time;
  conditions.timerWarningColor = time && values.timerWarning;
  conditions.timerBarColor = conditions.timerBarTrack = time && values.timerBar;
  conditions.timerPauseVisible = conditions.timerTextEnabled = time;
  const pause = time && values.timerPauseVisible;
  conditions.timerButtonFill = conditions.timerButtonTextEnabled = pause;
  for (const key of ['timer', 'timerPause', 'timerResume', 'timerExpired']) {
    conditions['copy:' + key] = key === 'timerPause' || key === 'timerResume' ? pause : time;
  }
  controls.get('timerAction').input.querySelector('[value="skip"]').disabled = values.timerScope !== 'round';
  const artwork = ['images', 'both'].includes(values.progressMode);
  $('#preview-awards').hidden = !artwork;
  conditions.achievementSource = artwork;
  conditions.achievement = artwork && values.achievementSource === 'shared';
  for (const key of ['Size', 'Gap', 'X', 'Y', 'Direction', 'Animation', 'Empty']) conditions['achievement' + key] = artwork;
  for (const key of Object.keys(textStyleGroups)) {
    const enabled = values[key + 'Enabled'] && conditions[key + 'Enabled'] !== false;
    for (const suffix of ['Font', 'Size', 'Color', 'Weight', 'Spacing']) conditions[key + suffix] = enabled;
    conditions[key + 'FontFile'] = enabled && values[key + 'Font'] === 'custom';
  }
  renderAchievementPicker(artwork && values.achievementSource === 'individual');
  for (const [key, shown] of Object.entries(conditions)) controls.get(key).row.hidden = !shown;
}

function field(container, [key, label, type, spec]) {
  const row = element('div', { className: type === 'checkbox' ? 'field check' : 'field' });
  const caption = element('label');
  const name = element('span', { textContent: label, className: 'field-label' });
  if (['image', 'font', 'audio'].includes(type)) {
    const info = element('div', { className: 'file-info' });
    const refresh = () => {
      info.replaceChildren();
      const id = project.files[key];
      if (!id) return;
      if (type === 'image') info.append(element('img', { src: mediaUrls.get(id, project.media), alt: label }));
      else info.append(type === 'font' ? 'Шрифт загружен' : 'Аудиофайл загружен');
      info.append(button('Удалить', () => { delete project.files[key]; refresh(); changed(); }, 'Удалить ' + label));
    };
    const picker = filePicker(label, type === 'image' ? 'image/*' : type === 'audio' ? 'audio/*,.mp3,.ogg,.wav' : '.woff,.woff2,.ttf,.otf', async ([file]) => {
      if (type === 'font') {
        const font = new FontFace('DobbleValidation', await file.arrayBuffer());
        await font.load();
      }
      project.files[key] = await addFile(file, type === 'image' ? (key === 'gameBackground' ? 1920 : 1024) : 0);
      refresh();
      changed();
    });
    row.classList.add('file-field');
    row.append(picker, info);
    controls.set(key, { row, refresh });
  } else if (key === 'shape') {
    const group = element('fieldset', { className: 'shape-field' });
    group.append(element('legend', { textContent: label }));
    const choices = element('div', { className: 'shape-choices' });
    const radios = Object.entries(spec).map(([value, title]) => {
      const option = element('label', { className: 'shape-choice' });
      const radio = element('input', { type: 'radio', name: 'card-shape', value });
      const sample = element('span', { className: 'shape-sample' });
      sample.dataset.shape = value;
      sample.setAttribute('aria-hidden', 'true');
      radio.addEventListener('change', () => {
        project.settings.shape = radio.value;
        changed();
      });
      option.append(radio, sample, element('span', { textContent: title }));
      choices.append(option);
      return radio;
    });
    group.append(choices);
    const refresh = () => { for (const radio of radios) radio.checked = radio.value === project.settings.shape; };
    row.classList.add('shape-row');
    row.append(group, button('Сбросить', () => {
      project.settings.shape = defaults.shape;
      refresh();
      changed();
    }, 'Сбросить: ' + label));
    controls.set(key, { row, refresh });
  } else {
    const input = type === 'select' ? options(spec) : type === 'textarea' ? element('textarea', { rows: 2 }) : element('input', { type });
    if (spec && (type === 'range' || type === 'number')) Object.assign(input, { min: spec.min, max: spec.max, step: spec.step ?? 1 });
    const readout = element('output');
    const refresh = () => {
      const value = project.settings[key];
      if (type === 'checkbox') input.checked = value;
      else input.value = value;
      readout.value = value + (spec?.unit ?? '');
    };
    const syncTimer = () => {
      if (key === 'timerMinutes' || key === 'timerSecondPart') {
        project.settings.seconds = Math.min(3600, Math.max(1, project.settings.timerMinutes * 60 + project.settings.timerSecondPart));
      }
      if (key === 'timerScope' && project.settings.timerScope === 'game' && project.settings.timerAction === 'skip') {
        project.settings.timerAction = 'finish';
        controls.get('timerAction').refresh();
      }
    };
    input.addEventListener('input', () => {
      if ((type === 'range' || type === 'number') && (!input.validity.valid || input.value === '')) return;
      if (key === 'achievementSize') project.achievementSizeUpdated = true;
      project.settings[key] = type === 'checkbox' ? input.checked : ['range', 'number'].includes(type) ? input.valueAsNumber : input.value;
      syncTimer();
      if (key === 'progressMode') project.settings.hideRounds = false;
      readout.value = project.settings[key] + (spec?.unit ?? '');
      changed();
    });
    input.setAttribute('aria-label', label);
    caption.append(name, input);
    if (type === 'range') caption.append(readout);
    const reset = button('Сбросить', () => {
      project.settings[key] = defaults[key];
      syncTimer();
      refresh();
      changed();
    }, 'Сбросить: ' + label);
    row.append(caption, reset);
    controls.set(key, { row, refresh, input });
  }
  container.append(row);
}

const list = element('ul', { className: 'symbol-list' });
function symbolRow(symbol) {
  const row = element('li');
  const rebuild = () => row.replaceWith(symbolRow(symbol));
  row.className = symbol.file ? 'material-card has-picture' : 'material-card';
  const kind = options(Object.fromEntries(symbolKinds.filter(type => symbol.file ? ['image', 'mixed'].includes(type) : !['image', 'mixed'].includes(type))
    .map(type => [type, kindLabels[type]])));
  kind.value = symbol.kind;
  kind.addEventListener('change', () => {
    symbol.kind = kind.value;
    if (kind.value === 'mixed' && !symbol.text) symbol.text = symbol.label;
    rebuild();
    changed();
  });
  const typeLabel = element('label', { textContent: 'Тип символа' });
  typeLabel.append(kind);
  row.append(typeLabel);
  if (symbol.file) row.append(element('img', { className: 'symbol-thumb', alt: '', src: mediaUrls.get(symbol.file, project.media) }));
  const nameField = symbol.kind === 'image' ? 'label' : 'text';
  const caption = element('label', { textContent: symbol.file ? 'Название изображения' : 'Текст символа' });
  const input = element('input', { type: 'text', value: symbol[nameField] });
  input.addEventListener('input', () => {
    symbol[nameField] = input.value;
    if (symbol.file) symbol.label = input.value;
    changed();
  });
  caption.append(input);
  row.append(caption);
  if (symbol.file) row.append(filePicker('Заменить изображение', 'image/*', async ([file]) => {
    symbol.file = await addFile(file, 1024);
    rebuild();
    changed();
  }, false, true));
  row.append(button('Удалить', () => {
    project.symbols = project.symbols.filter(item => item !== symbol);
    row.remove();
    taskEditor?.render();
    changed();
  }, 'Удалить символ'));
  return row;
}

function renderSymbols() {
  list.replaceChildren(...project.symbols.map(symbolRow));
  taskEditor?.render();
}

const material = panel('Игровой материал', true);
const upload = filePicker('Добавить изображения', 'image/*', async files => {
  let failures = 0;
  for (const file of files) try {
    const id = await addFile(file, 1024);
    if (project.symbols.some(symbol => symbol.file === id)) continue;
    const label = file.name.replace(/\.[^.]+$/, '').trim() || 'Изображение';
    project.symbols.push({ id: crypto.randomUUID(), kind: 'image', label, text: '', file: id });
    changed();
  } catch { failures++; }
  renderSymbols();
  if (failures) report(`Не удалось открыть изображений: ${failures}.`, true);
}, true);
const type = options({ letter: 'Буквы', syllable: 'Слоги', word: 'Слова', digit: 'Числа' });
const textInput = element('textarea', { placeholder: 'По одному символу на строку', rows: 3 });
const textLabel = element('label', { textContent: 'Текстовые символы' });
textLabel.append(textInput);
const typeLabel = element('label', { textContent: 'Тип текста' });
typeLabel.append(type);
material.append(upload, typeLabel, textLabel, button('Добавить текст', () => {
  const known = new Set(project.symbols.filter(symbol => !symbol.file).map(symbol => symbol.text));
  for (const text of new Set(textInput.value.normalize().split(/\r?\n/).map(line => line.trim()).filter(Boolean))) {
    if (!known.has(text)) project.symbols.push({ id: crypto.randomUUID(), kind: type.value, text, label: '' });
  }
  textInput.value = '';
  renderSymbols();
  changed();
}), list);

let achievementPosition = 1;
const achievementPicker = element('fieldset');
const achievementNumber = element('input', { type: 'number', min: 1, value: '1' });
const achievementLabel = element('label', { textContent: 'Раунд для загрузки' });
achievementLabel.append(achievementNumber);
const achievementInfo = element('div', { className: 'file-info' });
achievementNumber.addEventListener('change', () => {
  achievementPosition = Math.min(project.settings.rounds, Math.max(1, Math.trunc(achievementNumber.valueAsNumber) || 1));
  renderAchievementPicker(true);
});
function renderAchievementPicker(shown) {
  achievementPicker.hidden = !shown;
  if (!shown) return;
  achievementNumber.max = project.settings.rounds;
  achievementPosition = Math.min(project.settings.rounds, achievementPosition);
  achievementNumber.value = achievementPosition;
  const index = achievementPosition - 1;
  const id = project.achievements[index];
  achievementInfo.replaceChildren();
  if (!id) return;
  achievementInfo.append(element('img', { src: mediaUrls.get(id, project.media), alt: 'Достижение раунда ' + achievementPosition }));
  for (const [title, direction] of [['На раунд раньше', -1], ['На раунд позже', 1]]) {
    const move = button(title, () => {
      const target = index + direction;
      [project.achievements[index], project.achievements[target]] = [project.achievements[target], id];
      achievementPosition = target + 1;
      changed();
    });
    move.disabled = index + direction < 0 || index + direction >= project.settings.rounds;
    achievementInfo.append(move);
  }
  achievementInfo.append(button('Удалить картинку', () => { project.achievements[index] = null; changed(); }));
}
achievementPicker.append(element('legend', { textContent: 'Картинки отдельных раундов' }), achievementLabel,
  filePicker('Загрузить картинки начиная с выбранного раунда', 'image/*', async files => {
    const start = achievementPosition - 1;
    for (const [offset, file] of files.slice(0, project.settings.rounds - start).entries()) {
      project.achievements[start + offset] = await addFile(file, 256);
      changed();
    }
  }, true), achievementInfo);

const copyGroups = {};
function timerFieldset(group, title) {
  const block = element('fieldset');
  block.className = 'timer-settings-group';
  block.append(element('legend', { textContent: title }));
  group.append(block);
  return block;
}

for (const [title, fields] of sections) {
  const group = panel(title, title === 'Правила игры');
  if (title === 'Таймер') {
    const gameplay = timerFieldset(group, 'Отсчёт');
    const digits = timerFieldset(group, 'Цифры');
    const pause = timerFieldset(group, 'Кнопка паузы');
    const backdrop = timerFieldset(group, 'Подложка и положение');
    const progress = timerFieldset(group, 'Полоска времени');
    Object.assign(copyGroups, { timer: digits, timerPause: pause, timerResume: pause, timerExpired: gameplay });
    for (const descriptor of fields) {
      const [key] = descriptor;
      const target = key.startsWith('timerText') ? digits
        : /^timer(Pause|Button)/.test(key) ? pause
        : /^timer(Bar|Warning)/.test(key) ? progress
        : /^(hideTimer|timer(Size|X|Y|Fill|Opacity|Backdrop))$/.test(key) ? backdrop : gameplay;
      field(target, descriptor);
    }
  } else for (const descriptor of fields) field(group, descriptor);
  if (title === 'Завершение игры') {
    finalePanel = group.closest('details');
    finalePanel.addEventListener('toggle', updatePreview);
    group.addEventListener('focusin', () => {
      activeSection = title;
      updatePreview();
    });
    group.prepend(button('Показать завершение в предпросмотре', () =>
      frame.contentWindow.postMessage({ type: 'dobble:preview-finish' }, location.origin)));
    const listen = button('Прослушать звук завершения', () => {
      const choice = project.settings.finishSound;
      const event = project.sounds.win;
      const url = choice === 'game' ? mediaUrls.get(event.file, project.media)
        : choice === 'custom' ? mediaUrls.get(project.files.finishSoundFile, project.media) : finishSoundAssets[choice];
      const volume = project.settings.finishVolume * project.settings.volume / 10000;
      sounds.play(choice === 'game' ? event.choice : 'custom', url, choice === 'game' ? volume * event.volume / 100 : volume)
        .catch(() => report('Не удалось воспроизвести звук завершения.', true));
    });
    listen.id = 'listen-finish';
    group.append(listen);
  }
  if (title === 'Подсветка ответов') {
    group.prepend(button('Показать правильный ответ', () =>
      frame.contentWindow.postMessage({ type: 'dobble:preview-match' }, location.origin)));
    group.append(button('Показать неправильный ответ', () =>
      frame.contentWindow.postMessage({ type: 'dobble:preview-wrong' }, location.origin)));
  }
  if (title === 'Нижние кнопки игры') {
    buttonExample = options(Object.fromEntries(gameButtonKeys.map(key => [key, labels[key]])));
    const label = element('label', { textContent: 'Кнопка в предпросмотре' });
    buttonExample.setAttribute('aria-label', 'Кнопка в предпросмотре');
    label.append(buttonExample);
    group.prepend(label);
    buttonExample.addEventListener('change', updatePreview);
    group.closest('details').addEventListener('toggle', updatePreview);
    group.addEventListener('focusin', () => {
      activeSection = title;
      updatePreview();
    });
    for (const key of gameButtonKeys) copyGroups[key] = group;
  }
  if (title === 'Прогресс раундов') group.append(achievementPicker);
  if (title === 'Дизайн карточек (символов)') group.append($('#layout-template').content.cloneNode(true));
}

const copies = panel('Игровые надписи');
for (const [key, fallback] of Object.entries(defaultCopy)) {
  const label = element('label', { textContent: labels[key] });
  const input = element('input', { type: 'text', placeholder: fallback });
  const visible = element('input', { type: 'checkbox' });
  const visibility = element('label', { className: 'check', textContent: 'Показывать надпись' });
  visibility.prepend(visible);
  const refresh = () => {
    input.value = project.text[key] ?? fallback;
    visible.checked = !project.hiddenText[key];
  };
  visible.addEventListener('change', () => {
    project.hiddenText[key] = !visible.checked;
    changed();
  });
  if (gameButtonKeys.includes(key)) input.addEventListener('focus', () => {
    buttonExample.value = key;
    updatePreview();
  });
  label.append(input);
  if (fallback.includes('{')) label.append(element('small', { textContent: fallback.match(/\{\w+\}/g).join(' ') }));
  const row = element('div', { className: 'field' });
  row.append(label, button('Сбросить: ' + labels[key], () => { project.text[key] = fallback; refresh(); changed(); }));
  if (key !== 'timerPause' && key !== 'timerResume') row.append(visibility);
  (copyGroups[key] ?? copies).append(row);
  input.addEventListener('input', () => { project.text[key] = input.value; changed(); });
  controls.set('copy:' + key, { row, refresh });
}

const audio = panel('Звук');
field(audio, ['muted', 'Отключить звуки игры', 'checkbox']);
field(audio, ['volume', 'Общая громкость', 'range', { min: 0, max: 100, unit: '%' }]);
for (const [event, labelText] of Object.entries(soundEvents)) {
  const group = element('fieldset');
  const label = element('label', { textContent: 'Звук' });
  const select = options(soundChoices);
  const gain = element('input', { type: 'range', min: 0, max: 100 });
  const readout = element('output');
  const volume = element('label', { textContent: 'Громкость события' });
  volume.append(gain, readout);
  const file = filePicker('Загрузить или заменить аудио', 'audio/*,.mp3,.ogg,.wav', async ([uploaded]) => {
    project.sounds[event].file = await addFile(uploaded);
    refresh();
    changed();
  });
  const refresh = () => {
    const entry = project.sounds[event];
    select.value = entry.choice;
    gain.value = entry.volume;
    readout.value = entry.volume + '%';
    file.hidden = entry.choice !== 'custom';
    remove.hidden = !entry.file;
  };
  const remove = button('Удалить файл', () => {
    delete project.sounds[event].file;
    refresh();
    changed();
  });
  select.addEventListener('input', () => { project.sounds[event].choice = select.value; refresh(); changed(); });
  gain.addEventListener('input', () => { project.sounds[event].volume = gain.valueAsNumber; refresh(); changed(); });
  label.append(select);
  group.append(element('legend', { textContent: labelText }), label, volume, file, remove,
    button('Прослушать', () => {
      const entry = project.sounds[event];
      sounds.play(entry.choice, mediaUrls.get(entry.file, project.media), entry.volume * project.settings.volume / 10000)
        .catch(() => report('Не удалось воспроизвести звук.', true));
    }), button('Сбросить звук', () => {
      project.sounds[event] = { choice: initialSounds[event], volume: 100 };
      refresh();
      changed();
    }));
  audio.append(group);
  controls.set('sound:' + event, { refresh });
}

taskEditor = initTasksEditor({
  project, panel, make: element, button, options, filePicker, addFile, changed, report,
  preview(task) {
    if (!previewReady) return;
    updatePreview();
    requestAnimationFrame(() => frame.contentWindow.postMessage({ type: 'dobble:preview-task', task }, location.origin));
  },
});

$('#save').addEventListener('click', async () => {
  await pendingDraft;
  if (projectKey === 'draft') {
    replaceDraftKey = projectKey;
    projectKey = newDobbleId();
    history.replaceState(null, '', '?project=' + projectKey);
  }
  ensureRoundPlan(project, true);
  if (await saveDraft()) report('Игра сохранена в «Моих играх».');
});
$('#test').addEventListener('click', () => {
  const url = new URL('./', location.href);
  url.searchParams.set('test', '1');
  const version = new URL(import.meta.url).searchParams.get('v');
  if (version) url.searchParams.set('v', version);
  const tab = window.open('about:blank', '_blank');
  if (!tab) { report('Браузер заблокировал новую вкладку.', true); return; }
  tab.opener = null;
  saveProject('test', project).then(() => tab.location.replace(url)).catch(() => {
    tab.close();
    report('Не удалось подготовить тестовую игру.', true);
  });
});
$('#shuffle').addEventListener('click', () => {
  const hasEdits = Object.keys(project.layoutTemplate).length || Object.keys(project.manualLayout).length ||
    Object.values(project.roundLayouts).some(layout => Object.keys(layout).length);
  if (hasEdits && !confirm('Сгенерировать новые комбинации? Ручные раскладки текущих раундов будут сброшены.')) return;
  project.shuffle++;
  project.roundRevision++;
  project.roundPlan = null;
  project.manualLayout = {};
  project.roundLayouts = {};
  project.layoutTemplate = {};
  changed();
});
for (const [button, step] of [['#previous-round', -1], ['#next-round', 1]]) {
  $(button).addEventListener('click', () => {
    frame.contentWindow.postMessage({ type: 'dobble:preview-step', step }, location.origin);
  });
}
$('#preview-jump').addEventListener('submit', event => {
  event.preventDefault();
  frame.contentWindow.postMessage({ type: 'dobble:preview-step', number: event.currentTarget.querySelector('input').valueAsNumber }, location.origin);
});
$('#preview-awards').addEventListener('click', event => {
  const button = event.currentTarget;
  const shown = button.getAttribute('aria-pressed') !== 'true';
  button.setAttribute('aria-pressed', String(shown));
  frame.contentWindow.postMessage({ type: 'dobble:preview-awards', shown }, location.origin);
});
let currentRoundKey;
let layoutSlots = {};

let currentRound = 1;
const roundLayout = () => project.roundLayouts[currentRoundKey] ??
  (currentRound === 1 ? project.manualLayout : {});
function storeRoundLayout(layout) {
  if (!currentRoundKey) return;
  project.roundLayouts[currentRoundKey] = layout;
  changed();
}
let selectedLayout;
const placement = $('#placement');
const layoutField = $('#layout-field');
const layoutScale = $('#layout-scale');
const manualOverlap = $('#manual-overlap');
manualOverlap.addEventListener('change', () => {
  project.settings.manualOverlap = manualOverlap.checked;
  changed();
});
const layoutAngle = $('#layout-angle');

function syncPlacement() {
  placement.value = project.placement;
  manualOverlap.checked = project.settings.manualOverlap;
  $('#layout-actual').hidden = true;
  $('#manual-layout-controls').hidden = project.placement !== 'manual';
  $('#layout-values').hidden = true;
  $('#layout-selection').textContent = 'Выберите символ в предпросмотре.';
  $('#layout-warning').textContent = '';
  selectedLayout = undefined;
}

function setPlacement(value) {
  project.placement = value;
  syncPlacement();
  changed();
}
placement.addEventListener('change', () => setPlacement(placement.value));
$('#auto-layout').addEventListener('click', () => setPlacement('auto'));
layoutField.addEventListener('change', () => {
  frame.contentWindow.postMessage({ type: 'dobble:layout-field', field: Number(layoutField.value) }, location.origin);
});
function saveAdjustment(field, id, value) {
  const layout = roundLayout();
  const before = layout[field]?.find(entry => entry.id === id);
  const template = project.layoutTemplate[field]?.[layoutSlots[field]?.indexOf(id)];
  const next = value ? { ...(before?.reset ? {} : { ...template, ...before }), ...value } : template ? { reset: true } : null;
  storeRoundLayout(updateFieldAdjustment(layout, field, id, next));
}
for (const [input, key, output, unit] of [
  [layoutScale, 'scale', $('#layout-scale-value'), '%'], [layoutAngle, 'angle', $('#layout-angle-value'), '°'],
]) input.addEventListener('input', () => {
  if (!selectedLayout) return;
  output.value = input.value + unit;
  saveAdjustment(selectedLayout.field, selectedLayout.id, { [key]: input.valueAsNumber });
});
$('#reset-symbol-layout').addEventListener('click', () => {
  if (selectedLayout) saveAdjustment(selectedLayout.field, selectedLayout.id, null);
});
$('#apply-layout-all').addEventListener('click', () => {
  const layout = roundLayout();
  const template = Object.fromEntries(Object.entries(layoutSlots).map(([field, ids]) => [field, ids.map((id, index) => {
    const adjustment = layout[field]?.find(item => item.id === id);
    if (adjustment?.reset) return null;
    if (!adjustment) return project.layoutTemplate[field]?.[index] ?? null;
    const { id: symbolId, ...value } = adjustment;
    return value;
  })]).filter(([, entries]) => entries.some(Boolean)));
  const affected = Object.entries(project.roundLayouts).some(([key, entries]) =>
    key !== currentRoundKey && Object.keys(entries).length);
  if (affected && !confirm('Заменить индивидуальные раскладки остальных раундов схемой текущего?')) return;
  project.layoutTemplate = template;
  project.roundLayouts = {};
  changed();
});
$('#reset-field-layout').addEventListener('click', () => {
  const { [layoutField.value]: removed, ...others } = roundLayout();
  const field = layoutField.value;
  if (project.layoutTemplate[field]?.some(Boolean)) {
    others[field] = layoutSlots[field].map(id => ({ id, reset: true }));
  }
  storeRoundLayout(others);
});

function receiveLayout(event) {
  const { type, field, id } = event;
  if (type === 'dobble:preview-round') {
    currentRound = event.number;
    currentRoundKey = event.roundKey;
    if (currentRound === 1 && event.hasMaterial && Object.keys(project.manualLayout).length) {
      project.roundLayouts[currentRoundKey] ??= project.manualLayout;
      project.manualLayout = {};
      changed();
    }
    selectedLayout = undefined;
    const jump = $('#preview-jump input');
    jump.max = event.total;
    jump.value = event.number;
    $('#preview-round').value = `${event.number} / ${event.total}`;
    $('#previous-round').disabled = event.number <= 1;
    $('#next-round').disabled = event.number >= event.total;
    return;
  }
  if (project.placement !== 'manual' || event.roundKey !== currentRoundKey) return;
  if (type === 'dobble:layout-fields') {
    layoutSlots = event.slots;
    layoutField.replaceChildren(...event.fields.map((_, index) => new Option(
      index === 0 ? 'Основное поле' : 'Дополнительное поле ' + index, index
    )));
    return;
  }
  if (type === 'dobble:layout-blocked') {
    $('#layout-warning').textContent = 'Здесь символы слишком сильно накладываются.';
    return;
  }
  if (type === 'dobble:layout-reset') {
    saveAdjustment(field, id, null);
    return;
  }
  if (type === 'dobble:layout-move' && Number.isInteger(field) && field >= 0 && field <= 12 && typeof id === 'string' &&
      [event.value?.x, event.value?.scale, event.value?.angle].some(Number.isFinite)) {
    const clamp = value => Math.min(1, Math.max(0, value));
    const value = { ...event.value };
    if (Number.isFinite(value.x) && Number.isFinite(value.y)) {
      Object.assign(value, { x: clamp(value.x), y: clamp(value.y), space: value.space === 'circle' ? 'circle' : undefined });
    }
    saveAdjustment(field, id, value);
    return;
  }
  if (type !== 'dobble:layout-selection') return;
  layoutField.value = field;
  selectedLayout = id ? { field, id } : undefined;
  $('#layout-values').hidden = !selectedLayout;
  const position = Number.isFinite(event.x) && Number.isFinite(event.y)
    ? `  ·  X ${Math.round(event.x * 100)}%  ·  Y ${Math.round(event.y * 100)}%` : '';
  const angle = Number.isFinite(event.angle) ? `  ·  Поворот ${Math.round(event.angle)}°` : '';
  $('#layout-selection').textContent = id ? event.label + position + angle : 'Выберите символ в предпросмотре.';
  const actual = $('#layout-actual');
  actual.hidden = !id || !Number.isFinite(event.actualScale) || Math.abs(event.actualScale - event.requestedScale) < 1;
  actual.textContent = actual.hidden ? '' : `На поле: ${event.actualScale}% от автоматического размера`;
  $('#layout-warning').textContent = event.warning
    ? 'Соседние символы ограничивают размер. Освободите место или разрешите перекрытие.'
    : '';
  if (!id) return;
  const saved = roundLayout()[field]?.find(entry => entry.id === id) ?? project.layoutTemplate[field]?.[layoutSlots[field]?.indexOf(id)];
  layoutScale.value = saved?.scale ?? 100;
  layoutAngle.value = saved?.angle ?? 0;
  $('#layout-scale-value').value = layoutScale.value + '%';
  $('#layout-angle-value').value = layoutAngle.value + '°';
}

const ping = () => frame.contentWindow.postMessage({ type: 'dobble:ping' }, location.origin);
frame.addEventListener('load', ping);
window.addEventListener('message', event => {
  if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
  if (event.data?.type !== 'dobble:ready') {
    receiveLayout(event.data ?? {});
    return;
  }
  previewReady = true;
  sentFiles.clear();
  sentRoundPlan = undefined;
  $('#preview-awards').setAttribute('aria-pressed', 'false');
  updatePreview();
});

ping();
try {
  const saved = await readProject(projectKey);
  if (saved?.version === 1) {
    Object.assign(project, saved, {
      settings: { ...defaults, ...saved.settings }, text: { ...defaultCopy, ...saved.text },
    });
    if (!Object.hasOwn(saved.settings, 'timerMinutes')) {
      project.settings.timerMinutes = Math.floor(project.settings.seconds / 60);
      project.settings.timerSecondPart = project.settings.seconds % 60;
    }
    if (saved.settings.achievementSize === 26 && !saved.achievementSizeUpdated) project.settings.achievementSize = defaults.achievementSize;
    if (!Object.hasOwn(saved.settings, 'timerPauseVisible') && project.hiddenText.timerPause) project.settings.timerPauseVisible = false;
    delete project.hiddenText.timerPause;
    delete project.hiddenText.timerResume;
    if (project.text.timer === 'Время: {seconds} с') project.text.timer = defaultCopy.timer;
    if (project.text.complete === 'Игра завершена. Совпадений: {score}') project.text.complete = defaultCopy.complete;
  }
} catch { report('Не удалось восстановить сохранённые настройки.', true); }
if (ensureRoundPlan(project)) saveDraft();
for (const { refresh } of controls.values()) refresh();
renderSymbols();
taskEditor.restore();
if (project.placement === 'manual') {
  const inspector = $('#symbol-layout');
  inspector.open = true;
  inspector.parentElement.closest('details').open = true;
}
syncPlacement();
changed(false);
