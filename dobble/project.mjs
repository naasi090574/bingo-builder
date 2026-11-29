export const taskWindowDefaults = {
  color: '#ffffff', opacity: 100, width: 88, height: 94, dim: 60, border: '#7755ac', borderWidth: 2, radius: 16,
  font: 'system', textSize: 24, textColor: '#241b39', spacing: 0, buttonColor: '#5331a5',
  buttonText: '#ffffff', buttonRadius: 8, imageSize: 85,
};

export const taskSettingsDefaults = { mode: 'off', frequency: 'each', every: 3, chance: 50, order: 'sequential' };

export function taskMediaIds(value) {
  if (!value || typeof value !== 'object' || ArrayBuffer.isView(value) || value instanceof Blob) return [];
  if (typeof value.$dobbleMedia === 'string') return [value.$dobbleMedia];
  return Object.values(value).flatMap(taskMediaIds);
}

export const defaultCopy = {
  find: 'Найдите общий символ.', correct: 'Верно!', wrong: 'Попробуйте ещё раз.',
  turn: 'Ходит {name}', next: 'Далее', finish: 'Завершить', confirm: 'Подтвердить ответ',
  pass: 'Пропустить ход', restart: 'Играть снова', mute: 'Выключить звук', unmute: 'Включить звук',
  round: 'Раунд {round} из {total}', opponents: 'Карточка {current} из {total}',
  score: 'Совпадения: {score}', timer: 'Время: {seconds} с', win: 'Победитель: {name}',
  tie: 'Ничья', complete: 'Игра завершена. Совпадений: {score}', skipped: 'Ход пропущен.',
};

export const defaults = {
  title: 'Доббль', description: '', teacher: '',
  mode: 'classic', size: 5, rounds: 8, opponents: 3, first: 'Игрок 1', second: 'Игрок 2',
  seconds: 45, answer: 'single', transition: 'manual', delay: 650,
  hideRounds: false, hideScore: false, hideTimer: false, hideFeedback: false, hidePass: false, hideSound: false,
  shape: 'circle', cardSize: 100, cardGap: 10, cardColor: '#ffffff', cardOpacity: 100,
  cardBorder: '#bbadcc', borderWidth: 1, radius: 8, shadow: 0, noCardFill: false, noCardBorder: false,
  innerSize: 100, paddingX: 8, paddingY: 8, scale: 90, imageScale: 100, symbolGap: 4,
  rotate: false, angle: 27, randomSize: false,
  backgroundMode: 'color', gameColor: '#eee8f8', bgSize: 100, bgX: 50, bgY: 50,
  hero1Size: 15, hero1X: 10, hero1Y: 50, hero2Size: 15, hero2X: 90, hero2Y: 50,
  buttonColor: '#5331a5', buttonText: '#ffffff', panelColor: '#ffffff', panelOpacity: 0,
  barWidth: 100, barSide: 'center', controlsWidth: 100, controlsSide: 'center', matchColor: '#178447',
  symbolFont: 'system', symbolSize: 100, symbolColor: '#241b39', symbolWeight: 700, symbolSpacing: 0,
  uiFont: 'system', uiSize: 100, uiColor: '#241b39', uiWeight: 650, uiSpacing: 0,
  muted: false, volume: 65,
};

export const fontFamilies = {
  system: 'system-ui, sans-serif', serif: 'Georgia, serif', mono: 'monospace',
};
export const soundEvents = { click: 'Нажатие', correct: 'Правильный ответ', wrong: 'Неправильный ответ', win: 'Победа' };
export const soundChoices = { none: 'Без звука', tap: 'Щелчок', bell: 'Колокольчик', low: 'Низкий тон', chime: 'Перезвон', custom: 'Свой файл' };
export const initialSounds = { click: 'tap', correct: 'bell', wrong: 'low', win: 'chime' };

export function createProject() {
  return { version: 1, settings: { ...defaults }, text: { ...defaultCopy },
    symbols: [], files: {}, placement: 'auto', manualLayout: {}, tasks: [], taskSettings: { ...taskSettingsDefaults }, taskWindow: { ...taskWindowDefaults }, sounds: Object.fromEntries(Object.entries(initialSounds)
      .map(([event, choice]) => [event, { choice, volume: 100 }])), media: {}, shuffle: 0 };
}

export function formatCopy(project, key, values = {}) {
  return (project.text[key] || defaultCopy[key]).replace(/\{(\w+)\}/g, (marker, name) => Object.hasOwn(values, name) ? values[name] : marker);
}

export function activeFileIds(project) {
  return new Set([
    ...Object.values(project.files),
    ...project.symbols.map(symbol => symbol.file),
    ...Object.values(project.sounds).map(sound => sound.file),
    ...taskMediaIds(project.tasks),
  ].filter(Boolean));
}

export function compactProject(project) {
  const ids = activeFileIds(project);
  return { ...project, media: Object.fromEntries([...ids].map(id => [id, project.media[id]]).filter(([, file]) => file)) };
}

export function usableSymbols(project) {
  return project.symbols.filter(item =>
    item.kind === 'image' ? Boolean(item.file) : Boolean(item.text?.trim()) && (item.kind !== 'mixed' || Boolean(item.file)));
}

const database = () => new Promise((resolve, reject) => {
  const request = indexedDB.open('dobble-editor', 2);
  request.onupgradeneeded = event => {
    if (event.oldVersion < 1) request.result.createObjectStore('projects');
    request.result.createObjectStore('media');
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function projectStore(mode, operation) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(['projects', 'media'], mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
      operation(tx.objectStore('projects'), tx.objectStore('media'), value => { result = value; });
    });
  } finally {
    db.close();
  }
}

export function readProject(key) {
  return projectStore('readonly', (projects, media, result) => {
    const request = projects.get(key);
    request.onsuccess = () => {
      const project = request.result;
      if (!project) return;
      project.media ??= {};
      result(project);
      for (const id of activeFileIds(project)) {
        if (project.media[id]) continue;
        const file = media.get(id);
        file.onsuccess = () => { if (file.result) project.media[id] = file.result; };
      }
    };
  });
}

export function saveProject(key, project) {
  const { media: files, ...metadata } = compactProject(project);
  return projectStore('readwrite', (projects, media) => {
    projects.put(metadata, key);
    for (const [id, file] of Object.entries(files)) {
      const existing = media.getKey(id);
      existing.onsuccess = () => { if (existing.result === undefined) media.put(file, id); };
    }
    const all = projects.getAll();
    all.onsuccess = () => {
      const used = new Set(all.result.flatMap(item => [...activeFileIds(item)]));
      const keys = media.getAllKeys();
      keys.onsuccess = () => {
        for (const id of keys.result) if (!used.has(id)) media.delete(id);
      };
    };
  });
}
