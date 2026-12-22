'use strict';

const ruleControl = document.querySelector('#rule-control');
const ruleChoices = document.querySelector('#rule-choices');
const ruleRadios = [...ruleChoices.querySelectorAll('input')];

function syncRuleControl(data) {
  for (const radio of ruleRadios) {
    radio.checked = radio.value === victoryRule.value;
    radio.disabled = victoryRule.disabled || editingLayout;
    const text = data?.['text_' + radio.value] || victoryLabels[radio.value];
    if (radio.nextElementSibling.textContent !== text) radio.nextElementSibling.textContent = text;
  }
  ruleControl.title = victoryRule.title;
  for (const [field, [, fallback, max, , min = 0]] of Object.entries(ruleFields)) {
    const raw = data?.[field];
    const value = max ? Math.min(max, Math.max(min, Number(raw ?? fallback))) + 'px'
      : typographyValue('text', 'Color', raw) || fallback;
    ruleChoices.style.setProperty('--' + field, value);
  }
}

ruleChoices.addEventListener('change', event => {
  const radio = event.target;
  if (!radio.checked || editingLayout || victoryRule.disabled) return;
  victoryRule.value = radio.value;
  victoryRule.dispatchEvent(new Event('change', {bubbles:true}));
});
