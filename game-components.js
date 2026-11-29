'use strict';

const taskComponentFiles = {
  choice: 'choice', odd: 'choice', sorting: 'sorting', pairs: 'pairs', sequence: 'sequence',
  compose: 'sequence', memory: 'memory', magic: 'magic', reveal: 'reveal', count: 'count', missing: 'missing', double: 'double',
};
const taskComponentOrder = ['choice', 'sorting', 'pairs', 'sequence', 'typography', 'memory', 'magic', 'reveal', 'count', 'missing', 'double'];
const loadedTaskStyles = new Map();
const loadedTaskScripts = new Map();

function loadGameResource(resources, name, element, before) {
  if (!resources.has(name)) {
    const loading = new Promise((resolve, reject) => {
      element.onload = resolve;
      element.onerror = () => {
        resources.delete(name);
        element.remove();
        reject(new Error('Не удалось загрузить компоненты игры.'));
      };
    });
    resources.set(name, loading);
    if (before) before.before(element);
    else document.head.append(element);
  }
  return resources.get(name);
}

function loadTaskStyle(component, base) {
  if (loadedTaskStyles.has(component)) return loadedTaskStyles.get(component);
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = base + component + '-game.css';
  css.dataset.taskComponent = component;
  const position = taskComponentOrder.indexOf(component);
  const nextStyle = [...document.querySelectorAll('[data-task-component]')].find(link =>
    taskComponentOrder.indexOf(link.dataset.taskComponent) > position);
  return loadGameResource(loadedTaskStyles, component, css, nextStyle ?? document.querySelector('#component-styles'));
}

function loadTaskComponent(type, base = '') {
  if (!Object.hasOwn(taskComponentFiles, type)) return Promise.resolve();
  const component = taskComponentFiles[type];
  const script = document.createElement('script');
  script.src = base + component + '-game.js';
  const dependencies = type === 'memory' ? [loadTaskComponent('sequence', base)] : [];
  return Promise.all([
    ...dependencies, loadTaskStyle('choice', base), loadTaskStyle(component, base),
    loadGameResource(loadedTaskScripts, component, script),
  ]);
}

function loadLocalProjectStorage() {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'projects.js';
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
}
