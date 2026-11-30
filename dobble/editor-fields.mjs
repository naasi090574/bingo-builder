import { bundledFontLabels, textStyleGroups } from './project.mjs';

const range = (key, label, min, max, unit = '%', step = 1) => [key, label, 'range', { min, max, step, unit }];
const select = (key, label, values) => [key, label, 'select', values];
const color = (key, label) => [key, label, 'color'];
const toggle = (key, label) => [key, label, 'checkbox'];
const font = key => select(key, 'Шрифт', { system: 'Системный', serif: 'С засечками', mono: 'Моноширинный', ...bundledFontLabels, custom: 'Свой шрифт' });

const typography = key => [
  ...(key in textStyleGroups ? [toggle(key + 'Enabled', 'Использовать отдельное оформление')] : []),
  font(key + 'Font'), [key + 'FontFile', 'Загрузить шрифт', 'font'],
  range(key + 'Size', 'Размер текста', 50, 160),
  color(key + 'Color', 'Цвет текста'), range(key + 'Weight', 'Насыщенность', 300, 900, '', 100),
  range(key + 'Spacing', 'Межбуквенный интервал', -3, 12, ' пкс', .5),
];

export const sections = [
  ['О проекте', [
    ['title', 'Название игры', 'text'], ['description', 'Описание игры', 'textarea'],
    ['teacher', 'Комментарий для педагога', 'textarea'], ['cover', 'Обложка', 'image'],
  ]],
  ['Правила игры', [
    select('mode', 'Режим игры', { classic: 'Классический', all: 'Одна против всех', timed: 'На время', competition: 'Соревнование' }),
    range('size', 'Символов на карточке', 2, 15, ''), ['rounds', 'Раундов', 'number', { min: 1, max: 1000 }],
    ['opponents', 'Дополнительных карточек', 'number', { min: 1, max: 12 }],
    ['first', 'Имя первого игрока', 'text'], ['second', 'Имя второго игрока', 'text'],
    select('answer', 'Проверка ответа', { single: 'Нажать один символ', both: 'Нажать оба символа', oral: 'Устный ответ' }),
    select('transition', 'Переход', { manual: 'Ручной', auto: 'Автоматический' }),
    range('delay', 'Задержка перехода', 0, 5000, ' мс', 50),
  ]],
  ['Дизайн карточек (символов)', [
    range('scale', 'Масштаб символов', 25, 100), range('imageScale', 'Масштаб изображений', 25, 100),
    range('symbolGap', 'Расстояние между символами', 0, 24, ' пкс'),
    toggle('rotate', 'Случайный поворот'), range('angle', 'Диапазон поворота ±', 0, 180, '°'),
    toggle('randomSize', 'Случайный размер символов'),
    range('innerSize', 'Внутренняя область для символов', 40, 100),
    range('paddingX', 'Горизонтальные отступы символов', 0, 30), range('paddingY', 'Вертикальные отступы символов', 0, 30),
  ]],
  ['Дизайн игровых полей', [
    select('shape', 'Форма поля', { circle: 'Круг', square: 'Квадрат', rectangle: 'Прямоугольник', rounded: 'Скруглённый квадрат' }),
    ['backdrop', 'Подложка поля', 'image'], toggle('noCardFill', 'Отключить фон поля'),
    toggle('noCardBorder', 'Отключить рамку поля'),
    range('cardSize', 'Размер поля', 45, 100), range('cardGap', 'Расстояние между полями', 0, 48, ' пкс'),
    color('cardColor', 'Цвет фона поля'), range('cardOpacity', 'Непрозрачность фона поля', 0, 100),
    color('cardBorder', 'Цвет рамки'), range('borderWidth', 'Толщина рамки', 0, 12, ' пкс'),
    range('radius', 'Скругление', 0, 45), range('shadow', 'Тень', 0, 24, ' пкс'),
  ]],
  ['Оформление игры', [
    select('backgroundMode', 'Фон', { color: 'Однотонный', image: 'Изображение', transparent: 'Прозрачный' }),
    color('gameColor', 'Цвет фона'), ['gameBackground', 'Фоновое изображение', 'image'],
    range('bgSize', 'Размер изображения фона', 10, 200), range('bgX', 'Положение фона по горизонтали', 0, 100),
    range('bgY', 'Положение фона по вертикали', 0, 100),
    ...[1, 2].flatMap(number => [
      ['hero' + number, `Персонаж ${number}`, 'image'],
      range(`hero${number}Size`, `Размер персонажа ${number}`, 4, 38),
      range(`hero${number}X`, `Горизонтальное положение персонажа ${number}`, 0, 100),
      range(`hero${number}Y`, `Вертикальное положение персонажа ${number}`, 0, 100),
    ]),
    color('panelColor', 'Цвет панелей'),
    range('panelOpacity', 'Непрозрачность панелей', 0, 100),
    range('barWidth', 'Ширина верхней панели', 25, 100),
    ...['bar'].map((key, i) => select(key + 'Side', `Положение ${i ? 'нижней' : 'верхней'} панели`,
      { start: 'Слева', center: 'По центру', end: 'Справа' })),
    toggle('hideScore', 'Скрыть счёт игроков'),
    toggle('hideFeedback', 'Скрыть подсказки'),
    toggle('hideSound', 'Скрыть управление звуком'),
    range('muteSize', 'Размер иконки звука', 18, 56, ' пкс'), color('muteColor', 'Цвет иконки звука'),
    range('muteX', 'Положение иконки звука по горизонтали', 0, 100),
    range('muteY', 'Положение иконки звука по вертикали', 0, 100),
  ]],
  ['Подсветка ответов', [
    select('matchEffect', 'Эффект правильного ответа', {
      glow: 'Свечение по контуру', frame: 'Рамка', grow: 'Небольшое увеличение', check: 'Галочка', none: 'Без эффекта',
    }),
    color('matchColor', 'Цвет подсветки правильного ответа'),
    toggle('matchGlowEnabled', 'Включить свечение'), toggle('matchZoomEnabled', 'Включить увеличение'),
    range('matchGlow', 'Интенсивность свечения', 0, 30, ' пкс'),
    range('matchZoom', 'Увеличение при совпадении', 0, 30),
    range('matchDuration', 'Длительность анимации совпадения', 0, 1200, ' мс', 20),
    color('wrongColor', 'Цвет подсветки неправильного ответа'),
  ]],
  ['Нижние кнопки игры', [
    color('buttonColor', 'Цвет фона кнопок'), color('buttonText', 'Цвет текста кнопок'),
    range('buttonBorderWidth', 'Толщина рамки кнопок', 0, 8, ' пкс'),
    color('buttonBorderColor', 'Цвет рамки кнопок'),
    range('buttonRadius', 'Скругление углов кнопок', 0, 30, ' пкс'),
    range('controlsWidth', 'Ширина нижней панели', 25, 100),
    select('controlsSide', 'Положение нижней панели', { start: 'Слева', center: 'По центру', end: 'Справа' }),
    toggle('hidePass', 'Скрыть пропуск хода'),
    ...typography('buttonLabel'),
  ]],
  ['Прогресс раундов', [
    select('progressMode', 'Индикатор прохождения', { legacy: 'Текстовый счётчик', images: 'Картинки достижений', both: 'Счётчик и картинки', none: 'Без индикатора' }),
    select('achievementSource', 'Картинки достижений', { shared: 'Одна картинка для всех раундов', individual: 'Отдельная картинка для каждого раунда' }),
    ['achievement', 'Общая картинка достижения', 'image'],
    range('achievementSize', 'Размер картинок достижений', 8, 96, ' пкс'),
    range('achievementGap', 'Расстояние между картинками', 0, 24, ' пкс'),
    range('achievementX', 'Положение картинок по горизонтали', 0, 100),
    range('achievementY', 'Положение картинок по вертикали', 0, 100),
    select('achievementDirection', 'Расположение картинок', { horizontal: 'Горизонтальное', vertical: 'Вертикальное' }),
    toggle('achievementEmpty', 'Показывать пустые позиции'),
    toggle('achievementAnimation', 'Анимация появления картинок'),
  ]],
  ['Положение счётчика раундов', [
    toggle('hideRounds', 'Скрыть текстовый счётчик'),
    range('roundX', 'Счётчик по горизонтали', 0, 100), range('roundY', 'Счётчик по вертикали', 0, 100),
  ]],
  ['Таймер', [
    select('timerMode', 'Таймер', { auto: 'Только в режиме «На время»', on: 'Включён', off: 'Выключен' }),
    toggle('hideTimer', 'Скрыть плашку таймера'),
    ['timerMinutes', 'Минуты', 'number', { min: 0, max: 60 }],
    ['timerSecondPart', 'Секунды', 'number', { min: 0, max: 59 }],
    select('timerScope', 'Отсчёт времени', { game: 'На всю игру', round: 'На каждый раунд' }),
    select('timerAction', 'Когда время вышло', {
      finish: 'Завершить игру', continue: 'Продолжить без отсчёта', retry: 'Запустить отсчёт заново',
      skip: 'Перейти к следующему раунду',
    }),
    range('timerSize', 'Размер плашки таймера', 60, 160),
    range('timerX', 'Таймер по горизонтали', 0, 100), range('timerY', 'Таймер по вертикали', 0, 100),
    color('timerFill', 'Цвет подложки таймера'), range('timerOpacity', 'Непрозрачность подложки таймера', 0, 100),
    ['timerBackdrop', 'Изображение подложки таймера', 'image'],
    ...typography('timerText'),
    toggle('timerPauseVisible', 'Показывать кнопку паузы'),
    color('timerButtonFill', 'Цвет фона кнопки паузы'),
    ...typography('timerButtonText'),
    toggle('timerBar', 'Показывать полоску оставшегося времени'),
    color('timerBarColor', 'Цвет полоски'), color('timerBarTrack', 'Цвет фона полоски'),
    toggle('timerWarning', 'Менять цвет перед окончанием'),
    color('timerWarningColor', 'Цвет при малом остатке времени'),
  ]],
  ...[['Шрифт символов', 'symbol'], ['Шрифт интерфейса', 'ui'],
    ...Object.entries(textStyleGroups).filter(([key]) => !key.startsWith('timer') && key !== 'buttonLabel').map(([key, title]) => [title, key]),
  ].map(([title, key]) => [title, typography(key)]),
];
