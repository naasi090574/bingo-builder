import { compactProject } from './project.mjs';
import { validateDobble } from './validation.mjs';

export function exportDobble(project) {
  const { media, ...data } = compactProject({ ...project, gameType: 'dobble' });
  const entries = Object.entries(media);
  if (entries.length > 500) throw new Error('Слишком много медиафайлов для резервной копии.');
  const metadata = new TextEncoder().encode(JSON.stringify({
    format: 'dobble-backup', data,
    files: entries.map(([id, blob]) => ({ id, size: blob.size, type: blob.type })),
  }));
  const header = new ArrayBuffer(4);
  new DataView(header).setUint32(0, metadata.length);
  return new Blob([header, metadata, ...entries.map(([, blob]) => blob)], { type: 'application/octet-stream' });
}

export async function importDobble(file) {
  const invalid = () => { throw new Error('Файл резервной копии Доббль повреждён.'); };
  if (file.size < 5) invalid();
  const length = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(0);
  if (!length || length > 4_000_000 || length + 4 > file.size) invalid();
  const { format, data, files } = JSON.parse(await file.slice(4, length + 4).text());
  if (format !== 'dobble-backup' || !Array.isArray(files) || files.length > 500) invalid();
  let offset = length + 4;
  const media = Object.create(null);
  for (const { id, size, type } of files) {
    if (!/^[a-f0-9]{64}$/i.test(id) || Object.hasOwn(media, id) || !Number.isInteger(size) ||
        size <= 0 || offset + size > file.size || typeof type !== 'string') invalid();
    const blob = file.slice(offset, offset + size, type);
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())),
      byte => byte.toString(16).padStart(2, '0')).join('');
    if (hash !== id) invalid();
    media[id] = blob;
    offset += size;
  }
  if (offset !== file.size) invalid();
  return validateDobble({ ...data, media });
}
