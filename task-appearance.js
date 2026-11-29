'use strict';

const taskSurfaceFields = {
  background: ['Цвет подложки', '#26374b'],
  opacity: ['Непрозрачность подложки', 100, 0, 100, '%'],
  border: ['Цвет рамки', '#50617a'],
  thickness: ['Толщина рамки', 1, 0, 10, ' пкс'],
  borderOpacity: ['Непрозрачность рамки', 100, 0, 100, '%'],
  radius: ['Скругление углов', 12, 0, 48, ' пкс'],
};

const taskHighlightShapes = {
  circle: 'Круг',
  square: 'Квадрат',
  rounded: 'Скруглённый прямоугольник',
  glow: 'Свечение по контуру изображения',
};

function taskHighlightFields(color) {
  return {
    shape: ['Форма выделения', 'rounded', taskHighlightShapes],
    color: ['Цвет выделения', color],
    thickness: ['Толщина выделения', 3, 0, 10, ' пкс'],
    opacity: ['Непрозрачность выделения', 100, 0, 100, '%'],
  };
}

const taskAppearanceGroups = {
  window: ['Окно задания', {
    ...taskSurfaceFields,
    background: ['Цвет фона', '#182235'],
    opacity: ['Непрозрачность фона', 100, 0, 100, '%'],
    thickness: ['Толщина рамки', 1, 0, 16, ' пкс'],
    borderOpacity: null,
  }],
  area: ['Игровые области', {
    doubleShape: ['Форма игрового поля', 'circle', { circle: 'Круг', square: 'Квадрат', rectangle: 'Прямоугольник' }],
    ...taskSurfaceFields,
    thickness: ['Толщина рамки', 1, 0, 12, ' пкс'],
  }],
  card: ['Карточки и изображения', taskSurfaceFields],
  selected: ['Выделение выбранного элемента', taskHighlightFields('#aebcff')],
  right: ['Выделение правильного ответа', taskHighlightFields('#6bf4c1')],
  wrong: ['Выделение неправильного ответа', taskHighlightFields('#f19a9a')],
  button: ['Кнопки', {
    background: ['Цвет кнопок', '#6bf4c1'],
    color: ['Цвет текста кнопок', '#102822'],
    border: ['Цвет рамки', '#50617a'],
    thickness: ['Толщина рамки', 0, 0, 8, ' пкс'],
    radius: ['Скругление углов', 10, 0, 40, ' пкс'],
  }],
  layout: ['Размеры и отступы', {
    padding: ['Внутренний отступ окна', 12, 0, 24, ' пкс'],
    imageSize: ['Размер изображений', 100, 40, 100, '%'],
    gap: ['Расстояние между элементами', 8, 0, 24, ' пкс'],
    width: ['Ширина игровой области', 100, 65, 100, '%'],
    dropWidth: ['Ширина области ответов', 48, 25, 65, '%'],
    groupHeight: ['Высота областей сортировки', 58, 35, 75, '%'],
  }],
};

const taskAreaTypes = ['choice', 'sorting', 'pairs', 'sequence', 'memory', 'compose', 'missing', 'double'];

const taskHighlightTypes = ['choice', 'odd', 'sorting', 'pairs', 'sequence', 'memory', 'compose', 'double'];
const taskHighlightGroups = ['selected', 'right', 'wrong'];

function taskAppearanceValue(field, value) {
  const [, , min, max, unit] = field;
  if (typeof min === 'object') return Object.hasOwn(min, value) ? value : '';
  if (min === undefined) return /^#[0-9a-f]{6}$/i.test(value) ? value : '';
  if (value == null || value === '' || !Number.isFinite(Number(value))) return '';
  return Math.max(min, Math.min(max, Number(value))) + (unit === '%' ? '%' : 'px');
}
