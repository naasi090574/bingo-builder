'use strict';

const countDraft = document.querySelector('#count-draft');
const countRounds = document.querySelector('#count-rounds');
const countOrder = document.querySelector('#count-order');
const countShowNumber = document.querySelector('#count-show-number');
const countImageSize = document.querySelector('#count-image-size');
const countImageSizeValue = document.querySelector('#count-image-size-value');
let countPreviewIndex = 0;

function newCountRound() {
  return { media: null, start: 1, target: 3 };
}

function initializeCountDraft(task) {
  countPreviewIndex = 0;
  taskDraft.rounds = task ? task.rounds.map(round => ({ ...round })) : [newCountRound()];
  taskDraft.roundOrder = task?.roundOrder ?? 'sequential';
  taskDraft.showNumber = task?.showNumber ?? false;
  taskDraft.imageSize = task?.imageSize ?? 100;
  if (!task) taskDraft.text = 'Добавляй или убирай предметы и называй их количество.';
}

function refreshCountDraftPreview() {
  if (!taskEditor.open || taskDraft.type !== 'count' || !individualTaskAppearance.open) return;
  sendRoundTaskPreview({ ...taskDraft, text: taskForm.elements.text.value, previewRound: countPreviewIndex });
}

function countQuantityField(round, field, caption) {
  const label = document.createElement('label');
  const select = document.createElement('select');
  for (let quantity = 1; quantity <= 10; quantity++) select.add(new Option(quantity, quantity));
  select.value = round[field];
  select.addEventListener('change', () => {
    round[field] = Number(select.value);
    refreshCountDraftPreview();
  });
  label.append(caption, select);
  return label;
}

function renderCountDraft() {
  countDraft.hidden = taskDraft.type !== 'count';
  countRounds.replaceChildren();
  if (countDraft.hidden) return;
  clearTaskOptionThumbs();
  countOrder.value = taskDraft.roundOrder;
  countShowNumber.checked = taskDraft.showNumber;
  countImageSize.value = taskDraft.imageSize;
  countImageSizeValue.value = `${countImageSize.value}%`;
  const rounds = taskDraft.rounds;
  countPreviewIndex = Math.min(countPreviewIndex, rounds.length - 1);
  rounds.forEach((round, index) => {
    const row = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = `Раунд ${index + 1}`;
    const actions = document.createElement('div');
    actions.className = 'library-actions';
    for (const [offset, symbol, name] of [[-1, '↑', 'Поднять'], [1, '↓', 'Опустить']]) {
      const target = index + offset;
      const button = libraryButton(symbol, `${name} раунд ${index + 1}`, () => {
        [rounds[index], rounds[target]] = [rounds[target], rounds[index]];
        countPreviewIndex = target;
        renderCountDraft();
      });
      button.disabled = !rounds[target];
      actions.append(button);
    }
    actions.append(libraryButton('Дублировать', `Дублировать раунд ${index + 1}`, () => {
      rounds.splice(index + 1, 0, { ...round });
      countPreviewIndex = index + 1;
      renderCountDraft();
    }));
    const remove = libraryButton('Удалить', `Удалить раунд ${index + 1}`, () => {
      rounds.splice(index, 1);
      renderCountDraft();
    });
    remove.disabled = rounds.length === 1;
    actions.append(remove);
    row.append(legend, taskOptionImageField(round.media, 'Загрузить изображение', media => {
      round.media = media;
      countPreviewIndex = index;
    }, undefined, renderCountDraft),
    countQuantityField(round, 'start', 'Начальное количество'),
    countQuantityField(round, 'target', 'Конечное количество'), actions);
    row.addEventListener('focusin', () => {
      if (countPreviewIndex === index) return;
      countPreviewIndex = index;
      refreshCountDraftPreview();
    });
    countRounds.append(row);
  });
  refreshCountDraftPreview();
}

function validateCountDraft() {
  const missing = taskDraft.rounds.findIndex(round => !round.media);
  if (missing < 0) return true;
  taskEditorStatus.textContent = `Раунд ${missing + 1}: загрузите изображение.`;
  return false;
}

document.querySelector('#add-count-task').addEventListener('click', () => openTaskEditor(null, 'count'));
document.querySelector('#count-live-preview').addEventListener('click', () => {
  if (individualTaskAppearance.open) refreshCountDraftPreview();
  else individualTaskAppearance.open = true;
});
document.querySelector('#count-add-round').addEventListener('click', () => {
  taskDraft.rounds.push(newCountRound());
  countPreviewIndex = taskDraft.rounds.length - 1;
  renderCountDraft();
});
countOrder.addEventListener('change', () => {
  taskDraft.roundOrder = countOrder.value;
  refreshCountDraftPreview();
});
countShowNumber.addEventListener('change', () => {
  taskDraft.showNumber = countShowNumber.checked;
  refreshCountDraftPreview();
});
countImageSize.addEventListener('input', () => {
  taskDraft.imageSize = Number(countImageSize.value);
  countImageSizeValue.value = `${countImageSize.value}%`;
  updateTaskAppearancePreview();
});
taskForm.elements.text.addEventListener('input', refreshCountDraftPreview);
