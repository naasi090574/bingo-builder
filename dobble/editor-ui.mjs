const paths = {
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12l4 4v12a2 2 0 0 1-2 2Z"/><path d="M7 3v6h10V3M7 21v-7h10v7"/>',
  play: '<path d="M8 5v14l12-7z"/>',
  preview: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>',
  shuffle: '<path d="M3 6h3c4 0 6 12 10 12h5m-4-4 4 4-4 4M3 18h3c4 0 6-12 10-12h5m-4-4 4 4-4 4"/>',
  project: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h5"/>',
  material: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="9" r="1.5"/><path d="m3 17 5-5 4 4 3-3 6 6"/>',
  rules: '<path d="M4 7h16M4 17h16"/><circle cx="8" cy="7" r="2" fill="currentColor"/><circle cx="16" cy="17" r="2" fill="currentColor"/>',
  cards: '<rect x="8" y="6" width="12" height="15" rx="2"/><path d="M16 3H6a2 2 0 0 0-2 2v12"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-4 1 1 0 0 1 1-2h2a4 4 0 0 0 4-4c0-4-4-8-9-8Z"/><path d="M7 11h.01m3-4h.01m5 0h.01m3 4h.01"/>',
  type: '<path d="M4 6h16M12 6v14m-4 0h8M4 6v3m16-3v3"/>',
  text: '<path d="M4 5h16M4 10h16M4 15h16M4 20h9"/>',
  audio: '<path d="M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  tasks: '<rect x="4" y="4" width="16" height="17" rx="2"/><path d="M9 4V2h6v2m-7 9 3 3 5-6"/>',
  upload: '<path d="M12 16V3m-5 5 5-5 5 5M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  reset: '<path d="M5 9a8 8 0 1 1 .6 8M5 9V4m0 5h5"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
};

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.7');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('editor-icon');
  svg.innerHTML = paths[name];
  return svg;
}

export function acceptsFile(file, accept) {
  const mime = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  return accept.split(',').some(value => {
    if (value.startsWith('.')) return name.endsWith(value);
    if (!value.endsWith('/*')) return mime === value;
    if (mime.startsWith(value.slice(0, -1))) return true;
    return !mime && (value === 'image/*' ? /\.(png|jpe?g|webp|gif|avif|bmp|svg|ico|heic|heif)$/i :
      /\.(ogg|oga|mp3|wav|m4a|aac|flac|opus)$/i).test(name);
  });
}
