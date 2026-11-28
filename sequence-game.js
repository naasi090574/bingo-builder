'use strict';

function mountSequenceTask(task, container, checkButton, mediaUrl, setReady, onAnswer, { poolOrder, equivalentItems, pageSize = Infinity } = {}) {
  const compose = task.type === 'compose';
  const drag = task.method === 'drag';
  const usesSlots = compose || drag;
  const batch = task.check === 'batch';
  const items = task.items;
  const indices = items.map((_, index) => index);
  const answer = compose ? indices.filter(index => !items[index].extra) : indices;
  const shouldShuffle = !compose || task.shuffle !== false;
  const order = poolOrder ?? (shouldShuffle ? shuffle(indices, Math.random) : indices);
  if (!poolOrder && shouldShuffle && order.every((index, position) => index === position)) order.push(order.shift());
  const positions = answer.map(() => null);
  const urls = items.map(item => item.media ? mediaUrl(item.media.image) : null);
  let selected = null;
  let wrong = [];
  let completed = false;
  let feedbackTimer;
  let pointer;
  let ghost;
  let hovered;
  let poolPage = 0;
  let slotsPage = 0;

  const board = document.createElement('div');
  board.className = drag ? 'sequence-board is-drag' : 'sequence-board';
  board.classList.toggle('has-pictures', urls.some(Boolean));
  if (compose) {
    const widest = items.reduce((length, item) => Math.max(length, item.text.trim().length), 0);
    const limit = widest > 14 ? 5 : widest > 6 || urls.some(Boolean) ? 7 : 10;
    const columns = count => Math.ceil(count / Math.ceil(count / limit));
    const visibleAnswers = Math.min(answer.length, pageSize);
    const visibleItems = Math.min(items.length, pageSize);
    const answerColumns = columns(visibleAnswers);
    const poolColumns = columns(visibleItems);
    board.style.setProperty('--compose-answer-columns', answerColumns);
    board.style.setProperty('--compose-pool-columns', poolColumns);
    board.style.setProperty('--compose-rows',
      Math.ceil(visibleAnswers / answerColumns) + Math.ceil(visibleItems / poolColumns));
  }
  board.style.setProperty('--sequence-preferred-columns', items.length <= 5 ? items.length : Math.ceil(items.length / 2));
  board.dataset.rows = items.length <= 5 ? '1' : '2';
  const feedback = document.createElement('p');
  feedback.className = 'choice-feedback';
  feedback.setAttribute('role', 'status');
  const followUpText = compose ? task.followUp?.trim() : '';
  const followUp = followUpText ? document.createElement('p') : null;
  if (followUp) {
    followUp.className = 'task-text compose-follow-up';
    followUp.setAttribute('role', 'status');
    followUp.textContent = followUpText;
    followUp.hidden = true;
  }

  function matches(index, position) {
    const expectedIndex = answer[position];
    if (index === expectedIndex) return true;
    if (index === null) return false;
    const expected = items[expectedIndex];
    const actual = items[index];
    if (equivalentItems) return equivalentItems(actual, expected);
    const sameImage = (!actual.media && !expected.media)
      || (actual.media?.imageKey && actual.media.imageKey === expected.media?.imageKey);
    return sameImage && actual.text.trim() === expected.text.trim();
  }

  function makeCard(index, position = null) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'choice-option sequence-card';
    button.dataset.item = index;
    const item = items[index];
    if (urls[index]) {
      const image = document.createElement('img');
      image.src = urls[index];
      image.alt = item.text.trim() ? '' : item.media.name;
      image.draggable = false;
      button.append(image);
    }
    if (item.text.trim()) {
      const text = document.createElement('span');
      text.textContent = item.text;
      button.append(text);
    }
    if (!usesSlots && position !== null) {
      const number = document.createElement('span');
      number.className = 'sequence-number';
      number.textContent = position + 1;
      button.append(number);
    }
    if (wrong.includes(index)) button.classList.add('is-wrong');
    if (completed) button.classList.add('is-right');
    button.setAttribute('aria-pressed', String(usesSlots ? selected === index : position !== null));
    button.setAttribute('aria-disabled', String(completed));
    if (position !== null) {
      button.setAttribute('aria-label', `${position + 1}. ${item.text.trim() || item.media.name}`);
    }
    return button;
  }

  function grid(className) {
    const element = document.createElement('div');
    element.className = `sequence-grid ${className}`;
    return element;
  }

  function navigation(label, page, count, changePage) {
    const pages = Math.ceil(count / pageSize);
    if (pages <= 1) return [];
    const bar = document.createElement('nav');
    bar.className = 'compose-pagination';
    bar.setAttribute('aria-label', label);
    const marker = document.createElement('span');
    marker.textContent = `${label}: ${page + 1} из ${pages}`;
    for (const [direction, symbol, name] of [[-1, '←', 'Предыдущая страница'], [1, '→', 'Следующая страница']]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'task-action';
      button.textContent = symbol;
      button.setAttribute('aria-label', `${name} — ${label}`);
      const target = page + direction;
      button.disabled = target < 0 || target >= pages;
      button.addEventListener('click', () => {
        changePage(target);
        render();
        const buttons = board.querySelectorAll(`nav[aria-label="${label}"] button`);
        const preferred = direction < 0 ? 0 : 1;
        const focusTarget = buttons[preferred]?.disabled ? buttons[1 - preferred] : buttons[preferred];
        focusTarget?.focus();
      });
      bar.append(button);
      if (direction < 0) bar.append(marker);
    }
    return [bar];
  }

  function render() {
    const active = board.contains(document.activeElement) ? document.activeElement : null;
    board.classList.toggle('is-complete', completed);
    const pool = grid('sequence-pool');
    pool.dataset.return = '';
    pool.setAttribute('role', 'group');
    pool.setAttribute('aria-label', 'Элементы последовательности');
    if (!usesSlots || !completed) {
      const available = usesSlots ? order.filter(index => !positions.includes(index)) : (completed ? positions : order);
      poolPage = Math.max(0, Math.min(poolPage, Math.ceil(available.length / pageSize) - 1));
      const start = Number.isFinite(pageSize) ? poolPage * pageSize : 0;
      for (const index of available.slice(start, start + pageSize)) {
        const position = positions.indexOf(index);
        if (usesSlots && position >= 0) continue;
        pool.append(makeCard(index, position < 0 ? null : position));
      }
    }
    if (usesSlots) {
      const slots = grid('sequence-slots');
      slots.setAttribute('role', 'group');
      slots.setAttribute('aria-label', compose ? 'Составленный ответ' : 'Порядок элементов');
      const firstSlot = Number.isFinite(pageSize) ? slotsPage * pageSize : 0;
      positions.slice(firstSlot, firstSlot + pageSize).forEach((index, offset) => {
        const position = firstSlot + offset;
        const slot = document.createElement('div');
        slot.className = 'sequence-slot';
        slot.dataset.slot = position;
        if (index !== null) slot.append(makeCard(index, position));
        else {
          const empty = document.createElement('button');
          empty.type = 'button';
          empty.className = 'sequence-empty';
          empty.setAttribute('aria-label', `Ячейка ${position + 1}`);
          slot.append(empty);
        }
        const number = document.createElement('span');
        number.className = 'sequence-number';
        number.setAttribute('aria-hidden', 'true');
        number.textContent = position + 1;
        slot.append(number);
        slots.append(slot);
      });
      const slotNav = navigation('Ячейки', slotsPage, positions.length, page => { slotsPage = page; });
      if (completed) board.replaceChildren(...slotNav, slots);
      else {
        const returnButton = document.createElement('button');
        returnButton.className = 'sequence-return';
        returnButton.type = 'button';
        returnButton.dataset.return = '';
        returnButton.textContent = 'Вернуть в список';
        returnButton.hidden = selected === null || !positions.includes(selected);
        if (compose) {
          const remaining = order.length - positions.filter(index => index !== null).length;
          const poolNav = navigation('Элементы', poolPage, remaining, page => { poolPage = page; });
          board.replaceChildren(...slotNav, slots, ...poolNav, pool, returnButton);
        }
        else board.replaceChildren(pool, slots, returnButton);
      }
    } else board.replaceChildren(pool);
    if (active?.dataset.item !== undefined) {
      board.querySelector(`[data-item="${active.dataset.item}"]`)?.focus({ preventScroll: true });
    } else if (active?.parentElement?.dataset.slot !== undefined) {
      board.querySelector(`[data-slot="${active.parentElement.dataset.slot}"] button`)?.focus({ preventScroll: true });
    }
    checkButton.hidden = !batch || completed;
    checkButton.disabled = positions.includes(null);
    setReady(completed);
  }

  function reportMistake(indices) {
    wrong = indices;
    feedback.textContent = 'Попробуй ещё раз.';
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      wrong = [];
      for (const card of board.querySelectorAll('.is-wrong')) card.classList.remove('is-wrong');
    }, 650);
  }

  function verify() {
    if (positions.includes(null)) return;
    const misplaced = positions.filter((index, position) => !matches(index, position));
    if (misplaced.length) reportMistake(misplaced);
    else {
      completed = true;
      feedback.textContent = followUp ? '' : 'Верно!';
      if (followUp) followUp.hidden = false;
    }
  }

  function change() {
    feedback.textContent = '';
    wrong = [];
    clearTimeout(feedbackTimer);
  }

  function choose(index) {
    const current = positions.indexOf(index);
    const next = positions.indexOf(null);
    change();
    if (!batch && current < 0) onAnswer(matches(index, next));
    if (current >= 0) {
      if (batch) {
        positions.splice(current, 1);
        positions.push(null);
      } else positions.fill(null, current);
    } else if (!batch && !matches(index, next)) reportMistake([index]);
    else positions[next] = index;
    if (!batch) verify();
    render();
  }

  function move(index, destination) {
    const source = positions.indexOf(index);
    selected = null;
    if (source !== destination) {
      change();
      if (source >= 0) positions[source] = destination < 0 ? null : positions[destination];
      if (destination >= 0) positions[destination] = index;
      if (!batch) {
        const misplaced = [source, destination].filter(position => position >= 0
          && positions[position] !== null && !matches(positions[position], position));
        if (destination >= 0) onAnswer(!misplaced.length);
        if (misplaced.length) reportMistake(misplaced.map(position => positions[position]));
        verify();
      }
    }
    render();
  }

  board.addEventListener('click', event => {
    if (completed) return;
    const card = event.target.closest('[data-item]');
    const slot = event.target.closest('[data-slot]');
    if (!usesSlots) {
      if (card) choose(Number(card.dataset.item));
    } else if (compose && !drag && card && !slot) {
      const destination = positions.indexOf(null);
      if (destination >= 0) {
        if (Number.isFinite(pageSize)) slotsPage = Math.floor(destination / pageSize);
        move(Number(card.dataset.item), destination);
      } else if (selected !== null) move(Number(card.dataset.item), positions.indexOf(selected));
    } else if (compose && !drag && slot && card && selected === Number(card.dataset.item)) {
      move(selected, -1);
    } else if (selected !== null && slot && selected !== Number(card?.dataset.item)) {
      move(selected, Number(slot.dataset.slot));
    } else if (selected !== null && event.target.closest('[data-return]') && !card) {
      move(selected, -1);
    } else if (card) {
      const index = Number(card.dataset.item);
      selected = selected === index ? null : index;
      render();
    }
  });

  if (drag) {
    function targetAt(event) {
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-slot], [data-return]');
      return board.contains(target) ? target : null;
    }

    function endPointer() {
      pointer = null;
      ghost?.remove();
      ghost = null;
      hovered?.classList.remove('is-target');
      hovered = null;
    }

    board.addEventListener('pointerdown', event => {
      const card = event.target.closest('[data-item]');
      if (completed || !card || event.button !== 0 || !event.isPrimary) return;
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, card };
    });
    board.addEventListener('pointermove', event => {
      if (pointer?.id !== event.pointerId) return;
      if (!ghost) {
        if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < 8) return;
        const bounds = pointer.card.getBoundingClientRect();
        ghost = pointer.card.cloneNode(true);
        ghost.classList.add('sequence-ghost');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.tabIndex = -1;
        delete ghost.dataset.item;
        ghost.style.width = `${bounds.width}px`;
        ghost.style.height = `${bounds.height}px`;
        board.append(ghost);
        board.setPointerCapture(event.pointerId);
      }
      ghost.style.left = `${event.clientX}px`;
      ghost.style.top = `${event.clientY}px`;
      hovered?.classList.remove('is-target');
      hovered = targetAt(event);
      hovered?.classList.add('is-target');
    });
    board.addEventListener('pointerup', event => {
      if (pointer?.id !== event.pointerId) return;
      const target = ghost ? targetAt(event) : null;
      const index = Number(pointer.card.dataset.item);
      endPointer();
      if (target) move(index, Number(target.dataset.slot ?? -1));
    });
    board.addEventListener('pointerleave', () => { if (!ghost) endPointer(); });
    board.addEventListener('pointercancel', endPointer);
    board.addEventListener('lostpointercapture', endPointer);
  }

  function check() {
    verify();
    onAnswer(completed);
    render();
  }

  container.append(board, feedback);
  if (followUp) container.append(followUp);
  checkButton.addEventListener('click', check);
  render();
  return () => {
    clearTimeout(feedbackTimer);
    checkButton.removeEventListener('click', check);
  };
}

function mountComposeTask(task, container, checkButton, mediaUrl, setReady, onAnswer) {
  const configured = composeTaskRounds(task);
  const rounds = task.roundOrder === 'random' ? shuffle(configured, Math.random) : configured;
  const counter = document.createElement('p');
  counter.className = 'compose-round-counter';
  counter.setAttribute('role', 'status');
  const instruction = document.createElement('p');
  instruction.className = 'task-text compose-round-instruction';
  const sample = document.createElement('img');
  sample.className = 'compose-round-sample';
  const stage = document.createElement('div');
  stage.className = 'compose-round-stage';
  const next = document.createElement('button');
  next.type = 'button';
  next.className = 'task-action compose-next-round';
  next.textContent = 'Далее';
  container.append(counter, instruction, sample, stage, next);
  const urls = new Map();
  let disposeRound;
  let index = 0;

  function roundMediaUrl(blob) {
    if (!urls.has(blob)) urls.set(blob, mediaUrl(blob));
    return urls.get(blob);
  }

  function showRound() {
    disposeRound?.();
    stage.replaceChildren();
    const round = rounds[index];
    const final = index === rounds.length - 1;
    counter.textContent = `Раунд ${index + 1} из ${rounds.length}`;
    instruction.textContent = round.instruction;
    instruction.hidden = !round.instruction.trim();
    sample.hidden = !round.sample;
    if (round.sample) {
      sample.src = roundMediaUrl(round.sample.image);
      sample.alt = round.sample.name;
    } else sample.removeAttribute('src');
    next.hidden = true;
    setReady(false);
    // Keep existing short layouts; give long exercises separately navigable sets of cards and slots.
    const pageSize = round.items.length > (task.rounds ? 16 : 20) ? 12 : Infinity;
    stage.classList.toggle('is-paged', Number.isFinite(pageSize));
    disposeRound = mountSequenceTask({ ...task, ...round }, stage, checkButton, roundMediaUrl, correct => {
      next.hidden = !correct || final;
      setReady(correct && final);
    }, onAnswer, { pageSize });
  }

  next.addEventListener('click', () => {
    index++;
    showRound();
    stage.querySelector('.sequence-pool button')?.focus();
  });
  showRound();
  return () => disposeRound?.();
}
