'use strict';

const victoryShow = document.querySelector('#victory-show');
const victoryContent = document.querySelector('#victory-content');
const victoryImage = victoryContent.querySelector('img');
const victoryGreeting = victoryContent.querySelector('strong');
const victoryCanvas = victoryShow.querySelector('canvas');
const reducedVictoryMotion = matchMedia('(prefers-reduced-motion: reduce)');
let victoryStyle = defaultAppearance;
let victoryDemo = false;
let celebratedPlayer = null;
let victoryFrame, victoryTimeout;

function positionVictory() {
  if (victoryShow.hidden) return;
  for (const [axis, field, size, space] of [
    ['left','victoryX',victoryContent.offsetWidth,innerWidth],
    ['top','victoryY',victoryContent.offsetHeight,innerHeight],
  ]) {
    const center = space * victoryStyle[field] / 100;
    victoryContent.style[axis] = Math.max(size/2, Math.min(space-size/2, center)) + 'px';
  }
}
new ResizeObserver(positionVictory).observe(victoryContent);
window.addEventListener('resize', positionVictory);

function syncVictoryImage() {
  const url = artUrls.get('victory');
  victoryImage.hidden = !url;
  if (url && victoryImage.src !== url) victoryImage.src = url;
  if (!url) victoryImage.removeAttribute('src');
  victoryContent.style.setProperty('--victory-size', victoryStyle.victoryArtSize + 'vw');
}

function decorateVictory(player) {
  const name = captionData['caption:player' + (player+1)]?.text || playerNames[player];
  const text = captionData['caption:status']?.text_win || 'Поздравляем, {игрок}!';
  victoryGreeting.textContent = text.includes('{игрок}') ? text.replaceAll('{игрок}', () => name) : text + ' ' + name;
  positionVictory();
}

function configureVictory(values, preview) {
  const previous = victoryStyle.victoryEffect;
  victoryStyle = { victoryEffect: values.victoryEffect ?? defaultAppearance.victoryEffect };
  for (const key of ['victoryX','victoryY','victoryArtSize']) {
    const n = Number(values[key] ?? defaultAppearance[key]);
    victoryStyle[key] = Math.min(100, Math.max(key === 'victoryArtSize' ? 5 : 0,
      Number.isFinite(n) ? n : Number(defaultAppearance[key])));
  }
  syncVictoryImage();
  if (preview && !victoryDemo) {
    showVictory(0, true);
  } else if (!preview && victoryDemo) {
    clearVictory();
  } else if (!victoryShow.hidden) {
    decorateVictory(victoryDemo ? 0 : celebratedPlayer);
    if (previous !== victoryStyle.victoryEffect) playParticles();
  }
}

function clearVictory() {
  clearTimeout(victoryTimeout);
  cancelAnimationFrame(victoryFrame);
  victoryContent.getAnimations?.().forEach(animation => animation.cancel());
  // Reset the bitmap without allocating a graphics context at game startup.
  if (!victoryShow.hidden) victoryCanvas.width = victoryCanvas.width;
  victoryShow.hidden = true;
  victoryDemo = false;
}

function resetVictory() {
  clearVictory();
  celebratedPlayer = null;
}

function syncVictory(outcome) {
  const winner = outcome?.winner;
  if (winner == null) {
    if (!victoryDemo && !victoryShow.hidden) clearVictory();
    return;
  }
  if (winner === celebratedPlayer) return;
  celebratedPlayer = winner;
  showVictory(winner, false);
}

function showVictory(player, demo) {
  clearVictory();
  victoryDemo = demo;
  victoryShow.hidden = false;
  syncVictoryImage();
  decorateVictory(player);
  if (!reducedVictoryMotion.matches && victoryContent.animate) {
    victoryContent.animate([
      {transform:'scale(.16)',opacity:0},
      {transform:'scale(1.055)',opacity:1,offset:.64},
      {transform:'scale(.985)',offset:.85},
      {transform:'scale(1)'},
    ], {duration:850,easing:'ease-out'});
  }
  playParticles();
  if (!demo) victoryTimeout = setTimeout(clearVictory, 6000);
}

// Draw in the same fixed scene coordinates as the board, behind the greeting.
function playParticles() {
  cancelAnimationFrame(victoryFrame);
  let ctx;
  try { ctx = victoryCanvas.getContext('2d'); } catch { return; }
  if (!ctx) return;
  ctx.clearRect(0,0,1280,720);
  const effect = victoryStyle.victoryEffect;
  if (effect === 'none' || reducedVictoryMotion.matches) return;
  const colors = ['#ffda62','#ff678e','#88f7df','#85caff','#d6aeff','#fff3bd'];
  const random = Math.random;
  const flakes = ['confetti','both'].includes(effect) ? Array.from({length:155}, (_,i)=>({
    x:random()*1280, y:-random()*550, speed:245+random()*150,
    spin:3+random()*6, color:colors[i%colors.length],
  })) : [];
  const bursts = [];
  if (['fireworks','both'].includes(effect)) {
    for (let i=0;i<8;i++) {
      const x = (i%2 ? 1100 : 180) + random()*150-75;
      const y = 110+random()*395;
      for (let j=0;j<52;j++) {
        const angle = j*Math.PI/26;
        const speed = 80+random()*175;
        bursts.push({x,y,start:i*.46,dx:Math.cos(angle)*speed,dy:Math.sin(angle)*speed,
          color:colors[(i+j%2)%colors.length]});
      }
    }
  }
  const start = performance.now();
  function draw(now) {
    const t = (now-start)/1000;
    ctx.clearRect(0,0,1280,720);
    if (t>5.3) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0,0,1280,720);
    const area = victoryContent.getBoundingClientRect();
    ctx.rect(area.left-12, area.top-12, area.width+24, area.height+24);
    ctx.clip('evenodd');
    for (const p of flakes) {
      const y = p.y+t*p.speed;
      if (y < -12 || y > 732) continue;
      ctx.save();
      ctx.translate(p.x+38*Math.sin(t*2+p.x),y);
      ctx.rotate(p.spin*t);
      ctx.fillStyle = p.color;
      ctx.fillRect(-5,-3,10,6*Math.cos(t*p.spin));
      ctx.restore();
    }
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    for (const p of bursts) {
      const age = t-p.start;
      if (age<0 || age>1.3) continue;
      ctx.globalAlpha = 1-age/1.3;
      ctx.strokeStyle = p.color;
      ctx.beginPath();
      for (const dt of [Math.max(0,age-.075),age]) {
        const distance = 1-Math.exp(-1.6*dt);
        ctx.lineTo(p.x+p.dx*distance,p.y+p.dy*distance+65*dt*dt);
      }
      ctx.stroke();
    }
    ctx.restore();
    victoryFrame = requestAnimationFrame(draw);
  }
  victoryFrame = requestAnimationFrame(draw);
}

// Register only after the overlay has initialized. A failed decorative layer
// must never prevent card dealing, the regular result message or win audio.
function optionalEffect(action) {
  return (...args) => {
    try { action(...args); }
    catch (error) {
      victoryShow.hidden = true;
      console.warn('Оформление победы недоступно', error);
    }
  };
}
window.victoryEffects = {
  configure: optionalEffect(configureVictory),
  sync: optionalEffect(syncVictory),
  reset: optionalEffect(resetVictory),
};
