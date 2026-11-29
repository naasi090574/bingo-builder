const range = (key, label, min, max, unit = '%', step = 1) => [key, label, 'range', { min, max, step, unit }];
const select = (key, label, values) => [key, label, 'select', values];
const color = (key, label) => [key, label, 'color'];
const toggle = (key, label) => [key, label, 'checkbox'];
const font = key => select(key, 'Шрифт', { system: 'Системный', serif: 'С засечками', mono: 'Моноширинный', custom: 'Свой шрифт' });

export const sections = [
  ['О проекте', [
    ['title', 'Название игры', 'text'], ['description', 'Описание игры', 'textarea'],
    ['teacher', 'Комментарий для педагога', 'textarea'], ['cover', 'Обложка', 'image'],
  ]],
  ['Правила игры', [
    select('mode', 'Режим игры', { classic: 'Классический', all: 'Одна против всех', timed: 'На время', competition: 'Соревнование' }),
    range('size', 'Символов на карточке', 2, 15, ''), ['rounds', 'Раундов', 'number', { min: 1, max: 1000 }],
    ['opponents', 'Дополнительных карточек', 'number', { min: 1, max: 12 }],
    ['seconds', 'Продолжительность таймера, с', 'number', { min: 1, max: 3600 }],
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
    color('buttonColor', 'Цвет кнопок'), color('buttonText', 'Текст кнопок'), color('panelColor', 'Цвет панелей'),
    range('panelOpacity', 'Непрозрачность панелей', 0, 100),
    range('barWidth', 'Ширина верхней панели', 25, 100), range('controlsWidth', 'Ширина нижней панели', 25, 100),
    ...['bar', 'controls'].map((key, i) => select(key + 'Side', `Положение ${i ? 'нижней' : 'верхней'} панели`,
      { start: 'Слева', center: 'По центру', end: 'Справа' })),
    color('matchColor', 'Подсветка правильного ответа'),
    toggle('hideRounds', 'Скрыть счётчик раундов'), toggle('hideScore', 'Скрыть счёт'),
    toggle('hideTimer', 'Скрыть таймер'), toggle('hideFeedback', 'Скрыть подсказки'),
    toggle('hidePass', 'Скрыть пропуск хода'), toggle('hideSound', 'Скрыть управление звуком'),
  ]],
  ...[['Шрифт символов', 'symbol'], ['Шрифт интерфейса', 'ui']].map(([title, key]) => [title, [
    font(key + 'Font'), [key + 'FontFile', 'Загрузить шрифт', 'font'],
    range(key + 'Size', 'Размер текста', 50, 160),
    color(key + 'Color', 'Цвет текста'), range(key + 'Weight', 'Насыщенность', 300, 900, '', 100),
    range(key + 'Spacing', 'Межбуквенный интервал', -3, 12, ' пкс', .5),
  ]]),
];
