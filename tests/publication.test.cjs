const test = require('node:test');
const assert = require('node:assert/strict');

const owner = '12345';
const publicationId = '12345678-1234-5678-9012-123456789012';
const copyId = '22345678-1234-5678-9012-123456789012';
const localId = 'local-project-1';

async function fixture() {
  const { publicationHandler } = await import('../supabase/functions/_shared/publication.mjs');
  const rows = new Map();
  const uploads = new Set();
  const dependencies = {
    ownerId: owner,
    authenticate: token => token === 'Bearer owner' ? { id: owner }
      : token === 'Bearer stranger' ? { id: 'stranger' } : null,
    findOwned: (_, id) => rows.get(id),
    findPublished: id => [...rows.values()].find(row => row.id === id),
    create(_, id) {
      const row = { id: rows.size ? copyId : publicationId, local_id: id, published: false, generation: 0 };
      rows.set(id, row);
      return row;
    },
    compareAndSet(row, changes) {
      if (rows.get(row.local_id)?.generation !== row.generation) return null;
      const next = { ...row, ...changes, generation: row.generation + 1 };
      rows.set(row.local_id, next);
      return next;
    },
    checkFiles: (prefix, files) => files.every((_, index) => uploads.has(`${prefix}/${index}`)),
    signUploads: paths => paths,
    signDownloads: paths => paths.map(path => `signed:${path}`),
  };
  const writer = publicationHandler('write', dependencies);
  const reader = publicationHandler('read', dependencies);
  return {
    rows, uploads,
    write: (body, token = 'owner') => writer(new Request('https://test/publish', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ localId, ...body }),
    })),
    read: id => reader(new Request(`https://test/read?id=${id}`)),
  };
}

const assets = [{ size: 140, type: 'image/png' }];
function manifest(size) {
  return {
    format: 'bingo-publication', version: 1, assets,
    data: {
      settings: { size }, appearance: { values: {}, background: { $asset: 0 } },
      cards: { cards: [] }, tasks: [], tokens: {}, sounds: {},
    },
  };
}

test('unauthenticated and non-owner writes are denied before accessing data', async () => {
  const { write, rows, read } = await fixture();
  for (const action of ['status', 'prepare', 'commit', 'unpublish']) {
    assert.equal((await write({ action }, 'invalid')).status, 401);
    assert.equal((await write({ action }, 'stranger')).status, 403);
  }
  assert.equal(rows.size, 0);
  assert.equal((await read('not-a-uuid')).status, 404);
});

test('publish, update, concurrent change, unpublish and republish preserve the stable link', async () => {
  const { write, read, uploads } = await fixture();
  const prepare = async (id = localId) => (await write({ action: 'prepare', localId: id, assets })).json();
  const commit = (prepareResult, size, id = localId) => write({
    action: 'commit', localId: id, revision: prepareResult.revision,
    generation: prepareResult.publication.generation, manifest: manifest(size),
  });
  assert.equal((await write({ action: 'prepare', assets: [{ size: 50_000_001, type: 'image/png' }] })).status, 400);
  const first = await prepare();
  const conflicting = await prepare();
  assert.equal(first.publication.id, publicationId);
  assert.equal((await read(publicationId)).status, 404);
  assert.equal((await commit(first, 4)).status, 400);
  uploads.add(first.uploads[0]);
  assert.equal((await commit(first, 4)).status, 200);
  uploads.add(conflicting.uploads[0]);
  assert.equal((await commit(conflicting, 2)).status, 409);
  assert.equal((await (await read(publicationId)).json()).manifest.data.settings.size, 4);

  const update = await prepare();
  uploads.add(update.uploads[0]);
  assert.equal((await commit(update, 3)).status, 200);
  const response = await read(publicationId);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const released = await response.json();
  assert.equal(released.manifest.data.settings.size, 3);
  assert.deepEqual(released.urls, [`signed:${update.uploads[0]}`]);
  assert.equal(released.owner_id, undefined);
  const copy = await prepare('local-project-2');
  uploads.add(copy.uploads[0]);
  assert.equal((await commit(copy, 2, 'local-project-2')).status, 200);
  assert.equal(copy.publication.id, copyId);
  assert.equal((await (await read(copyId)).json()).manifest.data.settings.size, 2);
  assert.equal((await write({ action: 'unpublish' })).status, 200);
  assert.equal((await read(publicationId)).status, 404);
  assert.equal((await read(copyId)).status, 200);
  const again = await prepare();
  assert.equal(again.publication.id, publicationId);
  uploads.add(again.uploads[0]);
  assert.equal((await commit(again, 5)).status, 200);
  assert.equal((await read(publicationId)).status, 200);
});

test('the player checks current publication and fetches only requested assets by revision', async () => {
  const vm = require('node:vm');
  const fs = require('node:fs');
  const path = require('node:path');
  const objects = new Map();
  const requests = [];
  const storage = {
    match: async key => objects.get(key)?.clone(),
    put: async (key, response) => { objects.set(key, response.clone()); },
    keys: async () => [...objects.keys()],
    delete: async key => objects.delete(key),
  };
  let revision = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  let published = true;
  const context = vm.createContext({
    Blob, Response, URL, URLSearchParams, ArrayBuffer, Uint8ClampedArray, AbortController, setTimeout, clearTimeout,
    location: { pathname: '/index.html', search: '' }, caches: { open: async () => storage },
    publicationConfig: { url: 'https://mock.test', publishableKey: 'sb_publishable_test' },
    validateProjectData: data => data, invalidProject: () => Error('invalid'),
    fetch: async url => {
      requests.push(url.pathname);
      if (url.pathname.startsWith('/functions/')) {
        if (!published) return Response.json({ error: 'Игра снята с публикации.' }, { status: 404 });
        const prefix = `https://mock.test/storage/v1/object/sign/game-publications/${publicationId}/${revision}/`;
        return Response.json({
          manifest: { format: 'bingo-publication', version: 1,
            assets: [{ size: 4, type: 'image/png' }, { size: 4, type: 'audio/ogg' }],
            data: { cards: [{ $asset: 0 }], duplicate: { $asset: 0 }, tasks: [{ $asset: 1 }] } },
          urls: [0, 1].map(index => prefix + index + '?token=' + requests.length),
        });
      }
      return new Response('data');
    },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'publication-client.js'), 'utf8'), context);
  const load = () => vm.runInContext(`readPublishedProject('${publicationId}')`, context);
  const resolve = data => {
    context.media = data;
    return vm.runInContext('loadPublishedMedia(media)', context);
  };
  const project = await load();
  assert.equal(requests.length, 1);
  assert.equal(project.cards[0], project.duplicate);
  const [cards, duplicate] = await Promise.all([resolve(project.cards), resolve(project.duplicate)]);
  assert.equal(await cards[0].text(), 'data');
  assert.equal(cards[0], duplicate);
  assert.equal(requests.length, 2);
  assert.ok(requests[1].endsWith('/0'));
  assert.equal(await (await resolve((await load()).cards))[0].text(), 'data');
  assert.equal(requests.length, 3);

  revision = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  await resolve((await load()).cards);
  assert.equal(requests.length, 5);
  assert.ok(requests.at(-1).includes(revision));
  published = false;
  await assert.rejects(load(), /снята с публикации/);
  assert.equal(requests.length, 6);
});

test('Dobble cloud drafts stay private and separate from stable public snapshots', async () => {
  const { write, read, uploads } = await fixture();
  const id = 'dobble-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const draftId = 'draft-' + id;
  const prepare = async localId => (await write({ action: 'prepare', localId, assets })).json();
  const payload = title => ({ format: 'bingo-publication', version: 1, assets, data: {
    gameType: 'dobble', version: 1, settings: { title, size: 5, rounds: 3 },
    symbols: [], files: { cover: 'image' }, text: {}, sounds: {}, tasks: [], media: { image: { $asset: 0 } },
  } });
  const commit = async (localId, prepared, title) => {
    uploads.add(prepared.uploads[0]);
    return write({ action: 'commit', localId, revision: prepared.revision,
      generation: prepared.publication.generation, manifest: payload(title) });
  };
  const draft = await prepare(draftId);
  assert.equal((await commit(draftId, draft, 'Черновик')).status, 200);
  assert.equal((await read(draft.publication.id)).status, 404);
  for (const token of ['invalid', 'stranger']) {
    for (const action of ['draft-read', 'draft-cover', 'draft-delete']) {
      assert.ok([401, 403].includes((await write({ action, localId: draftId }, token)).status));
    }
  }
  assert.equal((await (await write({ action: 'draft-read', localId: draftId })).json()).manifest.data.settings.title, 'Черновик');
  assert.equal((await (await write({ action: 'draft-cover', localId: draftId })).json()).url, 'signed:' + draft.uploads[0]);
  const publicGame = await prepare(id);
  assert.equal((await commit(id, publicGame, 'Опубликована')).status, 200);
  assert.equal((await write({ action: 'draft-read', localId: id })).status, 404);
  const updateDraft = await prepare(draftId);
  assert.equal((await commit(draftId, updateDraft, 'Обновлённый черновик')).status, 200);
  assert.equal((await (await read(publicGame.publication.id)).json()).manifest.data.settings.title, 'Опубликована');
  assert.equal((await write({ action: 'draft-delete', localId: draftId })).status, 200);
  assert.equal((await write({ action: 'draft-read', localId: draftId })).status, 404);
  assert.equal((await read(publicGame.publication.id)).status, 200);
});

test('public loading retries once and reports malformed JSON separately', async () => {
  const vm = require('node:vm');
  const fs = require('node:fs');
  const path = require('node:path');
  let calls = 0;
  let invalid = false;
  const context = vm.createContext({
    Blob, Response, URL, URLSearchParams, AbortController, setTimeout, clearTimeout,
    location: { pathname: '/index.html', search: '' },
    publicationConfig: { url: 'https://mock.test', publishableKey: 'sb_publishable_test' },
    fetch: async () => {
      calls++;
      if (invalid) return new Response('<html>Network gateway</html>');
      return calls === 1 ? new Response(null, { status: 503 }) : Response.json({ manifest: true });
    },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'publication-client.js'), 'utf8'), context);
  const load = () => vm.runInContext('publicationRequest("/functions/v1/read-game?id=test")', context);
  assert.equal((await load()).manifest, true);
  assert.equal(calls, 2);
  invalid = true;
  await assert.rejects(load(), /нечитаемый ответ/);
  assert.equal(calls, 3);
});

test('Pages fallback starts after a cloud failure and respects an authoritative removal', async () => {
  const vm = require('node:vm');
  const fs = require('node:fs');
  const path = require('node:path');
  const context = vm.createContext({
    URLSearchParams, setTimeout, clearTimeout, location: { pathname: '/index.html', search: '' },
    backup: { game: 'backup' }, online: { game: 'online' }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'publication-client.js'), 'utf8'), context);
  assert.equal((await vm.runInContext('selectPublishedSource(Promise.resolve(online), Promise.resolve(backup))', context)).game, 'online');
  assert.equal((await vm.runInContext('selectPublishedSource(Promise.reject(new Error("network")), Promise.resolve(backup))', context)).game, 'backup');
  await assert.rejects(vm.runInContext('selectPublishedSource(Promise.reject(Object.assign(new Error("gone"), {status:404})), Promise.resolve(backup))', context), /gone/);
});
