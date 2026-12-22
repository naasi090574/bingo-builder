'use strict';

const doubleDraft = document.querySelector('#double-draft');
const doubleItems = document.querySelector('#double-items');
const doubleRounds = document.querySelector('#double-rounds');
const doubleStatus = document.querySelector('#double-collection-status');
const doubleFields = {
  answerMode: document.querySelector('#double-answer-mode'),
  display: document.querySelector('#double-display'),
  cardSize: document.querySelector('#double-size'),
  roundOrder: document.querySelector('#double-order'),
  roundMode: document.querySelector('#double-mode'),
  roundCount: document.querySelector('#double-count'),
};

function initializeDoubleDraft(task) {
  taskDraft.elements = task ? task.elements.map(element => ({ ...element })) : [];
  taskDraft.rounds = task ? (task.rounds ?? []).map(round => ({ left: [...round.left], right: [...round.right] })) : [];
  taskDraft.display ??= 'images';
  taskDraft.answerMode ??= 'single';
  taskDraft.cardSize ??= 7;
  taskDraft.roundOrder ??= 'random';
  taskDraft.roundMode ??= 'automatic';
  taskDraft.roundCount ??= 3;
  taskDraft.text = task ? doublePrompt(task) : 'Найди общий элемент на карточках.';
}

function addDoubleElement(media = null) {
  taskDraft.elements.push({ id: newTaskId(), text: '', media });
}

function doubleRoundLabel(element, index) {
  return element.text.trim() || element.media?.name || `Элемент ${index + 1}`;
}

function updateDoubleCollectionStatus() {
  const available = taskDraft.elements.filter(element => doubleElementReady(element, taskDraft.display)).length;
  const needed = 2 * taskDraft.cardSize - 1;
  doubleStatus.textContent = `Подходит для выбранного режима: ${available}. Нужно не меньше ${needed}.`;
}

function renderDoubleRounds() {
  const manual = taskDraft.roundMode === 'manual';
  document.querySelector('#double-count-field').hidden = manual;
  doubleFields.roundCount.disabled = manual;
  document.querySelector('#double-manual').hidden = !manual;
  doubleRounds.replaceChildren();
  if (!manual) return;
  const { elements, rounds, cardSize, display } = taskDraft;
  const eligible = new Set(elements.filter(element => doubleElementReady(element, display)).map(element => element.id));
  rounds.forEach((round, index) => {
    const row = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = `Раунд ${index + 1}`;
    row.append(legend);
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    function update() {
      const shared = round.left.filter(id => round.right.includes(id)).length;
      status.textContent = `Слева: ${round.left.length} из ${cardSize}, справа: ${round.right.length} из ${cardSize}, общих элементов: ${shared} из 1.`;
    }
    for (const [key, caption] of [['left', 'Левая карточка'], ['right', 'Правая карточка']]) {
      const details = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = caption;
      details.append(summary);
      elements.forEach((element, elementIndex) => {
        const label = document.createElement('label');
        label.className = 'choice-checkbox';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = round[key].includes(element.id);
        input.disabled = !eligible.has(element.id) && !input.checked;
        input.addEventListener('change', () => {
          if (input.checked) round[key].push(element.id);
          else round[key] = round[key].filter(id => id !== element.id);
          update();
        });
        label.append(input, doubleRoundLabel(element, elementIndex));
        details.append(label);
      });
      row.append(details);
    }
    const actions = document.createElement('div');
    actions.className = 'library-actions';
    for (const [offset, title] of [[-1, 'Поднять'], [1, 'Опустить']]) {
      const target = index + offset;
      const button = libraryButton(title, `${title} раунд ${index + 1}`, () => {
        [rounds[index], rounds[target]] = [rounds[target], rounds[index]];
        renderDoubleRounds();
      });
      button.disabled = !rounds[target];
      actions.append(button);
    }
    actions.append(libraryButton('Дублировать', `Дублировать раунд ${index + 1}`, () => {
      rounds.splice(index + 1, 0, { left: [...round.left], right: [...round.right] });
      renderDoubleRounds();
    }), libraryButton('Удалить', `Удалить раунд ${index + 1}`, () => {
      rounds.splice(index, 1);
      renderDoubleRounds();
    }));
    update();
    row.append(status, actions);
    doubleRounds.append(row);
  });
}

function renderDoubleDraft() {
  doubleDraft.hidden = taskDraft.type !== 'double';
  doubleItems.replaceChildren();
  for (const field of Object.values(doubleFields)) field.disabled = doubleDraft.hidden;
  if (doubleDraft.hidden) {
    doubleRounds.replaceChildren();
    return;
  }
  clearTaskOptionThumbs();
  for (const [name, field] of Object.entries(doubleFields)) field.value = taskDraft[name];
  taskDraft.elements.forEach((element, index) => {
    const row = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = `Элемент ${index + 1}`;
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.value = element.text;
    input.addEventListener('input', () => {
      element.text = input.value;
      updateDoubleCollectionStatus();
    });
    input.addEventListener('change', renderDoubleRounds);
    label.append('Текст элемента', input);
    const actions = document.createElement('div');
    actions.className = 'library-actions';
    actions.append(libraryButton('Дублировать', `Дублировать элемент ${index + 1}`, () => {
      taskDraft.elements.splice(index + 1, 0, { ...element, id: newTaskId() });
      renderDoubleDraft();
    }), libraryButton('Удалить', `Удалить элемент ${index + 1}`, () => {
      taskDraft.elements.splice(index, 1);
      for (const round of taskDraft.rounds) {
        round.left = round.left.filter(id => id !== element.id);
        round.right = round.right.filter(id => id !== element.id);
      }
      renderDoubleDraft();
    }));
    row.append(legend, label, taskOptionImageField(element.media, 'Загрузить изображение',
      media => { element.media = media; }, index + 1, renderDoubleDraft), actions);
    doubleItems.append(row);
  });
  updateDoubleCollectionStatus();
  renderDoubleRounds();
}

function validateDoubleDraft() {
  if (validDoubleTask(taskDraft)) return true;
  const eligible = new Set(taskDraft.elements.filter(element => doubleElementReady(element, taskDraft.display)).map(element => element.id));
  if (eligible.size < 2 * taskDraft.cardSize - 1) {
    taskEditorStatus.textContent = `Недостаточно элементов. Для выбранного режима нужно не меньше ${2 * taskDraft.cardSize - 1}.`;
  } else if (taskDraft.roundMode === 'manual') {
    const invalid = taskDraft.rounds.findIndex(round => !validDoubleRound(round, taskDraft.cardSize, eligible));
    taskEditorStatus.textContent = invalid < 0 ? 'Добавьте хотя бы один раунд.'
      : `Раунд ${invalid + 1}: заполните обе карточки так, чтобы совпадал ровно один элемент.`;
  } else taskEditorStatus.textContent = 'Проверьте количество раундов и элементов на карточке.';
  return false;
}

for (const [name, field] of Object.entries(doubleFields)) {
  field.addEventListener('change', () => {
    taskDraft[name] = field.inputMode === 'numeric' ? Number(field.value) : field.value;
    updateDoubleCollectionStatus();
    renderDoubleRounds();
  });
}
document.querySelector('#add-double-task').addEventListener('click', () => openTaskEditor(null, 'double'));
document.querySelector('#double-add-item').addEventListener('click', () => {
  addDoubleElement();
  renderDoubleDraft();
  doubleItems.lastElementChild.querySelector('input').focus();
});
document.querySelector('#double-add-round').addEventListener('click', () => {
  taskDraft.rounds.push({ left: [], right: [] });
  renderDoubleRounds();
});
document.querySelector('#double-upload').addEventListener('change', event => {
  const files = [...event.target.files];
  event.target.value = '';
  if (!files.length) return;
  runTaskDraftAction(async () => {
    let failed = 0;
    for (const file of files) {
      try {
        const mediaImage = await readCardImage(file, 1024);
        addDoubleElement({ ...mediaImage, name: file.name });
      } catch {
        failed++;
      }
    }
    renderDoubleDraft();
    if (failed) taskEditorStatus.textContent = `Не удалось загрузить изображений: ${failed}.`;
  });
});
