import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

process.on('uncaughtException', error => {
  const reported = /^(?:Параметры экспорта|В задаче сборки|GitHub не выдал|Неверный список|Неизвестный формат|В Pages|Версия публикации|Неверная контрольная|Резервный файл|Количество файлов|Адрес файла|Файл получен|Публикации изменились|Манифест игры:|Игровой файл:|Индекс OIDC:|Сетевой запрос:)/.test(error.message) ? error.message :
    error instanceof SyntaxError ? 'Сервис вернул ответ, который не является JSON.' :
    'Непредвиденная ошибка экспорта.';
  console.error(`::error title=Экспорт публикаций::${reported.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}`);
  process.exitCode = 1;
});

const [destination] = process.argv.slice(2);
const { BINGO_PAGES_EXPORT_TOKEN: token, BINGO_PAGES_BASE: base, GITHUB_SHA: commit } = process.env;
if (!destination || !base || !commit) throw new Error('Параметры экспорта не настроены.');
const pages = new URL('./public-releases/', base);
const config = runInNewContext((await readFile(new URL('../publication-config.js', import.meta.url), 'utf8')) + '\npublicationConfig');
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const hashPattern = /^[a-f0-9]{64}$/;
const hash = data => createHash('sha256').update(data).digest('hex');
const headers = { apikey: config.publishableKey };
let storageBytes = 0, pagesBytes = 0;
let nextStorageRequest = 0;
const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

async function request(url, options = {}, absent = false) {
  const storage = url.pathname.startsWith('/storage/v1/object/sign/');
  for (let attempt = 0; ; attempt++) {
    if (storage) {
      // Pace the shared Storage gateway across all concurrent workers.
      const start = Math.max(Date.now(), nextStorageRequest);
      nextStorageRequest = start + 450;
      if (start > Date.now()) await wait(start - Date.now());
    }
    try {
      const result = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(25000) });
      if (absent && result.status === 404) return null;
      if (storage && result.status === 429 && attempt < 3) {
        const retryAfter = Number(result.headers.get('retry-after')) || 60;
        const resume = Date.now() + Math.min(120, Math.max(5, retryAfter)) * 1000;
        nextStorageRequest = Math.max(nextStorageRequest, resume);
        await result.body?.cancel();
        await wait(resume - Date.now());
        continue;
      }
      if (!result.ok) throw Object.assign(new Error(`Запрос завершился с HTTP ${result.status}.`), { status: result.status });
      return options.bytes ? Buffer.from(await result.arrayBuffer()) : await result.json();
    } catch (error) {
      if (attempt || (error.status && error.status < 500 && ![408, 429].includes(error.status))) {
        const stage = url.pathname.includes('/read-game') ? 'Манифест игры' :
          url.pathname.includes('/storage/') ? 'Игровой файл' :
          url.pathname.includes('/pages-publication-index') ? 'Индекс OIDC' : 'Сетевой запрос';
        const reason = error.status ? `HTTP ${error.status}` :
          error instanceof SyntaxError ? 'ответ не является JSON' : 'ошибка соединения или тайм-аут';
        throw new Error(`${stage}: ${reason}.`);
      }
      await wait(500);
    }
  }
}

function workflowIdentity() {
  const { ACTIONS_ID_TOKEN_REQUEST_URL: url, ACTIONS_ID_TOKEN_REQUEST_TOKEN: authorization } = process.env;
  if (!url || !authorization) throw new Error('В задаче сборки не включён GitHub OIDC.');
  const endpoint = new URL(url);
  endpoint.searchParams.set('audience', 'bingo-pages-publication-index');
  return request(endpoint, { headers: { Authorization: `Bearer ${authorization}` } })
    .then(({ value }) => {
      if (typeof value !== 'string') throw new Error('GitHub не выдал токен сборки.');
      return value;
    });
}

async function currentIndex() {
  const index = token ? await request(new URL('/rest/v1/rpc/bingo_pages_index', config.url), {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_token: token })
  }) : await request(new URL('/functions/v1/pages-publication-index', config.url), {
    headers: { ...headers, Authorization: `Bearer ${await workflowIdentity()}` }
  });
  if (!Array.isArray(index) || index.some(row => !uuid.test(row.id) || !uuid.test(row.revision))) throw new Error('Неверный список публикаций.');
  return index.sort((a, b) => a.id.localeCompare(b.id));
}

function validate(manifest) {
  if (manifest?.format !== 'bingo-publication' || manifest.version !== 1 || !manifest.data ||
      !Array.isArray(manifest.assets) || manifest.assets.length > 500 ||
      manifest.assets.some(asset => !Number.isSafeInteger(asset.size) || asset.size < 1 ||
        typeof asset.type !== 'string' || /[\r\n]/.test(asset.type))) throw new Error('Неизвестный формат публикации.');
}

async function foundOnPages(path, bytes = false) {
  try { return await request(new URL(path, pages), { cache: 'no-cache', bytes }, true); }
  catch { return null; }
}

const index = await currentIndex();
const fingerprint = hash(JSON.stringify(index));
const previous = await foundOnPages('state.json');
if (destination === '--verify') {
  if (previous?.fingerprint !== fingerprint || previous.commit !== commit || !(Date.parse(previous.expiresAt) > Date.now())) {
    throw new Error('В Pages пока нет актуальной выгрузки.');
  }
  const media = new Map();
  await parallel(index, async ({ id, revision }) => {
    const snapshot = await foundOnPages(`${id}.json`);
    if (snapshot?.revision !== revision || snapshot.expiresAt !== previous.expiresAt) throw new Error('Версия публикации в Pages отличается.');
    validate(snapshot.manifest);
    if (!Array.isArray(snapshot.hashes) || snapshot.hashes.length !== snapshot.manifest.assets.length) throw new Error('В Pages отсутствуют описания файлов.');
    snapshot.hashes.forEach((digest, i) => {
      if (!hashPattern.test(digest)) throw new Error('Неверная контрольная сумма.');
      media.set(digest, snapshot.manifest.assets[i].size);
      const variant = snapshot.webp?.[i];
      if (variant) {
        if (!hashPattern.test(variant.hash) || variant.type !== 'image/webp' ||
            !(variant.size > 0 && variant.size < snapshot.manifest.assets[i].size)) throw new Error('Invalid WebP copy');
        media.set(variant.hash, variant.size);
      }
    });
  });
  await parallel([...media], async ([digest, size]) => {
    const bytes = await foundOnPages(`media/${digest}.bin`, true);
    if (!bytes || bytes.length !== size || hash(bytes) !== digest) throw new Error('Резервный файл не прошёл проверку.');
  });
  console.log(`Проверено через Pages: ${index.length} публикаций и ${media.size} файлов.`);
  process.exit(0);
}

if (previous?.fingerprint === fingerprint && previous.commit === commit &&
    Date.parse(previous.expiresAt) > Date.now() + 12 * 3600000) {
  await result(false);
  console.log('Резерв актуален. Из Storage загружено 0 байт.');
  process.exit(0);
}

const root = join(destination, 'public-releases');
await mkdir(join(root, 'media'), { recursive: true });
const inProgress = new Map();
const expiresAt = new Date(Date.now() + 24 * 3600000).toISOString();

async function parallel(items, action, jobs = 8) {
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(items.length, jobs) }, async () => {
    while (index < items.length) await action(items[index], index++);
  }));
}

for (const { id, revision } of index) {
  const prior = await foundOnPages(`${id}.json`);
  let published;
  const loadManifest = () => published ??= request(new URL('/functions/v1/read-game?id=' + id, config.url), { headers });
  const reuse = prior?.revision === revision && Array.isArray(prior.hashes);
  const manifest = reuse ? prior.manifest : (await loadManifest()).manifest;
  validate(manifest);
  const hashes = [];
  await parallel(manifest.assets, async ({ size }, i) => {
    let digest = reuse ? prior.hashes[i] : null;
    if (hashPattern.test(digest ?? '')) {
      if (!inProgress.has(digest)) {
        const expected = digest;
        const operation = foundOnPages(`media/${expected}.bin`, true).then(async bytes => {
          if (!bytes || bytes.length !== size || hash(bytes) !== expected) return false;
          pagesBytes += bytes.length;
          await writeFile(join(root, 'media', `${expected}.bin`), bytes);
          return true;
        });
        inProgress.set(expected, operation);
      }
      if (await inProgress.get(digest)) { hashes[i] = digest; return; }
    }
    const { urls } = await loadManifest();
    if (!Array.isArray(urls) || urls.length !== manifest.assets.length) throw new Error('Количество файлов изменилось.');
    const url = new URL(urls[i]);
    if (url.origin !== config.url || url.pathname !== `/storage/v1/object/sign/game-publications/${id}/${revision}/${i}`) {
      throw new Error('Адрес файла указывает на другую публикацию или версию.');
    }
    const bytes = await request(url, { bytes: true });
    storageBytes += bytes.length;
    if (bytes.length !== size) throw new Error('Файл получен в неполном объёме.');
    digest = hash(bytes);
    if (!await inProgress.get(digest)) {
      inProgress.set(digest, writeFile(join(root, 'media', `${digest}.bin`), bytes).then(() => true));
      await inProgress.get(digest);
    }
    hashes[i] = digest;
  });
  await writeFile(join(root, `${id}.json`), JSON.stringify({ revision, expiresAt, manifest, hashes }));
}
if (hash(JSON.stringify(await currentIndex())) !== fingerprint) throw new Error('Публикации изменились во время сборки.');
await writeFile(join(root, 'state.json'), JSON.stringify({ fingerprint, commit, expiresAt }));
await result(true);
console.log(`Экспортировано публикаций: ${index.length}. Storage: ${storageBytes} байт. Повторно использовано с Pages: ${pagesBytes} байт.`);

async function result(changed) {
  if (process.env.GITHUB_OUTPUT) await writeFile(process.env.GITHUB_OUTPUT, `changed=${changed}\n`, { flag: 'a' });
}
