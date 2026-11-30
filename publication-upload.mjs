'use strict';

function publicationManifest(data) {
  const files = [];
  const index = new Map();
  function pack(value) {
    if (value instanceof Blob) {
      if (!index.has(value)) {
        index.set(value, files.length);
        files.push(value);
      }
      const entry = { $asset: index.get(value) };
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
  const { files, manifest } = publicationManifest(project.data);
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
