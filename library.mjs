import { readProject as readDobble, listDobbleProjects, saveProject as saveDobble, removeDobbleProject,
  newDobbleId, dobbleId, ensureRoundPlan, compactProject, readMedia } from './dobble/project.mjs';
import { exportDobble, importDobble } from './dobble/backup.mjs';
import { validateDobble } from './dobble/validation.mjs';
import { optimizeImage } from './dobble/media.mjs';

const $ = selector => document.querySelector(selector);
const list = $('#games');
const status = $('#library-status');
const details = $('#edit-details');
const form = $('#details-form');
const login = $('#cloud-login');
const coverUrls = new Set();
const cloudCovers = new Map();
let games = [];
let cloud = { drafts: [], publications: {} };
let token = getPublisherToken();
let editing;
let busy = false;
const types = { bingo: 'БИНГО', dobble: 'Доббль' };

function element(tag, text = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function button(text, action) {
  const node = element('button', text);
  node.type = 'button';
  node.addEventListener('click', () => operation(action, node));
  return node;
}
function link(text, href) {
  const node = element('a', text);
  node.href = href;
  return node;
}
function command(action, localId = 'library', options = {}) {
  if (!token) throw new Error('Войдите в разделе «Облако и публикация».');
  return publicationRequest('/functions/v1/publish-game', { token, body: { action, localId, ...options } });
}
async function operation(action, node) {
  if (busy) return;
  busy = true;
  if (node) node.disabled = true;
  status.textContent = '';
  try { await action(); } catch (error) {
    status.textContent = error.message || 'Не удалось выполнить действие.';
    if (error.status === 401) signOut();
  } finally {
    busy = false;
    if (node) node.disabled = false;
  }
}
function signOut() {
  token = undefined;
  rememberPublisherToken();
  cloud = { drafts: [], publications: {} };
  login.hidden = false;
  $('#logout').hidden = true;
  refresh(false).catch(error => { status.textContent = error.message; });
}
async function loadCloud(id) {
  const read = () => command('draft-read', 'draft-' + id);
  const initial = await read();
  const decoded = await readPublishedProject(initial.publication.id, initial, { dobble: true, read });
  const project = validateDobble(await loadPublishedMedia(decoded));
  const modified = Date.parse(initial.publication.updated);
  await saveDobble(id, { ...project, modified: Number.isFinite(modified) ? modified : Date.now() });
  return project;
}
async function getProject(game) {
  return game.type === 'bingo' ? readProject(game.id) : await readDobble(game.id) ?? loadCloud(game.id);
}
async function identify(game, project) {
  if (game.id !== 'draft') return game.id;
  const id = newDobbleId();
  await saveDobble(id, { ...project, modified: Date.now() }, { replaceKey: 'draft' });
  game.id = id;
  return id;
}
function dobbleSnapshot(project, publish) {
  const snapshot = compactProject({ ...project, gameType: 'dobble' });
  ensureRoundPlan(snapshot, true);
  if (publish) snapshot.settings = { ...snapshot.settings, teacher: '' };
  return validateDobble(snapshot, { publish });
}
function publicUrl(type, id) {
  const url = new URL(type === 'dobble' ? 'dobble/' : 'game.html', location.href);
  url.searchParams.set('published', id);
  return url.href;
}
function showEmbed(game, publication) {
  const href = publicUrl(game.type, publication.id);
  $('#public-link').value = href;
  const open = $('#open-public');
  open.href = href;
  open.hidden = !publication.published;
  $('#public-code').value = `<iframe src="${href.replaceAll('&','&amp;')}" width="1280" height="720" title="Игра ${types[game.type]}" style="border:0" allow="autoplay; fullscreen" allowfullscreen></iframe>`;
  $('#embed-details').showModal();
}
async function cloudSave(game, publish) {
  const project = await getProject(game);
  if (!project) throw new Error('Проект не найден.');
  if (publish && game.type === 'bingo' &&
    uniqueCards(project.data.cards.cards).length < project.data.settings.size ** 2) throw new Error('В игре недостаточно уникальных карточек.');
  const data = game.type === 'dobble' ? dobbleSnapshot(project, publish) : project.data;
  const id = await identify(game, project);
  status.textContent = 'Подготовка файлов…';
  const result = await uploadPublishedProject({ id: publish ? id : 'draft-' + id, data }, token, (done, total) => {
    status.textContent = `Загружено файлов: ${done} из ${total}.`;
  });
  await refresh();
  status.textContent = publish ? 'Игра опубликована.' : 'Черновик сохранён в облаке.';
  if (publish) showEmbed(game, result.publication);
}
async function copyGame(game) {
  const original = await getProject(game);
  if (!original) throw new Error('Проект не найден.');
  const copy = structuredClone(original);
  if (game.type === 'bingo') {
    copy.id = 'project-' + crypto.randomUUID();
    copy.modified = Date.now();
    copy.data.settings.title = game.title.slice(0, 51) + ' — копия';
    await writeProject(copy);
  } else {
    copy.settings.title = game.title.slice(0, 51) + ' — копия';
    await saveDobble(newDobbleId(), { ...copy, modified: Date.now() });
  }
  await refresh(false);
  status.textContent = 'Копия сохранена.';
}
async function removeGame(game) {
  if (!confirm(`Удалить проект «${game.title}»? Опубликованная игра останется доступной, пока вы не снимете её с публикации.`)) return;
  if (game.type === 'bingo') await deleteProject(game.id);
  else {
    if (game.cloud) await command('draft-delete', 'draft-' + game.id);
    await removeDobbleProject(game.id);
  }
  await refresh();
  status.textContent = 'Проект удалён.';
}
async function exportGame(game) {
  const project = await getProject(game);
  const blob = exportDobble(dobbleSnapshot(project, false));
  const objectUrl = URL.createObjectURL(blob);
  const download = link('', objectUrl);
  download.download = game.title.replace(/[<>:"/\\|?*]/g, '-') + '.dobble';
  download.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
async function updateDetails() {
  const game = editing;
  const project = await getProject(game);
  const title = form.elements.title.value.trim();
  if (!title) throw new Error('Введите название игры.');
  const comment = form.elements.comment.value;
  const upload = form.elements.cover.files[0];
  const cover = upload ? await optimizeImage(upload, 640) : null;
  const remove = form.elements.removeCover.checked;
  if (game.type === 'bingo') {
    project.data.settings.title = title;
    project.comment = comment;
    if (cover || remove) project.cover = cover;
    project.modified = Date.now();
    await writeProject(project);
  } else {
    project.settings.title = title;
    project.settings.teacher = comment;
    if (remove) delete project.files.cover;
    if (cover) {
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await cover.arrayBuffer()));
      const id = Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('');
      project.files.cover = id;
      project.media[id] = cover;
    }
    await saveDobble(game.id, { ...project, modified: Date.now() });
  }
  details.close();
  await refresh(false);
  status.textContent = 'Изменения сохранены.';
}

const fallbackPictures = {
  bingo: ['apple', 'bee', 'duck'],
  dobble: ['butterfly', 'pear', 'balloon'],
};

function imageUrl(value) {
  if (value instanceof Blob) {
    const url = URL.createObjectURL(value);
    coverUrls.add(url);
    return url;
  }
  return value || '';
}

function renderCover(game) {
  const cover = element('div');
  cover.className = 'game-cover';
  cover.dataset.type = game.type;
  const collage = element('div');
  collage.className = 'cover-collage';
  collage.setAttribute('aria-hidden', 'true');
  cover.append(collage);
  const setPictures = pictures => {
    collage.replaceChildren(...pictures.map(picture => {
      const tile = element('span');
      const image = element('img');
      image.alt = '';
      image.loading = 'lazy';
      image.src = imageUrl(picture);
      tile.append(image);
      return tile;
    }));
  };
  setPictures(fallbackPictures[game.type].map(name => `assets/${name}.png`));
  const showCover = (source, kind = 'custom') => {
    if (!source || !cover.isConnected) return;
    const image = element('img');
    image.className = 'cover-image';
    image.alt = '';
    image.loading = 'lazy';
    image.addEventListener('load', () => {
      if (!cover.isConnected || cover.querySelector('.cover-image') !== image) return;
      cover.dataset.image = kind;
      collage.hidden = true;
    }, { once: true });
    cover.querySelector('.cover-image')?.remove();
    cover.append(image);
    image.src = imageUrl(source);
  };
  if (game.type === 'bingo') {
    const appearance = game.data?.appearance;
    const background = appearance?.values?.backgroundMode === 'image' ? appearance.background : null;
    const pictures = game.data?.cards?.cards.filter(card => card.image).slice(0, 3).map(card => card.image);
    if (!game.cover && !background && pictures?.length) setPictures(pictures);
    if (game.cover || background) queueMicrotask(() => showCover(game.cover ?? background, game.cover ? 'custom' : 'scene'));
  } else if (game.cover || game.background || game.pictures?.length) {
    readMedia([game.cover, game.background, ...(game.pictures ?? [])]).then(files => {
      if (files[game.cover] || files[game.background]) {
        showCover(files[game.cover] ?? files[game.background], files[game.cover] ? 'custom' : 'scene');
      } else if (cover.isConnected) {
        const pictures = (game.pictures ?? []).map(id => files[id]).filter(Boolean);
        if (pictures.length) setPictures(pictures);
      }
    }).catch(() => {});
  } else if (game.cloud && !game.local) {
    if (!cloudCovers.has(game.id)) cloudCovers.set(game.id, command('draft-cover', 'draft-' + game.id));
    cloudCovers.get(game.id).then(({ url }) => {
      if (url) showCover(checkedStorageUrl(url).href);
    }).catch(() => {});
  }
  return cover;
}

let selectedCoverUrl;
function showCoverSelection() {
  if (selectedCoverUrl) URL.revokeObjectURL(selectedCoverUrl);
  selectedCoverUrl = undefined;
  const preview = $('#cover-preview');
  const file = form.elements.cover.files[0];
  preview.replaceChildren();
  if (file) {
    const image = element('img');
    image.alt = 'Новая обложка';
    selectedCoverUrl = URL.createObjectURL(file);
    image.src = selectedCoverUrl;
    preview.append(image);
  } else if (editing) preview.append(renderCover({
    ...editing, cover: form.elements.removeCover.checked ? null : editing.cover,
  }));
  preview.hidden = !preview.childElementCount;
}
form.elements.cover.addEventListener('change', showCoverSelection);
form.elements.removeCover.addEventListener('change', showCoverSelection);
details.addEventListener('close', () => {
  if (selectedCoverUrl) URL.revokeObjectURL(selectedCoverUrl);
  selectedCoverUrl = undefined;
  $('#cover-preview').replaceChildren();
});

function render() {
  for (const url of coverUrls) URL.revokeObjectURL(url);
  coverUrls.clear();
  const query = $('#game-search').value.trim().toLowerCase();
  const type = $('#game-type').value;
  const visible = games.filter(game => (!type || game.type === type) && game.title.toLowerCase().includes(query));
  list.replaceChildren(...visible.map(game => {
    const item = element('article');
    item.className = 'game-record';
    const cover = renderCover(game);
    const badge = element('span', types[game.type]);
    badge.className = 'game-badge';
    cover.append(badge);
    const heading = element('h2', game.title);
    const metadata = element('small', game.modified ? new Date(game.modified).toLocaleDateString('ru-RU') : '');
    const publication = cloud.publications[game.id];
    const publicationStatus = publication?.published ? 'Опубликована'
      : publication?.generation ? 'Снята с публикации' : token ? 'Не опубликована' : 'Войдите, чтобы увидеть статус публикации';
    const content = element('div');
    content.className = 'game-content';
    content.append(heading);
    if (game.comment) content.append(element('p', game.comment));
    const info = element('div');
    info.className = 'game-info';
    const publicationLabel = element('small', publicationStatus + (game.cloud ? ' · В облаке' : ''));
    publicationLabel.className = publication?.published ? 'game-status published' : 'game-status';
    info.append(publicationLabel, metadata);
    content.append(info);
    item.append(cover, content);
    const actions = element('div');
    actions.className = 'game-actions';
    const unpublish = async () => {
      if (!confirm('Снять игру с публикации?')) return;
      await command('unpublish', game.id);
      await refresh();
    };
    if (game.publicOnly) {
      actions.append(button('Ссылка и код iframe', () => showEmbed(game, publication)));
      if (publication.published) actions.append(button('Снять с публикации', unpublish));
      content.append(actions);
      return item;
    }
    const editUrl = game.type === 'bingo' ? 'bingo.html?project=' + encodeURIComponent(game.id)
      : 'dobble/editor.html' + (game.id === 'draft' ? '' : '?project=' + game.id);
    const launchUrl = game.type === 'bingo' ? 'game.html?project=' + encodeURIComponent(game.id)
      : 'dobble/?test=' + encodeURIComponent(game.id);
    const localAction = (caption, href, newTab = false) => {
      if (!game.local) return button(caption, async () => {
        await loadCloud(game.id);
        location.assign(href);
      });
      const anchor = link(caption, href);
      if (newTab) { anchor.target = '_blank'; anchor.rel = 'noopener'; }
      return anchor;
    };
    const play = localAction('Запустить игру', launchUrl, true);
    play.classList.add('play-game');
    actions.append(play, localAction('Редактировать', editUrl));
    const design = button('Название, комментарий и обложка', () => {
      editing = game;
      form.reset();
      form.elements.title.value = game.title;
      form.elements.comment.value = game.comment || '';
      details.showModal();
      showCoverSelection();
    });
    design.textContent = 'Оформить';
    design.setAttribute('aria-label', 'Название, комментарий и обложка');
    actions.append(design);
    const menu = element('details');
    menu.className = 'game-menu';
    const summary = element('summary', 'Ещё');
    const extra = element('div');
    extra.className = 'game-actions';
    extra.append(button('Создать копию', () => copyGame(game)), button('Удалить', () => removeGame(game)));
    menu.append(summary, extra);
    if (game.type === 'dobble') {
      extra.append(button('Экспорт резервной копии', () => exportGame(game)));
      if (token) extra.append(button('Сохранить в облако', () => cloudSave(game, false)));
      if (game.cloud && game.local) extra.append(button('Загрузить из облака', async () => {
        if (!confirm('Заменить локальную копию облачным черновиком?')) return;
        await loadCloud(game.id);
        await refresh(false);
        status.textContent = 'Облачный черновик загружен.';
      }));
    }
    if (token) actions.append(button(publication?.published ? 'Обновить публикацию' : 'Опубликовать', () => cloudSave(game, true)));
    if (publication) extra.append(button('Ссылка и код iframe', () => showEmbed(game, publication)));
    if (publication?.published) extra.append(button('Снять с публикации', unpublish));
    actions.append(menu);
    content.append(actions);
    return item;
  }));
  if (!visible.length) list.append(element('p', 'Игры не найдены.'));
}

async function refresh(remote = true) {
  if (token && remote) {
    try {
      cloud = await command('library');
      cloudCovers.clear();
      login.hidden = true;
      $('#logout').hidden = false;
    } catch (error) {
      if (error.status === 401) { signOut(); return; }
      status.textContent = error.status === 400 ?
        'Для общей библиотеки обновите Edge Functions publish-game и read-game по инструкции SUPABASE.md.' : error.message;
    }
  }
  const [bingo, dobble] = await Promise.all([readProjects(), listDobbleProjects()]);
  const dobbleGames = new Map(dobble.map(game => [game.id, { ...game, type: 'dobble', local: true }]));
  for (const draft of cloud.drafts) {
    if (!dobbleId.test(draft.id)) continue;
    const game = dobbleGames.get(draft.id);
    if (game) game.cloud = true;
    else dobbleGames.set(draft.id, { ...draft, type: 'dobble', modified: Date.parse(draft.modified), cloud: true });
  }
  const known = new Set([...dobbleGames.keys(), ...bingo.map(game => game.id)]);
  const publicOnly = Object.entries(cloud.publications).filter(([id, publication]) => !known.has(id) && publication.published)
    .map(([id, publication]) => ({ id, publicOnly: true, title: publication.title,
      modified: Date.parse(publication.updated), type: dobbleId.test(id) ? 'dobble' : 'bingo' }));
  games = [...dobbleGames.values(), ...bingo.map(game => ({ ...game, title: game.data.settings.title, local: true, type: 'bingo' })), ...publicOnly]
    .map(game => ({ ...game, title: game.title || 'Без названия' }))
    .sort((a, b) => (b.modified || 0) - (a.modified || 0));
  render();
}

$('#game-search').addEventListener('input', render);
$('#game-type').addEventListener('change', render);
$('#logout').addEventListener('click', signOut);
$('#cancel-details').addEventListener('click', () => details.close());
form.addEventListener('submit', event => { event.preventDefault(); operation(updateDetails); });
login.addEventListener('submit', event => {
  event.preventDefault();
  operation(async () => {
    const fields = new FormData(login);
    login.elements.password.value = '';
    const session = await publicationRequest('/auth/v1/token?grant_type=password', {
      body: { email: fields.get('email'), password: fields.get('password') },
    });
    token = session.access_token;
    try {
      await command('status', 'session-check');
      rememberPublisherToken(token);
      await refresh();
    } catch (error) {
      signOut();
      throw error;
    }
  });
});
for (const [buttonId, fieldId] of [['#copy-link', '#public-link'], ['#copy-code', '#public-code']]) {
  $(buttonId).addEventListener('click', async () => {
    const field = $(fieldId);
    try { await navigator.clipboard.writeText(field.value); }
    catch { field.focus(); field.select(); }
  });
}
$('#import-dobble').addEventListener('change', event => {
  const file = event.currentTarget.files[0];
  event.currentTarget.value = '';
  if (!file) return;
  operation(async () => {
    const project = await importDobble(file);
    await saveDobble(newDobbleId(), { ...project, modified: Date.now() });
    await refresh(false);
    status.textContent = 'Резервная копия импортирована.';
  });
});
await refresh().catch(error => { status.textContent = error.message; });
