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

const transientPublicationStatuses = new Set([408, 425, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524]);

async function readPublicWithRetry(run, timeout) {
  for (let attempt = 0; ; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      return await run(controller.signal);
    } catch (error) {
      const network = error.name === 'TypeError' || error.name === 'AbortError' || error.name === 'TimeoutError';
      if (attempt || (!network && !transientPublicationStatuses.has(error.status))) {
        if (network) throw new Error('Не удалось подключиться к сервису игры. Повторите загрузку.');
        throw error;
      }
    } finally { clearTimeout(timer); }
    await new Promise(resolve => setTimeout(resolve, 400));
  }
}

function publicationRequest(path, options = {}) {
  const request = signal => requestPublication(path, options, signal);
  return path.startsWith('/functions/v1/read-game?') && !options.token && !options.body ?
    readPublicWithRetry(request, 9000) : request();
}

async function requestPublication(path, { token, body }, signal) {
  const headers = { apikey: publicationConfig.publishableKey };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch(publicationEndpoint(path), {
    method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store',
    redirect: 'error', signal,
  });
  const result = await response.json().catch(error => {
    if (error.name === 'AbortError' || error.name === 'TypeError') throw error;
    if (response.ok && path.startsWith('/functions/v1/read-game?')) {
      throw new Error('Сервис вернул нечитаемый ответ с описанием игры.');
    }
    return {};
  });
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
  const url = new URL('publication-upload.mjs?v=images1', publicationScriptUrl ?? location.href);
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

async function readPagesPublication(id) {
  if (!publicationScriptUrl) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const response = await fetch(new URL(`public-releases/${id}.json`, publicationScriptUrl), {
      cache: 'no-cache', redirect: 'error', signal: controller.signal,
    });
    if (!response.ok) return null;
    const value = await response.json();
    if (!(Date.parse(value.expiresAt) > Date.now()) ||
        !/^[a-f0-9-]{36}$/.test(value.revision) ||
        value.manifest?.format !== 'bingo-publication' || value.manifest.version !== 1 ||
        !Array.isArray(value.manifest.assets) || !Array.isArray(value.hashes) ||
        value.hashes.length !== value.manifest.assets.length ||
        value.hashes.some(hash => !/^[a-f0-9]{64}$/.test(hash))) return null;
    return value;
  } catch { return null; }
  finally { clearTimeout(timer); }
}

async function selectPublishedSource(primary, pages) {
  const alternate = pages.then(async backup => {
    if (!backup) return primary;
    let timer;
    try {
      return await Promise.race([
        primary.catch(error => { if (error.status === 404) throw error; return backup; }),
        new Promise(resolve => { timer = setTimeout(() => resolve(backup), 700); })
      ]);
    } finally { clearTimeout(timer); }
  });
  return Promise.race([primary.catch(error => {
    if (error.status === 404) throw error;
    return alternate;
  }), alternate]);
}

async function rememberPublicMedia(storage, key, blob) {
  if (!storage || blob.size > 4 * 1024 * 1024) return;
  try {
    await storage.put(key, new Response(blob, {headers:{
      'Content-Type':blob.type, 'Content-Length':String(blob.size), 'X-Bingo-Cached':String(Date.now()),
    }}));
    const keys = await storage.keys();
    await Promise.all(keys.slice(0, Math.max(0,keys.length-96)).map(entry=>storage.delete(entry)));
  } catch { /* Storage can be unavailable in third-party frames. */ }
}

async function cachedPublicMedia(storage, key, {size,type}) {
  const hit = await storage?.match(key).catch(()=>null);
  if (!hit || hit.headers.get('Content-Length') !== String(size) ||
      hit.headers.get('Content-Type') !== type ||
      !(Date.now()-Number(hit.headers.get('X-Bingo-Cached')) < 7*86400_000)) return null;
  const blob = await hit.blob().catch(()=>null);
  return blob?.size === size ? blob : null;
}

async function readPagesMedia(hash, { size, type }, storage) {
  const url = new URL(`public-releases/media/${hash}.bin`, publicationScriptUrl);
  const valid = async blob => {
    if (blob?.size !== size) return false;
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
    return Array.from(digest, byte=>byte.toString(16).padStart(2,'0')).join('') === hash;
  };
  const cached = await cachedPublicMedia(storage,url.href,{size,type});
  if (cached && await valid(cached)) return cached;
  return readPublicWithRetry(async signal => {
    const response = await fetch(url, { signal, redirect: 'error' });
    if (!response.ok) throw Object.assign(new Error('Резервный файл недоступен.'), { status: response.status });
    const blob = await response.blob();
    if (!await valid(blob)) throw new Error('Резервный файл не прошёл проверку.');
    const typed = blob.slice(0,size,type);
    void rememberPublicMedia(storage,url.href,typed);
    return typed;
  }, 10000);
}

async function readPublishedProject(id, initialResponse, { dobble = false, read : privateRead } = {}) {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) throw new Error('Неверная ссылка на игру.');
  const read = privateRead ?? (() => publicationRequest(`/functions/v1/read-game?id=${encodeURIComponent(id)}`));
  const pages = privateRead ? Promise.resolve(null) : readPagesPublication(id);
  const primary = Promise.resolve(initialResponse ?? read()).then(result => {
    if (result?.manifest?.format !== 'bingo-publication' || result.manifest.version !== 1 ||
        !Array.isArray(result.manifest.assets) || !Array.isArray(result.urls) ||
        result.urls.length !== result.manifest.assets.length) throw invalidPublication();
    return result;
  });
  const source = privateRead ? await primary : await selectPublishedSource(primary, pages);
  const { manifest, urls, hashes } = source;
  if (manifest?.format !== 'bingo-publication' || manifest.version !== 1 ||
      !Array.isArray(manifest.assets) || (!hashes && (!Array.isArray(urls) || urls.length !== manifest.assets.length)) ||
      manifest.assets.length > 500) throw invalidPublication();

  let signed = urls?.map(checkedStorageUrl);
  const requests = new Map();
  const placeholders = manifest.assets.map(asset => new Blob([], { type: asset.type }));
  const cache = openPublishedMediaCache();
  let refresh;
  const byHash = new Map();
  function fromPages(hash, asset) {
    const key = hash + ':' + asset.type + ':' + asset.size;
    if (!byHash.has(key)) byHash.set(key, cache.then(storage=>readPagesMedia(hash,asset,storage))
      .catch(error=>{ byHash.delete(key); throw error; }));
    return byHash.get(key);
  }

  async function loadSnapshot(snapshot, index, asset) {
    const variant = snapshot.webp?.[index];
    if (!dobble && asset.type === 'image/png' && variant?.type === 'image/webp' &&
        /^[a-f0-9]{64}$/.test(variant.hash) && Number.isSafeInteger(variant.size) &&
        variant.size > 0 && variant.size < asset.size) {
      try { return await fromPages(variant.hash,variant); }
      catch { /* Missing or corrupt derivative: keep the original available. */ }
    }
    return fromPages(snapshot.hashes[index],asset);
  }

  function load(index) {
    if (!requests.has(index)) requests.set(index, download(index).catch(error => {
      requests.delete(index);
      throw error;
    }));
    return requests.get(index);
  }

  async function download(index) {
    const asset = manifest.assets[index];
    const { size, type } = asset;
    if (hashes) {
      try { return await loadSnapshot(source,index,asset); }
      catch (error) {
        const live = await primary;
        signed ??= live.urls.map(checkedStorageUrl);
        if (signed[index]?.pathname.split('/').at(-2) !== source.revision) throw error;
      }
    }
    const url = signed[index];
    // The object path contains the immutable revision. Never cache the manifest or signed query string.
    const path = url.pathname.split('/');
    const versioned = path.at(-3) === id && /^[a-f0-9-]{36}$/i.test(path.at(-2)) && path.at(-1) === String(index);
    const storage = !privateRead && versioned && size <= 4 * 1024 * 1024 ? await cache : null;
    const key = url.origin + url.pathname;
    const hit = await cachedPublicMedia(storage,key,asset);
    if (hit) return hit;
    const backup = !hashes && !privateRead && versioned ? await pages : null;
    const backupAsset = backup?.manifest.assets[index];
    const pagesHash = backup?.revision === path.at(-2) && backupAsset?.size === size && backupAsset.type === type ?
      backup.hashes[index] : null;
    if (pagesHash) {
      try { return await loadSnapshot(backup,index,asset); }
      catch { /* Continue with validated links from the active cloud publication. */ }
    }


    const fetchFile = async () => {
      const download = async signal => {
        const response = await fetch(signed[index], { redirect: 'error', signal });
        if (!response.ok) throw Object.assign(new Error('Не удалось загрузить медиа игры.'), { status: response.status });
        return response.blob();
      };
      return privateRead ? download() : readPublicWithRetry(download, 20000);
    };
    let blob;
    try {
      blob = await fetchFile();
    } catch (error) {
      if (![400, 401, 403].includes(error.status)) throw error;
      refresh ??= read().then(({ urls: updated }) => {
        if (!Array.isArray(updated) || updated.length !== signed.length) throw new Error('Версия игры изменилась. Обновите страницу.');
        const fresh = updated.map(checkedStorageUrl);
        if (fresh.some((item, position) => item.pathname !== signed[position].pathname)) {
          throw new Error('Версия игры изменилась. Обновите страницу.');
        }
        signed.splice(0, signed.length, ...fresh);
      }).finally(() => { refresh = null; });
      await refresh;
      blob = await fetchFile();
    }
    if (blob.size !== size) throw new Error('Медиафайл загрузился не полностью. Повторите загрузку.');
    const typed = blob.slice(0, size, type);
    void rememberPublicMedia(storage,key,typed);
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
  if (dobble !== (decoded?.gameType === 'dobble')) {
    throw new Error(dobble ? 'Ссылка открыта в ДОББЛЕ, но публикация относится к БИНГО.' :
      'Ссылка открыта в БИНГО, но публикация относится к ДОББЛЮ.');
  }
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

const publishedManifestRequest = /\/game(?:-scene)?\.html$/.test(location.pathname) && new URLSearchParams(location.search).get('published');
const initialPublishedManifest = publishedManifestRequest && /^[a-f0-9-]{36}$/i.test(publishedManifestRequest)
  ? publicationRequest(`/functions/v1/read-game?id=${encodeURIComponent(publishedManifestRequest)}`) : null;
initialPublishedManifest?.catch(() => {});
