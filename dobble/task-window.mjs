import { shuffle } from './engine.mjs';
import { taskWindowDefaults, taskMediaIds, fontFamilies } from './project.mjs';
import { decodeTaskMedia, independentTypes } from './task-policy.mjs';

const components = {
  choice: 'mountChoiceRounds', odd: 'mountOddTask', sorting: 'mountSortingTask', pairs: 'mountPairsTask',
  count: 'mountCountTask', reveal: 'mountRevealTask', magic: 'mountMagicTask', double: 'mountDoubleTask',
  missing: 'mountMissingTask', memory: 'mountMemoryTask', sequence: 'mountSequenceTask', compose: 'mountComposeTask',
};

const scripts = new Map();
function loadScript(file) {
  if (!scripts.has(file)) {
    const script = document.createElement('script');
    script.src = new URL(file, import.meta.url);
    scripts.set(file, new Promise((resolve, reject) => {
      script.onload = resolve;
      script.onerror = () => {
        scripts.delete(file);
        script.remove();
        reject(new Error('Не удалось загрузить задание.'));
      };
      document.head.append(script);
    }));
  }
  return scripts.get(file);
}

function stylesheet(file) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL(file, import.meta.url);
  document.head.append(link);
  return link;
}

let sharedStyles;
async function prepareType(type) {
  if (type === 'oral' || !Object.hasOwn(components, type)) {
    return type === 'oral' ? loadScript('../tasks.js') : undefined;
  }
  sharedStyles ??= (() => {
    const link = stylesheet('../task-typography.css');
    link.dataset.taskComponent = 'typography';
    const marker = document.createElement('meta');
    marker.id = 'component-styles';
    link.after(marker);
    return new Promise((resolve, reject) => { link.onload = resolve; link.onerror = reject; });
  })();
  await Promise.all([sharedStyles, loadScript('../tasks.js'), loadScript('../game-components.js')]);
  await globalThis.loadTaskComponent(type, '../');
}

export function createTaskWindow({ asset, media, appearance, uiFont, onAnswer }) {
  stylesheet('./task-window.css');
  const dialog = document.createElement('dialog');
  dialog.id = 'task';
  dialog.className = 'dobble-task';
  dialog.innerHTML = `
    <div class="task-sheet">
      <p data-round hidden></p>
      <div class="task-body">
        <p class="task-text"></p>
        <div class="task-images" hidden></div>
        <div id="task-choice" hidden></div>
      </div>
      <audio controls aria-label="Аудио задания" hidden></audio>
      <button id="check-choice" class="task-action" type="button" hidden>Проверить</button>
      <button id="close-task-preview" class="task-action" type="button" hidden>Закрыть предпросмотр</button>
      <button data-next class="task-action" type="button" hidden>Далее</button>
      <button id="complete" class="task-action" type="button" hidden>Выполнено</button>
    </div>`;
  document.body.append(dialog);
  const find = selector => dialog.querySelector(selector);
  const body = find('.task-body');
  const prompt = find('.task-text');
  const pictures = find('.task-images');
  const area = find('#task-choice');
  const audio = find('audio');
  const check = find('#check-choice');
  const roundCounter = find('[data-round]');
  const next = find('[data-next]');
  const close = find('#close-task-preview');
  const done = find('#complete');
  Object.assign(globalThis, {
    shuffle, task: dialog, taskAudio: audio, taskImages: pictures, taskComplete: done, taskPreviewClose: close, oralRoundNext: next,
    previewingTask: false,
  });
  let active;
  let dispose;
  const warmed = new Map();
  function setReady(ready) { done.hidden = !ready; }
  function clear() {
    dispose?.();
    dispose = undefined;
    if (dialog.dataset.interactiveType) {
      dialog.classList.remove('has-' + dialog.dataset.interactiveType);
      delete dialog.dataset.interactiveType;
    }
    area.replaceChildren();
    prompt.hidden = false;
    pictures.replaceChildren();
    area.hidden = pictures.hidden = audio.hidden = check.hidden = roundCounter.hidden = next.hidden = true;
    next.onclick = null;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    setReady(false);
  }

  function refreshStyle() {
    const settings = { ...taskWindowDefaults, ...appearance() };
    const backdrop = asset(settings.backdrop);
    for (const [key, value] of Object.entries({
      width: settings.width + '%', height: settings.height + 'dvh', dim: settings.dim + '%', fill: `color-mix(in srgb, ${settings.color} ${settings.opacity}%, transparent)`,
      border: settings.border, 'border-width': settings.borderWidth + 'px', radius: settings.radius + 'px',
      font: settings.font === 'ui' ? uiFont() : fontFamilies[settings.font] ?? fontFamilies.system,
      'text-size': settings.textSize + 'px', 'text-color': settings.textColor, spacing: settings.spacing + 'px',
      button: settings.buttonColor, 'button-text': settings.buttonText, 'button-radius': settings.buttonRadius + 'px',
      image: settings.imageSize + '%', 'image-scale': settings.imageSize / 100,
    })) dialog.style.setProperty('--dobble-' + key, value);
    dialog.style.backgroundImage = backdrop ? `url("${backdrop}")` : '';
  }

  function addImage(url, name) {
    if (!url) return;
    const image = document.createElement('img');
    image.src = url;
    image.alt = name ?? '';
    pictures.append(image);
    pictures.hidden = false;
  }

  function fileUrl(file) {
    if (!file) return '';
    const id = Object.keys(media()).find(key => media()[key] === file);
    return asset(id);
  }

  function renderOral(content) {
    const configured = globalThis.oralTaskRounds(content);
    const rounds = content.roundOrder === 'random' ? shuffle(configured) : configured;
    const render = index => {
      clear();
      const round = rounds[index];
      prompt.textContent = round.text ?? '';
      for (const entry of round.images ?? []) addImage(fileUrl(entry.image), entry.name);
      if (round.audio?.file) {
        audio.src = fileUrl(round.audio.file);
        audio.hidden = false;
      }
      roundCounter.hidden = rounds.length <= 1;
      roundCounter.textContent = `Раунд ${index + 1} из ${rounds.length}`;
      next.hidden = index + 1 === rounds.length;
      next.onclick = () => render(index + 1);
      setReady(next.hidden);
    };
    render(0);
  }

  async function open(task, symbol, preview = false) {
    if (active) return;
    clear();
    refreshStyle();
    const token = {};
    globalThis.previewingTask = preview;
    close.textContent = 'Закрыть предпросмотр';
    close.hidden = !preview;
    prompt.textContent = 'Загружаем задание…';
    dialog.setAttribute('aria-label', 'Дополнительное задание');
    dialog.showModal();
    return new Promise(resolve => {
      active = { token, resolve, preview };
      const render = async () => {
        if (task.kind === 'speech') {
          const label = symbol?.label || symbol?.text || '';
          prompt.textContent = task.instruction.replaceAll('{символ}', () => label);
          if (task.showSymbol && symbol?.src) addImage(symbol.src, label);
          const name = task.showName ? label : task.showSymbol && !symbol?.src ? symbol?.text : '';
          if (name) {
            const text = document.createElement('p');
            text.className = 'task-symbol-name';
            text.textContent = name;
            pictures.append(text);
            pictures.hidden = false;
          }
          setReady(true);
          return;
        }
        const type = task.content.type;
        await prepareType(type);
        if (active?.token !== token) return;
        const content = decodeTaskMedia(task.content, media());
        if (type === 'oral') return renderOral(content);
        prompt.textContent = content.text ?? '';
        dialog.dataset.interactiveType = type;
        dialog.classList.add('has-' + type);
        dialog.setAttribute('aria-label', independentTypes[type] ?? 'Дополнительное задание');
        for (const entry of type === 'choice' ? [] : content.images ?? []) addImage(fileUrl(entry.image), entry.name);
        if (content.audio?.file && type !== 'choice') {
          audio.src = fileUrl(content.audio.file);
          audio.hidden = false;
        }
        if (type === 'reveal' || type === 'compose') area.before(audio);
        else if (audio.parentElement === body) body.after(audio);
        area.hidden = false;
        dispose = globalThis[components[type]](content, area, check, fileUrl, setReady, onAnswer, prompt);
      };
      render().catch(() => {
        if (active?.token !== token) return;
        clear();
        prompt.textContent = 'Не удалось открыть задание.';
        close.textContent = 'Закрыть';
        close.hidden = false;
      });
    });
  }

  dialog.addEventListener('cancel', event => {
    if (!active?.preview) event.preventDefault();
  });
  dialog.addEventListener('close', () => {
    const prior = active;
    active = undefined;
    clear();
    prior?.resolve();
  });
  done.addEventListener('click', () => dialog.close());
  close.addEventListener('click', () => dialog.close());
  return {
    open, refreshStyle,
    close: () => { if (dialog.open) dialog.close(); },
    warm(task) {
      if (task.kind !== 'independent' || !task.content) return;
      prepareType(task.content.type).catch(() => {});
      const files = media();
      for (const id of taskMediaIds(task.content)) {
        if (!files[id]?.type.startsWith('image/')) continue;
        const url = asset(id);
        if (!url || warmed.has(url)) continue;
        const img = new Image();
        img.src = url;
        warmed.set(url, img);
        img.decode().catch(() => {});
      }
      for (const url of warmed.keys()) {
        if (warmed.size <= 60) break;
        warmed.delete(url);
      }
    },
  };
}
