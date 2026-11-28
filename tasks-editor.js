'use strict';

const taskItems = document.querySelector('#task-items');
const taskListHeading = document.querySelector('#task-list-heading');
const taskLibraryStatus = document.querySelector('#task-library-status');
const taskEditor = document.querySelector('#task-editor');
const taskForm = document.querySelector('#edit-task');
const taskEditorStatus = document.querySelector('#task-editor-status');
const taskImagesInput = document.querySelector('#task-images-input');
const taskImagesBlock = document.querySelector('#task-question-illustrations');
const taskImagesHome = document.querySelector('#task-images-home');
const choiceRoundIllustrations = document.querySelector('#choice-round-illustrations');
const taskAudioInput = document.querySelector('#task-audio-input');
const taskDraftImages = document.querySelector('#task-draft-images');
const taskAudioName = document.querySelector('#task-audio-name');
const removeTaskAudio = document.querySelector('#remove-task-audio');
const individualTaskAppearance = document.querySelector('#individual-task-appearance');
const individualTypographyFields = individualTaskTypographyKeys.map(key => {
  const group = document.createElement('fieldset');
  group.className = 'appearance-fields';
  const legend = document.createElement('legend');
  legend.textContent = labelStyles[key].label;
  const inherit = document.createElement('label');
  inherit.className = 'choice-checkbox';
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  inherit.append(checkbox, 'Использовать общие настройки');
  const fields = document.createElement('div');
  fields.className = 'appearance-fields';
  fields.innerHTML = typographyFields(key, 'individual-');
  const controls = [...fields.querySelectorAll('input, select')];
  const output = fields.querySelector('output');
  const range = fields.querySelector('input[type="range"]');
  function update() {
    fields.hidden = checkbox.checked;
    output.value = range.value + range.dataset.unit;
    const typography = { ...taskDraft.typography };
    if (checkbox.checked) delete typography[key];
    else typography[key] = Object.fromEntries(controls.map(control =>
      [control.name.slice(key.length), control.value]));
    taskDraft.typography = Object.keys(typography).length ? typography : undefined;
    previewTaskTypography(taskDraft.id, taskDraft.typography);
  }
  group.append(legend, inherit, fields);
  group.addEventListener('input', update);
  individualTaskAppearance.append(group);
  return { key, checkbox, fields, controls, output, range };
});

function renderIndividualTaskAppearance() {
  individualTaskAppearance.open = false;
  for (const { key, checkbox, fields, controls, output, range } of individualTypographyFields) {
    const saved = taskDraft.typography?.[key];
    checkbox.checked = !saved;
    fields.hidden = checkbox.checked;
    for (const control of controls) {
      control.value = saved?.[control.name.slice(key.length)] ?? appearanceForm.elements[control.name].value;
    }
    output.value = range.value + range.dataset.unit;
  }
}

const interactiveTaskTitles = {
  choice: 'Выбери правильный ответ',
  odd: 'Найди лишнее',
  sorting: 'Рассортируй по группам',
  pairs: 'Соедини пары',
  sequence: 'Восстанови последовательность',
  memory: 'Запомни порядок',
  missing: 'Что исчезло?',
  double: 'Найди дубль',
  magic: 'Волшебное превращение',
  reveal: 'Открой картинку',
  count: 'Посчитай',
  compose: 'Собери слово или предложение',
};
let taskDraft;
let taskList = [];
let taskDraftBusy = false;
let taskThumbUrls = [];

let taskQueue = readTaskLibrary().then(tasks => {
  taskList = tasks;
  renderTasks();
}).catch(() => {
  taskLibraryStatus.textContent = 'Не удалось загрузить задания.';
});

function sendRoundTaskPreview(content, open = true) {
  frame.contentWindow.postMessage({ type: 'bingo:round-task-draft', task: content, open }, appearanceOrigin());
}

function previewTaskTypography(id, typography) {
  frame.contentWindow.postMessage({ type: 'bingo:preview-task-typography', id, typography }, appearanceOrigin());
}

function notifyTaskViews() {
  const message = { type: 'bingo:tasks', tasks: taskList };
  frame.contentWindow.postMessage(message, appearanceOrigin());
  for (const popup of appearancePopups) {
    if (popup.closed) appearancePopups.delete(popup);
    else popup.postMessage(message, appearanceOrigin());
  }
}

function saveTaskList(update) {
  const write = taskQueue.then(async () => {
    taskList = await updateTaskLibrary(update);
    renderTasks();
    notifyTaskViews();
    window.projectChanged?.();
  });
  taskQueue = write.catch(() => {});
  return write;
}

function updateTasks(update) {
  saveTaskList(update).catch(() => {
    taskLibraryStatus.textContent = 'Не удалось сохранить изменения.';
  });
}

function newTaskId() {
  return `task-${crypto.getRandomValues(new Uint32Array(4)).join('-')}`;
}

function moveTask(id, direction) {
  updateTasks(tasks => {
    const index = tasks.findIndex(task => task.id === id);
    const next = index + direction;
    if (index < 0 || !tasks[next]) return tasks;
    [tasks[index], tasks[next]] = [tasks[next], tasks[index]];
    return tasks;
  });
}

function duplicateTask(id) {
  updateTasks(tasks => {
    const index = tasks.findIndex(task => task.id === id);
    if (index >= 0) tasks.splice(index + 1, 0, { ...tasks[index], id: newTaskId() });
    return tasks;
  });
}

function renderTasks() {
  taskListHeading.textContent = `Созданные задания: ${taskList.length}`;
  taskLibraryStatus.textContent = taskList.length ? ''
    : 'Список пуст. В игре будет доступна кнопка подтверждения хода.';
  const fragment = document.createDocumentFragment();
  taskList.forEach((task, index) => {
    const row = document.createElement('li');
    const title = document.createElement('p');
    const summary = task.type === 'oral' ? oralTaskRounds(task)[0] : task;
    const text = summary.text.replace(/\s+/g, ' ').trim();
    title.textContent = text ? (text.length > 100 ? `${text.slice(0, 100)}…` : text)
      : [summary.images.length ? `Изображений: ${summary.images.length}` : '', summary.audio ? 'Аудио' : '']
        .filter(Boolean).join(' · ');
    const actions = document.createElement('div');
    actions.className = 'library-actions';
    const button = (label, action) => libraryButton(label, `${label} задание ${index + 1}`, action);
    const up = libraryButton('↑', `Поднять задание ${index + 1}`, () => moveTask(task.id, -1));
    const down = libraryButton('↓', `Опустить задание ${index + 1}`, () => moveTask(task.id, 1));
    up.disabled = index === 0;
    down.disabled = index === taskList.length - 1;
    actions.append(up, down,
      button('Просмотреть', () => {
        document.querySelector('.preview').scrollIntoView({ block: 'nearest' });
        frame.contentWindow.postMessage({ type: 'bingo:preview-task', task }, appearanceOrigin());
      }),
      button('Изменить', () => openTaskEditor(task)),
      button('Дублировать', () => duplicateTask(task.id)),
      button('Удалить', () => updateTasks(tasks => tasks.filter(saved => saved.id !== task.id))));
    const metadata = document.createElement('div');
    metadata.className = 'task-item-metadata';
    const number = document.createElement('span');
    number.className = 'task-item-number';
    number.textContent = `№ ${index + 1}`;
    const kind = document.createElement('small');
    kind.textContent = interactiveTaskTitles[task.type] ?? 'Устное задание';
    metadata.append(number, kind);
    row.append(metadata, title, actions);
    fragment.append(row);
  });
  taskItems.replaceChildren(fragment);
}

function clearTaskThumbs() {
  for (const url of taskThumbUrls) URL.revokeObjectURL(url);
  taskThumbUrls = [];
}

const oralRoundSettings = document.querySelector('#oral-round-settings');
const oralRoundOrder = document.querySelector('#oral-round-order');
const oralRoundSelect = document.querySelector('#oral-round-select');
const oralRoundActions = document.querySelector('#oral-round-actions');
let oralRoundIndex = 0;

const missingRoundSettings = document.querySelector('#missing-round-settings');
const missingRoundFields = Object.fromEntries(['selection', 'count', 'timing', 'seconds', 'holes', 'shuffle']
  .map(name => [name, document.querySelector(`#missing-${name}`)]));
const missingSecondsField = document.querySelector('#missing-seconds-field');

function renderMissingRoundFields(round) {
  for (const [name, field] of Object.entries(missingRoundFields)) {
    if (field.type === 'checkbox') field.checked = round[name];
    else field.value = round[name];
  }
  missingSecondsField.hidden = round.timing !== 'automatic';
  missingRoundFields.seconds.disabled = missingSecondsField.hidden;
}

for (const [name, field] of Object.entries(missingRoundFields)) {
  field.addEventListener('change', () => {
    const round = currentTaskDraftMedia();
    round[name] = field.type === 'checkbox' ? field.checked : field.type === 'number' ? Number(field.value) : field.value;
    if (name === 'timing') renderMissingRoundFields(round);
    if (name === 'selection') renderTaskDraftMedia();
  });
}

function renderOralRoundEditor() {
  const rounds = taskDraft.rounds;
  const round = rounds[oralRoundIndex];
  oralRoundOrder.value = taskDraft.roundOrder;
  oralRoundSelect.replaceChildren(...rounds.map((_, index) =>
    new Option(`Раунд ${index + 1} из ${rounds.length}`, index)));
  oralRoundSelect.value = oralRoundIndex;
  if (taskDraft.type === 'oral') taskForm.elements.text.value = round.text;
  else renderMissingRoundFields(round);
  const actions = [];
  function addAction(label, action, disabled = false) {
    const button = libraryButton(label, label, () => {
      action();
      renderOralRoundEditor();
    });
    button.disabled = disabled;
    actions.push(button);
  }
  addAction('Добавить раунд', () => {
    rounds.push(taskDraft.type === 'missing' ? newMissingRound() : { text: '', images: [], audio: null });
    oralRoundIndex = rounds.length - 1;
  });
  addAction('Дублировать раунд', () => {
    rounds.splice(oralRoundIndex + 1, 0, { ...round, images: [...round.images] });
    oralRoundIndex++;
  });
  addAction('Удалить раунд', () => {
    rounds.splice(oralRoundIndex, 1);
    oralRoundIndex = Math.min(oralRoundIndex, rounds.length - 1);
  }, rounds.length === 1);
  for (const [offset, label] of [[-1, 'Поднять раунд'], [1, 'Опустить раунд']]) {
    const destination = oralRoundIndex + offset;
    addAction(label, () => {
      [rounds[oralRoundIndex], rounds[destination]] = [rounds[destination], rounds[oralRoundIndex]];
      oralRoundIndex = destination;
    }, !rounds[destination]);
  }
  oralRoundActions.replaceChildren(...actions);
  renderTaskDraftMedia();
}

oralRoundOrder.addEventListener('change', () => { taskDraft.roundOrder = oralRoundOrder.value; });
oralRoundSelect.addEventListener('change', () => {
  oralRoundIndex = Number(oralRoundSelect.value);
  renderOralRoundEditor();
});
taskForm.elements.text.addEventListener('input', event => {
  if (taskDraft.type === 'oral') taskDraft.rounds[oralRoundIndex].text = event.target.value;
});

function currentTaskDraftMedia() {
  if (['oral', 'missing'].includes(taskDraft.type)) return taskDraft.rounds[oralRoundIndex];
  return taskDraft.type === 'choice' ? activeChoiceRound() : taskDraft;
}

function renderTaskDraftMedia() {
  const media = currentTaskDraftMedia();
  clearTaskThumbs();
  taskDraftImages.replaceChildren(...media.images.map((item, index) => {
    const row = document.createElement('li');
    const image = document.createElement('img');
    const url = URL.createObjectURL(item.image);
    taskThumbUrls.push(url);
    image.src = url;
    image.alt = item.name;
    const replace = document.createElement('input');
    replace.type = 'file';
    replace.accept = taskImagesInput.accept;
    replace.hidden = true;
    replace.addEventListener('change', () => {
      const file = replace.files[0];
      if (file) runTaskDraftAction(async () => {
        const { image } = await readCardImage(file);
        media.images[index] = { ...item, image, name: file.name };
        renderTaskDraftMedia();
      });
    });
    row.append(image, replace,
      libraryButton('Заменить', `Заменить картинку ${index + 1}`, () => replace.click()),
      libraryButton('Удалить', `Удалить картинку ${index + 1}`, () => {
        media.images.splice(index, 1);
        renderTaskDraftMedia();
      }));
    if (taskDraft.type === 'missing' && media.selection === 'fixed') {
      const label = document.createElement('label');
      label.className = 'choice-checkbox missing-image-mark';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = Boolean(item.disappear);
      checkbox.addEventListener('change', () => { media.images[index] = { ...item, disappear: checkbox.checked }; });
      label.append(checkbox, `Скрыть картинку ${index + 1}`);
      row.append(label);
    }
    return row;
  }));
  taskAudioName.textContent = media.audio?.name ?? '';
  removeTaskAudio.hidden = !media.audio;
}

function openTaskEditor(task, type = 'oral') {
  taskDraft = task ? { ...task, images: [...task.images] }
    : { id: newTaskId(), type, text: '', images: [], audio: null };
  if (taskDraft.type === 'oral') {
    taskDraft.rounds = oralTaskRounds(taskDraft).map(round => ({ ...round, images: [...round.images] }));
    taskDraft.roundOrder ??= 'sequential';
    oralRoundIndex = 0;
  }
  if (taskDraft.type === 'missing') {
    taskDraft.rounds = task ? task.rounds.map(round => ({ ...round, images: [...round.images] })) : [newMissingRound()];
    taskDraft.roundOrder ??= 'sequential';
    if (!task) taskDraft.text = 'Назови картинки и запомни их. Что исчезло?';
    oralRoundIndex = 0;
  }
  if (isChoiceDraft(taskDraft.type)) {
    initializeChoiceDraft(task);
    taskDraft.method ??= 'click';
    taskDraft.check ??= 'instant';
    taskDraft.shuffle ??= false;
  }
  if (taskDraft.type === 'sorting') initializeSortingDraft(task);
  if (taskDraft.type === 'pairs') initializePairsDraft(task);
  if (isSequenceDraft(taskDraft.type)) initializeSequenceDraft(task);
  if (taskDraft.type === 'memory') initializeMemoryDraft(task);
  if (taskDraft.type === 'magic') initializeMagicDraft(task);
  if (taskDraft.type === 'reveal') initializeRevealDraft(task);
  if (taskDraft.type === 'count') initializeCountDraft(task);
  if (taskDraft.type === 'double') initializeDoubleDraft(task);
  taskForm.reset();
  const choice = taskDraft.type === 'choice';
  taskForm.elements.text.value = choice ? taskDraft.instruction : taskDraft.text;
  const showInstruction = document.querySelector('#choice-show-instruction');
  showInstruction.checked = choice && taskDraft.showInstruction;
  showInstruction.closest('label').hidden = !choice;
  renderIndividualTaskAppearance();
  const isInteractive = Object.hasOwn(interactiveTaskTitles, taskDraft.type);
  document.querySelector('#task-editor-title').textContent = isInteractive
    ? interactiveTaskTitles[taskDraft.type] : 'Устное задание';
  const questionLabels = { memory: 'Инструкция для запоминания', magic: 'Инструкция до превращения', reveal: 'Общая инструкция для ребёнка', count: 'Общая инструкция для ребёнка', compose: 'Общая инструкция для ребёнка', choice: 'Общая инструкция для ребёнка', missing: 'Общая инструкция для ребёнка', double: 'Общая инструкция для ребёнка' };
  document.querySelector('#task-question-label').textContent = questionLabels[taskDraft.type] ??
    (isInteractive ? 'Текст вопроса или инструкция' : 'Текст задания');
  const roundIllustrations = taskDraft.type === 'choice';
  taskImagesHome.hidden = roundIllustrations || ['magic', 'reveal', 'count', 'double'].includes(taskDraft.type);
  choiceRoundIllustrations.hidden = !roundIllustrations;
  (roundIllustrations ? choiceRoundIllustrations : taskImagesHome).append(taskImagesBlock);
  const audioControls = taskAudioInput.closest('.task-audio-controls');
  const audioHome = document.querySelector('#task-audio-home');
  audioHome.hidden = choice || ['reveal', 'missing', 'double'].includes(taskDraft.type);
  (choice ? document.querySelector('#choice-round-audio') : audioHome).append(audioControls);
  document.querySelector('#task-audio-label').textContent = choice ? 'Добавить или заменить аудио вопроса' : 'Добавить или заменить аудио';
  document.querySelector('#task-images-label').textContent = isInteractive && taskDraft.type !== 'missing'
    ? 'Добавить иллюстрации к вопросу (необязательно)' : 'Добавить картинки';
  document.querySelector('#task-images-help').hidden = !isInteractive || taskDraft.type === 'missing';
  if (isInteractive) taskImagesInput.setAttribute('aria-describedby', 'task-images-help');
  else taskImagesInput.removeAttribute('aria-describedby');
  renderChoiceDraft();
  renderSortingDraft();
  renderPairsDraft();
  renderSequenceDraft();
  renderMemoryDraft();
  renderMagicDraft();
  renderRevealDraft();
  renderCountDraft();
  renderDoubleDraft();
  taskEditorStatus.textContent = '';
  oralRoundSettings.hidden = !['oral', 'missing'].includes(taskDraft.type);
  missingRoundSettings.hidden = taskDraft.type !== 'missing';
  for (const field of Object.values(missingRoundFields)) field.disabled = missingRoundSettings.hidden;
  if (!oralRoundSettings.hidden) renderOralRoundEditor();
  else renderTaskDraftMedia();
  taskEditor.showModal();
}

async function runTaskDraftAction(action) {
  if (taskDraftBusy) return;
  taskDraftBusy = true;
  const controls = [...taskForm.elements].filter(control => !control.disabled);
  for (const control of controls) control.disabled = true;
  taskEditorStatus.textContent = '';
  try {
    await action();
  } catch (error) {
    taskEditorStatus.textContent = error.message || 'Не удалось обработать задание.';
  } finally {
    taskDraftBusy = false;
    for (const control of controls) control.disabled = false;
  }
}

async function validateTaskAudio(file) {
  const url = URL.createObjectURL(file);
  const audio = new Audio();
  try {
    await new Promise((resolve, reject) => {
      audio.onloadedmetadata = resolve;
      audio.onerror = () => reject(new Error('Браузер не смог открыть аудиофайл.'));
      audio.preload = 'metadata';
      audio.src = url;
    });
  } finally {
    audio.removeAttribute('src');
    audio.load();
    URL.revokeObjectURL(url);
  }
}

individualTaskAppearance.addEventListener('toggle', () => {
  if (!taskEditor.open || !individualTaskAppearance.open) return;
  if (taskDraft.type === 'count') {
    refreshCountDraftPreview();
    return;
  }
  if (taskDraft.type === 'reveal') {
    refreshRevealDraftPreview();
    return;
  }
  const saved = taskList.find(task => task.id === taskDraft.id);
  const content = saved ?? { ...taskDraft, text: taskForm.elements.text.value };
  frame.contentWindow.postMessage({
    type: 'bingo:open-task-style-preview',
    task: { ...content, typography: taskDraft.typography },
  }, appearanceOrigin());
});

document.querySelector('#add-missing-task').addEventListener('click', () => openTaskEditor(null, 'missing'));
document.querySelector('#add-task').addEventListener('click', () => openTaskEditor());
document.querySelector('#cancel-task-edit').addEventListener('click', () => taskEditor.close());
taskEditor.addEventListener('cancel', event => {
  if (taskDraftBusy) event.preventDefault();
});
taskEditor.addEventListener('close', () => {
  if (!taskEditor.open) {
    clearTaskThumbs();
    clearTaskOptionThumbs();
    const saved = taskList.find(task => task.id === taskDraft.id);
    if (saved && ['reveal', 'count'].includes(saved.type)) sendRoundTaskPreview(saved, false);
    else if (saved) previewTaskTypography(taskDraft.id, saved.typography);
    else frame.contentWindow.postMessage({
      type: 'bingo:close-task-style-preview', id: taskDraft.id,
    }, appearanceOrigin());
  }
});

taskImagesInput.addEventListener('change', () => {
  const files = [...taskImagesInput.files];
  taskImagesInput.value = '';
  if (!files.length) return;
  runTaskDraftAction(async () => {
    let failed = 0;
    for (const file of files) {
      try {
        const { image } = await readCardImage(file);
        currentTaskDraftMedia().images.push({ image, name: file.name });
      } catch {
        failed++;
      }
    }
    renderTaskDraftMedia();
    if (failed) taskEditorStatus.textContent = `Не удалось загрузить картинок: ${failed}. Поддерживаются PNG, JPEG и WebP.`;
  });
});
taskAudioInput.addEventListener('change', () => {
  const file = taskAudioInput.files[0];
  taskAudioInput.value = '';
  if (!file) return;
  runTaskDraftAction(async () => {
    await validateTaskAudio(file);
    currentTaskDraftMedia().audio = { file, name: file.name };
    renderTaskDraftMedia();
  });
});
removeTaskAudio.addEventListener('click', () => {
  currentTaskDraftMedia().audio = null;
  renderTaskDraftMedia();
});

taskForm.addEventListener('submit', event => {
  event.preventDefault();
  if (taskDraft.type === 'oral') {
    currentTaskDraftMedia().text = taskForm.elements.text.value;
    const empty = taskDraft.rounds.findIndex(round => !round.text.trim() && !round.images.length && !round.audio);
    if (empty !== -1) {
      oralRoundIndex = empty;
      renderOralRoundEditor();
      taskEditorStatus.textContent = `Раунд ${empty + 1}: добавьте текст, картинку или аудио.`;
      return;
    }
    taskDraft.text = taskDraft.rounds[0].text;
    taskDraft.images = [];
    taskDraft.audio = null;
  } else if (taskDraft.type === 'choice') {
    taskDraft.instruction = taskForm.elements.text.value;
    taskDraft.showInstruction = document.querySelector('#choice-show-instruction').checked;
    taskDraft.text = taskDraft.instruction.trim() || taskDraft.rounds[0].text;
    taskDraft.images = [];
    taskDraft.audio = null;
  } else taskDraft.text = taskForm.elements.text.value;
  if (!['sorting', 'pairs', 'sequence', 'odd', 'choice', 'oral', 'compose', 'memory', 'magic', 'reveal', 'count', 'missing', 'double'].includes(taskDraft.type)
    && !taskDraft.text.trim() && !taskDraft.images.length && !taskDraft.audio) {
    taskEditorStatus.textContent = 'Добавьте текст, картинку или аудио.';
    return;
  }
  if (isChoiceDraft(taskDraft.type) && !validateChoiceDraft()) return;
  if (taskDraft.type === 'sorting' && !validateSortingDraft()) return;
  if (taskDraft.type === 'pairs' && !validatePairsDraft()) return;
  if (isSequenceDraft(taskDraft.type) && !validateSequenceDraft()) return;
  if (taskDraft.type === 'missing') {
    const invalid = taskDraft.rounds.findIndex(round => !validMissingRound(round));
    if (invalid !== -1) {
      oralRoundIndex = invalid;
      renderOralRoundEditor();
      taskEditorStatus.textContent = `Раунд ${invalid + 1}: добавьте минимум две картинки, укажите число исчезающих меньше общего числа. В ручном выборе отметьте ровно столько картинок.`;
      return;
    }
  }
  if (taskDraft.type === 'memory' && !validateMemoryDraft()) return;
  if (taskDraft.type === 'magic' && !validateMagicDraft()) return;
  if (taskDraft.type === 'reveal' && !validateRevealDraft()) return;
  if (taskDraft.type === 'count' && !validateCountDraft()) return;
  if (taskDraft.type === 'double' && !validateDoubleDraft()) return;
  const task = taskDraft;
  runTaskDraftAction(async () => {
    try {
      await saveTaskList(tasks => {
        const index = tasks.findIndex(saved => saved.id === task.id);
        if (index < 0) tasks.push(task);
        else tasks[index] = task;
        return tasks;
      });
    } catch {
      throw new Error('Не удалось сохранить задание.');
    }
    taskEditor.close();
  });
});
