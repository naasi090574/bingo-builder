import { activeFileIds } from './project.mjs';
import { minimumSymbols, validateSymbols, commonSymbols } from './engine.mjs';

export function validateDobble(data, { publish = false } = {}) {
  const valid = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
  const invalid = () => { throw new Error('Неверный формат проекта Доббль.'); };
  const settings = data?.settings;
  if (data?.version !== 1 || data.gameType !== 'dobble' || !valid(settings?.size, 2, 15) ||
      !valid(settings.rounds, 1, 1000) || !valid(settings.seconds, 1, 3600) ||
      !valid(settings.opponents, 1, 12) || typeof settings.title !== 'string' ||
      !['classic', 'all', 'timed', 'competition'].includes(settings.mode) ||
      !['single', 'both', 'oral'].includes(settings.answer) || !Array.isArray(data.symbols) ||
      !Array.isArray(data.tasks) || !data.files || !data.text || !data.sounds || !data.media ||
      !data.manualLayout || !data.roundLayouts || !data.layoutTemplate) invalid();
  const queue = [data];
  while (queue.length) {
    const value = queue.pop();
    if (!value || typeof value !== 'object' || value instanceof Blob) continue;
    for (const [key, child] of Object.entries(value)) {
      if (['__proto__', 'prototype', 'constructor'].includes(key)) invalid();
      queue.push(child);
    }
  }
  for (const id of activeFileIds(data)) if (!(data.media[id] instanceof Blob)) invalid();
  if (publish) {
    const material = data.symbols.filter(item => item.kind === 'image' ? item.file
      : item.text?.trim() && (item.kind !== 'mixed' || item.file));
    const ids = new Set(validateSymbols(material.map(item => ({ ...item, src: item.file }))));
    if (ids.size < minimumSymbols(settings.size)) throw new Error('Добавьте игровые символы для публикации.');
    const rounds = data.roundPlan?.rounds;
    const card = entries => Array.isArray(entries) && entries.length === settings.size &&
      new Set(entries).size === entries.length && entries.every(id => ids.has(id));
    if (rounds?.length !== settings.rounds || !rounds.every(round =>
      card(round.main) && round.extras?.length === (settings.mode === 'all' ? settings.opponents : 1) &&
      round.extras.every(extra => card(extra) && commonSymbols(round.main, extra).length === 1))) invalid();
  }
  return data;
}

