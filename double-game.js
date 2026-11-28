'use strict';

function doubleSequenceRandom(id) {
  let state = 2166136261;
  for (const symbol of id) state = Math.imul(state ^ symbol.codePointAt(0), 16777619);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function mountDoubleTask(task, container, checkButton, mediaUrl, setReady, onAnswer) {
  const automatic = task.roundMode === 'automatic';
  const eligible = task.elements.filter(element => doubleElementReady(element, task.display));
  const ids = eligible.map(element => element.id);
  const elements = new Map(eligible.map(element => [element.id, element]));
  const order = automatic || task.roundOrder !== 'random' ? task.rounds : shuffle(task.rounds, Math.random);
  const total = automatic ? task.roundCount : order.length;
  const dealRandom = task.roundOrder === 'sequential' ? doubleSequenceRandom(task.id) : Math.random;
  const urls = new Map();
  const selected = [null, null];
  let index = 0;
  let solved = false;
  let resetMistake;

  const counter = document.createElement('p');
  counter.className = 'double-counter';
  counter.setAttribute('role', 'status');
  const canvas = document.createElement('div');
  canvas.className = 'double-canvas';
  const cards = document.createElement('div');
  cards.className = 'double-cards';
  canvas.append(cards);
  const feedback = document.createElement('p');
  feedback.className = 'choice-feedback double-feedback';
  feedback.setAttribute('role', 'status');
  const next = document.createElement('button');
  next.type = 'button';
  next.className = 'task-action double-next';
  next.textContent = 'Далее';
  container.classList.toggle('double-preview', previewingTask);
  container.append(counter, canvas, feedback, next);
  checkButton.hidden = true;

  function choose(side, button) {
    if (solved) return;
    clearTimeout(resetMistake);
    for (const element of cards.querySelectorAll('.is-wrong')) element.classList.remove('is-wrong');
    const previous = selected[side];
    previous?.setAttribute('aria-pressed', 'false');
    selected[side] = previous === button ? null : button;
    selected[side]?.setAttribute('aria-pressed', 'true');
    feedback.textContent = '';
    if (selected.some(element => !element)) return;

    solved = selected[0].dataset.element === selected[1].dataset.element;
    onAnswer(solved);
    if (solved) {
      selected.forEach(element => element.classList.add('is-right'));
      feedback.textContent = 'Дубль найден!';
      if (index === total - 1) setReady(true);
      else next.hidden = false;
      return;
    }
    feedback.textContent = 'Попробуй ещё раз.';
    selected.forEach((element, sideIndex) => {
      element.classList.add('is-wrong');
      element.setAttribute('aria-pressed', 'false');
      selected[sideIndex] = null;
    });
    resetMistake = setTimeout(() => {
      for (const element of cards.querySelectorAll('.is-wrong')) element.classList.remove('is-wrong');
    }, 550);
  }

  function makeCard(entryIds, side) {
    const card = document.createElement('section');
    card.className = 'double-card';
    card.setAttribute('aria-label', side === 0 ? 'Левая карточка' : 'Правая карточка');
    const count = entryIds.length;
    const center = count >= 7;
    const ringCount = center ? count - 1 : count;
    const tile = count === 3 ? 28 : count <= 7 ? 23 : 16.5;
    const radius = count <= 4 ? 26 : 33;
    card.style.setProperty('--double-tile', `${tile}%`);
    card.style.setProperty('--double-tile-ratio', tile / 100);
    shuffle(entryIds, Math.random).forEach((id, position) => {
      const element = elements.get(id);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'double-element';
      button.dataset.element = id;
      button.setAttribute('aria-pressed', 'false');
      const angle = 2 * Math.PI * position / ringCount - Math.PI / 2;
      const distance = center && position === ringCount ? 0 : radius;
      button.style.left = `${50 + Math.cos(angle) * distance}%`;
      button.style.top = `${50 + Math.sin(angle) * distance}%`;
      const pictures = task.display === 'images' || task.display === 'both' || (task.display === 'mixed' && side === 0);
      const words = task.display === 'text' || task.display === 'both' || (task.display === 'mixed' && side === 1);
      if (pictures) {
        const blob = element.media.image;
        if (!urls.has(blob)) urls.set(blob, mediaUrl(blob));
        const image = document.createElement('img');
        image.src = urls.get(blob);
        image.alt = words ? '' : element.text.trim() || element.media.name;
        button.append(image);
      }
      if (words) {
        const text = document.createElement('span');
        text.textContent = element.text;
        button.title = element.text;
        button.append(text);
      }
      button.addEventListener('click', () => choose(side, button));
      card.append(button);
    });
    return card;
  }

  function showRound() {
    clearTimeout(resetMistake);
    solved = false;
    selected.fill(null);
    next.hidden = true;
    setReady(false);
    feedback.textContent = '';
    counter.textContent = `Раунд ${index + 1} из ${total}`;
    const { left, right } = automatic ? dealDoubleRound(ids, task.cardSize, dealRandom) : order[index];
    cards.replaceChildren(makeCard(left, 0), makeCard(right, 1));
  }

  next.addEventListener('click', () => {
    index++;
    showRound();
    cards.querySelector('button')?.focus();
  });
  showRound();
  return () => {
    clearTimeout(resetMistake);
    container.classList.remove('double-preview');
  };
}
