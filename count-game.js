'use strict';

function mountCountTask(task, container, checkButton, mediaUrl, setReady) {
  const previewRound = previewingTask && Number.isInteger(task.previewRound) &&
    task.previewRound >= 0 && task.previewRound < task.rounds.length ? task.previewRound : undefined;
  const rounds = task.roundOrder === 'random' && previewRound === undefined
    ? shuffle(task.rounds, Math.random) : task.rounds;
  const counter = document.createElement('p');
  counter.className = 'count-round-label';
  counter.setAttribute('role', 'status');
  const grid = document.createElement('div');
  grid.className = 'count-objects';
  grid.style.setProperty('--count-image-size', `${task.imageSize}%`);
  const controls = document.createElement('div');
  controls.className = 'count-controls';
  controls.classList.toggle('is-preview', previewingTask);

  function button(label, handler, name) {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'task-action';
    element.textContent = label;
    if (name) element.setAttribute('aria-label', name);
    element.addEventListener('click', handler);
    return element;
  }

  const minus = button('−', () => change(-1), 'Убрать предмет');
  const number = document.createElement('output');
  number.className = 'count-number task-text';
  number.hidden = !task.showNumber;
  number.setAttribute('aria-label', 'Количество предметов');
  const plus = button('+', () => change(1), 'Добавить предмет');
  const repeat = button('Повторить раунд', () => {
    quantity = rounds[index].start;
    update();
  });

  const next = button('Следующий раунд', () => {
    index++;
    showRound();
    (plus.disabled ? minus : plus).focus();
  });
  next.classList.add('count-next');
  controls.append(minus, number, plus, repeat, next);
  container.append(counter, grid, controls);
  checkButton.hidden = true;

  const urls = new Map();
  let index = previewRound ?? 0;
  let quantity;
  let objects = [];

  function update() {
    objects.forEach((object, position) => object.classList.toggle('is-present', position < quantity));
    number.value = String(quantity);
    const round = rounds[index];
    minus.disabled = !round.media || quantity <= 1;
    plus.disabled = !round.media || quantity >= 10;
    const reached = Boolean(round.media) && quantity === round.target;
    const final = index === rounds.length - 1;
    next.hidden = !reached || final;
    setReady(reached && final);
  }

  function change(amount) {
    if (quantity + amount < 1 || quantity + amount > 10) return;
    quantity += amount;
    update();
  }

  function showRound() {
    const round = rounds[index];
    quantity = round.start;
    counter.textContent = `Раунд ${index + 1} из ${rounds.length}`;
    objects = [];
    if (round.media) {
      const blob = round.media.image;
      if (!urls.has(blob)) urls.set(blob, mediaUrl(blob));
      objects = Array.from({ length: 10 }, () => {
        const image = document.createElement('img');
        image.src = urls.get(blob);
        image.alt = '';
        image.draggable = false;
        return image;
      });
    }
    grid.replaceChildren(...objects);
    update();
  }

  showRound();
}
