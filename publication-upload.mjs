'use strict';

// Build a lookup without mutating the source. Neither saved projects nor old revisions are rewritten.
async function prepareBingoImages(data) {
  const sources = new Map(), hashes = new Map(), optimized = new Map();
  async function digest(file) {
    if (!crypto.subtle) return file;
    if (!hashes.has(file)) {
      const bytes = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
      hashes.set(file, file.type + ':' + new Uint8Array(bytes).join('.'));
    }
    return hashes.get(file);
  }
  async function visit(value, role) {
    if (value instanceof Blob) {
      if (!role || !/^image\/(png|jpeg|webp)$/i.test(value.type)) return value;
      const hash = await digest(value);
      const entry = sources.get(hash) ?? {file:value, limit:0};
      entry.limit = Math.max(entry.limit, bingoImageLimit(role, data.appearance.layout));
      sources.set(hash, entry);
      return value;
    }
    if (!value || typeof value !== 'object' || ArrayBuffer.isView(value)) return value;
    // Serialize decoding so a large project never has all its canvases open at once.
    for (const [key,item] of Object.entries(value)) {
      const next = value === data.appearance.artwork ? key :
        value === data.appearance && key === 'background' ? 'background' :
        value === data ? ({cards:'card',tasks:'task',avatars:'avatar',tokens:'token'})[key] : role;
      await visit(item,next);
    }
  }
  await visit(data);
  const unique = new Map();
  for (const [hash,{file,limit}] of sources) {
    let result = file;
    try {
      if (file.type !== 'image/webp') result = (await readCardImage(file,limit,false)).image;
    } catch { /* Unsupported legacy files retain their original bytes. */ }
    const key = await digest(result);
    if (!unique.has(key)) unique.set(key,result);
    optimized.set(hash,unique.get(key));
  }
  return file => optimized.get(hashes.get(file)) ?? file;
}

function publicationManifest(data, resolve = file => file) {
  const files = [];
  const index = new Map();
  function pack(value) {
    if (value instanceof Blob) {
      const file = resolve(value);
      if (!index.has(file)) {
        index.set(file, files.length);
        files.push(file);
      }
      const entry = { $asset: index.get(file) };
      if (value instanceof File) {
        entry.name = value.name;
        entry.lastModified = value.lastModified;
      }
      return entry;
    }
    if (value instanceof Uint8ClampedArray) return { $pixels: Array.from(value) };
    if (Array.isArray(value)) return value.map(pack);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, pack(item)]));
    }
    return value;
  }
  const packed = pack(data);
  const assets = files.map(file => {
    const mime = file.type.split(';')[0].toLowerCase();
    // Some browsers report alternative MIME spellings for audio recordings.
    const type = { 'audio/x-wav': 'audio/wav', 'audio/mp3': 'audio/mpeg',
      'audio/x-m4a': 'audio/mp4', 'audio/x-flac': 'audio/flac' }[mime] ?? (mime.startsWith('font/') || mime.startsWith('application/font') || mime.startsWith('application/x-font')
        ? 'application/octet-stream' : mime || 'application/octet-stream');
    return { size: file.size, type };
  });
  return { files, manifest: { format: 'bingo-publication', version: 1, data: packed, assets } };
}

async function transferMedia(entries, transfer) {
  const result = [];
  for (let offset = 0; offset < entries.length; offset += 6) {
    result.push(...await Promise.all(entries.slice(offset, offset + 6).map((entry, index) => transfer(entry, offset + index))));
  }
  return result;
}

export async function uploadPublishedProject(project, token, progress) {
  const resolve = project.data.gameType !== 'dobble' && typeof bingoImageLimit === 'function'
    ? await prepareBingoImages(project.data) : undefined;
  const { files, manifest } = publicationManifest(project.data, resolve);
  const command = fields => publicationRequest('/functions/v1/publish-game', {
    token, body: { localId: project.id, ...fields },
  });
  const prepared = await command({ action: 'prepare', assets: manifest.assets });
  let count = 0;
  await transferMedia(files, async (file, index) => {
    const body = new FormData();
    body.append('cacheControl', '0');
    body.append('', file.slice(0, file.size, manifest.assets[index].type));
    const response = await fetch(checkedStorageUrl(prepared.uploads[index]), {
      method: 'PUT', body, redirect: 'error', headers: { 'x-upsert': 'false' },
    });
    if (!response.ok) throw new Error('Не удалось загрузить один из медиафайлов.');
    progress(++count, files.length);
  });
  return command({
    action: 'commit', revision: prepared.revision, generation: prepared.publication.generation, manifest,
  });
}
