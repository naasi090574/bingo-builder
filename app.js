'use strict';

const boards = document.querySelector('#boards');
const drawSlot = document.querySelector('#draw-slot');
const drawButton = document.querySelector('#draw');
const status = document.querySelector('#status');
const victoryRule = document.querySelector('#victory-rule');
const gameParams = new URLSearchParams(window.location.search);
const savedProjectId = gameParams.get('project');
const publishedGameId = gameParams.get('published');
let settings = readGameSettings(gameParams);
const playerNames = [settings.player1, settings.player2];
const task = document.querySelector('#task');
const taskText = document.querySelector('#task-text');
const taskBody = document.querySelector('#task-body');
const taskImages = document.querySelector('#task-images');
const taskAudio = document.querySelector('#task-audio');
const choiceArea = document.querySelector('#task-choice');
const taskComplete = document.querySelector('#complete');
const oralRoundNext = document.querySelector('#oral-round-next');
const oralRoundCounter = document.querySelector('#oral-round-counter');
const taskPreviewClose = document.querySelector('#close-task-preview');
const interactiveTasks = {
  choice: { label: 'Выбери правильный ответ', mount: (...args) => mountChoiceRounds(...args) },
  odd: { label: 'Найди лишнее', mount: (...args) => mountOddTask(...args) },
  sorting: { label: 'Рассортируй по группам', mount: (...args) => mountSortingTask(...args) },
  pairs: { label: 'Соедини пары', mount: (...args) => mountPairsTask(...args) },
  count: { label: 'Посчитай', mount: (...args) => mountCountTask(...args) },
  reveal: { label: 'Открой картинку', mount: (...args) => mountRevealTask(...args) },
  magic: { label: 'Волшебное превращение', mount: (...args) => mountMagicTask(...args) },
  double: { label: 'Найди дубль', mount: (...args) => mountDoubleTask(...args) },
  missing: { label: missingTaskTitle, mount: (...args) => mountMissingTask(...args) },
  memory: { label: 'Запомни порядок', mount: (...args) => mountMemoryTask(...args) },
  sequence: { label: 'Восстанови последовательность', mount: (...args) => mountSequenceTask(...args) },
  compose: { label: 'Собери слово или предложение', mount: (...args) => mountComposeTask(...args) },
};
const choiceCheckButton = document.querySelector('#check-choice');
let disposeInteractiveTask;
let taskUrls = [];
let previewingTask = false;
let displayedTaskId;
let interactiveTask = false;
let taskReady = false;
let gameTasks = initialTaskLibrary();
let receivedTaskUpdate = false;
let game;
let missTimer;
let announcedWinner = null;
let gameLibraryReady = false;
let cardLibrary = initialCardLibrary();
let gameImageUrls = [];
let receivedCardUpdate = false;
let tokenSettings = normalizeTokenSettings();
let tokenImageUrls = [];
let receivedTokenUpdate = false;
const avatarUrls = [null, null];
let receivedSoundUpdate = false;

function applyTokens(settings) {
  tokenSettings = normalizeTokenSettings(settings);
  for (const url of tokenImageUrls) if (url) URL.revokeObjectURL(url);
  tokenImageUrls = [0, 1].map(player => {
    const { shape, image } = playerToken(tokenSettings, player);
    return shape === 'custom' && !publishedMedia.has(image) ? URL.createObjectURL(image) : null;
  });
  if (game) render();
}

function applyCardLibrary(library) {
  if (!Array.isArray(library?.cards)) return;
  cardLibrary = library;
  gameLibraryReady = true;
  restart();
}


const publishedCardUrls = new WeakMap();
const cardImageSources = new WeakMap();
const preparedPublishedTasks = new WeakMap();

function publishedCardUrl(image) {
  if (!publishedCardUrls.has(image)) {
    publishedCardUrls.set(image, loadPublishedMedia(image).then(blob => URL.createObjectURL(blob)).catch(error => {
      publishedCardUrls.delete(image);
      throw error;
    }));
  }
  return publishedCardUrls.get(image);
}

function preparePublishedTask(content) {
  if (!content || typeof content !== 'object') return Promise.resolve(content);
  if (!preparedPublishedTasks.has(content)) {
    const ready = Promise.all([loadTaskComponent(content.type), loadPublishedMedia(content)])
      .then(([, materialized]) => materialized).catch(error => {
        preparedPublishedTasks.delete(content);
        throw error;
      });
    preparedPublishedTasks.set(content, ready);
  }
  return preparedPublishedTasks.get(content);
}

function prefetchPublishedTask() {
  if (publishedGameId !== null && game && !game.canDraw && !game.outcome) {
    const upcoming = game.pending ? game.taskDeck.at(-1) : game.nextTask();
    preparePublishedTask(upcoming).catch(() => {});
  }
}

function openPendingTask(current, pending) {
  delete status.dataset.message;
  status.textContent = 'Загружаем задание…';
  const ready = publishedGameId !== null ? preparePublishedTask(pending.task)
    : loadTaskComponent(pending.task.type).then(() => pending.task);
  ready.then(content => {
    if (current !== game || game.pending !== pending) return;
    showTask(content);
    playGameSounds('match', 'taskOpen');
    prefetchPublishedTask();
  }).catch(() => {
    if (current !== game || game.pending !== pending) return;
    const retry = document.createElement('button');
    retry.className = 'reset';
    retry.textContent = 'Повторить загрузку задания';
    retry.addEventListener('click', () => openPendingTask(current, pending));
    status.replaceChildren(retry);
  });
}

function cardImage(card) {
  const image = document.createElement('img');
  if (publishedMedia.has(card.image)) {
    const source = publishedCardUrl(card.image).then(url => { image.src = url; });
    cardImageSources.set(image, source);
    source.catch(() => {});
  } else image.src = card.image;
  image.alt = card.label;
  image.draggable = false;
  return image;
}

function cardContent(card) {
  if (!card.text) return cardImage(card);
  const content = document.createElement('span');
  content.className = card.image ? 'card-content has-caption' : 'card-content';
  if (card.image) content.append(cardImage(card));
  const text = document.createElement('span');
  text.className = 'card-text';
  text.textContent = card.text;
  text.title = card.text;
  text.style.setProperty('--text-scale', Math.min(0.48, 2 / Math.sqrt(card.text.length)));
  content.append(text);
  return content;
}

function renderBoardAvatar(heading, player) {
  heading.querySelector('.board-avatar-slot')?.remove();
  const url = avatarModes['avatar' + (player + 1) + 'Mode'] === 'custom' ? null : avatarUrls[player];
  heading.classList.toggle('has-avatar', Boolean(url));
  if (!url) return;

  const slot = document.createElement('span');
  slot.className = 'board-avatar-slot';
  const frame = document.createElement('span');
  frame.className = 'board-avatar';
  const image = document.createElement('img');
  image.alt = '';
  image.src = url;
  frame.append(image);
  slot.append(frame);
  heading.append(slot);
}

function applyAvatars(avatars) {
  avatarUrls.forEach((url, player) => {
    if (url) URL.revokeObjectURL(url);
    const image = avatars?.[player]?.image;
    avatarUrls[player] = image instanceof Blob ? URL.createObjectURL(image) : null;
    const heading = boards.children[player]?.querySelector('.board-heading');
    if (heading) renderBoardAvatar(heading, player);
  });
  updateAvatars(avatarModes);
  applyLayout(positions, editingLayout, editSession);
}

// A deal owns its DOM nodes. Turns only change state and the newly marked cell.
const boardViews = new WeakMap();
function createBoard(cells, player) {
  const board = boards.children[player] ?? document.createElement('section');
  board.className = `board player-${player + 1}`;
  board.setAttribute('aria-labelledby', `player-${player + 1}`);
  const heading = document.createElement('div');
  heading.className = 'board-heading';
  const title = document.createElement('h2');
  title.id = `player-${player + 1}`;
  title.textContent = playerNames[player];
  const badge = document.createElement('span');
  badge.className = 'badge';
  const identity = document.createElement('div');
  identity.className = 'board-identity';
  identity.append(title, badge);
  heading.append(identity);
  renderBoardAvatar(heading, player);

  const grid = document.createElement('div');
  grid.className = 'grid';
  grid.style.setProperty('--size', game.size);
  const buttons = cells.map((cell, index) => {
    const button = document.createElement('button');
    button.className = 'cell';
    button.dataset.captionCard = cell.card.id;
    button.type = 'button';
    button.dataset.cardId = cell.card.id;
    button.append(cardContent(cell.card));
    button.addEventListener('click', () => choose(button, player, index));
    grid.append(button);
    return button;
  });
  const cellsArea = document.createElement('div');
  cellsArea.className = 'board-cells';
  cellsArea.append(grid);
  board.replaceChildren(heading, cellsArea);
  if (!board.parentElement) boards.append(board);
  const view = { board, badge, buttons, chips: [] };
  boardViews.set(cells, view);
  return view;
}

function renderBoard(cells, player, newMark) {
  const {board, badge, buttons, chips} = boardViews.get(cells) ?? createBoard(cells, player);
  const {outcome} = game;
  const active = (outcome?.winner ?? game.player) === player;
  board.classList.toggle('active', active);
  board.classList.toggle('waiting', !active);
  const text = active ? 'Сейчас ходит' : 'Ожидает ход';
  if (badge.textContent !== text) badge.textContent = text;
  const winning = outcome && (outcome.winner === null || outcome.winner === player);
  const config = playerToken(tokenSettings, player);
  cells.forEach((cell, index) => {
    const button = buttons[index];
    const disabled = !active || !game.drawn || cell.marked || Boolean(outcome);
    if (button.disabled !== disabled) button.disabled = disabled;
    button.classList.toggle('winning', Boolean(winning && outcome.cells.includes(index)));
    if (!cell.marked || chips[index] === config) return;
    chips[index] = config;
    button.querySelector('.chip')?.remove();
    if (config.placement === 'replace') button.replaceChildren();
    else if (!button.firstChild) button.append(cardContent(cell.card));
    const animate = newMark?.player === player && newMark.index === index;
    const token = createToken(config, tokenImageUrls[player], animate);
    if (config.shape === 'custom' && publishedMedia.has(config.image)) {
      publishedCardUrl(config.image).then(url => { token.querySelector('img').src = url; }).catch(() => {});
    }
    button.append(token);
    delete button.dataset.cardId;
    button.setAttribute('aria-label', 'Закрыто фишкой: ' + (cell.card.label || cell.card.text));
  });
}

let visibleCard;
function render(newMark) {
  document.body.classList.toggle('game-finished', Boolean(game.outcome));
  game.boards.forEach((cells, player) => renderBoard(cells, player, newMark));
  const card = game.drawn ?? game.lastMiss;
  if (visibleCard !== card || !drawSlot.firstChild) {
    visibleCard = card;
    drawSlot.dataset.captionCard = card?.id ?? '';
    if (card) drawSlot.replaceChildren(cardContent(card));
    else {
      const placeholder = document.createElement('span');
      placeholder.className = 'placeholder';
      placeholder.setAttribute('aria-hidden', 'true');
      placeholder.textContent = '?';
      drawSlot.replaceChildren(placeholder);
    }
  }
  drawButton.disabled = !game.canDraw;
  if (game.outcome) {
    const { winner } = game.outcome;
    status.dataset.message = winner === null ? 'tie' : 'win';
    status.textContent = winner === null ? 'Ничья! Оба игрока закрыли всё поле.'
      : `Победа — ${playerNames[winner]}!`;
  } else if (settings.clearCardOnTurn && !game.drawn) {
    status.dataset.message = game.lastMiss ? 'clearMiss' : 'clearDraw';
    status.textContent = game.lastMiss ? 'Совпадения нет. Достань карточку.' : 'Достань карточку.';
  } else if (game.lastMiss) {
    status.dataset.message = 'miss';
    status.textContent = `Совпадения нет. Ход переходит игроку «${playerNames[game.player]}».`;
  } else if (!game.drawn) {
    status.dataset.message = 'draw';
    status.textContent = `${playerNames[game.player]}, достань карточку.`;
  } else {
    status.textContent = searchMessage();
  }
  const winner = game.outcome?.winner;
  if (winner != null && winner !== announcedWinner) {
    announcedWinner = winner;
    playGameSounds('win');
  }
  window.victoryEffects?.sync(game.outcome);
}

function renderAfterMove(previousPlayer, newMark) {
  render(newMark);
  if (!game.outcome && previousPlayer !== game.player) drawButton.focus();
}

function searchMessage(wrong = false) {
  const available = game.hasOpenCard(game.drawn);
  status.dataset.message = (game.drawn.text ? 'card' : 'image') + (!available ? 'Absent' : wrong ? 'Wrong' : 'Find');
  if (game.drawn.text) {
    if (!available) return 'Этой карточки нет на твоём поле. Достань следующую.';
    return wrong ? 'Попробуй ещё раз. Найди такую же карточку.' : 'Найди такую же карточку на своём поле.';
  }
  if (!available) return 'Этой картинки нет на твоём поле. Достань следующую.';
  return wrong ? 'Попробуй ещё раз. Найди такую же картинку.' : 'Найди такую же картинку на своём поле.';
}

function clearTaskMedia() {
  oralRoundCounter.hidden = true;
  oralRoundNext.hidden = true;
  oralRoundNext.onclick = null;
  disposeInteractiveTask?.();
  disposeInteractiveTask = undefined;
  choiceArea.replaceChildren();
  choiceArea.hidden = true;
  choiceCheckButton.hidden = true;
  const type = task.dataset.interactiveType;
  if (type) {
    task.classList.remove(`has-${type}`);
    delete task.dataset.interactiveType;
  }
  taskAudio.pause();
  if (taskAudio.hasAttribute('src')) {
    taskAudio.removeAttribute('src');
    taskAudio.load();
  }
  taskImages.replaceChildren();
  for (const url of taskUrls) URL.revokeObjectURL(url);
  taskUrls = [];
}

function taskMediaUrl(blob) {
  const url = URL.createObjectURL(blob);
  taskUrls.push(url);
  return url;
}

function applyIndividualTaskAppearance({ typography, design, useGeneralAppearance } = {}) {
  if (useGeneralAppearance === true) {
    typography = undefined;
    design = undefined;
  }
  for (const [group, [, fields]] of Object.entries(taskAppearanceGroups)) {
    for (const [key, field] of Object.entries(fields)) {
      if (!field) continue;
      const name = `--task-custom-${group}-${key}`;
      const value = taskAppearanceValue(field, design?.[group]?.[key]);
      if (key === 'doubleShape') {
        if (value) task.dataset.doubleAreaShape = value;
        else delete task.dataset.doubleAreaShape;
      } else if (key === 'shape') {
        if (value) task.dataset[`highlight${group}`] = value;
        else delete task.dataset[`highlight${group}`];
      } else if (value) task.style.setProperty(name, value);
      else task.style.removeProperty(name);
    }
    task.toggleAttribute(`data-custom-${group}`, Boolean(design?.[group]));
  }
  const promptTypography = typography?.task;
  const explicitWeight = ['normal', 'bold'].includes(promptTypography?.Weight);
  applyLabelEffects(task.style, '--individual-task-', field => promptTypography?.[field],
    explicitWeight ? promptTypography.Font : undefined);
  for (const key of individualTaskTypographyKeys) {
    for (const field of ['Font', 'Size', 'Color', 'Spacing']) {
      const property = `--individual-${key}-${field.toLowerCase()}`;
      const value = typographyValue(key, field, typography?.[key]?.[field]);
      if (value) task.style.setProperty(property, value);
      else task.style.removeProperty(property);
    }
  }
}

let previewRequest = 0;
async function previewLocalTask(content) {
  const request = ++previewRequest;
  try {
    await loadTaskComponent(content?.type);
  } catch (error) {
    if (request === previewRequest) console.warn(error);
    return;
  }
  if (request === previewRequest && (!task.open || previewingTask)) showTask(content, true);
}

function showTask(content, preview = false, progress) {
  clearTaskMedia();
  previewingTask = preview;
  displayedTaskId = content?.id;
  setTaskSoundOpen(true);
  applyIndividualTaskAppearance(content);
  const oralRounds = content?.type === 'oral' ? oralTaskRounds(content) : null;
  const rounds = progress?.rounds ?? (oralRounds && content.previewRound == null && content.roundOrder === 'random' ? shuffle(oralRounds, Math.random) : oralRounds);
  const roundIndex = progress?.index ?? (preview ? content?.previewRound : undefined) ?? 0;
  const current = rounds ? rounds[roundIndex] : content;
  const nextOralRound = Boolean(rounds && roundIndex + 1 < rounds.length);
  taskText.textContent = typeof current === 'string' ? current : current?.text ?? '';
  taskText.hidden = !taskText.textContent.trim();
  const choiceRounds = content?.type === 'choice';
  for (const item of choiceRounds ? [] : current?.images ?? []) {
    const image = document.createElement('img');
    image.src = taskMediaUrl(item.image);
    image.alt = item.name;
    taskImages.append(image);
  }
  taskImages.hidden = !taskImages.childElementCount;
  if (!choiceRounds && current?.audio) {
    taskAudio.src = taskMediaUrl(current.audio.file);
  }
  taskAudio.hidden = choiceRounds || !current?.audio;
  const type = content?.type;
  if (type === 'compose' || type === 'reveal') choiceArea.before(taskAudio);
  else if (taskAudio.parentElement === taskBody) taskBody.after(taskAudio);
  const interactive = Object.hasOwn(interactiveTasks, type) ? interactiveTasks[type] : null;
  interactiveTask = Boolean(interactive);
  if (interactive) {
    task.dataset.interactiveType = type;
    task.classList.add(`has-${type}`);
  }
  task.setAttribute('aria-label', interactive?.label ?? 'Устное задание');
  setTaskReady(!interactiveTask && !nextOralRound);
  if (rounds?.length > 1) {
    oralRoundCounter.textContent = `Раунд ${roundIndex + 1} из ${rounds.length}`;
    oralRoundCounter.hidden = false;
    oralRoundNext.hidden = !nextOralRound;
    if (nextOralRound) {
      taskPreviewClose.hidden = !preview;
      oralRoundNext.onclick = () => {
        showTask(content, preview, { rounds, index: roundIndex + 1 });
        (oralRoundNext.hidden ? taskComplete : oralRoundNext).focus();
      };
    }
  }
  if (interactive) {
    choiceArea.hidden = false;
    disposeInteractiveTask = interactive.mount(content, choiceArea, choiceCheckButton, taskMediaUrl, setTaskReady,
      correct => playGameSounds(correct ? 'taskRight' : 'taskWrong'), taskText);
  }
  taskBody.hidden = taskText.hidden && taskImages.hidden && choiceArea.hidden;
  if (!task.open) task.showModal();
  taskBody.scrollTop = 0;
}

function replaceGameTasks(tasks) {
  gameTasks = tasks;
  if (game) {
    game.tasks = tasks;
    game.taskDeck = [];
  }
}

function choose(button, player, index) {
  const result = game.choose(player, index);
  if (result === 'wrong') {
    button.classList.remove('shake');
    void button.offsetWidth;
    button.classList.add('shake');
    status.textContent = searchMessage(true);
    playGameSounds('miss');
  }
  if (result === 'task') {
    if (publishedGameId !== null || Object.hasOwn(interactiveTasks, game.pending.task?.type)) {
      openPendingTask(game, game.pending);
      return;
    }
    showTask(game.pending.task);
    playGameSounds('match', 'taskOpen');
  }
  if (result === 'marked') {
    const resultSound = game.outcome ? []
      : player !== game.player ? ['turn'] : [];
    playGameSounds('match', 'token', ...resultSound);
    renderAfterMove(player, { player, index });
    if (game.outcome) document.querySelector('#reset').focus();
  }
}

function restart() {
  document.body.classList.remove('game-finished');
  visibleCard = undefined;
  clearTimeout(missTimer);
  previewRequest++;
  announcedWinner = null;
  window.victoryEffects?.reset();
  resetGameSounds();
  if (task.open && !previewingTask) task.close();
  for (const url of gameImageUrls) URL.revokeObjectURL(url);
  gameImageUrls = [];
  const { size, order, victory, missedDraw, tasksEnabled } = settings;
  const reset = document.querySelector('#reset');
  const uniqueCount = uniqueCards(cardLibrary.cards).length;
  reset.disabled = uniqueCount < size ** 2;
  victoryRule.disabled = reset.disabled;
  renderVictoryRule(victory);
  if (reset.disabled) {
    game = null;
    boards.replaceChildren();
    drawSlot.replaceChildren();
    drawButton.disabled = true;
    delete status.dataset.message;
    status.textContent = cardShortage(uniqueCount, size);
    return;
  }
  const cards = cardLibrary.cards.map(card => {
    if (!(card.image instanceof Blob) || publishedMedia.has(card.image)) return card;
    const image = URL.createObjectURL(card.image);
    gameImageUrls.push(image);
    return { ...card, image };
  });
  game = new BingoGame({
    ...bingoContent, cards, tasks: gameTasks, size, taskOrder: order, missedDraw, tasksEnabled, clearCardOnTurn: settings.clearCardOnTurn,
    placements: libraryBoards(cardLibrary, size),
  }, victory);
  render();
}

drawButton.addEventListener('click', () => {
  const player = game?.player;
  if (!game?.draw()) return;
  startGameSounds('draw', ...(player !== game.player ? ['turn'] : []));
  renderAfterMove(player);
  if (game.waitingForPass) {
    const current = game;
    missTimer = setTimeout(() => {
      if (game !== current || !current.waitingForPass || current.outcome) return;
      current.finishMiss();
      playGameSounds('turn');
      renderAfterMove(player);
    }, 3000);
    return;
  }
  prefetchPublishedTask();
  if (!game.canDraw) boards.querySelector('.active .cell:not(:disabled)')?.focus();
});

task.addEventListener('cancel', event => {
  if (!previewingTask) event.preventDefault();
});
task.addEventListener('close', () => {
  if (!task.open) {
    clearTaskMedia();
    setTaskSoundOpen(false);
  }
});
function setTaskReady(ready) {
  taskReady = ready;
  taskComplete.hidden = !ready;
  taskComplete.disabled = !ready;
  taskPreviewClose.hidden = !(previewingTask && interactiveTask && !ready);
}

function finishTask() {
  if (!task.open || !taskReady) return;
  if (previewingTask) {
    task.close();
    return;
  }
  if (!game?.pending) return;
  const player = game.player;
  const { index } = game.pending;
  game.completeTask();
  taskAudio.pause();
  task.close();
  const resultSound = game.outcome ? []
    : player !== game.player ? ['turn'] : [];
  playGameSounds('taskComplete', 'token', ...resultSound);
  renderAfterMove(player, { player, index });
  if (game.outcome) document.querySelector('#reset').focus();
}
taskComplete.addEventListener('click', finishTask);
taskPreviewClose.addEventListener('click', () => {
  if (previewingTask) task.close();
});
document.querySelector('#reset').addEventListener('click', () => {
  restart();
  if (game) startGameSounds();
});
initGameSounds();
function renderVictoryRule(mode) {
  victoryRule.value = mode;
  victoryRule.title = victoryLabels[mode];
  syncRuleControl(captionData.rule);
}

victoryRule.addEventListener('change', () => {
  if (!game || !['line', 'full'].includes(victoryRule.value)) return;
  game.setVictoryMode(victoryRule.value);
  renderVictoryRule(game.mode);
  if (game.outcome) {
    clearTimeout(missTimer);
    game.finishMiss();
  }
  render();
});

function renderGameTitle() {
  const heading = document.querySelector('#game-title');
  const visible = settings.showBoardTitle !== 'no' && Boolean(settings.boardTitle);
  document.title = visible ? settings.boardTitle : '';
  if (window.parent !== window) {
    window.parent.postMessage({ type: 'bingo:scene-info', title: document.title }, appearanceOrigin());
  }
  heading.textContent = settings.boardTitle;
  heading.setAttribute('aria-hidden', String(!visible));
}

function renderGameSettings() {
  playerNames[0] = settings.player1;
  playerNames[1] = settings.player2;
  renderGameTitle();
  renderVictoryRule(settings.victory);
}

function applyPreviewSettings(search) {
  const updated = readGameSettings(new URLSearchParams(search));
  if (Object.keys(updated).every(key => updated[key] === settings[key])) return;
  const onlyTitleChanged = Object.keys(updated).every(key =>
    ['title', 'boardTitle', 'showBoardTitle'].includes(key) || updated[key] === settings[key]);
  if (onlyTitleChanged) {
    const heading = document.querySelector('#game-title');
    if (updated.boardTitle !== settings.boardTitle) {
      if (!updated.boardTitle) heading.style.minHeight = `${heading.getBoundingClientRect().height}px`;
      else heading.style.removeProperty('min-height');
    }
    settings = updated;
    renderGameTitle();
    return;
  }
  document.querySelector('#game-title').style.removeProperty('min-height');
  settings = updated;
  if (task.open) task.close();
  renderGameSettings();
  if (gameLibraryReady) restart();
}

renderGameSettings();
const cardSource = window.parent !== window ? window.parent : window.opener;
window.addEventListener('message', event => {
  if (publishedGameId !== null || savedProjectId || !cardSource || event.source !== cardSource || event.origin !== window.origin) return;
  if (event.data?.type === 'bingo:preview-settings' &&
      typeof event.data.search === 'string') {
    applyPreviewSettings(event.data.search);
  }
  if (event.data?.type === 'bingo:avatars') applyAvatars(event.data.avatars);
  if (event.data?.type === 'bingo:tokens') {
    receivedTokenUpdate = true;
    applyTokens(event.data.settings);
  }
  if (event.data?.type === 'bingo:sounds') {
    receivedSoundUpdate = true;
    applyGameSounds(event.data.settings);
  }
  if (event.data?.type === 'bingo:cards') {
    receivedCardUpdate = true;
    applyCardLibrary(event.data.library);
  }
  if (event.data?.type === 'bingo:tasks' && Array.isArray(event.data.tasks)) {
    receivedTaskUpdate = true;
    replaceGameTasks(event.data.tasks);
  }
  if (event.data?.type === 'bingo:preview-task-appearance' && task.open &&
      displayedTaskId && event.data.id === displayedTaskId) {
    applyIndividualTaskAppearance(event.data);
    const { imageSize, magicSizes } = event.data;
    if (Number.isFinite(imageSize)) {
      task.querySelector('.memory-stage')?.style.setProperty('--memory-image-scale', imageSize / 100);
      task.querySelector('.count-objects')?.style.setProperty('--count-image-size', imageSize + '%');
    }
    if (previewingTask && Array.isArray(magicSizes)) task.querySelector('.magic-picture')?.updateSizes?.(magicSizes);
  }
  if (event.data?.type === 'bingo:round-task-draft' &&
      (task.open ? previewingTask && (event.data.open || displayedTaskId === event.data.task.id) : event.data.open)) {
    previewLocalTask(event.data.task);
  }
  if (event.data?.type === 'bingo:open-task-style-preview') {
    const content = event.data.task;
    if (task.open && displayedTaskId === content.id) applyIndividualTaskAppearance(content);
    else if (!task.open || previewingTask) previewLocalTask(content);
  }
  if (event.data?.type === 'bingo:close-task-style-preview') {
    previewRequest++;
    if (task.open && previewingTask && displayedTaskId === event.data.id) task.close();
  }
  if (event.data?.type === 'bingo:preview-task' && (!task.open || previewingTask)) {
    previewLocalTask(event.data.task);
    playGameSounds('taskOpen');
  }
});
function applyProjectGame(data) {
  settings = data.settings;
  renderGameSettings();
  const { values, background, artwork, layout, fonts, captions } = data.appearance;
  applyAppearance({ values, image: background, imageVersion: 1, artwork, layout, fonts, captions });
  applyTokens(data.tokens);
  applyAvatars(data.avatars);
  applyGameSounds(data.sounds);
  replaceGameTasks(data.tasks);
  applyCardLibrary(data.cards);
}

async function prepareBoardFonts(appearance, files) {
  // A fallback font can wrap the draw title and then move the slot by a full line.
  const keys = [...gameLabelKeys, 'activeBadge', 'idleBadge'];
  const families = new Set(keys.map(key => appearance.values[key + 'Font']));
  const pending = [];
  for (const id of families) {
    if (Object.hasOwn(appearanceFonts, id)) {
      pending.push(document.fonts.load('16px ' + appearanceFonts[id].css));
    }
  }
  const builtIn = Promise.allSettled(pending);
  const fonts = (await files).filter(Boolean);
  applyProjectFonts(fonts);
  const custom = fonts.filter(font => families.has(font.id))
    .map(font => loadedProjectFonts.get(font.id)?.loaded);
  // A stalled optional font must not prevent the game from opening.
  let timer;
  await Promise.race([
    Promise.allSettled([builtIn, ...custom]),
    new Promise(resolve => { timer = setTimeout(resolve, 2500); }),
  ]);
  clearTimeout(timer);
  return fonts;
}

async function revealOpeningBoard() {
  if (!game || boards.children.length !== 2) throw new Error(status.textContent);
  const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const cssImages = [activeImageUrl, ...artUrls.values(), ...avatarUrls].filter(Boolean);
  const decoded = [...new Set(cssImages)].map(url => {
    const image = new Image();
    image.src = url;
    return image.decode();
  });
  for (const image of boards.querySelectorAll('img')) {
    decoded.push(Promise.resolve(cardImageSources.get(image)).then(() => image.decode()));
  }
  await Promise.all(decoded);
  // Measure the real scene behind the cover, including labels positioned outside the boards.
  await nextFrame();
  await document.fonts.ready;
  scheduleGameLabelFit();
  await nextFrame();
  await Promise.all([...document.querySelectorAll('.field-caption img')].map(image => image.decode()));
  await nextFrame();
  hideLoadingScreen(true);
}

async function applyPublishedProject(data) {
  const { appearance, avatars, sounds } = data;
  const {loading, ...gameArt} = appearance.artwork ?? {};
  showLoadingScreen(appearance.values);
  if (loading) {
    // The optional cover never delays a warm launch.
    loadPublishedMedia(loading).then(file => {
      if (document.documentElement.classList.contains('starting') && !loadingScreen.querySelector('button')) {
        showLoadingScreen(appearance.values, file, 1);
      }
    }).catch(() => {});
  }
  const openingBackground = appearance.values.backgroundMode === 'image' ?
    loadPublishedMedia(appearance.background).catch(() => null) : Promise.resolve(null);
  const [background, artwork, gameAvatars, fonts] = await Promise.all([
    openingBackground,
    Promise.all(Object.entries(gameArt).map(async ([key,file]) =>
      [key, await loadPublishedMedia(file).catch(() => null)])).then(Object.fromEntries),
    Promise.all(avatars.map(avatar => loadPublishedMedia(avatar).catch(() => null))),
    prepareBoardFonts(appearance, Promise.all((appearance.fonts ?? []).map(font => loadPublishedMedia(font).catch(() => null)))),
  ]);
  applyProjectGame({ ...data, appearance: { ...appearance, background, artwork, fonts }, avatars: gameAvatars });
  await revealOpeningBoard();
  if (!sounds.muted && sounds.master) {
    for (const event of ['start', 'draw', 'win']) {
      const config = sounds.events[event];
      if (config?.enabled && config.volume && config.source === 'custom') {
        loadPublishedMedia(config.upload.file).catch(() => {});
      }
    }
  }
  if (game?.taskOrder === 'sequential') {
    // Warm one task after the opening board has requested its images.
    Promise.allSettled(game.cardsInPlay.filter(card => publishedMedia.has(card.image))
      .map(card => publishedCardUrl(card.image))).then(() => preparePublishedTask(data.tasks[0])).catch(() => {});
  }
}

if (publishedGameId !== null) {
  status.textContent = 'Загружаем опубликованную игру…';
  drawButton.disabled = true;
  const reset = document.querySelector('#reset');
  reset.disabled = true;
  readPublishedProject(publishedGameId, initialPublishedManifest).then(applyPublishedProject).catch(error => {
    const message = loadingScreen.querySelector('p');
    message.textContent = error.message || 'Не удалось загрузить игру.';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Повторить загрузку';
    retry.onclick = () => location.reload();
    message.append(retry);
  });
} else {
  startLocalGame();
}

function startLocalGame() {
  // The board and the editor handshake must not wait on unrelated task downloads.
  if (window.parent !== window) {
    window.parent.postMessage({ type: 'bingo:settings-ready' },
      window.origin === 'null' ? '*' : window.origin);
  }
  cardSource?.postMessage({ type: 'bingo:avatars-ready' }, appearanceOrigin());
  cardSource?.postMessage({ type: 'bingo:tokens-ready' }, window.origin === 'null' ? '*' : window.origin);
  tokenStorage('readonly').then(settings => {
    if (!savedProjectId && !receivedTokenUpdate) applyTokens(settings);
  }).catch(() => {});
  cardSource?.postMessage({ type: 'bingo:sounds-ready' }, window.origin === 'null' ? '*' : window.origin);
  soundStorage().then(settings => {
    if (!savedProjectId && !receivedSoundUpdate) applyGameSounds(settings);
  }).catch(() => {});

  if (savedProjectId) {
    loadLocalProjectStorage().then(() => readProject(savedProjectId)).then(project => {
      if (!project) throw new Error();
      applyProjectGame(project.data);
    }).catch(() => {
      status.textContent = 'Не удалось открыть игру из локальной библиотеки.';
      drawButton.disabled = true;
      document.querySelector('#reset').disabled = true;
    });
  } else {
    const loadTasks = readTaskLibrary().then(tasks => {
      if (!receivedTaskUpdate) replaceGameTasks(tasks);
    }).catch(() => {});
    Promise.all([readCardLibrary(), loadTasks]).then(([library]) => {
      if (!receivedCardUpdate) applyCardLibrary(library);
    }).catch(() => {
      if (!receivedCardUpdate) applyCardLibrary(initialCardLibrary());
    });
  }
}
