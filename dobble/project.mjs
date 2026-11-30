import { createRoundGenerator, minimumSymbols } from './engine.mjs';
import { layoutRandom } from './layout.mjs';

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
  pass: 'Пропустить ход', restart: 'Играть ещё раз', mute: 'Выключить звук', unmute: 'Включить звук',
  round: 'Раунд {round} из {total}', opponents: 'Карточка {current} из {total}',
  playerScore: '{name}: {score}', timer: '{time}', timerPause: 'Пауза', timerResume: 'Продолжить', timerExpired: 'Время вышло.', win: 'Победитель: {name}',
  tie: 'Ничья', complete: 'Игра завершена.', skipped: 'Ход пропущен.', teacherTask: 'Задание педагога',
};

export const defaults = {
  title: 'Доббль', description: '', teacher: '',
  mode: 'classic', size: 5, rounds: 8, opponents: 3, first: 'Игрок 1', second: 'Игрок 2',
  seconds: 45, answer: 'single', transition: 'manual', delay: 650,
  finishEffect: 'confetti', finishDuration: 3, finishIntensity: 65, finishMessage: 'Молодец!',
  finishArtworkSize: 24, finishArtworkX: 50, finishArtworkY: 65, finishArtworkTiming: 'persistent', finishArtworkSeconds: 5,
  finishMessageVisible: true, finishX: 50, finishY: 47, finishReplay: true,
  finishSound: 'game', finishVolume: 80,
  timerMode: 'auto', timerScope: 'game', timerAction: 'finish', timerMinutes: 0, timerSecondPart: 45,
  timerX: 50, timerY: 9, timerSize: 100, timerFill: '#ffffff', timerOpacity: 92,
  timerPauseVisible: true, timerButtonFill: '#5331a5', timerBarColor: '#241b39',
  timerBarTrack: '#ddd7e9', timerBar: true, timerWarning: true, timerWarningColor: '#ad2748',
  roundX: 50, roundY: 90, achievementEmpty: true, matchGlowEnabled: true, matchZoomEnabled: true,
  hideRounds: false, hideScore: false, hideTimer: false, hideFeedback: false, hidePass: false, hideSound: false,
  shape: 'circle', cardSize: 100, cardGap: 10, cardOffsetX: 0, cardOffsetY: 0, cardColor: '#ffffff', cardOpacity: 100,
  cardBorder: '#bbadcc', borderWidth: 1, radius: 8, shadow: 0, noCardFill: false, noCardBorder: false,
  manualOverlap: false, innerSize: 100, paddingX: 8, paddingY: 8, scale: 90, imageScale: 100, symbolGap: 4,
  rotate: false, angle: 27, randomSize: false,
  backgroundMode: 'color', gameColor: '#eee8f8', bgSize: 100, bgX: 50, bgY: 50,
  hero1Size: 15, hero1X: 10, hero1Y: 50, hero2Size: 15, hero2X: 90, hero2Y: 50,
  buttonColor: '#5331a5', buttonText: '#ffffff', buttonBackgroundOpacity: 100, buttonBorderColor: '#5331a5', buttonBorderWidth: 0, buttonBorderOpacity: 100, buttonRadius: 7, panelColor: '#ffffff', panelOpacity: 0,
  barWidth: 100, barSide: 'center', controlsWidth: 100, controlsSide: 'center', controlsLift: 0, matchColor: '#178447', wrongColor: '#bd243f', matchEffect: 'glow', matchGlow: 8, matchZoom: 8, matchDuration: 650,
  progressMode: 'legacy', achievementSource: 'shared', achievementSize: 48, achievementGap: 5,
  achievementX: 50, achievementY: 3, achievementDirection: 'horizontal', achievementAnimation: true,
  muteSize: 34, muteColor: '#5331a5', muteX: 97, muteY: 5,
  symbolFont: 'system', symbolSize: 100, symbolColor: '#241b39', symbolWeight: 700, symbolSpacing: 0,
  uiFont: 'system', uiSize: 100, uiColor: '#241b39', uiWeight: 650, uiSpacing: 0,
  muted: false, volume: 65,
};

export const textStyleGroups = {
  finishText: 'Шрифт поздравления', roundText: 'Шрифт счётчика раундов', timerText: 'Шрифт цифр таймера', timerButtonText: 'Шрифт кнопки паузы', instructionText: 'Шрифт инструкций',
  buttonLabel: 'Шрифт кнопок', correctText: 'Шрифт правильного ответа',
};
for (const key of Object.keys(textStyleGroups)) Object.assign(defaults, {
  [key + 'Enabled']: false, [key + 'Font']: 'system', [key + 'Size']: 100,
  [key + 'Color']: '#241b39', [key + 'Weight']: 650, [key + 'Spacing']: 0,
});

export const bundledFontLabels = {
  adigiana: 'Adigiana Extreme', gagalin: 'Gagalin', cavolini: 'Cavolini Condensed Bold',
};

export const fontFamilies = {
  system: 'system-ui, sans-serif', serif: 'Georgia, serif', mono: 'monospace',
  adigiana: '"Adigiana Extreme", system-ui', gagalin: '"Gagalin", system-ui',
  cavolini: '"Cavolini Condensed Bold", system-ui',
};
export const soundEvents = { click: 'Нажатие', correct: 'Правильный ответ', wrong: 'Неправильный ответ', win: 'Победа' };
export const soundChoices = { none: 'Без звука', tap: 'Щелчок', bell: 'Колокольчик', low: 'Низкий тон', chime: 'Перезвон', custom: 'Свой файл' };
export const initialSounds = { click: 'tap', correct: 'bell', wrong: 'low', win: 'chime' };

export function createProject() {
  return { version: 1, settings: { ...defaults }, text: { ...defaultCopy },
    symbols: [], files: {}, placement: 'auto', manualLayout: {}, roundLayouts: {}, layoutTemplate: {}, achievements: [], hiddenText: {}, tasks: [], taskSettings: { ...taskSettingsDefaults }, taskWindow: { ...taskWindowDefaults }, sounds: Object.fromEntries(Object.entries(initialSounds)
      .map(([event, choice]) => [event, { choice, volume: 100 }])), media: {}, shuffle: 0, roundRevision: 0, roundPlan: null };
}

export function formatCopy(project, key, values = {}) {
  const stockTimer = key === 'timer' && project.text.timer === 'Время: {seconds} с';
  const saved = stockTimer ? defaultCopy.timer : project.text[key];
  const value = key === 'complete' && saved === 'Игра завершена. Совпадений: {score}' ? defaultCopy.complete : saved;
  const label = key === 'restart' && value === 'Играть снова' ? defaultCopy.restart : value;
  return (label || defaultCopy[key]).replace(/\{(\w+)\}/g, (marker, name) => Object.hasOwn(values, name) ? values[name] : marker);
}

export const finishFileKeys = ['finishArtwork', 'finishSoundFile', 'finishTextFontFile'];
export const finishSoundAssets = {
  fanfare: '../assets/audio/jingles_STEEL07.ogg',
  applause: './applause.ogg',
  chime: '../assets/audio/jingles_PIZZI03.ogg',
  melody: '../assets/audio/jingles_PIZZI07.ogg',
};

export function activeFileIds(project, deferFinish = false) {
  return new Set([
    ...Object.entries(project.files).filter(([key]) => !deferFinish || !finishFileKeys.includes(key)).map(([, id]) => id),
    ...(project.achievements ?? []),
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

export function roundPlanKey(project) {
  const { size, rounds, mode, opponents } = project.settings;
  return JSON.stringify([usableSymbols(project).map(item => item.id), size, rounds, mode === 'all' ? opponents : 1, project.roundRevision ?? 0]);
}

export function ensureRoundPlan(project, force = false) {
  if (!force && project.placement !== 'manual') return false;
  const material = usableSymbols(project);
  if (material.length < minimumSymbols(project.settings.size)) return false;
  const key = roundPlanKey(project);
  if (project.roundPlan?.key === key) return false;
  const { size, rounds, mode, opponents } = project.settings;
  const seed = JSON.stringify(material.map(item => item.id));
  const revision = project.roundRevision;
  const generator = createRoundGenerator(material.map(item => ({ ...item, src: item.file })), {
    size, opponents: mode === 'all' ? opponents : 1,
    random: layoutRandom(revision ? JSON.stringify([seed, revision]) : seed),
  });
  project.roundPlan = { key, rounds: Array.from({ length: rounds }, () => generator.next()) };
  return true;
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

export function readProject(key, { deferFinish = false } = {}) {
  return projectStore('readonly', (projects, media, result) => {
    const request = projects.get(key);
    request.onsuccess = () => {
      const project = request.result;
      if (!project) return;
      project.media ??= {};
      result(project);
      for (const id of activeFileIds(project, deferFinish)) {
        if (project.media[id]) continue;
        const file = media.get(id);
        file.onsuccess = () => { if (file.result) project.media[id] = file.result; };
      }
    };
  });
}

export function readMedia(ids) {
  return projectStore('readonly', (_, media, result) => {
    const files = {};
    result(files);
    for (const id of new Set(ids)) {
      if (!id) continue;
      const request = media.get(id);
      request.onsuccess = () => { if (request.result) files[id] = request.result; };
    }
  });
}

export function saveProject(key, project, { replaceKey } = {}) {
  const { media: files, ...metadata } = compactProject(project);
  return projectStore('readwrite', (projects, media) => {
    projects.put(metadata, key);
    if (replaceKey && replaceKey !== key) projects.delete(replaceKey);
    for (const [id, file] of Object.entries(files)) {
      const existing = media.getKey(id);
      existing.onsuccess = () => { if (existing.result === undefined) media.put(file, id); };
    }
    collectUnusedMedia(projects, media);
  });
}

function collectUnusedMedia(projects, media) {
  const all = projects.getAll();
  all.onsuccess = () => {
    const used = new Set(all.result.flatMap(item => [...activeFileIds(item)]));
    const keys = media.getAllKeys();
    keys.onsuccess = () => {
      for (const id of keys.result) if (!used.has(id)) media.delete(id);
    };
  };
}

export const dobbleId = /^dobble-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const newDobbleId = () => 'dobble-' + crypto.randomUUID();

export async function listDobbleProjects() {
  const records = await projectStore('readonly', (projects, _, result) => {
    const request = projects.getAllKeys();
    request.onsuccess = () => {
      const list = [];
      result(list);
      for (const id of request.result.filter(key => dobbleId.test(key) || key === 'draft')) {
        const entry = projects.get(id);
        entry.onsuccess = () => {
          const value = entry.result;
          if (id !== 'draft' || value.symbols.length || Object.keys(value.files).length || value.tasks.length) {
            list.push({ id, title: value.settings.title, comment: value.settings.teacher,
              modified: value.modified, cover: value.files.cover,
              background: value.settings.backgroundMode === 'image' ? value.files.gameBackground : null,
              pictures: value.symbols.filter(symbol => symbol.file).slice(0, 3).map(symbol => symbol.file) });
          }
        };
      }
    };
  });
  return records;
}

export function removeDobbleProject(id) {
  return projectStore('readwrite', (projects, media) => {
    projects.delete(id);
    collectUnusedMedia(projects, media);
  });
}
