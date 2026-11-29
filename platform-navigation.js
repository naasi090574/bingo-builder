'use strict';

const editorSections = new Set(['settings', 'appearance', 'cards', 'tasks', 'tokens', 'sound', 'projects', 'genially']);
if (editorSections.has(location.hash.slice(1))) {
  const editor = new URL('bingo.html', location.href);
  editor.hash = location.hash;
  editor.search = location.search;
  location.replace(editor);
}
