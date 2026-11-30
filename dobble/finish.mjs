const palette = ['#f6ba35', '#ef476f', '#6e56cf', '#28bad0', '#56bb68', '#ff873d'];

function particle(layer, shape, color, size, x, y) {
  const element = document.createElement('i');
  element.className = 'finish-particle ' + shape;
  Object.assign(element.style, { color, fontSize: size + 'px', left: x + '%', top: y + '%' });
  layer.append(element);
  return element;
}

export function celebrate(layer, effect, duration, intensity) {
  if (effect === 'none' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const count = Math.round(intensity * (effect === 'balloons' ? .24 : .75));
  const fragment = document.createDocumentFragment();
  const animations = [];
  for (let i = 0; i < count; i++) {
    const color = palette[i % palette.length];
    const size = 8 + Math.random() * 12;
    const x = Math.random() * 100;
    const delay = Math.random() * duration * .34;
    if (effect === 'fireworks') {
      const burst = i % 5;
      const angle = Math.random() * 2 * Math.PI;
      const distance = 55 + Math.random() * 150;
      const offsetX = Math.cos(angle) * distance;
      const offsetY = Math.sin(angle) * distance;
      const dot = particle(fragment, 'spark', color, size * .55, 18 + burst * 16, 18 + (burst % 2) * 25);
      animations.push([dot, [
        { transform: 'scale(.25)', opacity: 0 },
        { opacity: 1, offset: .15 },
        { transform: `translate(${offsetX}px, ${offsetY + 36}px) scale(.3)`, opacity: 0 },
      ], { duration: duration * .57, delay: (burst / 5) * duration * .40, easing: 'ease-out' }]);
    } else {
      const balloon = effect === 'balloons';
      const item = particle(fragment, effect, color, balloon ? size * 2.5 : size, x, balloon ? 105 : -7);
      animations.push([item, [
        { transform: 'translate(0, 0) rotate(0deg)', opacity: 0 },
        { opacity: 1, offset: .19 },
        { transform: `translate(${Math.random() * 150 - 75}px, ${balloon ? -770 : 730}px) rotate(${balloon ? 12 : 280}deg)`, opacity: 0 },
      ], { duration: duration - delay, delay, easing: 'linear' }]);
    }
  }
  layer.replaceChildren(fragment);
  for (const [element, keyframes, timing] of animations) element.animate(keyframes, { ...timing, fill: 'both' });
}
