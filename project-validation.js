'use strict';

function invalidProject() {
  return new Error('Файл проекта повреждён или имеет неподдерживаемый формат.');
}

function validateProjectData(data) {
  const text = value => typeof value === 'string';
  const textEntry = value => value && text(value.text) && (!value.media || imageEntry(value.media));
  const imageEntry = value => value && text(value.name) && value.image instanceof Blob;
  const list = (items, check) => Array.isArray(items) && items.every(check);
  const knownImages = new Set(bingoContent.cards.map(card => card.image));
  if (!data?.settings || !data.appearance?.values || !data.cards || !data.tokens || !data.sounds
      || !list(data.cards.cards, card => card && text(card.id) && text(card.label)
        && (!card.text || text(card.text))
        && (card.image instanceof Blob || knownImages.has(card.image) || (!card.image && card.text)))
      || (data.appearance.background && !(data.appearance.background instanceof Blob))) throw invalidProject();

  const taskDetails = {
    oral: task => task.rounds === undefined || (
      ['sequential', 'random'].includes(task.roundOrder) &&
      list(task.rounds, round => round && text(round.text) && list(round.images, imageEntry) &&
        (!round.audio || (text(round.audio.name) && round.audio.file instanceof Blob)) &&
        (round.text.trim() || round.images.length || round.audio)) && task.rounds.length > 0
    ),
    choice: task => {
      const rounds = choiceTaskRounds(task);
      return (task.instruction === undefined || text(task.instruction)) &&
        (task.showInstruction === undefined || typeof task.showInstruction === 'boolean') &&
        (!task.rounds || ['sequential', 'random'].includes(task.roundOrder)) &&
        list(rounds, round => round && text(round.text) && typeof round.showQuestion === 'boolean' &&
          typeof round.shuffle === 'boolean' && list(round.images, imageEntry) &&
          (!round.audio || (text(round.audio.name) && round.audio.file instanceof Blob)) &&
          list(round.options, textEntry) && round.options.length >= 2 && round.options.some(option => option.correct)) &&
        rounds.length > 0;
    },
    odd: task => {
      const rounds = oddTaskRounds(task);
      return list(rounds, round => round && text(round.followUp ?? '') &&
        list(round.options, textEntry) &&
        round.options.length >= 2 && round.options.some(option => option.correct)) && rounds.length > 0;
    },
    sorting: task => list(task.items, item => textEntry(item) && task.groups.some(group => group.id === item.groupId))
      && task.items.length >= 2,
    pairs: task => list(task.pairs, pair => list(pair, textEntry) && pair.length === 2) && task.pairs.length >= 2,
    count: task => ['sequential', 'random'].includes(task.roundOrder) && typeof task.showNumber === 'boolean' &&
      Number.isInteger(task.imageSize) && task.imageSize >= 25 && task.imageSize <= 100 &&
      list(task.rounds, round => round && imageEntry(round.media) &&
        [round.start, round.target].every(quantity => Number.isInteger(quantity) && quantity >= 1 && quantity <= 10)) &&
      task.rounds.length > 0,
    reveal: task => ['sequential', 'random'].includes(task.roundOrder) &&
      list(task.rounds, round => round && text(round.riddle) && typeof round.showRiddle === 'boolean' &&
        imageEntry(round.answer) && (!round.cover || imageEntry(round.cover)) &&
        (!round.audio || (text(round.audio.name) && round.audio.file instanceof Blob))) && task.rounds.length > 0,
    magic: task => text(task.after) && ['sequential', 'random'].includes(task.roundOrder)
      && list(task.rounds, round => validMagicRound(round) && imageEntry(round.media)) && task.rounds.length > 0,
    double: task => validDoubleTask(task) &&
      list(task.elements, element => textEntry(element) && text(element.id)),
    missing: task => ['sequential', 'random'].includes(task.roundOrder) &&
      (task.missingMode === undefined || Object.hasOwn(missingModes, task.missingMode)) &&
      list(task.rounds, round => validMissingRound(round) && list(round.images, imageEntry)) && task.rounds.length > 0,
    memory: task => text(task.recall) && ['sequential', 'random'].includes(task.chainOrder)
      && Number.isFinite(task.imageSize) && task.imageSize >= 25 && task.imageSize <= 100
      && list(task.chains, chain => list(chain, textEntry) && validMemoryChain(chain)) && task.chains.length > 0,
    sequence: task => list(task.items, textEntry) && task.items.length >= 2,
    compose: task => {
      const rounds = composeTaskRounds(task);
      return (!task.rounds || ['sequential', 'random'].includes(task.roundOrder)) &&
        list(rounds, round => round && text(round.instruction) && (!round.sample || imageEntry(round.sample)) &&
          typeof round.shuffle === 'boolean' && text(round.followUp) &&
          list(round.items, textEntry) && round.items.length >= 2 && round.items.some(item => !item.extra)) &&
        rounds.length > 0;
    },
  };
  if (!list(data.tasks, task => task && text(task.id) && text(task.text)
      && list(task.images, imageEntry) && (!task.audio || (text(task.audio.name) && task.audio.file instanceof Blob))
      && (!task.dropImage || imageEntry(task.dropImage))
      && (!task.followUp || text(task.followUp))
      && Object.hasOwn(taskDetails, task.type)
      && (task.type !== 'sorting' || (list(task.groups, group => textEntry(group) && text(group.id)) && task.groups.length >= 2))
      && taskDetails[task.type](task))) throw invalidProject();

  if (data.avatars !== undefined && (!list(data.avatars, avatar => avatar === null || imageEntry(avatar)) ||
      data.avatars.length !== 2)) throw invalidProject();
  data.avatars ??= [null, null];
  const captions = data.appearance.captions;
  if (captions !== undefined && (!captions || typeof captions !== 'object' || Array.isArray(captions)
      || !Object.entries(captions).every(([key, item]) =>
        (key === 'label' || key === 'rule' || key.startsWith('caption:')) &&
        item && typeof item === 'object' && !Array.isArray(item) &&
        Object.entries(item).every(([field, value]) => field === 'hidden' ? typeof value === 'boolean' : text(value))))) {
    throw invalidProject();
  }
  const fonts = data.appearance.fonts;
  if (fonts !== undefined && (!list(fonts, font => font && projectFontId(font.id)
      && text(font.name) && font.file instanceof Blob)
      || new Set(fonts.map(font => font.id)).size !== fonts.length)) throw invalidProject();
  data.settings = readGameSettings(new URLSearchParams(data.settings));
  data.appearance.values = Object.fromEntries(Object.entries(defaultAppearance).map(([key, fallback]) =>
    [key, typeof data.appearance.values[key] === 'string' ? data.appearance.values[key] : fallback]));
  data.tokens = normalizeTokenSettings(data.tokens);
  data.sounds = normalizeSoundSettings(data.sounds);
  return data;
}
