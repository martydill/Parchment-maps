import { chaikin, offsetPolyline } from "./core/city-geometry.js";
import {
  CITY_DESTINATIONS,
  cityPlateTransform,
  cityToScreen,
  coastY,
} from "./core/city-plan.js";

// The dock's town plan, drawn as an ink-and-wash plate on aged paper in the
// same pigments as the sea chart. The engraving is cached per plate size;
// only the hover highlight and callout leaders are redrawn each frame.

const INK = "rgba(58,40,24,.88)";
const INK_SOFT = "rgba(58,40,24,.45)";
const INK_FAINT = "rgba(58,40,24,.2)";
const STONE = "#d9c9a4";
const plates = new WeakMap();

function noise(index, seed = 0) {
  const value = Math.sin(index * 127.1 + seed * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

// A steady pen wavers slightly; the wobble is a pure function of position so
// shared edges waver identically on both sides.
function wobble(x, y, amount) {
  return {
    x: x + (noise(x * 0.37 + y * 0.11, 3) - 0.5) * amount,
    y: y + (noise(x * 0.13 + y * 0.41, 7) - 0.5) * amount,
  };
}

function trace(c, points, closed = true, jitter = 0) {
  points.forEach((point, i) => {
    const p = jitter ? wobble(point.x, point.y, jitter) : point;
    if (i) c.lineTo(p.x, p.y);
    else c.moveTo(p.x, p.y);
  });
  if (closed) c.closePath();
}

function shape(c, points, fill, stroke, lineWidth, jitter = 0) {
  c.beginPath();
  trace(c, points, true, jitter);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = lineWidth;
    c.stroke();
  }
}

function hatch(c, points, angle, spacing, stroke, lineWidth) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const reach =
    Math.hypot(
      Math.max(...xs) - Math.min(...xs),
      Math.max(...ys) - Math.min(...ys),
    ) /
      2 +
    spacing;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  c.save();
  c.beginPath();
  trace(c, points);
  c.clip();
  c.strokeStyle = stroke;
  c.lineWidth = lineWidth;
  c.beginPath();
  for (let offset = -reach; offset <= reach; offset += spacing) {
    const ox = cx - dy * offset;
    const oy = cy + dx * offset;
    c.moveTo(ox - dx * reach, oy - dy * reach);
    c.lineTo(ox + dx * reach, oy + dy * reach);
  }
  c.stroke();
  c.restore();
}

function parchment(c, width, height, unit, seed) {
  const base = c.createRadialGradient(
    width * 0.5,
    height * 0.45,
    height * 0.1,
    width * 0.5,
    height * 0.5,
    Math.hypot(width, height) * 0.62,
  );
  base.addColorStop(0, "#efe1bf");
  base.addColorStop(0.65, "#e5d1a6");
  base.addColorStop(1, "#c9aa74");
  c.fillStyle = base;
  c.fillRect(0, 0, width, height);
  // Foxing and water stains.
  for (let i = 0; i < 26; i++) {
    const x = noise(i, seed) * width;
    const y = noise(i + 40, seed) * height;
    const r = (30 + noise(i + 80, seed) * 160) * unit;
    const stain = c.createRadialGradient(x, y, 0, x, y, r);
    const tone = noise(i + 120, seed) < 0.5 ? "150,110,60" : "255,246,220";
    stain.addColorStop(0, `rgba(${tone},${0.05 + noise(i, 9) * 0.06})`);
    stain.addColorStop(0.8, `rgba(${tone},0.02)`);
    stain.addColorStop(1, `rgba(${tone},0)`);
    c.fillStyle = stain;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Fibres.
  c.lineWidth = Math.max(0.5, unit * 0.5);
  for (let i = 0; i < 900; i++) {
    const x = noise(i, seed + 1) * width;
    const y = noise(i, seed + 2) * height;
    const angle = noise(i, seed + 3) * Math.PI;
    const length = (2 + noise(i, seed + 4) * 7) * unit;
    c.strokeStyle = i % 2 ? "rgba(120,90,50,.08)" : "rgba(255,250,232,.2)";
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    c.stroke();
  }
}

function seaPath(c, coast, view) {
  const first = coast[0];
  const last = coast.at(-1);
  c.beginPath();
  trace(c, coast, false);
  c.lineTo(last.x, view.height + 50);
  c.lineTo(Math.max(view.width, last.x) + 50, view.height + 50);
  c.lineTo(Math.min(0, first.x) - 50, view.height + 50);
  c.lineTo(first.x, first.y);
  c.closePath();
}

function drawSea(c, plan, view) {
  const { unit, width, height } = view;
  const coast = plan.coastline.map(view.screen);
  if (coast.length < 2) return;
  const shoreY = view.screen({
    x: plan.coast.bayX,
    y: coastY(plan.coast, plan.coast.bayX),
  }).y;
  c.save();
  seaPath(c, coast, view);
  const water = c.createLinearGradient(0, shoreY - 40 * unit, 0, height);
  water.addColorStop(0, "#9cc0b1");
  water.addColorStop(0.35, "#6e9f9c");
  water.addColorStop(1, "#4d8187");
  c.fillStyle = water;
  c.fill();
  c.clip();
  // Shallows pale toward the shore.
  for (const [w, alpha] of [
    [90, 0.12],
    [56, 0.14],
    [30, 0.16],
    [14, 0.2],
  ]) {
    c.strokeStyle = `rgba(214,228,205,${alpha})`;
    c.lineWidth = w * unit;
    c.lineJoin = "round";
    c.beginPath();
    trace(c, coast, false);
    c.stroke();
  }
  // Engraved water: fine horizontal ruling.
  c.strokeStyle = "rgba(40,70,72,.08)";
  c.lineWidth = Math.max(0.5, unit * 0.6);
  c.beginPath();
  for (let y = shoreY - 80 * unit; y < height; y += 3.4 * unit) {
    c.moveTo(0, y);
    c.lineTo(width, y);
  }
  c.stroke();
  // Rhumb lines from the compass rose.
  const rose = view.rose;
  c.strokeStyle = "rgba(40,60,60,.13)";
  c.lineWidth = Math.max(0.5, unit * 0.7);
  c.beginPath();
  for (let ray = 0; ray < 16; ray++) {
    const angle = (ray / 16) * Math.PI * 2;
    c.moveTo(rose.x, rose.y);
    c.lineTo(
      rose.x + Math.cos(angle) * width * 2,
      rose.y + Math.sin(angle) * width * 2,
    );
  }
  c.stroke();
  // Wave rings follow the shore outward.
  const world = plan.coastline;
  for (let ring = 1; ring <= 6; ring++) {
    const offset = offsetPolyline(
      world,
      ((ring * ring * 1.2 + ring * 3.5) * unit) / view.transform.scale,
    ).map(view.screen);
    c.strokeStyle = `rgba(36,62,64,${0.42 - ring * 0.055})`;
    c.lineWidth = Math.max(0.5, unit * (1 - ring * 0.08));
    c.setLineDash(ring > 3 ? [6 * unit, 4 * unit] : []);
    c.beginPath();
    trace(c, offset, false, unit * 0.6);
    c.stroke();
  }
  c.setLineDash([]);
  // A few drawn wavelets on open water.
  c.strokeStyle = "rgba(36,62,64,.35)";
  c.lineWidth = Math.max(0.6, unit * 0.8);
  for (let i = 0; i < 60; i++) {
    const x = noise(i, plan.seed % 997) * width;
    const y = shoreY + (30 + noise(i + 60, plan.seed % 997) * 400) * unit;
    if (y > height) continue;
    const s = 4 * unit;
    c.beginPath();
    c.moveTo(x - s * 1.5, y);
    c.quadraticCurveTo(x - s * 0.75, y - s * 0.8, x, y);
    c.quadraticCurveTo(x + s * 0.75, y - s * 0.8, x + s * 1.5, y);
    c.stroke();
  }
  c.restore();
  // Sandy foreshore on the land side, then the inked coast.
  c.save();
  c.beginPath();
  c.rect(-50, -50, width + 100, height + 100);
  seaPath(c, coast, view);
  c.clip("evenodd");
  c.strokeStyle = "rgba(226,203,150,.9)";
  c.lineWidth = 9 * unit;
  c.lineJoin = "round";
  c.beginPath();
  trace(c, coast, false);
  c.stroke();
  c.strokeStyle = "rgba(170,140,90,.35)";
  c.lineWidth = Math.max(0.5, unit * 0.6);
  for (let i = 0; i < coast.length; i += 2) {
    const p = coast[i];
    c.beginPath();
    c.arc(
      p.x + (noise(i, 4) - 0.5) * 6 * unit,
      p.y - noise(i, 5) * 4 * unit,
      0.5 * unit,
      0,
      Math.PI * 2,
    );
    c.stroke();
  }
  c.restore();
  c.strokeStyle = INK;
  c.lineWidth = 1.5 * unit;
  c.lineJoin = "round";
  c.beginPath();
  trace(c, coast, false, unit * 0.8);
  c.stroke();
}

const FIELD_TONES = [
  "rgba(201,190,128,.5)",
  "rgba(178,180,118,.45)",
  "rgba(214,192,138,.5)",
  "rgba(160,170,112,.42)",
];

function drawCountry(c, plan, view) {
  const { unit } = view;
  for (const field of plan.fields) {
    const points = field.polygon.map(view.screen);
    shape(c, points, FIELD_TONES[field.tone], null, 0);
    if (field.furrows)
      hatch(
        c,
        points,
        field.angle,
        2.6 * unit,
        "rgba(90,70,40,.16)",
        Math.max(0.4, unit * 0.5),
      );
    shape(c, points, null, INK_FAINT, Math.max(0.5, unit * 0.6), unit * 0.5);
  }
  for (const meadow of plan.meadows) {
    const points = meadow.polygon.map(view.screen);
    const fill = {
      garden: "rgba(160,176,118,.3)",
      rough: "rgba(190,176,128,.25)",
      marsh: "rgba(140,170,140,.3)",
      meadow: "rgba(168,184,124,.32)",
    }[meadow.kind];
    shape(c, points, fill, INK_FAINT, Math.max(0.5, unit * 0.6), unit * 0.5);
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    c.save();
    c.beginPath();
    trace(c, points);
    c.clip();
    c.strokeStyle =
      meadow.kind === "marsh" ? "rgba(50,80,70,.45)" : "rgba(70,80,40,.3)";
    c.lineWidth = Math.max(0.5, unit * 0.6);
    c.beginPath();
    const spacing = (meadow.kind === "marsh" ? 9 : 11) * unit;
    for (let y = Math.min(...ys); y < Math.max(...ys); y += spacing)
      for (let x = Math.min(...xs); x < Math.max(...xs); x += spacing) {
        const px = x + noise(x, y) * spacing;
        const py = y + noise(y, x) * spacing;
        if (meadow.kind === "marsh") {
          for (const lean of [-1.5, 0, 1.5]) {
            c.moveTo(px, py);
            c.lineTo(px + lean * unit, py - 4 * unit);
          }
          c.moveTo(px - 4 * unit, py + 2 * unit);
          c.lineTo(px + 4 * unit, py + 2 * unit);
        } else if (noise(px, py) < 0.6) {
          c.moveTo(px - 1.4 * unit, py - 1.6 * unit);
          c.lineTo(px, py);
          c.lineTo(px + 1.4 * unit, py - 1.6 * unit);
        }
      }
    c.stroke();
    c.restore();
  }
  for (const wood of plan.woods)
    shape(c, wood.map(view.screen), "rgba(120,146,96,.22)", null, 0);
  for (const hill of plan.hills) {
    const base = view.screen(hill);
    const w = hill.w * view.transform.scale;
    const h = w * 0.42;
    c.beginPath();
    c.moveTo(base.x - w / 2, base.y);
    c.quadraticCurveTo(base.x - w * 0.15, base.y - h * 1.4, base.x, base.y - h);
    c.quadraticCurveTo(
      base.x + w * 0.2,
      base.y - h * 1.3,
      base.x + w / 2,
      base.y,
    );
    c.fillStyle = "rgba(196,176,128,.55)";
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = unit;
    c.stroke();
    c.strokeStyle = INK_SOFT;
    c.lineWidth = Math.max(0.5, unit * 0.6);
    c.beginPath();
    for (let i = 1; i < 7; i++) {
      const t = i / 7;
      const x = base.x + w * 0.05 + t * w * 0.4;
      const top = base.y - h * (1 - t * t) * 0.95;
      c.moveTo(x, top + 1.5 * unit);
      c.lineTo(x - 2 * unit, base.y - 1 * unit);
    }
    c.stroke();
  }
}

function drawLines(c, lines, view, outer, inner, ink = INK_SOFT) {
  for (const line of lines) {
    const points = chaikin(line, 2).map(view.screen);
    c.lineJoin = "round";
    c.lineCap = "round";
    for (const [stroke, width] of [
      [ink, outer],
      [inner.color, inner.width],
    ]) {
      c.strokeStyle = stroke;
      c.lineWidth = width;
      c.beginPath();
      trace(c, points, false);
      c.stroke();
    }
  }
}

function drawTree(c, tree, view) {
  const { unit } = view;
  const p = view.screen(tree);
  const r = tree.r * view.transform.scale;
  if (tree.palm) {
    c.strokeStyle = "rgba(70,96,58,.9)";
    c.lineWidth = Math.max(0.7, unit * 0.9);
    c.beginPath();
    for (let i = 0; i < 7; i++) {
      const angle = (i / 7) * Math.PI * 2;
      c.moveTo(p.x, p.y);
      c.quadraticCurveTo(
        p.x + Math.cos(angle) * r * 0.7,
        p.y + Math.sin(angle) * r * 0.7 - r * 0.3,
        p.x + Math.cos(angle) * r * 1.2,
        p.y + Math.sin(angle) * r * 1.2,
      );
    }
    c.stroke();
    return;
  }
  c.beginPath();
  c.arc(p.x + r * 0.35, p.y + r * 0.35, r, 0, Math.PI * 2);
  c.fillStyle = "rgba(60,50,30,.18)";
  c.fill();
  // A scalloped crown, inked like a cartographer's tree.
  const crown = new Path2D();
  const lobes = 7;
  for (let i = 0; i <= lobes; i++) {
    const angle = (i / lobes) * Math.PI * 2;
    const bump = r * (0.86 + noise(p.x + i, p.y) * 0.2);
    const x = p.x + Math.cos(angle) * bump;
    const y = p.y + Math.sin(angle) * bump;
    if (i === 0) crown.moveTo(x, y);
    else {
      const mid = angle - Math.PI / lobes;
      crown.quadraticCurveTo(
        p.x + Math.cos(mid) * r * 1.22,
        p.y + Math.sin(mid) * r * 1.22,
        x,
        y,
      );
    }
  }
  crown.closePath();
  c.fillStyle = tree.orchard ? "#a3ad74" : "#8fa271";
  c.fill(crown);
  c.save();
  c.clip(crown);
  c.beginPath();
  c.arc(p.x - r * 0.45, p.y - r * 0.45, r * 1.15, 0, Math.PI * 2);
  c.rect(p.x + r * 3, p.y - r * 3, -r * 6, r * 6);
  c.fillStyle = "rgba(60,82,48,.35)";
  c.fill("evenodd");
  c.restore();
  c.strokeStyle = "rgba(48,56,32,.85)";
  c.lineWidth = Math.max(0.5, unit * 0.7);
  c.stroke(crown);
}

const ROOFS = ["#b4664a", "#a95a42", "#bd7450", "#9f5a44", "#b86d4c"];
const PALE_ROOFS = ["#d6b98d", "#cfae82", "#dcc39a", "#c9a77c", "#d3b48a"];

function buildingFill(building, plan) {
  const roofs = plan.traits.pale ? PALE_ROOFS : ROOFS;
  switch (building.kind) {
    case "warehouse":
      return "#a2876a";
    case "workshop":
      return "#8f7f6c";
    case "civic":
    case "hall":
      return "#8e5e45";
    case "church":
    case "keep":
      return "#866b58";
    default:
      return roofs[Math.floor(building.tone * roofs.length)];
  }
}

function drawBuildings(c, plan, view) {
  const { unit } = view;
  const offset = 1.4 * unit;
  c.fillStyle = "rgba(52,36,20,.35)";
  c.beginPath();
  for (const building of plan.buildings) {
    const points = building.polygon
      .map(view.screen)
      .map((p) => ({ x: p.x + offset, y: p.y + offset }));
    trace(c, points);
  }
  for (const apse of plan.apses) {
    const p = view.screen(apse);
    c.moveTo(p.x + offset + apse.r * view.transform.scale, p.y + offset);
    c.arc(
      p.x + offset,
      p.y + offset,
      apse.r * view.transform.scale,
      0,
      Math.PI * 2,
    );
  }
  c.fill();
  for (const apse of plan.apses) {
    const p = view.screen(apse);
    c.beginPath();
    c.arc(p.x, p.y, apse.r * view.transform.scale, 0, Math.PI * 2);
    c.fillStyle = "#866b58";
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = unit * 0.9;
    c.stroke();
  }
  for (const building of plan.buildings) {
    const points = building.polygon.map(view.screen);
    const landmark = ["civic", "hall", "church", "keep"].includes(
      building.kind,
    );
    shape(c, points, buildingFill(building, plan), null, 0, unit * 0.4);
    if (landmark)
      hatch(
        c,
        points,
        -Math.PI / 4,
        2.2 * unit,
        "rgba(40,24,12,.35)",
        Math.max(0.5, unit * 0.6),
      );
    else {
      // A ridge line along each roof's long side reads as a pitched roof.
      let longest = 0;
      let length = 0;
      points.forEach((a, i) => {
        const b = points[(i + 1) % points.length];
        const edge = Math.hypot(b.x - a.x, b.y - a.y);
        if (edge > length) {
          length = edge;
          longest = i;
        }
      });
      const a = points[longest];
      const b = points[(longest + 1) % points.length];
      const cx = points.reduce((sum, p) => sum + p.x, 0) / points.length;
      const cy = points.reduce((sum, p) => sum + p.y, 0) / points.length;
      const dx = ((b.x - a.x) / length) * length * 0.32;
      const dy = ((b.y - a.y) / length) * length * 0.32;
      c.strokeStyle = "rgba(60,30,18,.35)";
      c.lineWidth = Math.max(0.4, unit * 0.55);
      c.beginPath();
      c.moveTo(cx - dx, cy - dy);
      c.lineTo(cx + dx, cy + dy);
      c.stroke();
      // Sunlit slope.
      c.save();
      c.beginPath();
      trace(c, points);
      c.clip();
      c.fillStyle = "rgba(255,236,200,.16)";
      c.beginPath();
      c.moveTo(cx - dx, cy - dy);
      c.lineTo(cx + dx, cy + dy);
      c.lineTo(cx + dx - dy * 4, cy + dy + dx * 4);
      c.lineTo(cx - dx - dy * 4, cy - dy + dx * 4);
      c.fill();
      c.restore();
    }
    shape(
      c,
      points,
      null,
      INK,
      Math.max(0.6, unit * (landmark ? 1.1 : 0.75)),
      unit * 0.4,
    );
    if (building.court)
      shape(c, building.court.map(view.screen), "#e4d2a8", INK, unit * 0.8);
  }
}

function drawWalls(c, plan, view) {
  const { unit } = view;
  const s = view.transform.scale;
  const segments = plan.walls.map(({ a, b }) => [
    view.screen(a),
    view.screen(b),
  ]);
  for (const [stroke, width] of [
    [INK, 0.0075 * s + 1.4 * unit],
    [STONE, Math.max(1, 0.0075 * s - 1.4 * unit)],
  ]) {
    c.strokeStyle = stroke;
    c.lineWidth = width;
    c.lineCap = "round";
    c.beginPath();
    for (const [a, b] of segments) {
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
    }
    c.stroke();
  }
  for (const wall of plan.innerWalls) {
    const points = wall.map(view.screen);
    for (const [stroke, width] of [
      [INK, 0.0045 * s + 1.2 * unit],
      [STONE, Math.max(1, 0.0045 * s - 1 * unit)],
    ]) {
      c.strokeStyle = stroke;
      c.lineWidth = width;
      c.lineJoin = "round";
      c.beginPath();
      trace(c, points);
      c.stroke();
    }
  }
  for (const tower of plan.towers) {
    const p = view.screen(tower);
    c.beginPath();
    c.arc(p.x, p.y, tower.r * s, 0, Math.PI * 2);
    c.fillStyle = tower.kind === "civic" ? "#866b58" : STONE;
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = unit * 1.1;
    c.stroke();
    if (tower.kind !== "wall") {
      c.beginPath();
      c.arc(p.x, p.y, tower.r * s * 0.45, 0, Math.PI * 2);
      c.stroke();
    }
  }
  for (const gate of plan.gates) {
    if (!plan.walled) break;
    const p = view.screen(gate);
    const half = 0.0075 * s;
    c.save();
    c.translate(p.x, p.y);
    c.rotate(gate.direction + Math.PI / 2);
    c.fillStyle = STONE;
    c.strokeStyle = INK;
    c.lineWidth = unit * 1.1;
    for (const sideX of [-1, 1]) {
      c.beginPath();
      c.rect(
        sideX * half * 1.1 - half * 0.55,
        -half * 0.8,
        half * 1.1,
        half * 1.6,
      );
      c.fill();
      c.stroke();
    }
    c.fillStyle = "#3a2818";
    c.fillRect(-half * 0.45, -half * 0.8, half * 0.9, half * 1.6);
    c.restore();
  }
}

function drawSmallShip(c, x, y, scale, ship) {
  c.save();
  c.translate(x, y);
  c.scale(ship.facing * scale, scale);
  c.lineJoin = "round";
  c.strokeStyle = INK;
  c.lineWidth = 0.8 / scale;
  c.beginPath();
  c.moveTo(-15, -4);
  c.quadraticCurveTo(-13, 4, -6, 4);
  c.lineTo(9, 4);
  c.quadraticCurveTo(14, 2, 17, -5);
  c.closePath();
  c.fillStyle = "#6c4c33";
  c.fill();
  c.stroke();
  const masts = Math.max(1, ship.masts);
  for (let m = 0; m < masts; m++) {
    const mx = masts === 1 ? 1 : -7 + (m * 15) / (masts - 1);
    const h = m === Math.floor(masts / 2) ? 26 : 21;
    c.beginPath();
    c.moveTo(mx, -4);
    c.lineTo(mx, -h);
    c.stroke();
    c.beginPath();
    c.moveTo(mx - 6, -h + 3);
    c.quadraticCurveTo(mx + 1, -h + 8, mx - 6, -9);
    c.lineTo(mx + 6, -9);
    c.quadraticCurveTo(mx + 10, -h + 8, mx + 6, -h + 3);
    c.closePath();
    c.fillStyle = "#f1e5c6";
    c.fill();
    c.stroke();
  }
  c.beginPath();
  c.moveTo(1, -26);
  c.lineTo(7, -24);
  c.lineTo(1, -22);
  c.fillStyle = "#a8433a";
  c.fill();
  c.restore();
  c.strokeStyle = "rgba(30,56,60,.5)";
  c.lineWidth = 0.8;
  c.beginPath();
  c.moveTo(x - 18 * scale, y + 5 * scale);
  c.quadraticCurveTo(x, y + 7 * scale, x + 18 * scale, y + 5 * scale);
  c.stroke();
}

function drawHarborWorks(c, plan, view) {
  const { unit } = view;
  for (const pier of plan.piers) {
    const points = pier.polygon.map(view.screen);
    shape(c, points, "#c6a272", INK, unit * 0.9);
    const [a, b, d, e] = points;
    c.strokeStyle = INK_SOFT;
    c.lineWidth = Math.max(0.4, unit * 0.5);
    c.beginPath();
    for (let t = 0.15; t < 1; t += 0.14) {
      c.moveTo(a.x + (e.x - a.x) * t, a.y + (e.y - a.y) * t);
      c.lineTo(b.x + (d.x - b.x) * t, b.y + (d.y - b.y) * t);
    }
    c.stroke();
  }
  if (plan.lighthouse) {
    const p = view.screen(plan.lighthouse);
    c.strokeStyle = "rgba(160,110,40,.45)";
    c.lineWidth = unit;
    c.beginPath();
    for (let ray = 0; ray < 12; ray++) {
      const angle = (ray / 12) * Math.PI * 2;
      c.moveTo(
        p.x + Math.cos(angle) * 9 * unit,
        p.y + Math.sin(angle) * 9 * unit,
      );
      c.lineTo(
        p.x + Math.cos(angle) * 20 * unit,
        p.y + Math.sin(angle) * 20 * unit,
      );
    }
    c.stroke();
    c.beginPath();
    c.arc(p.x, p.y, 6 * unit, 0, Math.PI * 2);
    c.fillStyle = STONE;
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = unit * 1.2;
    c.stroke();
    c.beginPath();
    c.arc(p.x, p.y, 2.5 * unit, 0, Math.PI * 2);
    c.fillStyle = "#d89a3a";
    c.fill();
    c.stroke();
  }
  for (const ship of plan.ships) {
    const p = view.screen(ship);
    // Keep the compass rose and scale bar clear.
    if (
      p.x > view.width - 250 * unit &&
      (p.y > view.height - 90 * unit || p.y < 150 * unit)
    )
      continue;
    drawSmallShip(c, p.x, p.y, ship.size * unit * 0.62, ship);
  }
}

function drawDetails(c, plan, view) {
  const { unit } = view;
  const s = view.transform.scale;
  for (const plaza of plan.plazas) {
    const points = plaza.polygon.map(view.screen);
    const fill = {
      market: "rgba(240,226,190,.85)",
      churchyard: "rgba(176,180,130,.35)",
      bailey: "rgba(214,200,164,.7)",
      garden: "rgba(156,176,112,.38)",
    }[plaza.kind];
    shape(c, points, fill, INK_SOFT, unit * 0.7, unit * 0.4);
    if (plaza.kind === "market" || plaza.kind === "bailey") {
      c.save();
      c.beginPath();
      trace(c, points);
      c.clip();
      c.fillStyle = "rgba(70,50,30,.22)";
      const xs = points.map((p) => p.x);
      const ys = points.map((p) => p.y);
      for (let y = Math.min(...ys); y < Math.max(...ys); y += 3.2 * unit)
        for (let x = Math.min(...xs); x < Math.max(...xs); x += 3.2 * unit)
          if (noise(x, y) < 0.5)
            c.fillRect(x + noise(y, x) * 3 * unit, y, 0.8 * unit, 0.8 * unit);
      c.restore();
    }
  }
  for (const yard of plan.yards)
    shape(
      c,
      yard.map(view.screen),
      "rgba(170,140,100,.3)",
      INK_FAINT,
      unit * 0.6,
    );
  const awnings = ["#b4553f", "#d6b866", "#6d8c74", "#c8874f"];
  plan.stalls.forEach((stall, i) =>
    shape(c, stall.map(view.screen), awnings[i % 4], INK, unit * 0.6),
  );
  for (const well of plan.wells) {
    const p = view.screen(well);
    c.beginPath();
    c.arc(p.x, p.y, 3.2 * unit, 0, Math.PI * 2);
    c.fillStyle = "#86aaa2";
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = unit * 1.2;
    c.stroke();
  }
  c.strokeStyle = INK_SOFT;
  c.lineWidth = Math.max(0.5, unit * 0.6);
  c.beginPath();
  for (const grave of plan.graves) {
    const p = view.screen(grave);
    c.moveTo(p.x, p.y - 1.6 * unit);
    c.lineTo(p.x, p.y + 1.6 * unit);
    c.moveTo(p.x - unit, p.y - 0.6 * unit);
    c.lineTo(p.x + unit, p.y - 0.6 * unit);
  }
  c.stroke();
  for (const kiln of plan.kilns) {
    const p = view.screen(kiln);
    c.beginPath();
    c.arc(p.x, p.y, kiln.r * s, 0, Math.PI * 2);
    c.fillStyle = "#6b5646";
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = unit;
    c.stroke();
    c.beginPath();
    c.arc(p.x, p.y, kiln.r * s * 0.4, 0, Math.PI * 2);
    c.fillStyle = "#c46a3a";
    c.fill();
  }
}

function drawOrnaments(c, plan, view) {
  const { unit, width, height } = view;
  for (const mill of plan.windmills) {
    const p = view.screen(mill);
    c.beginPath();
    c.arc(p.x, p.y, 3.5 * unit, 0, Math.PI * 2);
    c.fillStyle = STONE;
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = unit;
    c.stroke();
    const spin = mill.phase * Math.PI;
    for (let arm = 0; arm < 4; arm++) {
      const angle = spin + (arm * Math.PI) / 2;
      const ex = p.x + Math.cos(angle) * 11 * unit;
      const ey = p.y + Math.sin(angle) * 11 * unit;
      c.beginPath();
      c.moveTo(p.x, p.y);
      c.lineTo(ex, ey);
      c.stroke();
      const nx = -Math.sin(angle) * 2.6 * unit;
      const ny = Math.cos(angle) * 2.6 * unit;
      shape(
        c,
        [
          {
            x: p.x + Math.cos(angle) * 4 * unit,
            y: p.y + Math.sin(angle) * 4 * unit,
          },
          { x: ex, y: ey },
          { x: ex + nx, y: ey + ny },
          {
            x: p.x + Math.cos(angle) * 4 * unit + nx,
            y: p.y + Math.sin(angle) * 4 * unit + ny,
          },
        ],
        "rgba(241,229,198,.9)",
        INK,
        unit * 0.7,
      );
    }
  }
  for (const flag of plan.flags) {
    const p = view.screen(flag);
    c.strokeStyle = INK;
    c.lineWidth = unit;
    c.beginPath();
    c.moveTo(p.x, p.y);
    c.lineTo(p.x, p.y - 12 * unit);
    c.stroke();
    c.beginPath();
    c.moveTo(p.x, p.y - 12 * unit);
    c.quadraticCurveTo(
      p.x + 5 * unit,
      p.y - 13 * unit,
      p.x + 10 * unit,
      p.y - 10 * unit,
    );
    c.lineTo(p.x, p.y - 7 * unit);
    c.fillStyle = "#a8433a";
    c.fill();
    c.stroke();
  }
  // Compass rose.
  const rose = view.rose;
  const r = 36 * unit;
  c.save();
  c.translate(rose.x, rose.y);
  c.strokeStyle = INK;
  c.lineWidth = unit;
  c.beginPath();
  c.arc(0, 0, r * 0.78, 0, Math.PI * 2);
  c.fillStyle = "rgba(240,226,190,.65)";
  c.fill();
  c.stroke();
  c.beginPath();
  c.arc(0, 0, r * 0.7, 0, Math.PI * 2);
  c.stroke();
  for (let ray = 0; ray < 16; ray++) {
    const angle = (ray * Math.PI) / 8 - Math.PI / 2;
    const length = r * (ray % 4 === 0 ? 1 : ray % 2 === 0 ? 0.72 : 0.5);
    const spread = ray % 4 === 0 ? 0.2 : 0.14;
    for (const [half, fill] of [
      [1, ray % 2 ? "#b8a37c" : "#3e2c1c"],
      [-1, "#f2e6c8"],
    ]) {
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(Math.cos(angle) * length, Math.sin(angle) * length);
      c.lineTo(
        Math.cos(angle + (half * Math.PI) / 2) * r * spread,
        Math.sin(angle + (half * Math.PI) / 2) * r * spread,
      );
      c.closePath();
      c.fillStyle = fill;
      c.fill();
      c.stroke();
    }
  }
  c.fillStyle = INK;
  c.font = `italic ${Math.round(13 * unit)}px Georgia`;
  c.textAlign = "center";
  c.textBaseline = "bottom";
  c.fillText("N", 0, -r * 1.02);
  c.restore();
  // Scale of paces.
  const bar = { x: width - 210 * unit, y: height - 34 * unit };
  const segment = 34 * unit;
  c.strokeStyle = INK;
  c.lineWidth = unit;
  for (let i = 0; i < 4; i++) {
    c.fillStyle = i % 2 ? "#f2e6c8" : "#3e2c1c";
    c.fillRect(bar.x + i * segment, bar.y, segment, 4 * unit);
    c.strokeRect(bar.x + i * segment, bar.y, segment, 4 * unit);
  }
  c.fillStyle = INK;
  c.font = `italic ${Math.round(10 * unit)}px Georgia`;
  c.textAlign = "center";
  c.textBaseline = "top";
  for (let i = 0; i <= 4; i++)
    c.fillText(String(i * 100), bar.x + i * segment, bar.y + 7 * unit);
  c.textBaseline = "bottom";
  c.fillText("A scale of paces", bar.x + segment * 2, bar.y - 3 * unit);
  // Lettering on the water, spaced as on the chart.
  const lettering = view.screen({
    x: plan.coast.bayX - 0.22,
    y: coastY(plan.coast, plan.coast.bayX) + 0.16,
  });
  if (lettering.y < height - 50 * unit) {
    c.save();
    c.fillStyle = "rgba(232,240,228,.75)";
    c.font = `italic ${Math.round(15 * unit)}px Georgia`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    if ("letterSpacing" in c) c.letterSpacing = `${Math.round(6 * unit)}px`;
    c.fillText("THE ROADS", lettering.x, lettering.y);
    c.restore();
  }
  // Neat lines.
  const inset = 9 * unit;
  c.strokeStyle = INK;
  c.lineWidth = 1.6 * unit;
  c.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
  c.lineWidth = 0.7 * unit;
  c.strokeRect(
    inset + 4 * unit,
    inset + 4 * unit,
    width - (inset + 4 * unit) * 2,
    height - (inset + 4 * unit) * 2,
  );
}

function renderPlate(surface, plan) {
  const { width, height } = surface;
  const layer = surface.ownerDocument.createElement("canvas");
  layer.width = width;
  layer.height = height;
  const c = layer.getContext("2d");
  const transform = cityPlateTransform(plan, width, height);
  const unit = height / 620;
  const view = {
    width,
    height,
    unit,
    transform,
    screen: (p) => cityToScreen(transform, p.x, p.y),
    rose: { x: width - 70 * unit, y: 74 * unit },
  };
  parchment(c, width, height, unit, plan.seed % 1000);
  c.fillStyle = "rgba(170,166,112,.14)";
  c.fillRect(0, 0, width, height);
  drawCountry(c, plan, view);
  c.beginPath();
  for (const cell of plan.cityCells) trace(c, cell.map(view.screen));
  c.fillStyle = "rgba(190,150,100,.16)";
  c.fill();
  const s = transform.scale;
  drawLines(c, plan.roads, view, 0.0116 * s + 1.4 * unit, {
    color: "#ecdcb4",
    width: Math.max(1, 0.0116 * s - 0.6 * unit),
  });
  drawLines(
    c,
    plan.streets,
    view,
    0.0136 * s,
    { color: "#efe1bd", width: 0.0136 * s - 0.4 * unit },
    "rgba(0,0,0,0)",
  );
  drawLines(
    c,
    plan.rivers,
    view,
    0.024 * s + 1.6 * unit,
    { color: "#7fada6", width: 0.024 * s - 0.4 * unit },
    INK,
  );
  drawSea(c, plan, view);
  for (const bridge of plan.bridges) {
    const p = view.screen(bridge);
    c.save();
    c.translate(p.x, p.y);
    c.rotate(bridge.angle + Math.PI / 2);
    shape(
      c,
      [
        { x: -0.017 * s, y: -0.0055 * s },
        { x: 0.017 * s, y: -0.0055 * s },
        { x: 0.017 * s, y: 0.0055 * s },
        { x: -0.017 * s, y: 0.0055 * s },
      ],
      STONE,
      INK,
      unit,
    );
    c.restore();
  }
  drawDetails(c, plan, view);
  drawHarborWorks(c, plan, view);
  drawBuildings(c, plan, view);
  drawWalls(c, plan, view);
  for (const tree of plan.trees) drawTree(c, tree, view);
  drawOrnaments(c, plan, view);
  // Age the sheet: darker, warmer edges over everything, ink included.
  const vignette = c.createRadialGradient(
    width / 2,
    height / 2,
    Math.min(width, height) * 0.35,
    width / 2,
    height / 2,
    Math.hypot(width, height) * 0.6,
  );
  vignette.addColorStop(0, "rgba(120,80,30,0)");
  vignette.addColorStop(1, "rgba(120,80,30,.32)");
  c.fillStyle = vignette;
  c.fillRect(0, 0, width, height);
  return layer;
}

export function cityAnchorPoints(plan, width, height) {
  const transform = cityPlateTransform(plan, width, height);
  return CITY_DESTINATIONS.map((id) => ({
    id,
    ...cityToScreen(transform, plan.anchors[id].x, plan.anchors[id].y),
  }));
}

// Screen bounds of the walled town, used to keep callouts in open ground.
export function cityScreenBounds(plan, width, height) {
  const transform = cityPlateTransform(plan, width, height);
  const points = plan.cityCells
    .flat()
    .map((p) => cityToScreen(transform, p.x, p.y));
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  };
}

export function drawCityPlate(
  surface,
  plan,
  { time = 0, reducedMotion = false, highlight = null, callouts = [] } = {},
) {
  const { width, height } = surface;
  if (!width || !height) return;
  const key = `${plan.name}|${plan.seed}|${plan.buildings.length}|${width}x${height}`;
  let plate = plates.get(surface);
  if (plate?.key !== key) {
    plate = { key, canvas: renderPlate(surface, plan) };
    plates.set(surface, plate);
  }
  const c = surface.getContext("2d");
  const unit = height / 620;
  c.clearRect(0, 0, width, height);
  c.drawImage(plate.canvas, 0, 0);
  for (const callout of callouts) {
    const length = Math.hypot(
      callout.end.x - callout.anchor.x,
      callout.end.y - callout.anchor.y,
    );
    if (length < 6 * unit) continue;
    const active = highlight === callout.id;
    c.strokeStyle = active ? "#a8433a" : "rgba(58,40,24,.75)";
    c.lineWidth = Math.max(0.8, unit * (active ? 1.5 : 0.9));
    c.setLineDash(active ? [] : [3 * unit, 2 * unit]);
    c.beginPath();
    c.moveTo(callout.anchor.x, callout.anchor.y);
    c.lineTo(callout.end.x, callout.end.y);
    c.stroke();
  }
  c.setLineDash([]);
  const pulse = reducedMotion ? 0.5 : (Math.sin(time / 260) + 1) / 2;
  cityAnchorPoints(plan, width, height).forEach((anchor, index) => {
    const active = highlight === anchor.id;
    if (active) {
      c.beginPath();
      c.arc(anchor.x, anchor.y, (13 + pulse * 6) * unit, 0, Math.PI * 2);
      c.strokeStyle = `rgba(168,67,58,${0.45 + pulse * 0.45})`;
      c.lineWidth = 2 * unit;
      c.stroke();
    }
    c.beginPath();
    c.arc(anchor.x, anchor.y, 8 * unit, 0, Math.PI * 2);
    c.fillStyle = active ? "#a8433a" : "#f3e6c6";
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = Math.max(0.8, unit * 1.1);
    c.stroke();
    c.fillStyle = active ? "#f6e9c9" : "#3e2c1c";
    c.font = `italic bold ${Math.round(10.5 * unit)}px Georgia`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(String(index + 1), anchor.x, anchor.y + 0.5 * unit);
  });
}
