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
