'use strict';

// The original select remains the single source of game actions.
const ruleControl = document.querySelector('#rule-control');
const ruleButton = document.querySelector('#rule-button');
const ruleOptions = document.querySelector('#rule-options');
const ruleItems = [...ruleOptions.children];
let ruleIndex = 0;

function syncRuleControl(data, previewMode) {
  const mode = previewMode || victoryRule.value || settings.victory;
  const text = value => data?.['text_' + value] ?? victoryLabels[value];
  const display = ruleButton.firstElementChild;
  if (display.textContent !== text(mode)) display.textContent = text(mode);
  ruleButton.title = text(mode);
  ruleButton.disabled = victoryRule.disabled;
  ruleControl.style.textAlign = ['left', 'right'].includes(data?.BoxAlign) ? data.BoxAlign : 'center';
  ruleControl.toggleAttribute('data-borderless', data?.BoxFrame === 'off');
  for (const item of ruleItems) {
    const value = item.dataset.mode;
    if (item.textContent !== text(value)) item.textContent = text(value);
    item.setAttribute('aria-selected', String(value === victoryRule.value));
  }
  for (const [field, [, fallback, max, unit]] of Object.entries(ruleFields)) {
    const raw = data?.[field];
    const value = max ? Math.min(max, Math.max(0, Number(raw ?? fallback))) + (unit || 'px')
      : typographyValue('text', 'Color', raw) || (field === 'BoxFill' ? 'var(--draw-panel-color, var(--panel))' : fallback);
    ruleControl.style.setProperty('--' + field, value);
  }
  if (data?.hidden || ruleButton.disabled) closeRules();
  else if (!ruleOptions.hidden) positionRules();
}

function reportMenu() {
  if (location.hash === '#preview') appearanceSource?.postMessage({type:'bingo:menu-state',open:!ruleOptions.hidden}, appearanceOrigin());
}
function closeRules() {
  if (ruleOptions.hidden) return;
  ruleOptions.hidePopover?.();
  ruleOptions.hidden = true;
  ruleButton.setAttribute('aria-expanded', 'false');
  ruleButton.removeAttribute('aria-activedescendant');
  reportMenu();
}
function highlightRule(index) {
  ruleIndex = Math.max(0, Math.min(ruleItems.length - 1, index));
  const active = ruleItems[ruleIndex];
  ruleItems.forEach(item => item.classList.toggle('highlight', item === active));
  ruleButton.setAttribute('aria-activedescendant', active.id);
  if (active.offsetTop < ruleOptions.scrollTop) ruleOptions.scrollTop = active.offsetTop;
  else if (active.offsetTop + active.offsetHeight > ruleOptions.scrollTop + ruleOptions.clientHeight) {
    ruleOptions.scrollTop = active.offsetTop + active.offsetHeight - ruleOptions.clientHeight;
  }
}
function positionRules() {
  const rect = ruleButton.getBoundingClientRect();
  const scale = rect.width / parseFloat(getComputedStyle(ruleControl).width) || 1;
  const below = innerHeight - rect.bottom;
  const above = rect.top;
  if (ruleOptions.showPopover) {
    ruleOptions.style.width = rect.width / scale + 'px';
    ruleOptions.style.transform = 'scale(' + scale + ')';
    ruleOptions.style.left = rect.left + 'px';
  }
  ruleOptions.style.maxHeight = 'none';
  const upwards = below < ruleOptions.offsetHeight * scale + 8 && above > below;
  ruleOptions.classList.toggle('above', upwards);
  ruleOptions.style.maxHeight = Math.max(1, (upwards ? above : below) / scale - 8) + 'px';
  if (ruleOptions.showPopover) {
    ruleOptions.style.bottom = 'auto';
    ruleOptions.style.top = (upwards ? rect.top - ruleOptions.getBoundingClientRect().height - 4 : rect.bottom + 4) + 'px';
  }
}
function openRules() {
  if (ruleButton.disabled || captionData.rule?.hidden) return;
  ruleOptions.hidden = false;
  ruleOptions.showPopover?.();
  positionRules();
  ruleButton.setAttribute('aria-expanded', 'true');
  highlightRule(ruleItems.findIndex(item => item.dataset.mode === victoryRule.value));
  reportMenu();
}
function chooseRule(item) {
  closeRules();
  if (editingLayout) return;
  ruleButton.focus({ preventScroll: true });
  if (item.dataset.mode === victoryRule.value) return;
  victoryRule.value = item.dataset.mode;
  victoryRule.dispatchEvent(new Event('change', { bubbles: true }));
}
ruleButton.onclick = () => {
  if (document.body.classList.contains('title-shortcut')) {
    appearanceSource.postMessage({ type: 'bingo:edit-caption', key: 'rule' }, appearanceOrigin());
    return;
  }
  if (ruleOptions.hidden) openRules();
  else closeRules();
};
ruleItems.forEach((item, index) => {
  item.onpointerenter = () => highlightRule(index);
  item.onclick = () => chooseRule(item);
});
ruleButton.onkeydown = event => {
  const key = event.key;
  if (key === 'Tab') return closeRules();
  if (!['ArrowDown','ArrowUp','Home','End','Escape','Enter',' '].includes(key)) return;
  event.preventDefault();
  if (key === 'Escape') return closeRules();
  if (ruleOptions.hidden) return openRules();
  if (key === 'Enter' || key === ' ') return chooseRule(ruleItems[ruleIndex]);
  highlightRule(key === 'Home' ? 0 : key === 'End' ? ruleItems.length - 1 : ruleIndex + (key === 'ArrowDown' ? 1 : -1));
};
document.addEventListener('pointerdown', event => {
  if (!ruleOptions.hidden && !ruleControl.contains(event.target)) closeRules();
}, true);
window.addEventListener('blur', () => { if (!editingLayout) closeRules(); });
window.addEventListener('message', ({source,origin,data}) => {
  if (source !== appearanceSource || origin !== window.origin) return;
  if (data?.type === 'bingo:deselect') closeRules();
  if (!editingLayout || data?.key !== 'rule') return;
  if (data.type === 'bingo:toggle-menu' && !ruleOptions.hidden) closeRules();
  else if (['bingo:toggle-menu','bingo:show-menu'].includes(data.type)) openRules();
});
