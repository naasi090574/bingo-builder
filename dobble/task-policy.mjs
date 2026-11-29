export const independentTypes = {
  oral: 'Устное задание', choice: 'Выбор правильных ответов', sorting: 'Сортировка по группам',
  odd: 'Поиск подходящих элементов', pairs: 'Соедини пары', sequence: 'Восстанови последовательность',
  memory: 'Запомни порядок', magic: 'Волшебное превращение', count: 'Посчитай', reveal: 'Открой картинку',
  missing: 'Что исчезло? Что появилось?', double: 'Найди дубль', compose: 'Собери слово или предложение',
};

export function createTaskPolicy(random = Math.random) {
  let matches = 0;
  let previous;
  return {
    choose(settings, tasks, trigger, symbol) {
      if (trigger === 'match') matches++;
      if (settings.mode !== trigger) return null;
      if (trigger === 'match' && (
        (settings.frequency === 'interval' && matches % settings.every !== 0) ||
        (settings.frequency === 'random' && random() * 100 >= settings.chance)
      )) return null;
      const eligible = tasks.filter(task => task.enabled && (
        task.kind === 'independent' ? Boolean(task.content) :
          Boolean(symbol && task.instruction.trim() && (task.scope !== 'selected' || task.symbolIds.includes(symbol.id)))
      ));
      if (!eligible.length) return null;
      let chosen;
      if (settings.order === 'random') {
        const other = eligible.filter(task => task.id !== previous);
        const pool = other.length ? other : eligible;
        chosen = pool[Math.floor(random() * pool.length)];
      } else {
        const lastIndex = tasks.findIndex(task => task.id === previous);
        chosen = eligible.find(task => tasks.indexOf(task) > lastIndex) ?? eligible[0];
      }
      previous = chosen.id;
      return chosen;
    },
  };
}

export async function encodeTaskMedia(value, addFile) {
  if (value instanceof Blob) return { $dobbleMedia: await addFile(value) };
  if (Array.isArray(value)) return Promise.all(value.map(item => encodeTaskMedia(item, addFile)));
  if (value && typeof value === 'object' && !ArrayBuffer.isView(value)) {
    return Object.fromEntries(await Promise.all(Object.entries(value)
      .map(async ([key, item]) => [key, await encodeTaskMedia(item, addFile)])));
  }
  return value;
}

export function decodeTaskMedia(value, media) {
  if (!value || typeof value !== 'object' || ArrayBuffer.isView(value) || value instanceof Blob) return value;
  if (typeof value.$dobbleMedia === 'string') return media[value.$dobbleMedia];
  if (Array.isArray(value)) return value.map(item => decodeTaskMedia(item, media));
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, decodeTaskMedia(item, media)]));
}
