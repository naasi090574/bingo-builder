'use strict';

function readDecimal(value) {
  const text = value.trim().replace(',', '.');
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

// Keep the range as the only saved control. Its existing input handler owns
// preview updates, linked dimensions and project autosave.
function bindRangeValue(range) {
  const label = range.closest('label');
  const output = label.querySelector('output');
  const whole = range.dataset.whole === 'true';
  range.step = whole ? '1' : '0.1';
  const name = label.firstChild.textContent.trim() || label.querySelector('span')?.textContent || '';
  const unit = range.dataset.unit ?? (range.id === 'avatar-size-quick' ? 'пкс' : whole ? '' : '%');
  const group = document.createElement('span');
  group.className = 'range-value';
  const field = document.createElement('input');
  field.type = 'text';
  field.inputMode = whole ? 'numeric' : 'decimal';
  field.autocomplete = 'off';
  field.spellcheck = false;
  field.setAttribute('aria-label', name.split(',')[0] + ', точное значение');
  field.enterKeyHint = 'done';
  group.append(field, unit.trim());
  label.classList.add('precise-setting');
  range.after(group);
  let editing = false;
  function sync() {
    const formatted = range.value.replace('.', ',');
    if (!editing && field.value !== formatted) field.value = formatted;
    if (field.disabled !== range.disabled) field.disabled = range.disabled;
    const limits = 'От ' + range.min + ' до ' + range.max;
    if (field.title !== limits) field.title = limits;
  }
  function commit() {
    if (!editing) return;
    editing = false;
    const number = readDecimal(field.value);
    if (number !== null) {
      const previous = range.value;
      range.value = String(number);
      if (range.value !== previous) range.dispatchEvent(new Event('input', { bubbles: true }));
    }
    sync();
  }
  field.addEventListener('input', event => {
    event.stopPropagation();
    editing = true;
  });
  field.addEventListener('change', event => event.stopPropagation());
  field.addEventListener('keydown', event => {
    if (event.isComposing || !['Enter','Escape'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') {
      editing = false;
      sync();
    } else commit();
    field.select();
  });
  field.addEventListener('blur', commit);
  range.addEventListener('input', sync);
  // Loading a draft, resetting a group and dragging on the board update
  // slider values without firing input events.
  const observer = new MutationObserver(sync);
  if (output) observer.observe(output, { childList: true });
  observer.observe(range, { attributes: true, attributeFilter: ['disabled', 'min', 'max'] });
  sync();
  return sync;
}

const positionValueSync = new Map();
for (const input of document.querySelectorAll('#edit-task input[inputmode=numeric], #missing-seconds')) {
  input.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    input.blur();
  });
}
for (const range of document.querySelectorAll('input[type="range"]')) {
  const sync = bindRangeValue(range);
  if (range.dataset.coordinate) positionValueSync.set(range, sync);
}
