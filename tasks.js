'use strict';

function initialTaskLibrary() {
  return bingoContent.tasks.map((text, index) => ({ id: `example-${index}`, type: 'oral', text, images: [], audio: null }));
}

async function readTaskLibrary() {
  const database = await openCardDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction('tasks').objectStore('tasks').get('current');
    request.onsuccess = () => resolve(request.result ?? initialTaskLibrary());
    request.onerror = () => reject(request.error);
  });
}

async function updateTaskLibrary(update) {
  const database = await openCardDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('tasks', 'readwrite');
    const store = transaction.objectStore('tasks');
    let tasks;
    const request = store.get('current');
    request.onsuccess = () => {
      try {
        tasks = update(request.result ?? initialTaskLibrary());
        store.put(tasks, 'current');
      } catch (error) {
        reject(error);
        transaction.abort();
      }
    };
    transaction.oncomplete = () => resolve(tasks);
    transaction.onabort = () => reject(transaction.error);
  });
}

function sameMemoryItem(first, second) {
  return first.text.trim() === second.text.trim() && (
    (!first.media && !second.media) ||
    Boolean(first.media?.imageKey && first.media.imageKey === second.media?.imageKey) ||
    Boolean(first.media?.image && first.media.image === second.media?.image)
  );
}

function validMemoryChain(items) {
  return Array.isArray(items) && items.length >= 2 &&
    items.every(item => item.text.trim() || item.media) &&
    items.some(item => !sameMemoryItem(item, items[0]));
}

function oddTaskRounds(task) {
  return task.rounds ?? [{ options: task.options, followUp: task.followUp ?? '' }];
}

const magicModes = Object.freeze({
  multiply: 'Размножение',
  shrink: 'Уменьшение',
  grow: 'Увеличение',
  merge: 'Из множества предметов в один',
});

function magicUsesCopies(mode) {
  return mode === 'multiply' || mode === 'merge';
}

function validMagicRound(round) {
  if (!round || !Object.hasOwn(magicModes, round.mode) || !round.media) return false;
  if (magicUsesCopies(round.mode)) return Number.isInteger(round.count) && round.count >= 2 && round.count <= 24;
  const { beforeSize, afterSize } = round;
  return [beforeSize, afterSize].every(size => Number.isInteger(size) && size >= 15 && size <= 100) &&
    (round.mode === 'shrink' ? beforeSize > afterSize : beforeSize < afterSize);
}

function choiceTaskRounds(task) {
  const legacyImages = task.images ?? [];
  if (task.rounds == null) return [{
    text: task.text, images: legacyImages, audio: task.audio,
    options: task.options, showQuestion: true, shuffle: Boolean(task.shuffle),
  }];
  if (!Array.isArray(task.rounds) || !legacyImages.length) return task.rounds;
  // Early projects may still have illustrations stored on the task itself.
  return task.rounds.map((round, index) => {
    if (index !== 0 || !round || (round.images != null && !Array.isArray(round.images))) return round;
    return { ...round, images: [...legacyImages, ...(round.images ?? [])] };
  });
}

function composeTaskRounds(task) {
  return task.rounds ?? [{
    items: task.items, instruction: '', sample: null,
    shuffle: task.shuffle !== false, followUp: task.followUp ?? '',
  }];
}

function oralTaskRounds(task) {
  return task.rounds ?? [{ text: task.text, images: task.images ?? [], audio: task.audio }];
}

const missingModes = {
  disappear: 'Что исчезло?',
  appear: 'Что появилось?',
  mixed: 'Смешанный режим',
};
const missingTaskTitle = 'Что исчезло? Что появилось?';

function missingRoundMode(task, round) {
  return round.mode ?? task.missingMode ?? 'disappear';
}

function newMissingRound() {
  return { images: [], count: 1, selection: 'random', timing: 'manual', seconds: 5, holes: true, shuffle: false };
}

function validMissingRound(round) {
  return Boolean(round && Array.isArray(round.images) && round.images.length >= 2 &&
    (round.mode === undefined || Object.hasOwn(missingModes, round.mode)) &&
    ['instruction', 'disappearQuestion', 'appearQuestion'].every(field =>
      round[field] === undefined || typeof round[field] === 'string') &&
    Number.isInteger(round.count) && round.count >= 1 && round.count < round.images.length &&
    ['random', 'fixed'].includes(round.selection) && ['manual', 'automatic'].includes(round.timing) &&
    Number.isInteger(round.seconds) && round.seconds >= 1 && round.seconds <= 600 &&
    typeof round.holes === 'boolean' && typeof round.shuffle === 'boolean' &&
    (round.selection !== 'fixed' || round.images.filter(image => image?.disappear).length === round.count));
}

function doublePrompt(task) {
  const oldDefault = 'Найди общий элемент и нажми на него на обеих карточках.';
  return task.answerMode === undefined && task.text === oldDefault ? 'Найди общий элемент на карточках.' : task.text;
}

function doubleElementReady(element, display) {
  if (!element || typeof element.text !== 'string') return false;
  const hasText = Boolean(element.text.trim());
  return (display === 'images' || hasText) && (display === 'text' || Boolean(element.media));
}

function validDoubleRound(round, size, eligibleIds) {
  if (!round || !Array.isArray(round.left) || !Array.isArray(round.right)) return false;
  const left = new Set(round.left);
  const right = new Set(round.right);
  return [left, right].every(side => side.size === size && [...side].every(id => eligibleIds.has(id))) &&
    round.left.length === size && round.right.length === size &&
    [...left].filter(id => right.has(id)).length === 1;
}

function validDoubleTask(task) {
  if ((task.answerMode !== undefined && !['single', 'pair'].includes(task.answerMode)) ||
      !['images', 'text', 'both', 'mixed'].includes(task.display) ||
      !['sequential', 'random'].includes(task.roundOrder) ||
      !Number.isInteger(task.cardSize) || task.cardSize < 3 || task.cardSize > 10 ||
      !Array.isArray(task.elements) || !task.elements.every(element => element && typeof element.id === 'string') ||
      new Set(task.elements.map(element => element.id)).size !== task.elements.length) return false;
  const eligible = new Set(task.elements.filter(element => doubleElementReady(element, task.display)).map(element => element.id));
  if (eligible.size < 2 * task.cardSize - 1) return false;
  if (task.rounds !== undefined && (!Array.isArray(task.rounds) ||
      !task.rounds.every(round => round && Array.isArray(round.left) && Array.isArray(round.right)))) return false;
  return task.roundMode === 'automatic'
    ? Number.isSafeInteger(task.roundCount) && task.roundCount > 0
    : task.roundMode === 'manual' && Array.isArray(task.rounds) && task.rounds.length > 0 &&
      task.rounds.every(round => validDoubleRound(round, task.cardSize, eligible));
}

function dealDoubleRound(ids, size, random) {
  const chosen = [...ids];
  for (let index = 0; index < 2 * size - 1; index++) {
    const other = index + Math.floor(random() * (chosen.length - index));
    [chosen[other], chosen[index]] = [chosen[index], chosen[other]];
  }
  return { left: chosen.slice(0, size), right: [chosen[0], ...chosen.slice(size, 2 * size - 1)] };
}
