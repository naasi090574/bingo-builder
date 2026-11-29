import { taskSettingsDefaults, taskWindowDefaults } from './project.mjs';
import { decodeTaskMedia, encodeTaskMedia, independentTypes } from './task-policy.mjs';

const speechPrompts = [
  'Назови три раза.', 'Назови ласково.', 'Один — много.', 'Составь словосочетание.', 'Придумай предложение.',
  'Раздели слово на слоги.', 'Определи место звука в слове.', 'Посчитай от одного до пяти.',
];

export function initTasksEditor({ project, panel, make, button, options, fileInput, addFile, changed, preview, report }) {
  const content = panel('Задания');
  const schedule = make('fieldset');
  schedule.append(make('legend', { textContent: 'Появление заданий' }));
  const design = make('details');
  const designFields = make('div', { className: 'panel' });
  design.append(make('summary', { textContent: 'Оформление окна задания' }), designFields);
  const list = make('ol', { className: 'dobble-task-list' });
  const addType = options({ speech: 'Речевое задание для символа', ...independentTypes });
  addType.setAttribute('aria-label', 'Тип нового задания');
  content.append(schedule, design, addType, button('Добавить задание', add), list);
  const refreshControls = [];

  function control(target, values, defaults, key, label, spec) {
    const labelNode = make('label', { textContent: label });
    const output = make('output');
    const input = typeof spec === 'object' && !Array.isArray(spec) ? options(spec)
      : make('input', Array.isArray(spec) ? {
        type: 'range', min: spec[0], max: spec[1], step: spec[2] ?? 1,
      } : { type: spec ?? 'color' });
    input.setAttribute('aria-label', label);
    const sync = () => {
      input.value = values()[key];
      output.value = Array.isArray(spec) ? input.value + (spec[3] ?? '') : '';
    };
    input.addEventListener('input', () => {
      values()[key] = Array.isArray(spec) ? input.valueAsNumber : input.value;
      sync();
      updateVisibility();
      changed();
    });
    const row = make('div', { className: 'field' });
    labelNode.append(input, output);
    row.append(labelNode, button('Сбросить', () => {
      values()[key] = defaults[key];
      sync();
      updateVisibility();
      changed();
    }, 'Сбросить: ' + label));
    target.append(row);
    refreshControls.push(sync);
    return row;
  }

  const settings = () => project.taskSettings;
  const style = () => project.taskWindow;
  control(schedule, settings, taskSettingsDefaults, 'mode', 'Когда показывать задания',
    { off: 'Без дополнительных заданий', match: 'После совпадения', teacher: 'По кнопке педагога' });
  const frequency = control(schedule, settings, taskSettingsDefaults, 'frequency', 'Периодичность',
    { each: 'После каждого совпадения', interval: 'Через заданное число совпадений', random: 'Случайно' });
  const interval = control(schedule, settings, taskSettingsDefaults, 'every', 'Через сколько совпадений', [1, 50]);
  const probability = control(schedule, settings, taskSettingsDefaults, 'chance', 'Вероятность задания', [1, 100, 1, '%']);
  control(schedule, settings, taskSettingsDefaults, 'order', 'Порядок заданий',
    { sequential: 'Последовательно', random: 'Случайно' });

  function updateVisibility() {
    frequency.hidden = settings().mode !== 'match';
    interval.hidden = frequency.hidden || settings().frequency !== 'interval';
    probability.hidden = frequency.hidden || settings().frequency !== 'random';
  }

  for (const [key, label, spec] of [
    ['color', 'Фон окна'], ['opacity', 'Непрозрачность фона окна', [0, 100, 1, '%']],
    ['width', 'Ширина окна', [40, 100, 1, '%']], ['height', 'Максимальная высота окна', [40, 94, 1, '%']], ['dim', 'Затемнение игрового поля', [0, 90, 1, '%']],
    ['border', 'Цвет рамки окна'], ['borderWidth', 'Толщина рамки окна', [0, 12, 1, ' пкс']],
    ['radius', 'Скругление окна', [0, 40, 1, ' пкс']],
    ['font', 'Шрифт окна', { system: 'Системный', serif: 'С засечками', mono: 'Моноширинный', ui: 'Шрифт интерфейса игры' }],
    ['textSize', 'Размер текста задания', [12, 60, 1, ' пкс']], ['textColor', 'Цвет текста задания'],
    ['spacing', 'Интервал текста задания', [-2, 8, .5, ' пкс']], ['buttonColor', 'Цвет кнопок задания'],
    ['buttonText', 'Цвет текста кнопок задания'], ['buttonRadius', 'Скругление кнопок задания', [0, 32, 1, ' пкс']],
    ['imageSize', 'Размер изображений задания', [25, 100, 1, '%']],
  ]) control(designFields, style, taskWindowDefaults, key, label, spec);
  const backdrop = make('label', { textContent: 'Подложка окна задания' });
  backdrop.append(fileInput('image/*', async ([file]) => {
    project.files.taskBackdrop = await addFile(file, 1600);
    refreshBackdrop();
    changed();
  }));
  const removeBackdrop = button('Удалить подложку окна', () => {
    delete project.files.taskBackdrop;
    refreshBackdrop();
    changed();
  });
  const refreshBackdrop = () => { removeBackdrop.hidden = !project.files.taskBackdrop; };
  designFields.append(backdrop, removeBackdrop);

  const author = make('dialog', { className: 'dobble-author' });
  const authorFrame = make('iframe', { title: 'Редактор независимого задания' });
  author.append(button('Закрыть', () => author.close(), 'Закрыть редактор задания'), authorFrame);
  document.body.append(author);
  let editing;
  let authorReady = false;
  let authorSaved = false;

  function editIndependent(entry, type) {
    editing = { entry, type };
    authorSaved = false;
    author.showModal();
    if (!authorFrame.hasAttribute('src')) authorFrame.src = '../bingo.html?dobble-task-author=1';
    else if (authorReady) sendAuthor();
  }

  function sendAuthor() {
    if (!editing) return;
    const { entry, type } = editing;
    authorFrame.contentWindow.postMessage({
      type: 'dobble:author-open',
      taskType: type,
      task: entry ? decodeTaskMedia(entry.content, project.media) : null,
    }, location.origin);
  }

  author.addEventListener('close', () => {
    editing = undefined;
    authorReady = false;
    authorFrame.removeAttribute('src');
  });

  window.addEventListener('message', async event => {
    if (event.origin !== location.origin || event.source !== authorFrame.contentWindow || !editing) return;
    if (event.data?.type === 'dobble:author-ready') {
      authorReady = true;
      sendAuthor();
    } else if (event.data?.type === 'dobble:author-closed' && !authorSaved) {
      author.close();
    } else if (event.data?.type === 'dobble:author-result' && !authorSaved) {
      const { entry, type } = editing;
      if (event.data.task?.type !== type) return;
      authorSaved = true;
      try {
        const content = await encodeTaskMedia(event.data.task, addFile);
        if (entry) entry.content = content;
        else project.tasks.push({ id: crypto.randomUUID(), kind: 'independent', enabled: true, content });
        author.close();
        render();
        changed();
      } catch {
        author.close();
        report('Не удалось сохранить материалы задания.', true);
      }
    }
  });

  function add() {
    if (addType.value !== 'speech') return editIndependent(null, addType.value);
    const task = { id: crypto.randomUUID(), kind: 'speech', enabled: true, instruction: speechPrompts[0],
      scope: 'all', symbolIds: [], showSymbol: true, showName: false };
    project.tasks.push(task);
    render(task.id);
    changed();
  }

  const named = (title, input) => {
    const label = make('label', { textContent: title });
    input.setAttribute('aria-label', title);
    label.append(input);
    return label;
  };

  function speechSettings(task) {
    const details = make('details');
    details.append(make('summary', { textContent: 'Редактировать речевое задание' }));
    const fields = make('div', { className: 'panel' });
    const instruction = make('textarea', { value: task.instruction, rows: 2 });
    instruction.addEventListener('input', () => { task.instruction = instruction.value; changed(); });
    const examples = options({ '': 'Выбрать пример', ...Object.fromEntries(speechPrompts.map(text => [text, text])) });
    examples.addEventListener('change', () => {
      if (!examples.value) return;
      instruction.value = task.instruction = examples.value;
      examples.value = '';
      changed();
    });
    const scope = options({ all: 'Все символы', selected: 'Только выбранные' });
    scope.value = task.scope;
    const ids = make('select', { multiple: true, size: 5 });
    const idsLabel = named('Символы задания', ids);
    idsLabel.hidden = task.scope !== 'selected';
    for (const symbol of project.symbols) {
      ids.add(new Option(symbol.label || symbol.text, symbol.id, false, task.symbolIds.includes(symbol.id)));
    }
    ids.addEventListener('change', () => { task.symbolIds = [...ids.selectedOptions].map(item => item.value); changed(); });
    scope.addEventListener('change', () => {
      task.scope = scope.value;
      idsLabel.hidden = task.scope !== 'selected';
      changed();
    });
    fields.append(named('Пример формулировки', examples), named('Инструкция', instruction),
      make('small', { textContent: 'Вставка {символ} подставляет название или текст найденного символа.' }),
      named('Назначение', scope), idsLabel);
    for (const [key, label] of [['showSymbol', 'Показывать изображение или текст символа'], ['showName', 'Показывать название']]) {
      const check = make('input', { type: 'checkbox', checked: task[key] });
      check.addEventListener('input', () => { task[key] = check.checked; changed(); });
      fields.append(named(label, check));
    }
    details.append(fields);
    return details;
  }

  function render(openId) {
    const opened = new Set([...list.querySelectorAll('li:has(details[open])')].map(item => item.dataset.id));
    if (openId) opened.add(openId);
    list.replaceChildren(...project.tasks.map((task, index) => {
      const item = make('li');
      item.dataset.id = task.id;
      const speech = task.kind === 'speech';
      const title = speech ? 'Речевое задание' : independentTypes[task.content.type];
      const enabled = make('input', { type: 'checkbox', checked: task.enabled });
      enabled.addEventListener('input', () => { task.enabled = enabled.checked; changed(); });
      item.append(make('strong', { textContent: `${index + 1}. ${title}` }), named('Включено', enabled));
      if (speech) {
        const fields = speechSettings(task);
        fields.open = opened.has(task.id);
        item.append(fields);
      } else item.append(button('Редактировать', () => editIndependent(task, task.content.type)));
      const actions = make('div', { className: 'actions' });
      const move = (direction, label) => {
        const action = button(label, () => {
          const other = index + direction;
          [project.tasks[other], project.tasks[index]] = [project.tasks[index], project.tasks[other]];
          render();
          changed();
        });
        action.disabled = !project.tasks[index + direction];
        return action;
      };
      actions.append(button('Предпросмотр', () => preview(task)), button('Копировать', () => {
        project.tasks.splice(index + 1, 0, { ...structuredClone(task), id: crypto.randomUUID() });
        render();
        changed();
      }), move(-1, 'Выше'), move(1, 'Ниже'), button('Удалить', () => {
        project.tasks.splice(index, 1);
        render();
        changed();
      }, 'Удалить задание'));
      item.append(actions);
      return item;
    }));
  }

  return {
    render,
    restore() { refreshControls.forEach(sync => sync()); refreshBackdrop(); updateVisibility(); render(); },
  };
}
