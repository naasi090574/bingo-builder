'use strict';

function mountMissingTask(task, container, checkButton, mediaUrl, setReady, onAnswer, prompt) {
  const rounds = task.previewRound == null && task.roundOrder === 'random' ? shuffle(task.rounds, Math.random) : task.rounds;
  const counter = document.createElement('p');
  counter.className = 'missing-counter';
  counter.setAttribute('role', 'status');
  const grid = document.createElement('div');
  grid.className = 'missing-grid';
  const layout = document.createElement('div');
  layout.className = 'missing-layout';
  grid.append(layout);
  const controls = document.createElement('div');
  controls.className = 'missing-controls';
  controls.classList.toggle('is-preview', previewingTask);
  const action = document.createElement('button');
  action.type = 'button';
  action.className = 'task-action';
  const repeat = document.createElement('button');
  repeat.type = 'button';
  repeat.className = 'task-action';
  repeat.textContent = 'Повторить раунд';
  const waiting = document.createElement('span');
  waiting.setAttribute('role', 'status');
  controls.append(action, repeat, waiting);
  container.append(counter, grid, controls);
  checkButton.hidden = true;

  let index = task.previewRound ?? 0;
  let phase;
  let timer;
  let attempt = 0;
  let pictures = [];
  let slots = [];

  function setPhase(value) {
    phase = value;
    grid.dataset.phase = value;
    const round = rounds[index];
    const final = index === rounds.length - 1;
    const restored = value === 'restored';
    setReady(restored && final);
    slots.forEach(slot => {
      const pending = slot.classList.contains('will-appear') && value === 'memorize';
      const missing = value === 'recall' && slot.classList.contains('will-disappear');
      slot.disabled = !missing || !round.holes;
      slot.setAttribute('aria-hidden', String(value === 'blank' || pending || (missing && !round.holes)));
      slot.classList.toggle('is-right', restored && slot.classList.contains('will-appear'));
      slot.setAttribute('aria-label', slot.disabled ? slot.firstElementChild.alt : 'Вернуть исчезнувшие картинки');
    });
    const automatic = value === 'memorize' && round.timing === 'automatic';
    action.disabled = value === 'blank' || automatic || (restored && final);
    action.textContent = { memorize: 'Я запомнил!', blank: 'Запоминаем…', recall: 'Проверить себя', restored: 'Далее' }[value];
    action.hidden = restored && final;
    const showQuestion = grid.dataset.mode === 'appear' || task.missingMode !== undefined || round.mode !== undefined;
    const question = showQuestion && value === 'recall' ? missingModes[grid.dataset.mode] : '';
    waiting.textContent = automatic ? `Время запоминания: ${round.seconds} сек.` : question;
    waiting.classList.toggle('is-hidden', !waiting.textContent);
  }

  function conceal() {
    if (phase !== 'memorize') return;
    clearTimeout(timer);
    setPhase('blank');
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    timer = setTimeout(() => {
      setPhase('recall');
      action.focus();
    }, reduceMotion ? 1000 : 1150);
  }

  function restore() {
    if (phase !== 'recall') return;
    setPhase('restored');
    (action.hidden ? document.querySelector('#complete') : action).focus();
  }

  function memorize() {
    clearTimeout(timer);
    const thisAttempt = ++attempt;
    setPhase('memorize');
    const { timing, seconds } = rounds[index];
    if (timing === 'automatic') {
      Promise.allSettled(pictures.map(picture => picture.decode())).then(() => {
        if (thisAttempt !== attempt || phase !== 'memorize') return;
        timer = setTimeout(conceal, seconds * 1000);
      });
    }
  }

  const imageUrls = new Map();
  function showRound() {
    const round = rounds[index];
    const indices = round.images.map((_, position) => position);
    const positions = round.shuffle ? shuffle(indices, Math.random) : indices;
    const mode = missingRoundMode(task, round);
    const appear = mode === 'appear' || (mode === 'mixed' && Math.random() < .5);
    grid.dataset.mode = appear ? 'appear' : 'disappear';
    const legacyDefault = 'Назови картинки и запомни их. Что исчезло?';
    const instruction = appear && task.text === legacyDefault ? 'Назови картинки и запомни их.' : task.text;
    prompt.textContent = round.instruction?.trim() ? round.instruction : instruction;
    prompt.hidden = !prompt.textContent.trim();
    const changing = new Set(round.selection === 'random' ? shuffle(indices, Math.random).slice(0, round.count)
      : indices.filter(position => round.images[position].disappear));
    counter.textContent = `Раунд ${index + 1} из ${rounds.length}`;
    grid.classList.toggle('show-holes', !appear && round.holes);
    grid.style.setProperty('--missing-total', positions.length);
    const autoColumns = { 3: 3, 4: 2, 5: 3, 6: 3, 7: 4, 8: 4, 9: 3 };
    grid.style.setProperty('--missing-auto-columns', autoColumns[positions.length] ?? Math.ceil(Math.sqrt(positions.length * 1.6)));
    pictures = [];
    slots = positions.map((position, displayIndex) => {
      const media = round.images[position];
      const slot = document.createElement('button');
      slot.type = 'button';
      slot.className = 'missing-slot';
      slot.style.setProperty('--missing-index', displayIndex);
      slot.classList.toggle(appear ? 'will-appear' : 'will-disappear', changing.has(position));
      slot.addEventListener('click', restore);
      const image = document.createElement('img');
      if (!imageUrls.has(media.image)) imageUrls.set(media.image, mediaUrl(media.image));
      image.src = imageUrls.get(media.image);
      image.alt = media.name;
      image.draggable = false;
      pictures.push(image);
      slot.append(image);
      return slot;
    });
    layout.replaceChildren(...slots);
    memorize();
  }

  action.addEventListener('click', () => {
    if (phase === 'memorize') conceal();
    else if (phase === 'recall') restore();
    else if (phase === 'restored' && index + 1 < rounds.length) {
      index++;
      showRound();
      (action.disabled ? repeat : action).focus();
    }
  });
  repeat.addEventListener('click', memorize);
  showRound();
  return () => {
    attempt++;
    clearTimeout(timer);
  };
}
