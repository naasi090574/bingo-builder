'use strict';

function publicationEndpoint(path) {
  const { url, publishableKey } = publicationConfig;
  if (!url || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)) {
    throw new Error('Настройте URL Supabase и публичный ключ.');
  }
  const origin = new URL(url);
  if (origin.protocol !== 'https:' || origin.username || origin.password ||
      origin.pathname !== '/' || origin.search || origin.hash) {
    throw new Error('Укажите HTTPS-адрес проекта Supabase.');
  }
  return new URL(path, origin);
}

async function publicationRequest(path, { token, body } = {}) {
  const headers = { apikey: publicationConfig.publishableKey };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch(publicationEndpoint(path), {
    method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store',
    redirect: 'error',
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = path.startsWith('/auth/') ? 'Не удалось войти. Проверьте адрес и пароль.'
      : result.error || 'Сервис публикации временно недоступен.';
    throw Object.assign(new Error(message), { status: response.status });
  }
  return result;
}

function checkedStorageUrl(value) {
  const url = new URL(value);
  if (url.origin !== publicationEndpoint('/').origin || !url.pathname.startsWith('/storage/v1/object/')) {
    throw new Error('Сервис вернул неверный адрес медиафайла.');
  }
  return url;
}

const publicationScriptUrl = globalThis.document?.currentScript?.src;
async function uploadPublishedProject(...args) {
  // Keep older cached versions of the Bingo editor compatible.
  const url = new URL('publication-upload.mjs', publicationScriptUrl ?? location.href);
  const { uploadPublishedProject: upload } = await import(url.href);
  return upload(...args);
}

function invalidPublication() {
  return new Error('Формат опубликованной игры не поддерживается.');
}
const publishedMedia = new WeakMap();

async function openPublishedMediaCache() {
  try {
    return await globalThis.caches?.open('bingo-published-media-v1');
  } catch {
    return null;
  }
}

async function readPublishedProject(id, initialResponse, { dobble = false, read : privateRead } = {}) {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) throw new Error('Неверная ссылка на игру.');
  const read = privateRead ?? (() => publicationRequest(`/functions/v1/read-game?id=${encodeURIComponent(id)}`));
  const { manifest, urls } = await (initialResponse ?? read());
  if (manifest?.format !== 'bingo-publication' || manifest.version !== 1 ||
      !Array.isArray(manifest.assets) || !Array.isArray(urls) || urls.length !== manifest.assets.length ||
      urls.length > 500) throw invalidPublication();

  const signed = urls.map(checkedStorageUrl);
  const requests = new Map();
  const placeholders = manifest.assets.map(asset => new Blob([], { type: asset.type }));
  const cache = openPublishedMediaCache();
  let refresh;

  function load(index) {
    if (!requests.has(index)) requests.set(index, download(index).catch(error => {
      requests.delete(index);
      throw error;
    }));
    return requests.get(index);
  }

  async function download(index) {
    const { size, type } = manifest.assets[index];
    const url = signed[index];
    // The object path contains the immutable revision. Never cache the manifest or signed query string.
    const path = url.pathname.split('/');
    const versioned = path.at(-3) === id && /^[a-f0-9-]{36}$/i.test(path.at(-2)) && path.at(-1) === String(index);
    const storage = !privateRead && versioned && size <= 4 * 1024 * 1024 ? await cache : null;
    const key = url.origin + url.pathname;
    const hit = await storage?.match(key).catch(() => null);
    if (hit?.headers.get('Content-Length') === String(size) &&
        Date.now() - Number(hit.headers.get('X-Bingo-Cached')) < 7 * 86400_000) return hit.blob();

    const fetchFile = () => fetch(signed[index], { redirect: 'error' });
    let response = await fetchFile();
    if ([400, 401, 403].includes(response.status)) {
      refresh ??= read().then(({ urls: updated }) => {
        if (!Array.isArray(updated) || updated.length !== signed.length) throw new Error('Версия игры изменилась. Обновите страницу.');
        const fresh = updated.map(checkedStorageUrl);
        if (fresh.some((item, position) => item.pathname !== signed[position].pathname)) {
          throw new Error('Версия игры изменилась. Обновите страницу.');
        }
        signed.splice(0, signed.length, ...fresh);
      }).finally(() => { refresh = null; });
      await refresh;
      response = await fetchFile();
    }
    if (!response.ok) throw new Error('Не удалось загрузить медиа игры.');
    const blob = await response.blob();
    if (blob.size !== size) throw invalidPublication();
    const typed = blob.slice(0, size, type);
    if (storage) {
      storage.put(key, new Response(typed, { headers: {
        'Content-Type': type, 'Content-Length': String(size), 'X-Bingo-Cached': String(Date.now()),
      } })).then(async () => {
        const keys = await storage.keys();
        await Promise.all(keys.slice(0, Math.max(0, keys.length - 96)).map(entry => storage.delete(entry)));
      }).catch(() => {});
    }
    return typed;
  }

  function unpack(value) {
    if (Array.isArray(value)) return value.map(unpack);
    if (!value || typeof value !== 'object') return value;
    if (Object.hasOwn(value, '$asset')) {
      const blob = placeholders[value.$asset];
      if (!Number.isInteger(value.$asset) || !blob) throw invalidPublication();
      return blob;
    }
    if (Object.hasOwn(value, '$pixels')) return Uint8ClampedArray.from(value.$pixels);
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, unpack(item)]));
  }
  const decoded = unpack(manifest.data);
  if (dobble !== (decoded?.gameType === 'dobble')) throw invalidPublication();
  if (dobble && (decoded.version !== 1 || !Array.isArray(decoded.symbols) || !decoded.media || !decoded.settings)) throw invalidPublication();
  const data = dobble ? decoded : validateProjectData(decoded);
  placeholders.forEach((blob, index) => publishedMedia.set(blob, () => load(index)));
  return data;
}

async function loadPublishedMedia(value) {
  if (value instanceof Blob) return publishedMedia.get(value)?.() ?? value;
  if (Array.isArray(value)) return Promise.all(value.map(loadPublishedMedia));
  if (value && typeof value === 'object' && !ArrayBuffer.isView(value)) {
    return Object.fromEntries(await Promise.all(Object.entries(value)
      .map(async ([key, item]) => [key, await loadPublishedMedia(item)])));
  }
  return value;
}

const publishedManifestRequest = location.pathname.endsWith('/game.html') && new URLSearchParams(location.search).get('published');
const initialPublishedManifest = publishedManifestRequest && /^[a-f0-9-]{36}$/i.test(publishedManifestRequest)
  ? publicationRequest(`/functions/v1/read-game?id=${encodeURIComponent(publishedManifestRequest)}`) : null;
initialPublishedManifest?.catch(() => {});
