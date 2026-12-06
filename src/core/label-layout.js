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

// Labels are placed in screen pixels so their type remains crisp at every zoom.
export function layoutMapLabels(labels, blockers, width, height) {
  const occupied = [...blockers];
  const placed = [];
  for (const label of [...labels].sort((a, b) => b.priority - a.priority)) {
    const positions = [
      [label.x - label.width / 2, label.y + 18],
      [label.x - label.width / 2, label.y - label.height - 20],
      [label.x + 19, label.y - label.height / 2],
      [label.x - label.width - 19, label.y - label.height / 2],
      [label.x - label.width / 2, label.y + 54],
      [label.x - label.width / 2, label.y - label.height - 54],
    ];
    for (const [x, y] of positions) {
      const box = { x, y, width: label.width, height: label.height };
      if (
        x < 8 ||
        y < 8 ||
        x + label.width > width - 8 ||
        y + label.height > height - 8 ||
        occupied.some((other) => intersects(box, other))
      )
        continue;
      occupied.push(box);
      placed.push({ ...label, ...box });
      break;
    }
  }
  return placed;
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
  // With bounds, a callout that would run off the chart is tried last.
  const inside = (box) =>
    !bounds ||
    (box.x >= 0 &&
      box.y >= 0 &&
      box.x + box.width <= bounds.width &&
      box.y + box.height <= bounds.height);
  const clear = (box) => !blockers.some((other) => intersects(box, other));
  return (
    boxes.find((box) => inside(box) && clear(box)) ||
    boxes.find(clear) ||
    boxes.find(inside) ||
    boxes[0]
  );
}
