'use strict';

function doubleSequenceRandom(id) {
  let state = 2166136261;
  for (const symbol of id) state = Math.imul(state ^ symbol.codePointAt(0), 16777619);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function mountDoubleTask(task, container, checkButton, mediaUrl, setReady, onAnswer, prompt) {
  prompt.textContent = doublePrompt(task);
  prompt.hidden = !prompt.textContent.trim();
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
  let commonId;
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
  const footer = document.createElement('div');
  footer.className = 'double-footer';
  taskComplete.before(footer);
  footer.append(taskPreviewClose, next, taskComplete);
  const statusBar = document.createElement('div');
  statusBar.className = 'double-status';
  statusBar.append(counter, feedback);
  container.append(statusBar, canvas);
  checkButton.hidden = true;

  function grade(correct, buttons) {
    solved = correct;
    onAnswer(correct);
    if (correct) {
      for (const button of buttons) {
        button.classList.add('is-right');
        button.setAttribute('aria-pressed', 'true');
      }
      feedback.textContent = 'Дубль найден!';
      if (index === total - 1) {
        setReady(true);
        taskComplete.focus();
      } else {
        next.hidden = false;
        next.focus();
      }
      return;
    }
    feedback.textContent = 'Попробуй ещё раз.';
    for (const button of buttons) {
      button.classList.add('is-wrong');
      button.setAttribute('aria-pressed', 'false');
    }
    selected.fill(null);
    resetMistake = setTimeout(() => {
      for (const button of cards.querySelectorAll('.is-wrong')) button.classList.remove('is-wrong');
    }, 550);
  }

  function choose(side, button) {
    if (solved) return;
    clearTimeout(resetMistake);
    for (const element of cards.querySelectorAll('.is-wrong')) element.classList.remove('is-wrong');
    feedback.textContent = '';
    if (task.answerMode !== 'pair') {
      const correct = button.dataset.element === commonId;
      const pair = correct ? [...cards.querySelectorAll('.double-element')].filter(element => element.dataset.element === commonId) : [button];
      grade(correct, pair);
      return;
    }
    const previous = selected[side];
    previous?.setAttribute('aria-pressed', 'false');
    selected[side] = previous === button ? null : button;
    selected[side]?.setAttribute('aria-pressed', 'true');
    if (selected.every(Boolean)) grade(selected[0].dataset.element === selected[1].dataset.element, selected);
  }

  function makeCard(entryIds, side) {
    const card = document.createElement('section');
    card.className = 'double-card';
    card.setAttribute('aria-label', side === 0 ? 'Левая карточка' : 'Правая карточка');
    const count = entryIds.length;
    const center = count >= 7;
    const ringCount = center ? count - 1 : count;
    const tile = { 3: 32, 4: 29, 5: 25.5, 6: 26, 7: 26, 8: 21, 9: 21, 10: 17.5 }[count];
    const radius = { 3: 27, 4: 31, 5: 32, 6: 32, 7: 32, 8: 34, 9: 34, 10: 35 }[count];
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
    commonId = left.find(id => right.includes(id));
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
    oralRoundNext.before(taskPreviewClose);
    oralRoundNext.after(taskComplete);
    footer.remove();
  };
}
