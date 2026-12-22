const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

class MemoryFileReader {
  async readAsDataURL(blob) {
    this.result = `data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;
    this.onload();
  }
}

const context = vm.createContext({ Blob, File, URLSearchParams, atob, assert, FileReader: MemoryFileReader });
for (const file of ['content.js', 'settings.js', 'cards.js', 'tasks.js', 'appearance.js', 'tokens.js', 'sounds.js', 'project-validation.js', 'projects.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context, { filename: file });
}

test('decimal image sizes and durations survive a project round-trip, counts stay integral', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    const media = { name:'image.png', image:new Blob(['image'],{type:'image/png'}) };
    const common = { ...data.tasks[0], roundOrder:'sequential' };
    data.tasks = [
      { ...common, type:'count', showNumber:false, imageSize:64.7, rounds:[{media,start:2,target:3}] },
      { ...common, type:'magic', after:'Готово', rounds:[{media,mode:'grow',beforeSize:31.2,afterSize:78.9}] },
      { ...common, type:'missing', rounds:[{...newMissingRound(),images:[media,media],timing:'automatic',seconds:2.6}] },
    ];
    const [count, magic, missing] = (await importProjectFile(await exportProjectFile(data))).tasks;
    assert.equal(count.imageSize,64.7);
    assert.equal(magic.rounds[0].beforeSize,31.2);
    assert.equal(magic.rounds[0].afterSize,78.9);
    assert.equal(missing.rounds[0].seconds,2.6);
    data.tasks[0].rounds[0].target=3.5;
    await assert.rejects(importProjectFile(await exportProjectFile(data)));
  })()`, context);
});

test('project files preserve image and audio bytes, names, settings and manual placements', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    const image = new File(['image payload'], 'фон.png', { type: 'image/png', lastModified: 42 });
    const audio = new File(['audio payload'], 'голос.ogg', { type: 'audio/ogg' });
    data.settings.victory = 'vertical';
    data.settings.size = 3;
    data.appearance.values.backgroundMode = 'image';
    data.appearance.background = image;
    data.appearance.artwork = { panel: image, draw: image, reset: image, soundOn: image, soundOff: image };
    data.appearance.values.avatar1Mode = 'custom';
    data.appearance.layout = { label: { x: .1, y: .2, scale: .8 }, avatar1: { x: .4, y: .5, scale: 2 } };
    data.cards = {
      ...data.cards, manual: true, placements: { 3: [['apple'], []], 4: [['pear'], []] },
      cards: [...data.cards.cards, { id: 'uploaded', label: 'Своё', image, imageSample: new Uint8ClampedArray([255, 4]) }],
    };
    const design = {
      window: { background: '#180f2a', opacity: '40', radius: '30' },
      button: { background: '#ffe897', color: '#221100', thickness: '0' },
      card: { opacity: '0', thickness: '0' },
      selected: { shape: 'circle', color: '#334455', thickness: '2', opacity: '45' },
      right: { shape: 'glow', color: '#56ff22', thickness: '4', opacity: '80' },
      wrong: { shape: 'square', color: '#ff2211', thickness: '3', opacity: '90' },
      layout: { gap: '18' },
    };
    const typography = { task: { Font: 'serif', Color: '#eeddee', Size: '38', Spacing: '2.5' } };
    data.tasks[0] = { ...data.tasks[0], design, typography, audio: { name: audio.name, file: audio }, images: [{ name: image.name, image }] };
    data.tokens = normalizeTokenSettings({ shared: false, players: [{ shape: 'custom', image, animation: 'jump' }] });
    const sounds = data.sounds;
    sounds.events.draw.source = 'custom';
    sounds.events.draw.upload = { id: 'clip', name: audio.name, file: audio };
    const restored = await importProjectFile(await exportProjectFile(data));
    assert.deepEqual(restored.tasks[0].design, design);
    assert.deepEqual(restored.tasks[0].typography, typography);
    assert.equal(restored.tasks[1].design, undefined);
    assert.equal(restored.settings.victory, 'vertical');
    assert.equal(restored.settings.size, 3);
    assert.equal(restored.cards.cards.length, data.cards.cards.length);
    assert.equal(JSON.stringify(restored.cards.placements), JSON.stringify(data.cards.placements));
    assert.equal(restored.appearance.background.name, 'фон.png');
    assert.equal(restored.appearance.background.lastModified, 42);
    assert.deepEqual(restored.appearance.layout, data.appearance.layout);
    assert.equal(restored.appearance.values.avatar1Mode, 'custom');
    assert.equal(restored.appearance.values.avatar2Mode, 'default');
    for (const key of Object.keys(data.appearance.artwork)) {
      assert.equal(await restored.appearance.artwork[key].text(), 'image payload');
    }

    assert.equal(await restored.appearance.background.text(), 'image payload');
    assert.equal(restored.tokens.players[0].animation, 'jump');
    assert.equal(await restored.tokens.players[0].image.text(), 'image payload');
    assert.equal(await restored.tasks[0].audio.file.text(), 'audio payload');
    assert.equal(await restored.sounds.events.draw.upload.file.text(), 'audio payload');
    assert.equal(restored.cards.cards.at(-1).imageSample instanceof Uint8ClampedArray, true);
    assert.equal(restored.cards.cards.at(-1).imageSample[0], 255);
  })()`, context);
});

test('unknown project versions and malformed tasks fail validation before import', async () => {
  await vm.runInContext(`(async () => {
    await assert.rejects(importProjectFile(new Blob(['{"format":"bingo-builder","version":99}'])), /повреждён/);
    const data = freshProjectData();
    data.tasks[0] = { ...data.tasks[0], type: 'pairs', pairs: [[{ text: 'Неполная пара' }]] };
    await assert.rejects(importProjectFile(await exportProjectFile(data)), /повреждён/);
  })()`, context);
});

test('label effects survive project export, with defaults for older appearance data', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    const values = data.appearance.values;
    for (const field of Object.keys(gameLabelEffects)) delete values['player' + field];
    Object.assign(values, {
      titleSize: '80', titleSpacing: '2.5', titleWeight: 'normal',
      titleStroke: 'on', titleStrokeColor: '#123456', titleStrokeWidth: '5',
      titleShadow: 'on', titleShadowColor: '#abcdef', titleShadowOpacity: '60',
      titleShadowX: '-3.5', titleShadowY: '7', titleShadowBlur: '2',
    });
    const restored = await importProjectFile(await exportProjectFile(data));
    for (const field of Object.keys(gameLabelEffects)) {
      assert.equal(restored.appearance.values['title' + field], values['title' + field]);
      assert.equal(restored.appearance.values['player' + field], gameLabelEffects[field].initial);
    }
    assert.equal(restored.appearance.values.titleSize, '80');
  })()`, context);
});

test('board dimming and frame settings round-trip independently of fill opacity', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    const values = data.appearance.values;
    const settings = {
      boardDim: '80', boardBorder: '#ff0000', boardBorderWidth: '0', boardBorderOpacity: '40',
      cellBorder: '#00ff00', cellBorderWidth: '10', cellBorderOpacity: '0',
      drawSlotBorder: '#0000ff', drawSlotWidth: '5', drawSlotBorderOpacity: '60',
      boardOpacity: '20', cellOpacity: '50', drawSlotOpacity: '70',
    };
    Object.assign(values, settings);
    const restored = await importProjectFile(await exportProjectFile(data));
    for (const [name, value] of Object.entries(settings)) {
      assert.equal(restored.appearance.values[name], value);
      delete values[name];
    }
    const legacy = await importProjectFile(await exportProjectFile(data));
    assert.equal(legacy.appearance.values.boardDim, '25');
    assert.equal(legacy.appearance.values.boardBorderWidth, '1');
    assert.equal(legacy.appearance.values.cellBorderOpacity, '100');
    assert.equal(legacy.appearance.values.drawSlotBorderOpacity, '100');
  })()`, context);
});

test('panel image dimensions and zero frame round-trip, legacy layouts use original geometry', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    const geometry = { drawPanelBorderWidth: '0', panelArtWidth: '135', panelArtHeight: '80',
      panelArtX: '-25', panelArtY: '12' };
    Object.assign(data.appearance.values, geometry);
    data.appearance.artwork = { panel: new File(['image'], 'panel.png', { type: 'image/png' }) };
    const copy = await importProjectFile(await exportProjectFile(data));
    for (const [key, value] of Object.entries(geometry)) {
      assert.equal(copy.appearance.values[key], value);
      delete data.appearance.values[key];
    }
    const legacy = await importProjectFile(await exportProjectFile(data));
    assert.equal(legacy.appearance.values.drawPanelBorderWidth, '1');
    assert.equal(legacy.appearance.values.panelArtWidth, '100');
    assert.equal(legacy.appearance.values.panelArtHeight, '100');
    assert.equal(legacy.appearance.values.panelArtX, '0');
    assert.equal(legacy.appearance.values.panelArtY, '0');
    assert.equal(legacy.appearance.artwork.panel.name, 'panel.png');
  })()`, context);
});

test('memory chains round-trip with media and require a visibly different order', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    const image = new File(['image payload'], 'кот.png', { type: 'image/png' });
    const cat = { text: 'Кот', media: { image, name: image.name, imageKey: 'cat' } };
    data.tasks = [{
      id: 'memory', type: 'memory', text: 'Запомни', recall: 'Восстанови', chainOrder: 'random',
      imageSize: 65, chains: [[cat, { text: 'Кит' }, cat], [{ text: 'Сова' }, cat]],
      images: [], audio: null,
    }];
    const [restored] = (await importProjectFile(await exportProjectFile(data))).tasks;
    assert.equal(restored.recall, 'Восстанови');
    assert.equal(restored.chainOrder, 'random');
    assert.equal(restored.imageSize, 65);
    assert.equal(restored.chains[0].length, 3);
    assert.equal(await restored.chains[1][1].media.image.text(), 'image payload');
    data.tasks[0].chains = [[cat, { ...cat }]];
    await assert.rejects(importProjectFile(await exportProjectFile(data)), /повреждён/);
  })()`, context);
});

test('odd tasks preserve legacy options and round-specific answers, media and follow-ups', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    const image = new File(['round image'], 'картинка.png', { type: 'image/png' });
    const options = [{ text: 'Яблоко' }, { text: 'Кот', correct: true }];
    const legacy = { ...data.tasks[0], type: 'odd', options, followUp: 'Почему?' };
    const grouped = { ...legacy, id: 'odd-rounds', rounds: [
      { options, followUp: 'Назови фрукты.' },
      { options: [{ text: '', media: { image, name: image.name }, correct: true }, { text: 'Лев' }],
        followUp: 'Назови животных.' },
    ] };
    data.tasks = [legacy, grouped];
    const restored = (await importProjectFile(await exportProjectFile(data))).tasks;
    assert.equal(oddTaskRounds(restored[0])[0].followUp, 'Почему?');
    const rounds = oddTaskRounds(restored[1]);
    assert.equal(rounds[0].options[1].correct, true);
    assert.equal(rounds[1].followUp, 'Назови животных.');
    assert.equal(await rounds[1].options[0].media.image.text(), 'round image');
    grouped.rounds[1].options[0].correct = false;
    await assert.rejects(importProjectFile(await exportProjectFile(data)), /повреждён/);
  })()`, context);
});

test('blank game titles and draw panel placement survive project round trips', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    assert.equal(readGameSettings(new URLSearchParams()).title, defaultGameSettings.title);
    assert.equal(readGameSettings(new URLSearchParams('title=++')).title, '');
    data.settings.title = '';
    Object.assign(data.appearance.values, {
      drawPanelOffsetX: '-12', drawPanelOffsetY: '25', drawPanelHeight: '70',
    });
    const restored = await importProjectFile(await exportProjectFile(data));
    assert.equal(restored.settings.title, '');
    for (const key of ['drawPanelOffsetX', 'drawPanelOffsetY', 'drawPanelHeight']) {
      assert.equal(restored.appearance.values[key], data.appearance.values[key]);
      delete data.appearance.values[key];
    }
    const legacy = await importProjectFile(await exportProjectFile(data));
    assert.equal(legacy.appearance.values.drawPanelOffsetX, '0');
    assert.equal(legacy.appearance.values.drawPanelOffsetY, '0');
    assert.equal(legacy.appearance.values.drawPanelHeight, '100');
  })()`, context);
});

test('project names and board headings are independent and legacy titles populate both', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    Object.assign(data.settings, { title: 'Упражнения — март', boardTitle: 'Звуки', showBoardTitle: 'no' });
    const imported = await importProjectFile(await exportProjectFile(data));
    assert.equal(imported.settings.title, 'Упражнения — март');
    assert.equal(imported.settings.boardTitle, 'Звуки');
    assert.equal(imported.settings.showBoardTitle, 'no');

    data.settings.boardTitle = '';
    const untitledBoard = await importProjectFile(await exportProjectFile(data));
    assert.equal(untitledBoard.settings.title, 'Упражнения — март');
    assert.equal(untitledBoard.settings.boardTitle, '');

    delete data.settings.boardTitle;
    delete data.settings.showBoardTitle;
    const legacy = await importProjectFile(await exportProjectFile(data));
    assert.equal(legacy.settings.title, 'Упражнения — март');
    assert.equal(legacy.settings.boardTitle, legacy.settings.title);
    assert.equal(legacy.settings.showBoardTitle, 'yes');
    const rawRecord = normalizeStoredProject({ id: 'existing-project', data });
    assert.equal(rawRecord.id, 'existing-project');
    assert.equal(rawRecord.data.settings.boardTitle, 'Упражнения — март');
  })()`, context);
});

test('magic tasks preserve mixed modes and media and reject reversed size settings', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    const image = new File(['magic image'], 'цветок.png', { type: 'image/png' });
    const media = { image, name: image.name };
    data.tasks = [{ ...data.tasks[0], type: 'magic', after: 'Назови результат.', roundOrder: 'random', rounds: [
      { mode: 'multiply', count: 12, media },
      { mode: 'shrink', beforeSize: 90, afterSize: 40, media },
      { mode: 'grow', beforeSize: 40, afterSize: 90, media },
      { mode: 'merge', count: 6, media },
    ] }];
    const [restored] = (await importProjectFile(await exportProjectFile(data))).tasks;
    assert.equal(restored.after, 'Назови результат.');
    assert.equal(restored.roundOrder, 'random');
    assert.deepEqual(restored.rounds.map(round => round.mode), ['multiply', 'shrink', 'grow', 'merge']);
    assert.equal(await restored.rounds[3].media.image.text(), 'magic image');
    data.tasks[0].rounds[1].afterSize = 100;
    await assert.rejects(importProjectFile(await exportProjectFile(data)), /повреждён/);
  })()`, context);
});

test('player avatars and their appearance round-trip without affecting legacy projects', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    delete data.avatars;
    delete data.appearance.values.avatarSize;
    const legacy = await importProjectFile(await exportProjectFile(data));
    assert.deepEqual(legacy.avatars, [null, null]);
    assert.equal(legacy.appearance.values.avatarSize, '56');

    const image = new File(['avatar bytes'], 'герой.png', { type: 'image/png' });
    data.avatars = [null, { image, name: image.name }];
    Object.assign(data.appearance.values, { avatarSize: '36', avatarZoom: '110', avatarOpacity: '35' });
    const restored = await importProjectFile(await exportProjectFile(data));
    assert.equal(restored.avatars[0], null);
    assert.equal(restored.avatars[1].name, 'герой.png');
    assert.equal(await restored.avatars[1].image.text(), 'avatar bytes');
    assert.equal(restored.appearance.values.avatarSize, '36');
    assert.equal(restored.appearance.values.avatarZoom, '110');
    assert.equal(restored.appearance.values.avatarOpacity, '35');
  })()`, context);
});

test('picture reveal rounds preserve hidden riddles and all media', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    const image = new File(['answer image'], 'ответ.png', { type: 'image/png' });
    const cover = new File(['cover image'], 'обложка.png', { type: 'image/png' });
    const audio = new File(['audio'], 'загадка.wav', { type: 'audio/wav' });
    data.tasks = [{ ...data.tasks[0], type: 'reveal', roundOrder: 'random', rounds: [
      { riddle: 'Загадка', showRiddle: false, answer: { image, name: image.name },
        cover: { image: cover, name: cover.name }, audio: { file: audio, name: audio.name } },
      { riddle: '', showRiddle: true, answer: { image, name: image.name }, cover: null, audio: null },
    ] }];
    const [task] = (await importProjectFile(await exportProjectFile(data))).tasks;
    assert.equal(task.roundOrder, 'random');
    assert.equal(task.rounds[0].showRiddle, false);
    assert.equal(await task.rounds[0].audio.file.text(), 'audio');
    assert.equal(await task.rounds[0].cover.image.text(), 'cover image');
    assert.equal(await task.rounds[1].answer.image.text(), 'answer image');
    assert.equal(task.rounds[1].cover, null);
    data.tasks[0].rounds[1].answer = null;
    await assert.rejects(importProjectFile(await exportProjectFile(data)), /повреждён/);
  })()`, context);
});

test('counting rounds preserve quantities, image and presentation settings', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    const image = new File(['object image'], 'яблоко.png', { type: 'image/png' });
    const media = { image, name: image.name };
    data.tasks = [{ ...data.tasks[0], type: 'count', roundOrder: 'random', showNumber: true, imageSize: 65,
      rounds: [{ media, start: 1, target: 10 }, { media, start: 10, target: 1 }] }];
    const [restored] = (await importProjectFile(await exportProjectFile(data))).tasks;
    assert.equal(restored.roundOrder, 'random');
    assert.equal(restored.showNumber, true);
    assert.equal(restored.imageSize, 65);
    assert.deepEqual(restored.rounds.map(({ start, target }) => [start, target]), [[1, 10], [10, 1]]);
    assert.equal(await restored.rounds[1].media.image.text(), 'object image');
    data.tasks[0].rounds[0].target = 11;
    await assert.rejects(importProjectFile(await exportProjectFile(data)), /повреждён/);
  })()`, context);
});

test('drag answer layout settings round-trip and older projects get automatic columns', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    const keys = ['choiceDropImageSize', 'choiceDropWidth', 'choiceDropColumns'];
    for (const key of keys) delete data.appearance.values[key];
    const legacy = await importProjectFile(await exportProjectFile(data));
    assert.deepEqual(keys.map(key => legacy.appearance.values[key]), ['100', '48', '0']);
    Object.assign(data.appearance.values, {
      choiceDropImageSize: '75', choiceDropWidth: '62', choiceDropColumns: '3',
    });
    const restored = await importProjectFile(await exportProjectFile(data));
    assert.deepEqual(keys.map(key => restored.appearance.values[key]), ['75', '62', '3']);
  })()`, context);
});

test('choice rounds preserve separate question media, visibility and shuffle settings', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    const audio = new File(['question audio'], 'вопрос.wav', { type: 'audio/wav' });
    const options = [{ text: 'Кот', correct: true }, { text: 'Кит', correct: false }];
    const legacy = { ...data.tasks[0], type: 'choice', text: 'Старый вопрос', options, shuffle: true };
    data.tasks = [legacy, { ...legacy, id: 'choice-rounds', roundOrder: 'random', instruction: 'Общая инструкция', showInstruction: false, rounds: [
      { text: 'Первый вопрос', images: [], audio: null, options, showQuestion: true, shuffle: false },
      { text: 'Второй вопрос', images: [], audio: { file: audio, name: audio.name },
        options: options.map(option => ({ ...option, correct: true })), showQuestion: false, shuffle: true },
    ] }];
    const [oldTask, newTask] = (await importProjectFile(await exportProjectFile(data))).tasks;
    assert.equal(choiceTaskRounds(oldTask)[0].showQuestion, true);
    assert.equal(choiceTaskRounds(oldTask)[0].shuffle, true);
    assert.equal(newTask.roundOrder, 'random');
    assert.equal(newTask.instruction, 'Общая инструкция');
    assert.equal(newTask.showInstruction, false);
    assert.equal(newTask.rounds[0].text, 'Первый вопрос');
    assert.equal(newTask.rounds[1].showQuestion, false);
    assert.equal(newTask.rounds[1].shuffle, true);
    assert.equal(newTask.rounds[1].options.filter(option => option.correct).length, 2);
    assert.equal(await newTask.rounds[1].audio.file.text(), 'question audio');
  })()`, context);
});

test('composition rounds preserve long sequences, instructions and samples', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    const image = new File(['sample image'], 'образец.png', { type: 'image/png' });
    const items = [{ text: 'КО' }, { text: 'Т' }];
    const legacy = { ...data.tasks[0], type: 'compose', items, shuffle: false, followUp: 'Прочитай.' };
    data.tasks = [legacy, { ...legacy, id: 'compose-rounds', roundOrder: 'random', rounds: [
      { instruction: 'Первое слово', items, sample: { image, name: image.name }, shuffle: false, followUp: '' },
      { instruction: 'Предложение', items: Array.from({ length: 30 }, (_, i) => ({ text: 'Слово ' + i })),
        sample: null, shuffle: true, followUp: 'Прочитай.' },
    ] }];
    const [oldTask, newTask] = (await importProjectFile(await exportProjectFile(data))).tasks;
    assert.equal(composeTaskRounds(oldTask)[0].shuffle, false);
    assert.equal(composeTaskRounds(oldTask)[0].followUp, 'Прочитай.');
    assert.equal(newTask.roundOrder, 'random');
    assert.equal(newTask.rounds[1].items.length, 30);
    assert.equal(newTask.rounds[1].shuffle, true);
    assert.equal(await newTask.rounds[0].sample.image.text(), 'sample image');
  })()`, context);
});

test('choice tasks keep legacy question illustrations and retain round-specific images', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    const media = name => ({ name, image: new File([name], name, { type: 'image/png' }) });
    const options = [{ text: 'Кот', correct: true }, { text: 'Кит' }];
    const legacy = { ...data.tasks[0], type: 'choice', images: [media('старый.png')], options };
    const round = { text: 'Вопрос', images: [], audio: null, options, shuffle: false, showQuestion: true };
    data.tasks = [legacy, { ...legacy, id: 'mixed', roundOrder: 'sequential',
      rounds: [round, { ...round, images: [media('второй.png')] }] }];
    const [oldTask, mixed] = (await importProjectFile(await exportProjectFile(data))).tasks;
    assert.equal(await choiceTaskRounds(oldTask)[0].images[0].image.text(), 'старый.png');
    assert.deepEqual(choiceTaskRounds(mixed).map(item => item.images.map(image => image.name)),
      [['старый.png'], ['второй.png']]);
  })()`, context);
});

test('oral rounds preserve independent text and audio while legacy tasks remain playable', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    const legacy = data.tasks[0];
    const file = new File(['round narration'], 'раунд.wav', { type: 'audio/wav' });
    data.tasks = [legacy, { ...legacy, id: 'oral-rounds', text: 'Первый раунд', roundOrder: 'random', rounds: [
      { text: 'Первый раунд', images: [], audio: null },
      { text: '', images: [], audio: { file, name: file.name } },
    ] }];
    const [oldTask, newTask] = (await importProjectFile(await exportProjectFile(data))).tasks;
    assert.equal(oralTaskRounds(oldTask)[0].text, legacy.text);
    assert.equal(newTask.roundOrder, 'random');
    assert.equal(newTask.rounds[0].audio, null);
    assert.equal(await newTask.rounds[1].audio.file.text(), 'round narration');
    data.tasks[1].rounds[1].audio = null;
    await assert.rejects(importProjectFile(await exportProjectFile(data)), /повреждён/);
  })()`, context);
});

test('missing-picture rounds preserve fixed selections, timing and image data', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    const images = ['кот.png', 'кит.png', 'лиса.png'].map(name => ({
      name, image: new File([name], name, { type: 'image/png' }),
    }));
    images[1].disappear = true;
    data.tasks = [{ ...data.tasks[0], type: 'missing', roundOrder: 'random', rounds: [
      { ...newMissingRound(), images, selection: 'fixed' },
      { ...newMissingRound(), images, selection: 'random', count: 2, timing: 'automatic', seconds: 3,
        holes: false, shuffle: true, mode: 'appear', instruction: 'Запомни картинки',
        disappearQuestion: 'Кого больше нет?', appearQuestion: 'Кто пришёл?' },
    ] }];
    const [task] = (await importProjectFile(await exportProjectFile(data))).tasks;
    assert.equal(task.rounds[0].images[1].disappear, true);
    assert.equal(await task.rounds[0].images[1].image.text(), 'кит.png');
    assert.deepEqual([task.rounds[1].count, task.rounds[1].seconds, task.rounds[1].holes], [2, 3, false]);
    assert.equal(missingRoundMode(task, task.rounds[0]), 'disappear');
    assert.equal(missingRoundMode({ ...task, missingMode: 'mixed' }, task.rounds[0]), 'mixed');
    assert.equal(missingRoundMode({ ...task, missingMode: 'mixed' }, task.rounds[1]), 'appear');
    assert.equal(task.rounds[1].instruction, 'Запомни картинки');
    assert.equal(task.rounds[1].disappearQuestion, 'Кого больше нет?');
    assert.equal(task.rounds[1].appearQuestion, 'Кто пришёл?');
    data.tasks[0].rounds[0].count = 2;
    await assert.rejects(importProjectFile(await exportProjectFile(data)), /повреждён/);
  })()`, context);
});

test('sorting layout settings survive export and import', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    const appearance = {
      sortingPoolImageSize: '75', sortingGroupImageSize: '90', sortingGroupHeight: '60',
      sortingGroupBorderOpacity: '25', sortingPoolColumns: '3', sortingGroupColumns: '2',
    };
    Object.assign(data.appearance.values, appearance);
    const restored = await importProjectFile(await exportProjectFile(data));
    for (const [key, value] of Object.entries(appearance)) {
      assert.equal(restored.appearance.values[key], value);
    }
  })()`, context);
});

test('double tasks deal one common ID and preserve manual mixed rounds', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    const image = new File(['element image'], 'элемент.png', { type: 'image/png' });
    const elements = Array.from({ length: 19 }, (_, i) => ({
      id: String(i), text: 'Слово ' + i, media: { image, name: image.name },
    }));
    const ids = elements.map(element => element.id);
    const eligible = new Set(ids);
    for (let size = 3; size <= 10; size++) {
      assert.equal(validDoubleRound(dealDoubleRound(ids, size, () => .4), size, eligible), true);
    }
    const round = dealDoubleRound(ids, 7, () => .4);
    const area = {
      doubleShape: 'rectangle', background: '#ffeeaa', opacity: '64',
      border: '#331122', thickness: '12', borderOpacity: '40', radius: '24',
    };
    data.tasks = [{ ...data.tasks[0], type: 'double', display: 'mixed', cardSize: 7,
      roundOrder: 'sequential', roundMode: 'manual', answerMode: 'pair', roundCount: 1, elements, rounds: [round], design: { area } }];
    const [restored] = (await importProjectFile(await exportProjectFile(data))).tasks;
    assert.equal(restored.display, 'mixed');
    assert.equal(restored.answerMode, 'pair');
    assert.deepEqual(restored.design.area, area);
    assert.deepEqual(restored.rounds[0], round);
    assert.equal(await restored.elements[0].media.image.text(), 'element image');
    data.tasks[0].rounds[0].right = [...round.left];
    await assert.rejects(importProjectFile(await exportProjectFile(data)), /повреждён/);
  })()`, context);
});

test('Bingo recognizes legacy records and skips games from other constructors', () => {
  vm.runInContext(`(() => {
    const legacy = { id: 'legacy', data: { settings: { size: '2' } } };
    const bingo = { id: 'bingo', gameType: 'bingo', data: { settings: { size: '5' } } };
    const other = { id: 'future', gameType: 'dobble', data: {} };
    assert.equal(normalizeStoredProject(legacy), legacy);
    assert.equal(legacy.data.settings.size, 2);
    assert.equal(normalizeStoredProject(bingo), bingo);
    assert.equal(bingo.data.settings.size, 5);
    assert.equal(normalizeStoredProject(other), undefined);
    assert.deepEqual(other.data, {});
  })()`, context);
});

test('individual field labels, message variants and independent positions survive export', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    const legacy = await importProjectFile(await exportProjectFile(data));
    assert.equal(legacy.appearance.captions, undefined);
    data.appearance.captions = {
      'caption:player1': { text: 'Анна', Color: '#aabbcc', Shadow: 'on', Weight: 'bold' },
      'caption:player2': { hidden: true },
      'caption:status': { text_draw: '{игрок}, открой карточку!' },
      'caption:draw': { text: 'Открыть', Stroke: 'on', StrokeWidth: '2' },
      'caption:sound': { text_soundOn: 'Со звуком', text_soundOff: 'Без звука' },
    };
    data.appearance.layout = { draw: { x: .5, y: .5, scale: 1.5 },
      'caption:draw': { x: .4, y: .6, scale: .8 } };
    const copy = await importProjectFile(await exportProjectFile(data));
    assert.deepEqual(copy.appearance.captions, data.appearance.captions);
    assert.deepEqual(copy.appearance.layout, data.appearance.layout);
    assert.equal(copy.settings.player1, defaultGameSettings.player1);
    data.appearance.captions['caption:draw'].hidden = 'false';
    await assert.rejects(importProjectFile(await exportProjectFile(data)));
  })()`, context);
});

test('font files and references survive export and are optional for older projects', async () => {
  await vm.runInContext(`(async () => {
    const data = freshProjectData();
    const old = await importProjectFile(await exportProjectFile(data));
    assert.equal(old.appearance.fonts, undefined);
    assert.equal(old.appearance.values.playerFont, 'system');
    const id = 'bingoFont0123456789abcdef01234567';
    const file = new Blob(['font bytes'], { type: 'application/octet-stream' });
    data.appearance.fonts = [{ id, file, name: 'Шрифт' }];
    data.appearance.values.playerFont = id;
    data.tasks[0].typography = { task: { Font: id } };
    const copy = await importProjectFile(await exportProjectFile(data));
    assert.equal(await copy.appearance.fonts[0].file.text(), 'font bytes');
    assert.equal(copy.appearance.values.playerFont, id);
    assert.equal(copy.tasks[0].typography.task.Font, id);
    assert.equal(typographyValue('player', 'Font', id), id + ', system-ui, sans-serif');
    assert.equal(typographyValue('task', 'Font', 'bad;value'), '');
    data.appearance.fonts[0].id = 'bad;value';
    await assert.rejects(importProjectFile(await exportProjectFile(data)));
  })()`, context);
});

test('old projects keep the previous turn display and the new option survives export', async () => {
  await vm.runInContext(`(async () => {
    assert.equal(readGameSettings(new URLSearchParams()).clearCardOnTurn, false);
    assert.equal(readGameSettings(new URLSearchParams('clearCardOnTurn=on')).clearCardOnTurn, true);
    const data = freshProjectData();
    delete data.settings.clearCardOnTurn;
    for (const value of [undefined, true, false]) {
      if (value !== undefined) data.settings.clearCardOnTurn = value;
      const restored = await importProjectFile(await exportProjectFile(data));
      assert.equal(restored.settings.clearCardOnTurn, value === true);
    }
  })()`, context);
});
