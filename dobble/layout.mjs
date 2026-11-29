export function arrangeSlots(count, width, height, requestedGap) {
  let best = { columns: 1, area: 0 };
  for (let columns = 1; columns <= count; columns++) {
    const rows = Math.ceil(count / columns);
    const cellWidth = width / columns;
    const cellHeight = height / rows;
    const side = Math.min(cellWidth, cellHeight);
    const area = side ** 2;
    if (area > best.area) best = { columns, rows, cellWidth, cellHeight, area };
  }
  if (!best.area) return [];
  const { columns, cellWidth, cellHeight } = best;
  const gap = Math.min(requestedGap, Math.min(cellWidth, cellHeight) / 3);
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns);
    const rowSize = Math.min(columns, count - row * columns);
    return {
      x: (index % columns + .5 + (columns - rowSize) / 2) * cellWidth,
      y: (row + .5) * cellHeight,
      width: cellWidth - gap,
      height: cellHeight - gap,
    };
  });
}

// Fit the unrotated rectangle so its actual rotated bounding box stays inside the slot.
export function fitRotated(width, height, aspect, degrees, scale = 1) {
  const radians = degrees * Math.PI / 180;
  const sine = Math.abs(Math.sin(radians));
  const cosine = Math.abs(Math.cos(radians));
  const fittedHeight = Math.min(width / (aspect * cosine + sine), height / (aspect * sine + cosine)) * scale;
  return { width: fittedHeight * aspect, height: fittedHeight };
}

// Manual centres are fractions of the same safe area used by automatic placement.
export function fitManual(base, area, angle, adjustment) {
  const radians = angle * Math.PI / 180;
  const sine = Math.abs(Math.sin(radians));
  const cosine = Math.abs(Math.cos(radians));
  const rotatedWidth = base.width * cosine + base.height * sine;
  const rotatedHeight = base.width * sine + base.height * cosine;
  const zoom = Math.min(adjustment.scale / 100, area.width / rotatedWidth, area.height / rotatedHeight);
  const halfWidth = rotatedWidth * zoom / 2;
  const halfHeight = rotatedHeight * zoom / 2;
  const clamp = (value, half, extent) => Math.min(extent - half, Math.max(half, value));
  return {
    x: clamp((adjustment.x ?? base.x / area.width) * area.width, halfWidth, area.width),
    y: clamp((adjustment.y ?? base.y / area.height) * area.height, halfHeight, area.height),
    width: base.width * zoom, height: base.height * zoom, halfWidth, halfHeight,
  };
}

export function overlapRatio(a, b) {
  const x = Math.max(0, Math.min(a.x + a.halfWidth, b.x + b.halfWidth) - Math.max(a.x - a.halfWidth, b.x - b.halfWidth));
  const y = Math.max(0, Math.min(a.y + a.halfHeight, b.y + b.halfHeight) - Math.max(a.y - a.halfHeight, b.y - b.halfHeight));
  return x * y / Math.min(a.halfWidth * a.halfHeight * 4, b.halfWidth * b.halfHeight * 4);
}

export function layoutRandom(key) {
  let state = 2166136261;
  for (const char of String(key)) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function updateFieldAdjustment(layout, field, id, value) {
  const entries = (layout[field] ?? []).filter(entry => entry.id !== id);
  if (value) entries.push({ id, ...value });
  const result = { ...layout };
  if (entries.length) result[field] = entries;
  else delete result[field];
  return result;
}
