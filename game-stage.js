'use strict';

// Scale the viewport, not its contents. Pointer events, dialogs, drag handles,
// viewport units and label measurements stay in the scene's native coordinates.
function fitGameStage(container, scene) {
  const width = Number(scene.width);
  const height = Number(scene.height);
  Object.assign(scene.style, {
    position: 'absolute', display: 'block', border: '0',
    left: '50%', top: '50%', transformOrigin: 'center',
    width: width + 'px', height: height + 'px',
  });
  function fit(bounds) {
    const scale = Math.min(bounds.width / width, bounds.height / height);
    scene.style.transform = 'translate(-50%, -50%) scale(' + scale + ')';
  }
  fit(container.getBoundingClientRect());
  new ResizeObserver(([entry]) => fit(entry.contentRect)).observe(container);
}
