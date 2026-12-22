'use strict';

const victoryLabels = {
  horizontal: 'Горизонталь',
  vertical: 'Вертикаль',
  diagonal: 'Диагональ',
  line: 'Линия в любом направлении',
  full: 'Всё поле',
};

const taskOrderLabels = { random: 'Случайный', sequential: 'Последовательный' };

const defaultGameSettings = {
  title: 'Бинго',
  boardTitle: 'Бинго',
  showBoardTitle: 'yes',
  player1: 'Игрок 1',
  player2: 'Игрок 2',
  size: 4,
  order: 'random',
  victory: 'line',
  missedDraw: 'retry',
  clearCardOnTurn: false,
  tasksEnabled: true,
};

function readGameSettings(params) {
  const readText = (key, limit) =>
    params.get(key)?.trim().slice(0, limit) || defaultGameSettings[key];
  const size = Number(params.get('size'));
  const order = params.get('order');
  const victory = params.get('victory');
  const tasksEnabledValue = params.get('tasksEnabled');
  const fromForm = typeof FormData !== 'undefined' && params instanceof FormData;
  const tasksEnabled = tasksEnabledValue === null
    ? (fromForm ? false : defaultGameSettings.tasksEnabled)
    : ['true', 'on', '1', 'enabled'].includes(tasksEnabledValue);

  const title = params.get('title')?.trim().slice(0, 60) ?? defaultGameSettings.title;
  return {
    title,
    boardTitle: params.get('boardTitle')?.trim().slice(0, 60) ?? title,
    showBoardTitle: params.get('showBoardTitle') === 'no' ? 'no' : 'yes',
    player1: readText('player1', 32),
    player2: readText('player2', 32),
    size: [2, 3, 4, 5].includes(size) ? size : defaultGameSettings.size,
    order: Object.hasOwn(taskOrderLabels, order) ? order : defaultGameSettings.order,
    victory: Object.hasOwn(victoryLabels, victory) ? victory : defaultGameSettings.victory,
    missedDraw: params.get('missedDraw') === 'pass' ? 'pass' : defaultGameSettings.missedDraw,
    clearCardOnTurn: ['true', 'on', '1'].includes(params.get('clearCardOnTurn')),
    tasksEnabled,
  };
}
