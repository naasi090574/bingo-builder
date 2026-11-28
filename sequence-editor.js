'use strict';

const sequenceDraft = document.querySelector('#sequence-draft');
const sequenceMethod = document.querySelector('#sequence-method');
const sequenceCheck = document.querySelector('#sequence-check');
const sequenceItemsDraft = document.querySelector('#sequence-items-draft');
const sequenceAddItem = document.querySelector('#sequence-add-item');
const sequenceOrderHelp = document.querySelector('#sequence-order-help');
const composeShuffle = document.querySelector('#compose-shuffle');
const composeFollowUp = document.querySelector('#compose-follow-up');
const composeRoundSettings = document.querySelector('#compose-round-settings');
const composeRoundOrder = document.querySelector('#compose-round-order');
const composeRoundSelect = document.querySelector('#compose-round-select');
const composeRoundInstruction = document.querySelector('#compose-round-instruction');
const composeRoundSample = document.querySelector('#compose-round-sample');
const composeRoundActions = document.querySelector('#compose-round-actions');
let composeRoundIndex = 0;


function isSequenceDraft(type) {
  return type === 'sequence' || type === 'compose';
}

function sequenceItemLimit() {
  return taskDraft.type === 'compose' ? Infinity : 10;
}

function newSequenceItem() {
  return { text: '', media: null };
}

function initializeSequenceDraft(task) {
  if (taskDraft.type === 'compose') {
    taskDraft.rounds = task ? composeTaskRounds(task).map(copyComposeRound) : [newComposeRound()];
    taskDraft.roundOrder ??= 'sequential';
    delete taskDraft.items;
    delete taskDraft.shuffle;
    delete taskDraft.followUp;
    composeRoundIndex = 0;
  } else {
    taskDraft.items = task ? task.items.map(item => ({ ...item })) : [newSequenceItem(), newSequenceItem()];
  }
  taskDraft.method ??= 'drag';
  taskDraft.check ??= 'instant';
}

function newComposeRound() {
  return { instruction: '', sample: null, shuffle: true, followUp: '', items: [newSequenceItem(), newSequenceItem()] };
}

function copyComposeRound(round) {
  return { ...round, items: round.items.map(item => ({ ...item })) };
}

function activeSequenceDraft() {
  return taskDraft.type === 'compose' ? taskDraft.rounds[composeRoundIndex] : taskDraft;
}

function renderComposeRoundControls() {
  const rounds = taskDraft.rounds;
  const round = activeSequenceDraft();
  composeRoundOrder.value = taskDraft.roundOrder;
  composeRoundSelect.replaceChildren(...rounds.map((_, index) =>
    new Option(`Раунд ${index + 1} из ${rounds.length}`, String(index))));
  composeRoundSelect.value = String(composeRoundIndex);
  composeRoundInstruction.value = round.instruction;
  composeRoundSample.replaceChildren(taskOptionImageField(round.sample, 'Изображение-образец',
    media => { round.sample = media; }, undefined, renderSequenceDraft));
  const actions = [];
  function addAction(label, action, disabled = false) {
    const button = libraryButton(label, label, () => {
      action();
      renderSequenceDraft();
    });
    button.disabled = disabled;
    actions.push(button);
  }
  addAction('Добавить раунд', () => { rounds.push(newComposeRound()); composeRoundIndex = rounds.length - 1; });
  addAction('Дублировать раунд', () => { rounds.splice(composeRoundIndex + 1, 0, copyComposeRound(round)); composeRoundIndex++; });
  addAction('Удалить раунд', () => {
    rounds.splice(composeRoundIndex, 1);
    composeRoundIndex = Math.min(composeRoundIndex, rounds.length - 1);
  }, rounds.length === 1);
  for (const [offset, label] of [[-1, 'Поднять раунд'], [1, 'Опустить раунд']]) {
    const destination = composeRoundIndex + offset;
    addAction(label, () => {
      [rounds[composeRoundIndex], rounds[destination]] = [rounds[destination], rounds[composeRoundIndex]];
      composeRoundIndex = destination;
    }, !rounds[destination]);
  }
  composeRoundActions.replaceChildren(...actions);
}

function renderSequenceDraft() {
  sequenceDraft.hidden = !isSequenceDraft(taskDraft.type);
  if (sequenceDraft.hidden) {
    sequenceItemsDraft.replaceChildren();
    return;
  }
  const compose = taskDraft.type === 'compose';
  clearTaskOptionThumbs();
  composeRoundSettings.hidden = !compose;
  if (compose) renderComposeRoundControls();
  const round = activeSequenceDraft();
  document.querySelector('#compose-shuffle-field').hidden = !compose;
  document.querySelector('#compose-follow-up-field').hidden = !compose;
  sequenceMethod.querySelector('[value="click"]').textContent = compose ? 'Нажатие' : 'Нажатие по порядку';
  composeShuffle.checked = round.shuffle ?? true;
  composeFollowUp.value = round.followUp ?? '';
  sequenceOrderHelp.textContent = compose
    ? 'Расположите основные элементы в порядке ответа. Отметьте элементы, которые в него не входят.'
    : 'Расположите элементы в правильном порядке. В игре они будут перемешаны.';
  sequenceMethod.value = taskDraft.method;
  sequenceCheck.value = taskDraft.check;
  sequenceItemsDraft.replaceChildren(...round.items.map((item, index, items) => {
    const row = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = `Элемент ${index + 1}`;
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.value = item.text;
    input.addEventListener('input', () => { item.text = input.value; });
    label.append('Текст элемента', input);
    const actions = document.createElement('div');
    actions.className = 'library-actions';
    function move(offset, symbol, name) {
      const next = index + offset;
      const button = libraryButton(symbol, `${name} элемент ${index + 1}`, () => {
        [items[index], items[next]] = [items[next], items[index]];
        renderSequenceDraft();
        sequenceItemsDraft.children[next].querySelector('input').focus();
      });
      button.disabled = !items[next];
      return button;
    }
    const remove = libraryButton('Удалить элемент', `Удалить элемент ${index + 1}`, () => {
      items.splice(index, 1);
      renderSequenceDraft();
    });
    remove.disabled = items.length <= 2;
    actions.append(move(-1, '↑', 'Поднять'), move(1, '↓', 'Опустить'), remove);
    row.append(legend, label);
    if (compose) {
      const extraLabel = document.createElement('label');
      extraLabel.className = 'choice-checkbox';
      const extra = document.createElement('input');
      extra.type = 'checkbox';
      extra.checked = Boolean(item.extra);
      extra.addEventListener('change', () => { item.extra = extra.checked; });
      extraLabel.append(extra, 'Лишний элемент');
      row.append(extraLabel);
    }
    row.append(taskOptionImageField(item.media, 'Добавить картинку элемента',
      (media, imageKey) => { item.media = media ? { ...media, imageKey } : null; },
      index + 1, renderSequenceDraft), actions);
    return row;
  }));
  sequenceAddItem.disabled = round.items.length >= sequenceItemLimit();
}

function validateSequenceDraft() {
  const compose = taskDraft.type === 'compose';
  const rounds = compose ? taskDraft.rounds : [taskDraft];
  for (const [index, round] of rounds.entries()) {
    const empty = round.items.some(item => !item.text.trim() && !item.media);
    const allExtra = compose && round.items.every(item => item.extra);
    if (!empty && !allExtra) continue;
    const message = empty ? 'Добавьте текст или картинку для каждого элемента.'
      : 'Оставьте хотя бы один элемент в правильном ответе.';
    if (compose) {
      composeRoundIndex = index;
      renderSequenceDraft();
    }
    taskEditorStatus.textContent = rounds.length > 1 ? `Раунд ${index + 1}. ${message}` : message;
    return false;
  }
  return true;
}

document.querySelector('#add-compose-task').addEventListener('click', () => openTaskEditor(null, 'compose'));
composeShuffle.addEventListener('change', () => { activeSequenceDraft().shuffle = composeShuffle.checked; });
composeFollowUp.addEventListener('input', () => { activeSequenceDraft().followUp = composeFollowUp.value; });
document.querySelector('#add-sequence-task').addEventListener('click', () => openTaskEditor(null, 'sequence'));
sequenceMethod.addEventListener('change', () => { taskDraft.method = sequenceMethod.value; });
sequenceCheck.addEventListener('change', () => { taskDraft.check = sequenceCheck.value; });
sequenceAddItem.addEventListener('click', () => {
  const { items } = activeSequenceDraft();
  if (items.length >= sequenceItemLimit()) return;
  items.push(newSequenceItem());
  renderSequenceDraft();
});

composeRoundOrder.addEventListener('change', () => { taskDraft.roundOrder = composeRoundOrder.value; });
composeRoundSelect.addEventListener('change', () => {
  composeRoundIndex = Number(composeRoundSelect.value);
  renderSequenceDraft();
});
composeRoundInstruction.addEventListener('input', () => { activeSequenceDraft().instruction = composeRoundInstruction.value; });
