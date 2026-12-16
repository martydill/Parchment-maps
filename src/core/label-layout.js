function intersects(a, b) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

// Sailing labels stay below their town rather than shuffling around other
// labels or the HUD as the camera moves. Two exceptions keep them legible: a
// label that would cover one of the `avoid` boxes (the player's ship lying at
// the quay) moves above its town, and a label whose town is on screen slides
// inside the viewport's edge instead of being clipped.
export function anchorMapLabels(labels, width, height, avoid = []) {
  const viewport = { x: 0, y: 0, width, height };
  const margin = 8;
  return labels
    .map((label) => {
      const below = {
        ...label,
        x: label.x - label.width / 2,
        y: label.y + 18,
      };
      const above = { ...below, y: label.y - label.height - 20 };
      const placed =
        avoid.some((box) => intersects(below, box)) &&
        !avoid.some((box) => intersects(above, box))
          ? above
          : below;
      if (label.x >= 0 && label.x <= width && width > label.width + margin * 2)
        placed.x = Math.min(
          width - label.width - margin,
          Math.max(margin, placed.x),
        );
      return placed;
    })
    .filter((label) => intersects(label, viewport));
}

// A small caption beside its subject (a passing ship's name, a site's note)
// gives way to the chart's port names: it takes the first candidate box that
// clears every box to avoid, or null when none does and it is left unsaid.
export function placeCaption(candidates, avoid) {
  return (
    candidates.find((box) => !avoid.some((other) => intersects(box, other))) ??
    null
  );
}

function overlapArea(a, b) {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > 0 && height > 0 ? width * height : 0;
}

// Where a label may sit around its town, as offsets of the box's top-left
// corner, in order of preference: beneath, above, beside, then the diagonals
// and a step farther out.
function labelPositions(label) {
  const { x, y, width, height } = label;
  return [
    [x - width / 2, y + 18],
    [x - width / 2, y - height - 20],
    [x + 19, y - height / 2],
    [x - width - 19, y - height / 2],
    [x + 12, y + 14],
    [x - width - 12, y + 14],
    [x + 12, y - height - 14],
    [x - width - 12, y - height - 14],
    [x - width / 2, y + 54],
    [x - width / 2, y - height - 54],
  ];
}

// Labels are placed in screen pixels so their type remains crisp at every zoom.
// A label takes the first position that is clear of the blockers and of the
// labels placed before it. When every position is taken, it is not dropped:
// it takes the position inside the view that overlaps the least. The view
// runs from `left` to `left + width`.
export function layoutMapLabels(labels, blockers, width, height, left = 0) {
  const occupied = [...blockers];
  const placed = [];
  for (const label of [...labels].sort((a, b) => b.priority - a.priority)) {
    let best = null;
    let bestOverlap = Infinity;
    for (const [x, y] of labelPositions(label)) {
      const box = { x, y, width: label.width, height: label.height };
      if (
        x < left + 8 ||
        y < 8 ||
        x + label.width > left + width - 8 ||
        y + label.height > height - 8
      )
        continue;
      const overlap = occupied.reduce(
        (sum, other) => sum + overlapArea(box, other),
        0,
      );
      if (overlap < bestOverlap) {
        best = box;
        bestOverlap = overlap;
        if (overlap === 0) break;
      }
    }
    if (!best) continue;
    occupied.push(best);
    placed.push({ ...label, ...best });
  }
  return placed;
}

// Labels on a sheet that repeats every `sheetWidth` pixels, seen through a
// window one sheet wide that starts `left` pixels in (a chart turned to centre
// the ship). Each label is moved to its copy inside the window, so it is kept
// whole within the window's edges, and blockers count on both sides of the
// seam. A placed label may then cross the sheet's own seam: draw it at every
// x in `wrappedLabelCopies`.
export function layoutWrappedMapLabels(
  labels,
  blockers,
  sheetWidth,
  height,
  left = 0,
) {
  if (!(sheetWidth > 0)) return [];
  return layoutMapLabels(
    labels.map((label) => ({
      ...label,
      x: wrapIntoWindow(label.x, left, sheetWidth),
    })),
    withSeamCopies(blockers, sheetWidth),
    sheetWidth,
    height,
    left,
  );
}

// The copy of sheet x that falls in the window `[left, left + sheetWidth)`.
export function wrapIntoWindow(x, left, sheetWidth) {
  if (!(sheetWidth > 0)) return x;
  return left + ((((x - left) % sheetWidth) + sheetWidth) % sheetWidth);
}

// Boxes on a repeating sheet, with their copies one sheet to either side, so
// a box near the seam still blocks what is placed across it.
export function withSeamCopies(boxes, sheetWidth) {
  if (!(sheetWidth > 0)) return [...boxes];
  return boxes.flatMap((box) =>
    [-sheetWidth, 0, sheetWidth].map((offset) => ({
      ...box,
      x: box.x + offset,
    })),
  );
}

// The x positions at which a label laid out on a repeating sheet must be
// drawn so that every part of it lands on the sheet `[0, sheetWidth)`.
export function wrappedLabelCopies(label, sheetWidth) {
  if (!(sheetWidth > 0)) return [label.x];
  return [-sheetWidth, 0, sheetWidth]
    .map((offset) => label.x + offset)
    .filter((x) => x < sheetWidth && x + label.width > 0);
}

// Whether a box lies wholly within bounds `{ x, y, width, height }` (x and y
// default to 0); without bounds every box fits.
export function boxInside(box, bounds) {
  if (!bounds) return true;
  const left = bounds.x ?? 0;
  const top = bounds.y ?? 0;
  return (
    box.x >= left &&
    box.y >= top &&
    box.x + box.width <= left + bounds.width &&
    box.y + box.height <= top + bounds.height
  );
}

// Place a small callout beside its anchor (a map pennant) at the first
// candidate offset that clears every blocker (preferring ones inside optional
// bounds); fall back to the first offset when the neighborhood is fully
// occupied. Offsets are the box's top-left
// corner relative to the anchor.
export const CALLOUT_OFFSETS = Object.freeze([
  [13, -15],
  [13, 4],
  [13, -34],
  [-13, -15],
  [13, 23],
  [13, -53],
]);

export function placeCallout(
  anchor,
  size,
  blockers,
  offsets = CALLOUT_OFFSETS,
  bounds = null,
) {
  const boxes = offsets.map(([dx, dy]) => ({
    x: anchor.x + (dx < 0 ? dx - size.width : dx),
    y: anchor.y + dy,
    width: size.width,
    height: size.height,
  }));
  // With bounds, a callout that would run off the chart is tried last. The
  // bounds may start away from the origin (the visible part of a wide chart).
  const inside = (box) => boxInside(box, bounds);
  const clear = (box) => !blockers.some((other) => intersects(box, other));
  return (
    boxes.find((box) => inside(box) && clear(box)) ||
    boxes.find(clear) ||
    boxes.find(inside) ||
    boxes[0]
  );
}
