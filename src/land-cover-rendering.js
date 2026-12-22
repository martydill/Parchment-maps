import { mixSeasonColor } from "./core/seasons.js";

// Pigments for each land-cover kind. `seasonal` washes follow the season's
// growth, drought and snow; mineral ground (snow, salt, lava, ash) does not.
const COVER_STYLES = {
  fields: { wash: "#c9bd7f", seasonal: true },
  paddies: { wash: "#a9c49a", seasonal: true },
  vineyard: { wash: "#c2b07a", seasonal: true },
  orchard: { wash: "#b4b67c", seasonal: true },
  terraces: { wash: "#b9bb82", seasonal: true },
  meadow: { wash: "#bccb8a", seasonal: true },
  heath: { wash: "#a8908a", seasonal: true },
  forest: { wash: "#7f9460", seasonal: true },
  jungle: { wash: "#6a8c56", seasonal: true },
  taiga: { wash: "#6f8270", seasonal: true },
  scrub: { wash: "#b5a872", seasonal: true },
  grassland: { wash: "#d4bd7a", seasonal: true },
  dunes: { wash: "#dfc58f", seasonal: false },
  saltpan: { wash: "#ebe5d0", seasonal: false },
  bog: { wash: "#93a594", seasonal: true },
  lava: { wash: "#5f4d43", seasonal: false },
  ash: { wash: "#9c968b", seasonal: false },
  snowfield: { wash: "#eef2ee", seasonal: false },
  lichen: { wash: "#b5b49b", seasonal: true },
};

const FIELD_TONES = ["#d7c983", "#b9b46f", "#c99f66", "#a8b26e"];
const PADDY_TONES = ["#a4c4a0", "#b8d2a8", "#8fb3a0"];

function tint(color, season) {
  if (!season) return color;
  return mixSeasonColor(
    mixSeasonColor(
      mixSeasonColor(color, "#b1c991", season.growth * 0.35),
      "#c4a16e",
      season.dryness * 0.45,
    ),
    "#e3eae3",
    season.snow * 0.85,
  );
}

function outlinePath(c, points, cx, cy, scale = 1) {
  const at = (point) => [
    cx + (point.x - cx) * scale,
    cy + (point.y - cy) * scale,
  ];
  const n = points.length;
  const [x0, y0] = at(points[n - 1]);
  const [x1, y1] = at(points[0]);
  c.moveTo((x0 + x1) / 2, (y0 + y1) / 2);
  for (let i = 0; i < n; i++) {
    const [ax, ay] = at(points[i]);
    const [bx, by] = at(points[(i + 1) % n]);
    c.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2);
  }
  c.closePath();
}

function parcelPath(c, { x, y, s, h, a }, shrink = 0.9) {
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const hw = (s * shrink) / 2;
  const hh = (h * shrink) / 2;
  c.moveTo(x - cos * hw + sin * hh, y - sin * hw - cos * hh);
  c.lineTo(x + cos * hw + sin * hh, y + sin * hw - cos * hh);
  c.lineTo(x + cos * hw - sin * hh, y + sin * hw + cos * hh);
  c.lineTo(x - cos * hw - sin * hh, y - sin * hw + cos * hh);
  c.closePath();
}

function strokeAll(c, marks, color, width, draw) {
  if (!marks.length) return;
  c.beginPath();
  for (const mark of marks) draw(mark);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

function fillAll(c, marks, color, draw) {
  if (!marks.length) return;
  c.beginPath();
  for (const mark of marks) draw(mark);
  c.fillStyle = color;
  c.fill();
}

function dot(c, x, y, r) {
  c.moveTo(x + r, y);
  c.arc(x, y, r, 0, Math.PI * 2);
}

function drawParcels(c, marks, tones, edge, season) {
  tones.forEach((tone, index) =>
    fillAll(
      c,
      marks.filter((mark) => Math.floor(mark.t * tones.length) === index),
      tint(tone, season),
      (mark) => parcelPath(c, mark),
    ),
  );
  strokeAll(c, marks, edge, 0.6, (mark) => parcelPath(c, mark));
  // Furrows run the long way of each parcel.
  strokeAll(c, marks, "rgba(84,70,40,.2)", 0.45, ({ x, y, s, h, a }) => {
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    for (const offset of [-0.22, 0, 0.22]) {
      const ox = -sin * h * offset;
      const oy = cos * h * offset;
      c.moveTo(x - cos * s * 0.38 + ox, y - sin * s * 0.38 + oy);
      c.lineTo(x + cos * s * 0.38 + ox, y + sin * s * 0.38 + oy);
    }
  });
}

function drawMarks(c, patch, season) {
  const { kind, marks } = patch;
  const autumn = season?.autumn ?? 0;
  const blossoms = season?.blossoms ?? 0;
  switch (kind) {
    case "fields":
      drawParcels(c, marks, FIELD_TONES, "rgba(78,74,38,.42)", season);
      break;
    case "paddies":
      drawParcels(c, marks, PADDY_TONES, "rgba(222,236,220,.55)", season);
      break;
    case "vineyard":
      strokeAll(c, marks, "rgba(82,72,40,.45)", 0.7, ({ x, y, h, a }) => {
        const dx = -Math.sin(a) * h * 0.32;
        const dy = Math.cos(a) * h * 0.32;
        c.moveTo(x - dx, y - dy);
        c.lineTo(x + dx, y + dy);
      });
      fillAll(
        c,
        marks,
        autumn > 0.3 ? "rgba(122,62,78,.6)" : "rgba(74,94,52,.6)",
        ({ x, y }) => dot(c, x, y, 1.15),
      );
      break;
    case "orchard":
      fillAll(c, marks, "rgba(40,48,28,.25)", ({ x, y, s }) =>
        dot(c, x + 1.2, y + 1, s * 0.27),
      );
      fillAll(
        c,
        marks,
        blossoms > 0.3 ? "#ecd0cc" : tint("#7d8f52", season),
        ({ x, y, s }) => dot(c, x, y, s * 0.27),
      );
      break;
    case "terraces":
      strokeAll(c, marks, "rgba(70,62,36,.4)", 0.75, ({ x, y, s, a }) => {
        const dx = (Math.cos(a) * s) / 2;
        const dy = (Math.sin(a) * s) / 2;
        c.moveTo(x - dx, y - dy);
        c.lineTo(x + dx, y + dy);
      });
      strokeAll(c, marks, "rgba(244,234,190,.45)", 0.6, ({ x, y, s, a }) => {
        const dx = (Math.cos(a) * s) / 2;
        const dy = (Math.sin(a) * s) / 2;
        c.moveTo(x - dx, y - dy + 1.3);
        c.lineTo(x + dx, y + dy + 1.3);
      });
      break;
    case "meadow":
      strokeAll(c, marks, "rgba(70,86,44,.5)", 0.6, ({ x, y, s }) => {
        const h = s * 0.28;
        c.moveTo(x - h * 0.6, y - h);
        c.lineTo(x, y);
        c.lineTo(x + h * 0.6, y - h);
        c.moveTo(x, y);
        c.lineTo(x, y - h * 1.1);
      });
      if (blossoms > 0)
        fillAll(
          c,
          marks.filter((mark) => mark.t > 0.6),
          "rgba(250,236,214,.85)",
          ({ x, y, s }) => dot(c, x + s * 0.3, y - s * 0.15, 0.9),
        );
      break;
    case "heath":
      fillAll(
        c,
        marks,
        mixSeasonColor("#6f4f62", "#9a5a88", autumn),
        ({ x, y, s }) => {
          dot(c, x, y, 0.9);
          dot(c, x + s * 0.3, y + s * 0.12, 0.7);
        },
      );
      strokeAll(c, marks, "rgba(88,70,54,.35)", 0.5, ({ x, y, s }) => {
        c.moveTo(x - s * 0.2, y + 1.6);
        c.lineTo(x + s * 0.15, y + 1.2);
      });
      break;
    case "forest":
    case "jungle": {
      const leaf =
        kind === "jungle"
          ? "#4f7343"
          : mixSeasonColor("#5d7344", "#b0703a", autumn * 0.6);
      const scale = kind === "jungle" ? 0.46 : 0.38;
      fillAll(c, marks, tint(leaf, season), ({ x, y, s }) =>
        dot(c, x, y, s * scale),
      );
      strokeAll(c, marks, "rgba(36,50,30,.4)", 0.55, ({ x, y, s }) => {
        const r = s * scale;
        c.moveTo(x - r, y);
        c.arc(x, y, r, Math.PI, Math.PI * 2);
      });
      break;
    }
    case "taiga":
      fillAll(c, marks, "rgba(42,62,50,.6)", ({ x, y, s }) => {
        const h = s * 0.55;
        c.moveTo(x, y - h);
        c.lineTo(x + h * 0.38, y + h * 0.25);
        c.lineTo(x - h * 0.38, y + h * 0.25);
        c.closePath();
      });
      break;
    case "scrub":
      fillAll(c, marks, "rgba(80,84,46,.6)", ({ x, y, s }) => {
        dot(c, x, y, 1.2);
        dot(c, x + s * 0.22, y + 0.6, 1);
        dot(c, x - s * 0.16, y + 1, 0.9);
      });
      break;
    case "grassland":
      strokeAll(c, marks, "rgba(122,96,46,.55)", 0.55, ({ x, y, s }) => {
        const h = s * 0.32;
        for (const lean of [-0.5, 0, 0.45]) {
          c.moveTo(x + lean * 1.4, y);
          c.lineTo(x + lean * h, y - h);
        }
      });
      break;
    case "dunes":
      strokeAll(c, marks, "rgba(148,104,54,.45)", 0.75, ({ x, y, s }) => {
        const r = s * 0.42;
        c.moveTo(
          x + Math.cos(Math.PI * 1.1) * r,
          y + Math.sin(Math.PI * 1.1) * r,
        );
        c.arc(x, y, r, Math.PI * 1.1, Math.PI * 1.9);
      });
      strokeAll(c, marks, "rgba(250,236,196,.5)", 0.6, ({ x, y, s }) => {
        const r = s * 0.42;
        c.moveTo(
          x + Math.cos(Math.PI * 1.15) * r,
          y + 1.4 + Math.sin(Math.PI * 1.15) * r,
        );
        c.arc(x, y + 1.4, r, Math.PI * 1.15, Math.PI * 1.75);
      });
      break;
    case "saltpan":
      strokeAll(c, marks, "rgba(150,138,110,.45)", 0.5, ({ x, y, s, t }) => {
        const angle = t * Math.PI * 2;
        for (let leg = 0; leg < 3; leg++) {
          const turn = angle + leg * 2.1;
          c.moveTo(x, y);
          c.lineTo(x + Math.cos(turn) * s * 0.45, y + Math.sin(turn) * s * 0.3);
        }
      });
      break;
    case "bog":
      fillAll(c, marks, "rgba(86,128,138,.42)", ({ x, y, s }) => {
        c.moveTo(x + s * 0.34, y);
        c.ellipse(x, y, s * 0.34, s * 0.15, 0, 0, Math.PI * 2);
      });
      strokeAll(c, marks, "rgba(64,82,50,.5)", 0.5, ({ x, y, s }) => {
        const base = x + s * 0.42;
        c.moveTo(base, y + 1);
        c.lineTo(base - 0.6, y - s * 0.3);
        c.moveTo(base + 1.6, y + 1);
        c.lineTo(base + 2.2, y - s * 0.24);
      });
      break;
    case "lava":
      strokeAll(c, marks, "rgba(38,26,22,.6)", 0.8, ({ x, y, s, t }) => {
        const angle = t * Math.PI;
        const dx = Math.cos(angle) * s * 0.5;
        const dy = Math.sin(angle) * s * 0.35;
        c.moveTo(x - dx, y - dy);
        c.lineTo(x - dx * 0.2 + dy * 0.3, y - dy * 0.2 - dx * 0.3);
        c.lineTo(x + dx * 0.3 - dy * 0.2, y + dy * 0.3 + dx * 0.2);
        c.lineTo(x + dx, y + dy);
      });
      strokeAll(c, marks, "rgba(196,112,62,.32)", 0.45, ({ x, y, s, t }) => {
        const angle = t * Math.PI;
        c.moveTo(x - Math.cos(angle) * s * 0.3, y - Math.sin(angle) * s * 0.2);
        c.lineTo(x + Math.cos(angle) * s * 0.3, y + Math.sin(angle) * s * 0.2);
      });
      break;
    case "ash":
      fillAll(c, marks, "rgba(70,66,62,.42)", ({ x, y, s }) => {
        dot(c, x, y, 0.8);
        dot(c, x + s * 0.35, y + s * 0.2, 0.6);
      });
      break;
    case "snowfield": {
      // Windblown drifts: a cool shadow under each bright, tapered brush mark.
      const drift =
        (reach, rise, sink) =>
        ({ x, y, s, a, t }) => {
          const r = s * reach * (0.25 + t * t * 1.15);
          const dx = Math.cos(a * 0.5) * r,
            dy = Math.sin(a * 0.5) * r;
          c.moveTo(x - dx, y - dy);
          c.quadraticCurveTo(x - dx * 0.2, y - r * rise, x + dx, y + dy);
          c.quadraticCurveTo(x + dx * 0.1, y + r * sink, x - dx, y - dy);
        };
      fillAll(c, marks, "rgba(120,150,172,.2)", drift(0.95, 0.12, 0.42));
      fillAll(c, marks, "rgba(252,253,248,.62)", drift(0.9, 0.34, 0.16));
      strokeAll(c, marks, "rgba(116,148,168,.45)", 0.6, ({ x, y, s, a }) => {
        const r = s * 0.4;
        c.moveTo(x + Math.cos(a + 0.4) * r, y + Math.sin(a + 0.4) * r * 0.5);
        c.quadraticCurveTo(
          x,
          y - r * 0.15,
          x - Math.cos(a - 0.4) * r,
          y - Math.sin(a - 0.4) * r * 0.5,
        );
      });
      break;
    }
    case "lichen":
      strokeAll(c, marks, "rgba(94,102,82,.45)", 0.5, ({ x, y, s }) => {
        const r = Math.max(0.9, s * 0.12);
        c.moveTo(x + r, y);
        c.arc(x, y, r, 0, Math.PI * 2);
      });
      fillAll(
        c,
        marks.filter((mark) => mark.t > 0.7),
        "rgba(176,116,64,.5)",
        ({ x, y, s }) => dot(c, x + s * 0.3, y + 0.8, 0.8),
      );
      break;
  }
}

// One wash that fades outward along the patch's own ragged outline.
function featheredWash(c, { outline, x, y, rx, ry, angle }, color) {
  const [r, g, b] = [1, 3, 5].map((at) =>
    parseInt(color.slice(at, at + 2), 16),
  );
  const pigment = c.createRadialGradient(0, 0, 0, 0, 0, 1.12);
  for (const [stop, alpha] of [
    [0, 0.94],
    [0.42, 0.86],
    [0.7, 0.44],
    [0.88, 0.13],
    [1, 0],
  ])
    pigment.addColorStop(stop, `rgba(${r},${g},${b},${alpha})`);
  c.save();
  c.beginPath();
  outlinePath(c, outline, x, y, 1);
  // The path keeps its place; the gradient takes the patch's lean and reach.
  c.translate(x, y);
  c.rotate(angle);
  c.scale(rx, ry);
  c.fillStyle = pigment;
  c.fill();
  c.restore();
}

// Paints planned land cover beneath relief, rivers and tree silhouettes. Each
// patch costs a feathered wash and a few batched paths for its marks.
export function drawLandCover(c, cover = [], season) {
  if (!cover.length) return;
  c.save();
  c.lineCap = "round";
  c.lineJoin = "round";
  const snow = season?.snow ?? 0;
  const baseAlpha = c.globalAlpha;
  for (const patch of cover) {
    const style = COVER_STYLES[patch.kind];
    if (!style) continue;
    const wash = style.seasonal ? tint(style.wash, season) : style.wash;
    c.globalAlpha = baseAlpha;
    c.fillStyle = wash;
    // A faint tide line where the wash dried, then pigment that pools at the
    // heart of the patch and thins to nothing before it reaches that line.
    c.globalAlpha = baseAlpha * 0.07;
    c.beginPath();
    outlinePath(c, patch.outline, patch.x, patch.y, 0.92);
    c.fill();
    c.globalAlpha = baseAlpha * 0.62;
    featheredWash(c, patch, wash);
    // Snow settles over vegetation marks; mineral ground keeps its texture.
    c.globalAlpha = baseAlpha * (style.seasonal ? 1 - snow * 0.55 : 1) * 0.95;
    drawMarks(c, patch, season);
  }
  c.restore();
}
