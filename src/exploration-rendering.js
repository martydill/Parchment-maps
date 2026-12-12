// Painted chart miniatures for survey and discovery sites. Each one sits on a
// small sculpted plinth of ground (or a patch of shallows) and is lit from the
// upper left like the rest of the chart: warm lit faces, cool shaded faces,
// a thin ink contour, and a soft cast shadow toward the lower right.

const INK = "#2f241b";
const INK_SOFT = "rgba(47, 36, 27, .55)";
const HIGHLIGHT = "rgba(255, 244, 214, .75)";
const FOAM = "rgba(246, 243, 228, .85)";

// Stone, from shaded to lit.
const STONE_DARK = [74, 76, 68];
const STONE_LIGHT = [232, 219, 182];
const WOOD_DARK = [66, 45, 31];
const WOOD_LIGHT = [184, 138, 88];

function mix(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(",")})`;
}

const stone = (t) => mix(STONE_DARK, STONE_LIGHT, t);
const wood = (t) => mix(WOOD_DARK, WOOD_LIGHT, t);

function trace(c, points) {
  c.beginPath();
  points.forEach(([x, y], index) => {
    if (index) c.lineTo(x, y);
    else c.moveTo(x, y);
  });
  c.closePath();
}

function stroke(c, color = INK, width = 1) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineJoin = "round";
  c.lineCap = "round";
  c.stroke();
}

function polyline(c, points, color = INK, width = 1) {
  c.beginPath();
  points.forEach(([x, y], index) => {
    if (index) c.lineTo(x, y);
    else c.moveTo(x, y);
  });
  stroke(c, color, width);
}

function linear(c, x0, y0, x1, y1, stops) {
  const gradient = c.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([offset, color]) => gradient.addColorStop(offset, color));
  return gradient;
}

function radial(c, x, y, r0, r1, stops, fx = x, fy = y) {
  const gradient = c.createRadialGradient(fx, fy, r0, x, y, r1);
  stops.forEach(([offset, color]) => gradient.addColorStop(offset, color));
  return gradient;
}

function bounds(points) {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, y] of points) {
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  return [minY, maxY];
}

// A flat-shaded plane of rock or timber that darkens slightly toward its foot.
function facet(c, points, tone, palette = stone) {
  const [top, bottom] = bounds(points);
  trace(c, points);
  c.fillStyle = linear(c, 0, top, 0, bottom, [
    [0, palette(tone + 0.08)],
    [1, palette(tone - 0.14)],
  ]);
  c.fill();
}

function contour(c, points, width = 0.9, color = INK) {
  trace(c, points);
  stroke(c, color, width);
}

// Shading across a vertical cylinder lit from the left.
function cylinderFill(c, left, right, light, dark) {
  return linear(c, left, 0, right, 0, [
    [0, dark],
    [0.18, light],
    [0.42, light],
    [0.78, dark],
    [1, dark],
  ]);
}

function ellipse(c, x, y, rx, ry, rotation = 0) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2);
}

// A soft shadow thrown toward the lower right by an upright object.
function castShadow(c, x, y, width, length, alpha = 0.32) {
  c.save();
  c.translate(x, y);
  c.rotate(0.38);
  c.scale(1, 0.42);
  c.fillStyle = radial(c, length * 0.5, 0, 0, length * 0.65, [
    [0, `rgba(28, 32, 26, ${alpha})`],
    [0.7, `rgba(28, 32, 26, ${alpha * 0.55})`],
    [1, "rgba(28, 32, 26, 0)"],
  ]);
  ellipse(c, length * 0.5, 0, length * 0.65, width);
  c.fill();
  c.restore();
}

function grassTuft(c, x, y, scale = 1, color = "rgba(78, 92, 54, .8)") {
  c.beginPath();
  c.moveTo(x - 1.4 * scale, y);
  c.quadraticCurveTo(
    x - 1.3 * scale,
    y - 1.8 * scale,
    x - 2.2 * scale,
    y - 3 * scale,
  );
  c.moveTo(x, y);
  c.quadraticCurveTo(
    x + 0.2 * scale,
    y - 2.4 * scale,
    x + 0.4 * scale,
    y - 3.6 * scale,
  );
  c.moveTo(x + 1.3 * scale, y);
  c.quadraticCurveTo(
    x + 1.6 * scale,
    y - 1.6 * scale,
    x + 2.6 * scale,
    y - 2.5 * scale,
  );
  stroke(c, color, 0.65);
}

function pebble(c, x, y, r) {
  ellipse(c, x + r * 0.35, y + r * 0.35, r * 1.1, r * 0.6);
  c.fillStyle = "rgba(30, 30, 24, .28)";
  c.fill();
  ellipse(c, x, y, r, r * 0.68);
  c.fillStyle = radial(
    c,
    x,
    y,
    0,
    r * 1.2,
    [
      [0, stone(0.92)],
      [1, stone(0.38)],
    ],
    x - r * 0.4,
    y - r * 0.35,
  );
  c.fill();
  stroke(c, INK_SOFT, 0.45);
}

function foamArc(c, x, y, width, alpha = 0.85) {
  c.beginPath();
  c.moveTo(x - width / 2, y);
  c.quadraticCurveTo(x - width / 4, y - 1.2, x, y - 0.2);
  c.quadraticCurveTo(x + width / 4, y + 0.9, x + width / 2, y - 0.4);
  stroke(c, `rgba(246, 243, 228, ${alpha})`, 0.9);
}

function pennantFlag(c, x, y, height, color) {
  // Staff with a small cloth swallowtail that catches the light.
  polyline(
    c,
    [
      [x + 0.5, y],
      [x + 0.5, y - height],
    ],
    "rgba(20, 16, 12, .35)",
    1.1,
  );
  polyline(
    c,
    [
      [x, y],
      [x, y - height],
    ],
    wood(0.3),
    0.95,
  );
  const top = y - height;
  trace(c, [
    [x, top],
    [x + 4, top + 0.4],
    [x + 8.2, top + 0.1],
    [x + 6.2, top + 2],
    [x + 8, top + 3.9],
    [x + 4, top + 3.7],
    [x, top + 4.1],
  ]);
  c.fillStyle = linear(c, x, top, x + 8, top + 4, [
    [0, color],
    [0.55, color],
    [1, "rgba(40, 30, 20, .55)"],
  ]);
  c.fill();
  c.save();
  c.clip();
  c.fillStyle = "rgba(255, 246, 220, .35)";
  c.fillRect(x, top, 8.2, 1.3);
  c.restore();
  trace(c, [
    [x, top],
    [x + 4, top + 0.4],
    [x + 8.2, top + 0.1],
    [x + 6.2, top + 2],
    [x + 8, top + 3.9],
    [x + 4, top + 3.7],
    [x, top + 4.1],
  ]);
  stroke(c, INK_SOFT, 0.55);
  ellipse(c, x, top - 0.4, 0.8, 0.8);
  c.fillStyle = "#d9b26a";
  c.fill();
}

// ---------------------------------------------------------------------------
// Plinths

const GROUND_TOP = [
  [-22, 3],
  [-19.5, -1.5],
  [-14, -5.5],
  [-6, -7.5],
  [2, -6.5],
  [9, -8],
  [16.5, -5.5],
  [21.5, -1.5],
  [23, 3.5],
  [19, 7.8],
  [11, 9.2],
  [3, 8.4],
  [-6, 9.8],
  [-14.5, 8.8],
  [-20, 6.6],
];

const GROUND_SIDE = [
  [-22, 3],
  [-20, 6.6],
  [-14.5, 8.8],
  [-6, 9.8],
  [3, 8.4],
  [11, 9.2],
  [19, 7.8],
  [23, 3.5],
  [22.4, 8.6],
  [18.6, 12.6],
  [11.2, 14],
  [3.4, 13.1],
  [-5.6, 14.8],
  [-14.6, 13.4],
  [-20.6, 9.8],
];

const GROUND_SILHOUETTE = [...GROUND_TOP.slice(0, 9), ...GROUND_SIDE.slice(8)];

function drawGroundShadow(c) {
  c.save();
  c.translate(3.5, 9.5);
  c.scale(1, 0.38);
  c.fillStyle = radial(c, 0, 0, 0, 29, [
    [0, "rgba(26, 30, 24, .42)"],
    [0.6, "rgba(26, 30, 24, .22)"],
    [1, "rgba(26, 30, 24, 0)"],
  ]);
  ellipse(c, 0, 0, 29, 29);
  c.fill();
  c.restore();
}

function drawGround(c, surveyed, glow) {
  drawGroundShadow(c);

  // A faint ring of shallows and surf around the foot of the plinth.
  c.save();
  c.translate(0, 12.5);
  c.scale(1, 0.32);
  c.fillStyle = radial(c, 0, 0, 14, 30, [
    [0, "rgba(128, 178, 168, .5)"],
    [1, "rgba(128, 178, 168, 0)"],
  ]);
  ellipse(c, 0, 0, 30, 30);
  c.fill();
  c.restore();

  c.save();
  if (glow) Object.assign(c, glow);
  trace(c, GROUND_SILHOUETTE);
  c.fillStyle = "#6b604a";
  c.fill();
  c.restore();

  // Earthen bank: banded strata that darken toward the waterline.
  trace(c, GROUND_SIDE);
  c.fillStyle = linear(c, 0, 3, 0, 15, [
    [0, "#a48f68"],
    [0.45, "#7b6d52"],
    [1, "#463f33"],
  ]);
  c.fill();
  c.save();
  trace(c, GROUND_SIDE);
  c.clip();
  c.fillStyle = linear(c, -22, 0, 23, 0, [
    [0, "rgba(255, 238, 196, .22)"],
    [0.45, "rgba(255, 238, 196, 0)"],
    [1, "rgba(24, 30, 32, .32)"],
  ]);
  c.fillRect(-23, 2, 47, 14);
  for (const [x, y, length] of [
    [-18, 9, 3.4],
    [-12, 11, 2.8],
    [-7, 12, 3.2],
    [-1, 11, 2.4],
    [5, 11, 3],
    [10, 12, 2.6],
    [15, 11, 3],
    [20, 8, 2.6],
  ]) {
    polyline(
      c,
      [
        [x, y - length / 2],
        [x + 0.6, y + length / 2],
      ],
      "rgba(40, 34, 26, .4)",
      0.6,
    );
  }
  polyline(
    c,
    [
      [-21, 7.5],
      [-14, 10.6],
      [-6, 11.8],
      [3, 10.6],
      [11, 11.4],
      [19, 10],
      [22.6, 6.4],
    ],
    "rgba(232, 214, 170, .3)",
    0.7,
  );
  c.restore();

  // Lit top surface.
  const lit = surveyed ? "#dfe5b6" : "#f1e1b0";
  const mid = surveyed ? "#b4bf8b" : "#cdbb8a";
  const far = surveyed ? "#8a9a6a" : "#a69467";
  trace(c, GROUND_TOP);
  c.fillStyle = radial(c, -8, -5, 2, 33, [
    [0, lit],
    [0.55, mid],
    [1, far],
  ]);
  c.fill();
  c.save();
  trace(c, GROUND_TOP);
  c.clip();
  // Washes of turf and bare earth.
  for (const [x, y, rx, ry, color] of [
    [-12, 1, 7, 3.2, "rgba(118, 138, 84, .3)"],
    [12, 3, 8, 3.4, "rgba(96, 116, 74, .32)"],
    [2, -4, 6, 2.2, "rgba(130, 146, 92, .22)"],
    [-3, 6, 5, 2, "rgba(150, 120, 80, .18)"],
  ]) {
    ellipse(c, x, y, rx, ry);
    c.fillStyle = color;
    c.fill();
  }
  // Rim light on the upper-left lip.
  polyline(c, GROUND_TOP.slice(0, 5), HIGHLIGHT, 1.4);
  c.restore();

  for (const [x, y, scale] of [
    [-17, 4.5, 0.9],
    [-9, 7.5, 0.75],
    [14, 6.5, 0.85],
    [19, 3, 0.7],
    [7, -5, 0.65],
  ])
    grassTuft(c, x, y, scale);
  pebble(c, -13, 6.6, 1.1);
  pebble(c, 16.5, 5.2, 0.9);
  pebble(c, 9, 7.4, 0.7);

  contour(c, GROUND_SILHOUETTE, 0.95, "rgba(47, 36, 27, .85)");
  polyline(c, GROUND_SIDE.slice(0, 8), "rgba(47, 36, 27, .4)", 0.6);

  for (const [x, y, width, alpha] of [
    [-15, 15, 8, 0.75],
    [-3, 16.2, 9, 0.85],
    [10, 15.6, 8, 0.75],
    [20, 13.4, 5, 0.6],
  ])
    foamArc(c, x, y, width, alpha);
}

// Open-water sites float on a patch of painted shallows instead of land.
function drawShallows(c, glow) {
  c.save();
  if (glow) Object.assign(c, glow);
  c.translate(0, 4);
  c.scale(1, 0.42);
  c.fillStyle = radial(c, -6, -8, 2, 27, [
    [0, "rgba(200, 228, 214, .95)"],
    [0.5, "rgba(132, 182, 172, .85)"],
    [0.85, "rgba(86, 138, 134, .55)"],
    [1, "rgba(86, 138, 134, 0)"],
  ]);
  ellipse(c, 0, 0, 27, 27);
  c.fill();
  c.restore();
  c.save();
  c.translate(0, 4);
  c.scale(1, 0.42);
  ellipse(c, 0, 0, 22, 22);
  c.setLineDash([2.5, 2.5]);
  stroke(c, "rgba(47, 70, 66, .45)", 0.8);
  c.setLineDash([]);
  c.restore();
  for (const [x, y, width] of [
    [-13, 9, 7],
    [9, 10, 8],
    [-2, 11.5, 6],
    [16, 6, 5],
    [-17, 2, 5],
  ])
    foamArc(c, x, y, width, 0.7);
}

function waterlineRipples(c, x, y, width) {
  c.save();
  c.translate(x, y);
  c.scale(1, 0.32);
  ellipse(c, 0, 0, width, width);
  stroke(c, FOAM, 1.6);
  ellipse(c, 0, 0, width + 3.5, width + 3.5);
  stroke(c, "rgba(246, 243, 228, .45)", 0.9);
  c.restore();
}

// ---------------------------------------------------------------------------
// Survey miniatures

function siteKind(site) {
  const name = site.name.toLowerCase();
  if (/observatory/.test(name)) return "observatory";
  if (/cliffs|headland|overlook/.test(name)) return "cliffs";
  if (/cairn/.test(name)) return "cairn";
  if (/watch|lookout/.test(name)) return "lookout";
  if (/landing/.test(name)) return "landing";
  if (/sounding/.test(name)) return "sounding";
  return "survey";
}

function drawHeadland(c) {
  castShadow(c, 5, 4, 10, 24, 0.34);
  // A two-peaked crag: sunlit western faces, a sheer shaded seaward cliff.
  const silhouette = [
    [-16, 4],
    [-14, -5],
    [-9, -13],
    [-5, -9],
    [-1, -15],
    [3, -21],
    [9, -17],
    [16, -5],
    [13, -1],
    [16, 4],
    [7, 6.4],
    [-3, 6],
  ];
  const facets = [
    [
      [
        [-16, 4],
        [-14, -5],
        [-9, -13],
        [-7, -6],
        [-9, 4.6],
      ],
      0.95,
    ],
    [
      [
        [-9, -13],
        [-5, -9],
        [-4, -2],
        [-7, -6],
      ],
      0.42,
    ],
    [
      [
        [-5, -9],
        [-1, -15],
        [3, -21],
        [1, -8],
        [-4, -2],
      ],
      1,
    ],
    [
      [
        [-9, 4.6],
        [-7, -6],
        [-4, -2],
        [1, -8],
        [2, 5.6],
        [-3, 6],
      ],
      0.72,
    ],
    [
      [
        [3, -21],
        [9, -17],
        [16, -5],
        [13, -1],
        [16, 4],
        [7, 6.4],
        [2, 5.6],
        [1, -8],
      ],
      0.16,
    ],
    [
      [
        [9, -17],
        [11.4, -10],
        [7, -5.6],
        [5.4, -12],
      ],
      0.36,
    ],
    [
      [
        [1, -8],
        [5, -4],
        [6, 6.2],
        [2, 5.6],
      ],
      0.3,
    ],
  ];
  for (const [points, tone] of facets) facet(c, points, tone);
  // Hatching and fissures on the shaded cliff.
  c.save();
  trace(c, facets[4][0]);
  c.clip();
  for (let i = 0; i < 12; i++)
    polyline(
      c,
      [
        [2 + i * 1.3, -21 + i * 1.2],
        [0.6 + i * 1.4, 7],
      ],
      "rgba(24, 28, 28, .26)",
      0.5,
    );
  c.restore();
  for (const points of [
    [
      [-14, -1],
      [-10, 0],
      [-6, -1.4],
    ],
    [
      [-12, 2.4],
      [-6, 3.4],
      [0, 2.6],
    ],
    [
      [-3, -6],
      [0, -5.4],
      [2, -7],
    ],
    [
      [-1.6, -11],
      [1.6, -12],
    ],
    [
      [6, -13],
      [8, -11.4],
      [11, -10.6],
    ],
    [
      [8, -4],
      [12, -2.4],
    ],
  ])
    polyline(c, points, "rgba(46, 38, 30, .5)", 0.55);
  // Turf on the sunlit shoulders and a fringe of scrub.
  trace(c, [
    [-14, -5],
    [-9, -13],
    [-7, -10.6],
    [-9.6, -8],
    [-12.8, -3],
  ]);
  c.fillStyle = linear(c, -12, -13, -10, -3, [
    [0, "#a9b878"],
    [1, "#647a4a"],
  ]);
  c.fill();
  trace(c, [
    [-5, -9],
    [-1, -15],
    [0.6, -13.2],
    [-2.6, -9.6],
    [-4.6, -7.4],
  ]);
  c.fill();
  for (const [x, y, r] of [
    [-14.4, 2.4, 1.6],
    [-11.6, 4, 1.3],
    [-5, 5, 1.2],
  ]) {
    ellipse(c, x, y, r, r * 0.8);
    c.fillStyle = radial(
      c,
      x,
      y,
      0,
      r * 1.2,
      [
        [0, "#a3b373"],
        [1, "#46603a"],
      ],
      x - r * 0.4,
      y - r * 0.4,
    );
    c.fill();
    stroke(c, INK_SOFT, 0.45);
  }
  polyline(c, silhouette.slice(0, 6), HIGHLIGHT, 1);
  contour(c, silhouette, 1);
  polyline(
    c,
    [
      [3, -21],
      [1, -8],
      [2, 5.6],
    ],
    INK_SOFT,
    0.6,
  );
  polyline(
    c,
    [
      [-9, -13],
      [-7, -6],
      [-9, 4.6],
    ],
    "rgba(47, 36, 27, .35)",
    0.5,
  );
  // Scree at the foot.
  pebble(c, 14, 5.6, 1.3);
  pebble(c, 10.6, 7.2, 0.9);
  pebble(c, 17.4, 4, 0.7);
}

function drawCairn(c, flag) {
  castShadow(c, 2, 5, 6, 16, 0.3);
  const stones = [
    [-0.5, 3, 9, 4.2, 0],
    [0.8, -3.5, 7.4, 3.6, -0.08],
    [-0.4, -9.4, 5.8, 3, 0.1],
    [0.6, -14.2, 4.2, 2.4, -0.12],
    [0.2, -18.2, 2.8, 1.8, 0.06],
  ];
  for (const [x, y, rx, ry, rotation] of stones) {
    // Contact shadow under each stone.
    ellipse(c, x + 1, y + ry * 0.75, rx * 0.95, ry * 0.45, rotation);
    c.fillStyle = "rgba(24, 26, 22, .32)";
    c.fill();
    ellipse(c, x, y, rx, ry, rotation);
    c.fillStyle = radial(
      c,
      x,
      y,
      0,
      rx * 1.15,
      [
        [0, stone(0.98)],
        [0.55, stone(0.66)],
        [1, stone(0.22)],
      ],
      x - rx * 0.45,
      y - ry * 0.5,
    );
    c.fill();
    stroke(c, "rgba(47, 36, 27, .8)", 0.8);
    c.beginPath();
    c.ellipse(
      x,
      y,
      rx * 0.78,
      ry * 0.62,
      rotation,
      Math.PI * 1.08,
      Math.PI * 1.6,
    );
    stroke(c, "rgba(255, 246, 218, .6)", 0.7);
  }
  // Lichen flecks.
  for (const [x, y] of [
    [-4, 2],
    [3, -4],
    [-2, -9],
    [4, 3.5],
  ]) {
    ellipse(c, x, y, 0.9, 0.55);
    c.fillStyle = "rgba(152, 160, 96, .7)";
    c.fill();
  }
  pebble(c, -10, 6.5, 1.2);
  pebble(c, 9.5, 6, 1);
  pennantFlag(c, 1, -19.5, 7, flag);
}

function drawLookout(c, flag) {
  castShadow(c, 3, 4, 7, 22, 0.34);
  const base = 4;
  const top = -12;
  // Battered round tower of dressed stone.
  const body = [
    [-7.5, base],
    [-6.2, top],
    [6.2, top],
    [7.5, base],
  ];
  trace(c, body);
  c.fillStyle = cylinderFill(c, -7.5, 7.5, stone(0.95), stone(0.28));
  c.fill();
  c.save();
  trace(c, body);
  c.clip();
  for (let row = 0; row < 6; row++) {
    const y = base - 2.6 - row * 2.7;
    c.beginPath();
    c.ellipse(0, y, 7.2, 1.3, 0, 0, Math.PI);
    stroke(c, "rgba(48, 42, 34, .38)", 0.5);
    for (let k = 0; k < 4; k++) {
      const x = -5.4 + k * 3.6 + (row % 2) * 1.8;
      polyline(
        c,
        [
          [x, y + 1.25],
          [x, y + 3.9],
        ],
        "rgba(48, 42, 34, .28)",
        0.45,
      );
    }
  }
  c.restore();
  // Base course where the tower meets the turf.
  c.beginPath();
  c.ellipse(0, base, 7.6, 1.9, 0, 0, Math.PI);
  c.lineTo(-7.6, base);
  c.fillStyle = "rgba(38, 34, 28, .3)";
  c.fill();
  // Arched door with warm lamplight and an arrow slit above.
  trace(c, [
    [-1.7, base + 0.6],
    [-1.7, -0.6],
    [0, -2.4],
    [1.7, -0.6],
    [1.7, base + 0.6],
  ]);
  c.fillStyle = "#33281f";
  c.fill();
  trace(c, [
    [-0.5, -6.2],
    [0.5, -6.2],
    [0.5, -3.8],
    [-0.5, -3.8],
  ]);
  c.fillStyle = "#f2c66b";
  c.fill();
  // Corbelled parapet with merlons.
  trace(c, [
    [-6.2, top],
    [-7.4, top - 1.6],
    [7.4, top - 1.6],
    [6.2, top],
  ]);
  c.fillStyle = cylinderFill(c, -7.4, 7.4, stone(0.85), stone(0.22));
  c.fill();
  stroke(c, INK_SOFT, 0.5);
  c.beginPath();
  c.ellipse(0, top - 1.6, 7.4, 1.8, 0, 0, Math.PI * 2);
  c.fillStyle = "#4a4136";
  c.fill();
  for (const [x, w] of [
    [-7.4, 2.6],
    [-3.6, 2.4],
    [0.4, 2.4],
    [4.6, 2.8],
  ]) {
    const y0 = top - 1.6 + Math.abs(x + w / 2) * 0.05 + 0.4;
    trace(c, [
      [x, y0],
      [x, y0 - 3],
      [x + w, y0 - 3],
      [x + w, y0],
    ]);
    const t = 1 - (x + 7.4) / 14.8;
    c.fillStyle = linear(c, x, 0, x + w, 0, [
      [0, stone(0.35 + t * 0.6)],
      [1, stone(0.22 + t * 0.55)],
    ]);
    c.fill();
    stroke(c, "rgba(47, 36, 27, .7)", 0.55);
  }
  polyline(
    c,
    [
      [-7.5, base],
      [-6.2, top],
    ],
    HIGHLIGHT,
    0.8,
  );
  contour(c, body, 0.9);
  pennantFlag(c, 1.2, top - 4.4, 8.5, flag);
}

function drawLandingStage(c, flag, sail = "#e9dcbc") {
  castShadow(c, 0, 9, 8, 22, 0.28);
  // Timber jetty running out over the surf, planks lit from the left.
  const deck = [
    [-15, 3.5],
    [-11, -1],
    [17, 2.5],
    [14, 7.4],
  ];
  for (const [x, y] of [
    [-12, 6],
    [-4, 7],
    [4, 7.6],
    [12, 8.4],
    [-8, 1],
    [1, 2],
    [10, 3.4],
  ]) {
    trace(c, [
      [x - 0.8, y],
      [x + 0.8, y],
      [x + 0.8, y + 7],
      [x - 0.8, y + 7],
    ]);
    c.fillStyle = linear(c, x - 0.8, 0, x + 0.8, 0, [
      [0, wood(0.6)],
      [1, wood(0.1)],
    ]);
    c.fill();
    stroke(c, INK_SOFT, 0.45);
  }
  trace(c, deck);
  c.fillStyle = linear(c, -15, -1, 17, 7, [
    [0, wood(0.95)],
    [1, wood(0.42)],
  ]);
  c.fill();
  c.save();
  trace(c, deck);
  c.clip();
  for (let i = 1; i < 11; i++) {
    const t = i / 11;
    polyline(
      c,
      [
        [-15 + 29 * t, 3.5 + 3.9 * t],
        [-11 + 28 * t, -1 + 3.5 * t],
      ],
      "rgba(52, 34, 22, .45)",
      0.45,
    );
  }
  c.restore();
  trace(c, [
    [-15, 3.5],
    [14, 7.4],
    [14, 8.8],
    [-15, 4.9],
  ]);
  c.fillStyle = wood(0.18);
  c.fill();
  contour(
    c,
    [
      [-15, 3.5],
      [-11, -1],
      [17, 2.5],
      [14, 7.4],
      [14, 8.8],
      [-15, 4.9],
    ],
    0.85,
  );
  // Barrels and a crate on the stage.
  for (const [x, y] of [
    [-6, 0.6],
    [-3.4, 1.4],
  ]) {
    trace(c, [
      [x - 1.6, y],
      [x - 1.4, y - 3.6],
      [x + 1.4, y - 3.6],
      [x + 1.6, y],
    ]);
    c.fillStyle = cylinderFill(c, x - 1.6, x + 1.6, wood(0.9), wood(0.25));
    c.fill();
    stroke(c, INK_SOFT, 0.5);
    ellipse(c, x, y - 3.6, 1.4, 0.55);
    c.fillStyle = wood(0.7);
    c.fill();
    polyline(
      c,
      [
        [x - 1.5, y - 1.2],
        [x + 1.5, y - 1.2],
      ],
      "rgba(40, 30, 22, .7)",
      0.45,
    );
  }
  facet(
    c,
    [
      [1, 2.4],
      [1, -1.2],
      [4.4, -0.8],
      [4.4, 2.8],
    ],
    0.78,
    wood,
  );
  facet(
    c,
    [
      [4.4, 2.8],
      [4.4, -0.8],
      [6, -1.6],
      [6, 2],
    ],
    0.3,
    wood,
  );
  facet(
    c,
    [
      [1, -1.2],
      [2.6, -2],
      [6, -1.6],
      [4.4, -0.8],
    ],
    0.95,
    wood,
  );
  contour(
    c,
    [
      [1, 2.4],
      [1, -1.2],
      [2.6, -2],
      [6, -1.6],
      [6, 2],
      [4.4, 2.8],
    ],
    0.55,
    INK_SOFT,
  );
  // Skiff moored alongside with a furled sail.
  c.save();
  c.translate(9, 10.6);
  c.rotate(0.12);
  waterlineRipples(c, 0, 1.2, 6);
  trace(c, [
    [-7, -1.4],
    [7.4, -1.6],
    [5.4, 1.4],
    [-5, 1.6],
  ]);
  c.fillStyle = linear(c, 0, -1.6, 0, 1.6, [
    [0, wood(0.75)],
    [1, wood(0.15)],
  ]);
  c.fill();
  stroke(c, INK, 0.7);
  polyline(
    c,
    [
      [-5.4, -0.2],
      [6, -0.3],
    ],
    "rgba(240, 214, 160, .5)",
    0.45,
  );
  polyline(
    c,
    [
      [0, -1.4],
      [0, -9],
    ],
    wood(0.25),
    0.8,
  );
  trace(c, [
    [0.3, -8.6],
    [4.8, -2.2],
    [0.3, -2.2],
  ]);
  c.fillStyle = linear(c, 0, -8, 4, -2, [
    [0, sail],
    [1, "rgba(150, 132, 104, .9)"],
  ]);
  c.fill();
  stroke(c, INK_SOFT, 0.5);
  c.restore();
  pennantFlag(c, 15.6, 2.4, 10, flag);
}

function drawRowboatSounding(c) {
  // A ship's boat at anchor, its leadsman paying out a marked line.
  c.save();
  c.translate(-2, 1.5);
  waterlineRipples(c, 0, 2.2, 11);
  trace(c, [
    [-12, -2.8],
    [-6, -4.4],
    [7, -4.4],
    [13, -2.4],
    [9, 2.6],
    [-8, 2.8],
  ]);
  c.fillStyle = linear(c, 0, -4.4, 0, 3, [
    [0, wood(0.85)],
    [0.5, wood(0.45)],
    [1, wood(0.08)],
  ]);
  c.fill();
  // Inside of the hull and thwarts.
  trace(c, [
    [-10, -3.1],
    [-5.6, -4.1],
    [6.6, -4.1],
    [11, -2.6],
    [6, -1.5],
    [-6, -1.6],
  ]);
  c.fillStyle = linear(c, -10, -4, 10, -1.5, [
    [0, wood(0.35)],
    [1, wood(0.6)],
  ]);
  c.fill();
  for (const x of [-4, 2, 7])
    polyline(
      c,
      [
        [x, -4],
        [x - 0.6, -1.6],
      ],
      wood(0.9),
      1,
    );
  for (const y of [-0.4, 1.2])
    polyline(
      c,
      [
        [-9.4, y],
        [10.4, y - 0.2],
      ],
      "rgba(44, 28, 18, .45)",
      0.45,
    );
  polyline(
    c,
    [
      [-11.6, -2.9],
      [-6, -4.4],
      [7, -4.4],
      [12.6, -2.5],
    ],
    HIGHLIGHT,
    0.6,
  );
  contour(
    c,
    [
      [-12, -2.8],
      [-6, -4.4],
      [7, -4.4],
      [13, -2.4],
      [9, 2.6],
      [-8, 2.8],
    ],
    0.85,
  );
  // Leadsman.
  ellipse(c, -3, -9.6, 1.5, 1.5);
  c.fillStyle = "#c79a76";
  c.fill();
  stroke(c, INK_SOFT, 0.45);
  trace(c, [
    [-4.8, -3.4],
    [-4.4, -7.8],
    [-1.6, -7.8],
    [-1, -3.4],
  ]);
  c.fillStyle = linear(c, -4.8, 0, -1, 0, [
    [0, "#5f7d86"],
    [1, "#2f434b"],
  ]);
  c.fill();
  stroke(c, INK_SOFT, 0.45);
  polyline(
    c,
    [
      [-1.8, -6.6],
      [4, -9],
      [9.6, -7.4],
    ],
    "#3a3027",
    0.8,
  );
  c.restore();
  // The sounding line with its rag markers and lead weight.
  polyline(
    c,
    [
      [7.6, -5.9],
      [12.4, -1],
      [13.6, 8],
    ],
    "rgba(58, 46, 34, .9)",
    0.6,
  );
  for (const y of [1.6, 4.8]) {
    trace(c, [
      [13.2, y],
      [15, y + 0.6],
      [13.3, y + 1.2],
    ]);
    c.fillStyle = y < 3 ? "#b4523d" : "#ece2c8";
    c.fill();
  }
  trace(c, [
    [12.6, 8],
    [14.6, 8],
    [14.1, 11.6],
    [13.1, 11.6],
  ]);
  c.fillStyle = linear(c, 12.6, 0, 14.6, 0, [
    [0, "#9aa1a0"],
    [1, "#3c4446"],
  ]);
  c.fill();
  stroke(c, INK_SOFT, 0.45);
  waterlineRipples(c, 13.6, 7.6, 2);
  // Marker buoy.
  ellipse(c, -15, 6, 2.2, 1.8);
  c.fillStyle = radial(
    c,
    -15,
    6,
    0,
    2.6,
    [
      [0, "#f3d087"],
      [1, "#a2602f"],
    ],
    -15.8,
    5.2,
  );
  c.fill();
  stroke(c, INK, 0.6);
  waterlineRipples(c, -15, 7.4, 2.6);
}

function drawObservatory(c) {
  castShadow(c, 3, 4, 9, 22, 0.32);
  // Stone drum.
  const drum = [
    [-9, 4],
    [-9, -5],
    [9, -5],
    [9, 4],
  ];
  trace(c, drum);
  c.fillStyle = cylinderFill(c, -9, 9, stone(0.95), stone(0.3));
  c.fill();
  c.save();
  trace(c, drum);
  c.clip();
  for (const y of [-2, 1]) {
    c.beginPath();
    c.ellipse(0, y, 9, 1.6, 0, 0, Math.PI);
    stroke(c, "rgba(48, 42, 34, .35)", 0.5);
  }
  c.restore();
  c.beginPath();
  c.ellipse(0, 4, 9, 2.2, 0, 0, Math.PI);
  c.closePath();
  c.fillStyle = "rgba(30, 28, 24, .25)";
  c.fill();
  // Pilasters and a lit doorway.
  for (const x of [-6, 6])
    polyline(
      c,
      [
        [x, -5],
        [x, 4.8],
      ],
      "rgba(255, 244, 214, .45)",
      0.8,
    );
  trace(c, [
    [-1.6, 5],
    [-1.6, 0],
    [0, -1.6],
    [1.6, 0],
    [1.6, 5],
  ]);
  c.fillStyle = "#2f261e";
  c.fill();
  ellipse(c, 0, 2.6, 1, 1.6);
  c.fillStyle = "rgba(242, 196, 104, .7)";
  c.fill();
  // Cornice.
  c.beginPath();
  c.ellipse(0, -5, 10, 2.4, 0, 0, Math.PI * 2);
  c.fillStyle = linear(c, -10, 0, 10, 0, [
    [0, stone(0.98)],
    [1, stone(0.35)],
  ]);
  c.fill();
  stroke(c, INK, 0.75);
  // Verdigris copper dome with its observing slit.
  c.beginPath();
  c.moveTo(-8.6, -5.4);
  c.bezierCurveTo(-8.6, -17.5, 8.6, -17.5, 8.6, -5.4);
  c.ellipse(0, -5.4, 8.6, 2, 0, 0, Math.PI, false);
  c.closePath();
  c.fillStyle = radial(
    c,
    -1,
    -9,
    0,
    12,
    [
      [0, "#bfe0d0"],
      [0.45, "#7aa898"],
      [1, "#355850"],
    ],
    -4,
    -13,
  );
  c.fill();
  stroke(c, INK, 0.85);
  c.save();
  c.clip();
  for (const x of [-5.5, -2, 2, 5.5]) {
    c.beginPath();
    c.moveTo(x, -5);
    c.quadraticCurveTo(x * 0.55, -14, 0, -14.4);
    stroke(c, "rgba(28, 54, 48, .35)", 0.5);
  }
  c.restore();
  trace(c, [
    [0.6, -14.4],
    [2.6, -14],
    [3.6, -5.8],
    [1.2, -5.8],
  ]);
  c.fillStyle = "#1f2a28";
  c.fill();
  // Brass telescope.
  trace(c, [
    [1.4, -10],
    [11.6, -16.6],
    [12.6, -15],
    [2.4, -8.6],
  ]);
  c.fillStyle = linear(c, 6, -15, 7.6, -11.6, [
    [0, "#f6dc98"],
    [0.5, "#c08f45"],
    [1, "#6a4a22"],
  ]);
  c.fill();
  stroke(c, INK, 0.6);
  ellipse(c, 12.1, -15.8, 0.9, 1.1, -0.6);
  c.fillStyle = "#e8f2ee";
  c.fill();
  polyline(
    c,
    [
      [-8.4, -6.5],
      [-6.4, -12.6],
      [-1, -16],
    ],
    HIGHLIGHT,
    0.9,
  );
  ellipse(c, 0, -15.2, 0.9, 0.9);
  c.fillStyle = "#d4b26c";
  c.fill();
  stroke(c, INK_SOFT, 0.45);
}

function drawSurveyStation(c, flag) {
  castShadow(c, 1, 8, 6, 16, 0.28);
  // Ash tripod: each leg shows a lit and a shaded edge.
  for (const [x0, y0, x1, y1] of [
    [-0.6, -10, -9.4, 8.4],
    [0.6, -10, 9.6, 8],
    [0, -10, 0.6, 10],
  ]) {
    polyline(
      c,
      [
        [x0, y0],
        [x1, y1],
      ],
      INK,
      2.2,
    );
    polyline(
      c,
      [
        [x0, y0],
        [x1, y1],
      ],
      wood(0.55),
      1.4,
    );
    polyline(
      c,
      [
        [x0 - 0.35, y0],
        [x1 - 0.35, y1],
      ],
      wood(0.95),
      0.45,
    );
  }
  for (const [x, y] of [
    [-9.4, 8.4],
    [9.6, 8],
    [0.6, 10],
  ]) {
    ellipse(c, x, y + 0.3, 1.3, 0.5);
    c.fillStyle = "rgba(30, 28, 22, .4)";
    c.fill();
  }
  // Leveling head.
  trace(c, [
    [-3, -9.2],
    [3, -9.2],
    [2.2, -11.2],
    [-2.2, -11.2],
  ]);
  c.fillStyle = linear(c, -3, 0, 3, 0, [
    [0, "#e8c47e"],
    [1, "#6e4b22"],
  ]);
  c.fill();
  stroke(c, INK, 0.6);
  // Brass theodolite telescope.
  c.save();
  c.translate(0, -13.6);
  c.rotate(-0.14);
  trace(c, [
    [-8, -1.4],
    [7, -1.8],
    [7, 1.8],
    [-8, 1.4],
  ]);
  c.fillStyle = linear(c, 0, -1.8, 0, 1.8, [
    [0, "#fbe6a8"],
    [0.4, "#d6a457"],
    [1, "#6a4520"],
  ]);
  c.fill();
  stroke(c, INK, 0.7);
  for (const x of [-4, 2])
    polyline(
      c,
      [
        [x, -1.6],
        [x, 1.6],
      ],
      "rgba(70, 44, 18, .7)",
      0.6,
    );
  ellipse(c, 7, 0, 0.8, 1.8);
  c.fillStyle = radial(c, 7, 0, 0, 1.8, [
    [0, "#ffffff"],
    [1, "#7db0b6"],
  ]);
  c.fill();
  stroke(c, INK, 0.5);
  trace(c, [
    [-1.6, 1.4],
    [1.6, 1.4],
    [1, 3.2],
    [-1, 3.2],
  ]);
  c.fillStyle = "#8a6430";
  c.fill();
  c.restore();
  // Plumb bob.
  polyline(
    c,
    [
      [0, -9.2],
      [0, -2.4],
    ],
    "rgba(40, 34, 28, .75)",
    0.4,
  );
  trace(c, [
    [-0.9, -2.6],
    [0.9, -2.6],
    [0, -0.2],
  ]);
  c.fillStyle = "#c9a35d";
  c.fill();
  // Ranging pole beside the station.
  for (let i = 0; i < 5; i++) {
    trace(c, [
      [12.2, 6 - i * 3],
      [13.4, 6 - i * 3],
      [13.4, 3 - i * 3],
      [12.2, 3 - i * 3],
    ]);
    c.fillStyle = i % 2 ? "#ece0c4" : "#b4523d";
    c.fill();
  }
  polyline(
    c,
    [
      [12.2, 6],
      [12.2, -9],
    ],
    "rgba(255, 246, 220, .5)",
    0.4,
  );
  contour(
    c,
    [
      [12.2, 6],
      [12.2, -9],
      [13.4, -9],
      [13.4, 6],
    ],
    0.55,
    INK_SOFT,
  );
  pennantFlag(c, 12.8, -9, 5, flag);
}

// ---------------------------------------------------------------------------
// Discovery miniatures

function drawAnchorMark(c) {
  castShadow(c, 1, 9, 7, 16, 0.22);
  waterlineRipples(c, 0, 8, 12);
  const iron = (x0, x1) =>
    linear(c, x0, 0, x1, 0, [
      [0, "#5b625f"],
      [0.3, "#c4c9c2"],
      [0.6, "#7f8783"],
      [1, "#2c3231"],
    ]);
  // Shank.
  trace(c, [
    [-1.3, -15],
    [1.3, -15],
    [1.3, 5.5],
    [-1.3, 5.5],
  ]);
  c.fillStyle = iron(-1.3, 1.3);
  c.fill();
  stroke(c, INK, 0.75);
  // Crown and arms.
  c.beginPath();
  c.moveTo(-11, -1.2);
  c.quadraticCurveTo(-10, 7.6, 0, 8.4);
  c.quadraticCurveTo(10, 7.6, 11, -1.2);
  c.lineTo(9, 0.2);
  c.quadraticCurveTo(8, 5.2, 0, 5.8);
  c.quadraticCurveTo(-8, 5.2, -9, 0.2);
  c.closePath();
  c.fillStyle = linear(c, 0, -1, 0, 8.4, [
    [0, "#b9bfb8"],
    [1, "#3a403e"],
  ]);
  c.fill();
  stroke(c, INK, 0.8);
  for (const side of [-1, 1]) {
    trace(c, [
      [side * 11, -1.2],
      [side * 13.6, 1.4],
      [side * 10.4, 3.4],
      [side * 9, 0.2],
    ]);
    c.fillStyle = side < 0 ? "#b0b6af" : "#4b5250";
    c.fill();
    stroke(c, INK, 0.7);
  }
  // Oak stock.
  trace(c, [
    [-7, -12.6],
    [7, -12.6],
    [6.6, -10.6],
    [-6.6, -10.6],
  ]);
  c.fillStyle = linear(c, 0, -12.6, 0, -10.6, [
    [0, wood(0.95)],
    [1, wood(0.3)],
  ]);
  c.fill();
  stroke(c, INK, 0.7);
  for (const x of [-5.6, 5.6]) {
    polyline(
      c,
      [
        [x, -12.6],
        [x, -10.6],
      ],
      "#3a3a36",
      0.9,
    );
  }
  // Ring.
  c.beginPath();
  c.arc(0, -17.6, 2.6, 0, Math.PI * 2);
  stroke(c, INK, 2.2);
  c.beginPath();
  c.arc(0, -17.6, 2.6, 0, Math.PI * 2);
  stroke(c, "#8e9591", 1.2);
  c.beginPath();
  c.arc(0, -17.6, 2.6, Math.PI * 0.95, Math.PI * 1.55);
  stroke(c, "#e7ebe4", 0.6);
  // Hawser looping down to the water.
  c.beginPath();
  c.moveTo(1.8, -19.4);
  c.bezierCurveTo(9, -22, 14, -12, 11, -4);
  c.bezierCurveTo(9.6, 0, 13.6, 4, 16, 7);
  stroke(c, "#4a3a28", 1.6);
  c.beginPath();
  c.moveTo(1.8, -19.4);
  c.bezierCurveTo(9, -22, 14, -12, 11, -4);
  c.bezierCurveTo(9.6, 0, 13.6, 4, 16, 7);
  c.setLineDash([0.9, 0.9]);
  stroke(c, "#c9a46a", 0.9);
  c.setLineDash([]);
}

function drawOreSeam(c) {
  drawHeadland(c);
  // Crystalline lode breaking through the rock face.
  c.save();
  c.globalCompositeOperation = "source-over";
  c.fillStyle = radial(c, 2, -5, 0, 9, [
    [0, "rgba(186, 236, 232, .55)"],
    [1, "rgba(186, 236, 232, 0)"],
  ]);
  ellipse(c, 2, -5, 9, 7);
  c.fill();
  c.restore();
  for (const [x, y, h, w, lean] of [
    [-2, -1, 7, 1.8, -0.35],
    [1.6, -1.6, 9, 2.2, 0.05],
    [5, -1, 6, 1.6, 0.4],
    [3.4, 0.4, 4, 1.3, 0.75],
  ]) {
    c.save();
    c.translate(x, y);
    c.rotate(lean);
    trace(c, [
      [-w, 0],
      [-w, -h * 0.7],
      [0, -h],
      [w, -h * 0.7],
      [w, 0],
    ]);
    c.fillStyle = linear(c, -w, 0, w, 0, [
      [0, "#e9fbf6"],
      [0.5, "#8cc9c6"],
      [1, "#2f6f74"],
    ]);
    c.fill();
    stroke(c, "#1f3b3e", 0.55);
    polyline(
      c,
      [
        [0, -h],
        [0, 0],
      ],
      "rgba(255, 255, 255, .55)",
      0.4,
    );
    c.restore();
  }
}

function drawRuins(c) {
  castShadow(c, 3, 4, 10, 22, 0.3);
  // Fallen drum and scattered blocks.
  for (const [x, y, w, h] of [
    [-14, 3.6, 4, 2.6],
    [10, 5, 3.6, 2.2],
    [13.6, 3.4, 2.6, 2],
  ]) {
    facet(
      c,
      [
        [x, y],
        [x, y - h],
        [x + w, y - h],
        [x + w, y],
      ],
      0.78,
    );
    facet(
      c,
      [
        [x, y - h],
        [x + 1.2, y - h - 1],
        [x + w + 1.2, y - h - 1],
        [x + w, y - h],
      ],
      0.98,
    );
    facet(
      c,
      [
        [x + w, y],
        [x + w, y - h],
        [x + w + 1.2, y - h - 1],
        [x + w + 1.2, y - 1],
      ],
      0.3,
    );
    contour(
      c,
      [
        [x, y],
        [x, y - h],
        [x + 1.2, y - h - 1],
        [x + w + 1.2, y - h - 1],
        [x + w + 1.2, y - 1],
        [x + w, y],
      ],
      0.6,
    );
  }
  c.save();
  c.translate(4, 6);
  c.rotate(-0.1);
  trace(c, [
    [-4, -1.8],
    [4, -1.8],
    [4, 1.8],
    [-4, 1.8],
  ]);
  c.fillStyle = linear(c, 0, -1.8, 0, 1.8, [
    [0, stone(0.98)],
    [1, stone(0.35)],
  ]);
  c.fill();
  stroke(c, INK, 0.65);
  ellipse(c, -4, 0, 0.9, 1.8);
  c.fillStyle = stone(0.62);
  c.fill();
  stroke(c, INK, 0.55);
  c.restore();
  // Two fluted columns, one carrying a broken lintel.
  const column = (x, base, top, broken) => {
    const shaft = [
      [x - 2.2, base],
      [x - 1.9, top],
      [x + 1.9, top],
      [x + 2.2, base],
    ];
    trace(c, shaft);
    c.fillStyle = cylinderFill(c, x - 2.2, x + 2.2, stone(1), stone(0.3));
    c.fill();
    c.save();
    trace(c, shaft);
    c.clip();
    for (const dx of [-1, 0, 1])
      polyline(
        c,
        [
          [x + dx, base],
          [x + dx * 0.9, top],
        ],
        "rgba(48, 42, 34, .3)",
        0.4,
      );
    c.restore();
    contour(c, shaft, 0.75);
    trace(c, [
      [x - 3, base + 0.4],
      [x - 3, base - 1.2],
      [x + 3, base - 1.2],
      [x + 3, base + 0.4],
    ]);
    c.fillStyle = linear(c, x - 3, 0, x + 3, 0, [
      [0, stone(0.92)],
      [1, stone(0.3)],
    ]);
    c.fill();
    stroke(c, INK, 0.6);
    if (broken) {
      trace(c, [
        [x - 1.9, top],
        [x - 1.2, top - 1.4],
        [x - 0.2, top - 0.4],
        [x + 0.8, top - 1.8],
        [x + 1.9, top],
      ]);
      c.fillStyle = stone(0.85);
      c.fill();
      stroke(c, INK, 0.6);
    } else {
      trace(c, [
        [x - 2.8, top],
        [x - 2.8, top - 1.4],
        [x + 2.8, top - 1.4],
        [x + 2.8, top],
      ]);
      c.fillStyle = linear(c, x - 2.8, 0, x + 2.8, 0, [
        [0, stone(0.98)],
        [1, stone(0.35)],
      ]);
      c.fill();
      stroke(c, INK, 0.6);
    }
  };
  column(-7, 3.2, -15, false);
  column(1.6, 2.4, -8, true);
  // Lintel fragment resting on the tall column.
  trace(c, [
    [-10.4, -15.4],
    [-10.4, -18],
    [-0.4, -17.4],
    [-1.6, -15.6],
    [-3, -16.2],
    [-4, -15],
  ]);
  c.fillStyle = linear(c, 0, -18, 0, -15, [
    [0, stone(1)],
    [1, stone(0.45)],
  ]);
  c.fill();
  stroke(c, INK, 0.75);
  polyline(
    c,
    [
      [-10, -17.6],
      [-1, -17.1],
    ],
    HIGHLIGHT,
    0.6,
  );
  // Ivy creeping up the stones.
  for (const [x, y] of [
    [-8.4, -4],
    [-7, -1],
    [-8.2, 1.6],
    [2.6, -1],
    [3, 1.4],
    [-5.8, -9],
  ]) {
    ellipse(c, x, y, 1.1, 0.8, 0.5);
    c.fillStyle = "rgba(88, 116, 64, .85)";
    c.fill();
  }
}

function drawSeaStacks(c) {
  // Three weathered sea stacks rising from a foaming reef.
  const stacks = [
    { x: -10, base: 6, height: 14, width: 5.6 },
    { x: 1.5, base: 4.5, height: 23, width: 7.2 },
    { x: 12, base: 7, height: 11, width: 4.6 },
  ];
  for (const { x, base, width } of stacks)
    castShadow(c, x + 1, base + 0.6, width * 0.9, width * 2.6, 0.3);
  for (const { x, base, height, width } of stacks) {
    const top = base - height;
    const outline = [
      [x - width, base],
      [x - width * 0.82, base - height * 0.35],
      [x - width * 0.55, base - height * 0.62],
      [x - width * 0.35, top + height * 0.08],
      [x - width * 0.05, top],
      [x + width * 0.28, top + height * 0.06],
      [x + width * 0.52, base - height * 0.58],
      [x + width * 0.86, base - height * 0.3],
      [x + width, base],
    ];
    // Lit western faces.
    facet(
      c,
      [
        outline[0],
        outline[1],
        outline[2],
        outline[3],
        outline[4],
        [x + width * 0.08, base - height * 0.45],
        [x - width * 0.1, base],
      ],
      0.9,
    );
    // Shaded eastern faces.
    facet(
      c,
      [
        outline[4],
        outline[5],
        outline[6],
        outline[7],
        outline[8],
        [x - width * 0.1, base],
        [x + width * 0.08, base - height * 0.45],
      ],
      0.3,
    );
    // Mid-tone ledge where the stack has calved.
    facet(
      c,
      [
        [x - width * 0.55, base - height * 0.62],
        [x - width * 0.05, base - height * 0.66],
        [x + width * 0.08, base - height * 0.45],
        [x - width * 0.4, base - height * 0.42],
      ],
      0.65,
    );
    c.save();
    trace(c, outline);
    c.clip();
    for (let k = 1; k < 5; k++) {
      const y = base - (height * k) / 5;
      polyline(
        c,
        [
          [x - width, y + 0.6],
          [x, y],
          [x + width, y + 0.8],
        ],
        "rgba(40, 36, 30, .33)",
        0.5,
      );
    }
    for (let k = 0; k < 4; k++) {
      const xx = x + width * (0.22 + k * 0.18);
      polyline(
        c,
        [
          [xx, top + height * 0.15],
          [xx + 0.6, base],
        ],
        "rgba(28, 32, 30, .25)",
        0.5,
      );
    }
    // Guano-white crown.
    trace(c, [
      outline[3],
      outline[4],
      outline[5],
      [x + width * 0.1, top + height * 0.12],
      [x - width * 0.2, top + height * 0.14],
    ]);
    c.fillStyle = "rgba(244, 238, 220, .8)";
    c.fill();
    c.restore();
    polyline(c, outline.slice(0, 5), HIGHLIGHT, 0.8);
    contour(c, outline, 0.9);
    waterlineRipples(c, x, base, width + 0.8);
  }
  // Breaking surf between the stacks.
  for (const [x, y, w] of [
    [-4.5, 8, 4],
    [7, 9, 4.5],
    [-15, 9.6, 3.6],
    [16, 9.8, 3.4],
  ])
    foamArc(c, x, y, w, 0.95);
  // Gulls wheeling above.
  for (const [x, y, s] of [
    [-12, -14, 1],
    [-7, -19, 0.8],
    [12, -14, 0.9],
  ]) {
    c.beginPath();
    c.moveTo(x - 2.4 * s, y + 0.4 * s);
    c.quadraticCurveTo(x - 1.2 * s, y - 1.2 * s, x, y + 0.2 * s);
    c.quadraticCurveTo(x + 1.2 * s, y - 1.2 * s, x + 2.4 * s, y + 0.4 * s);
    stroke(c, "rgba(40, 34, 28, .8)", 0.7);
  }
}

function drawShoal(c) {
  // A school breaking the surface over a feeding ground.
  for (const [x, y, scale, flip] of [
    [-8, -1, 1, 1],
    [7, -4, 0.85, -1],
    [1, 5, 0.75, 1],
    [-12, 6, 0.55, 1],
    [13, 4, 0.6, -1],
  ]) {
    c.save();
    c.translate(x, y);
    c.scale(scale * flip, scale);
    c.rotate(-0.12);
    waterlineRipples(c, 0, 2.8, 7);
    c.beginPath();
    c.moveTo(-8, 0);
    c.bezierCurveTo(-5, -4.6, 3, -4.4, 7, -0.6);
    c.lineTo(11, -3.8);
    c.lineTo(10.2, 0);
    c.lineTo(11, 3.6);
    c.lineTo(7, 0.6);
    c.bezierCurveTo(3, 4, -5, 3.8, -8, 0);
    c.closePath();
    c.fillStyle = linear(c, 0, -4, 0, 3.6, [
      [0, "#4e6d72"],
      [0.42, "#a9c2bd"],
      [0.6, "#eef2e6"],
      [1, "#c8d0c0"],
    ]);
    c.fill();
    stroke(c, INK, 0.7);
    // Dorsal fin, gill line and eye.
    trace(c, [
      [-1, -3.6],
      [2.6, -6],
      [3.6, -3.4],
    ]);
    c.fillStyle = "#58777a";
    c.fill();
    stroke(c, INK_SOFT, 0.5);
    c.beginPath();
    c.moveTo(-4.6, -2.2);
    c.quadraticCurveTo(-3.6, 0, -4.6, 2);
    stroke(c, "rgba(40, 60, 62, .6)", 0.5);
    ellipse(c, -6, -0.8, 0.75, 0.75);
    c.fillStyle = INK;
    c.fill();
    c.beginPath();
    c.moveTo(-6.4, -3);
    c.bezierCurveTo(-3, -4.2, 2, -4, 5, -1.8);
    stroke(c, "rgba(255, 255, 255, .6)", 0.5);
    c.restore();
  }
  // Spray droplets.
  for (const [x, y] of [
    [-15, -5],
    [-13.6, -8],
    [15, -9],
    [16.6, -6.4],
    [3, -10],
  ]) {
    ellipse(c, x, y, 0.7, 0.7);
    c.fillStyle = FOAM;
    c.fill();
  }
}

function drawWreck(c) {
  // A broken hull heeled over on the shoal, ribs open to the sky.
  c.save();
  c.translate(0, 2);
  c.rotate(-0.08);
  waterlineRipples(c, -1, 4, 14);
  trace(c, [
    [-16, -1],
    [-10, -6],
    [4, -6.5],
    [14, -3.6],
    [17, 0.6],
    [12, 4.2],
    [-11, 4.6],
  ]);
  c.fillStyle = linear(c, 0, -6.5, 0, 4.6, [
    [0, wood(0.85)],
    [0.55, wood(0.4)],
    [1, wood(0.05)],
  ]);
  c.fill();
  c.save();
  trace(c, [
    [-16, -1],
    [-10, -6],
    [4, -6.5],
    [14, -3.6],
    [17, 0.6],
    [12, 4.2],
    [-11, 4.6],
  ]);
  c.clip();
  for (const y of [-3.6, -1.2, 1.2, 3.2])
    polyline(
      c,
      [
        [-16, y],
        [17, y - 0.6],
      ],
      "rgba(36, 24, 16, .45)",
      0.5,
    );
  // The stove-in section, dark inside.
  trace(c, [
    [-2, -6.6],
    [1, -2.6],
    [5, -4],
    [7.6, 0.4],
    [11, -4],
    [12, -7],
  ]);
  c.fillStyle = "#24190f";
  c.fill();
  c.restore();
  for (const x of [0.4, 3.2, 6, 8.8]) {
    c.beginPath();
    c.moveTo(x, -1.4);
    c.quadraticCurveTo(x + 0.6, -6, x - 0.2, -9.6);
    stroke(c, INK, 1.6);
    c.beginPath();
    c.moveTo(x, -1.4);
    c.quadraticCurveTo(x + 0.6, -6, x - 0.2, -9.6);
    stroke(c, wood(0.75), 0.8);
  }
  polyline(
    c,
    [
      [-15.6, -1.2],
      [-10, -6],
      [-2, -6.4],
    ],
    HIGHLIGHT,
    0.6,
  );
  contour(
    c,
    [
      [-16, -1],
      [-10, -6],
      [4, -6.5],
      [14, -3.6],
      [17, 0.6],
      [12, 4.2],
      [-11, 4.6],
    ],
    0.85,
  );
  // Snapped mast with a torn rag of sail and trailing shrouds.
  polyline(
    c,
    [
      [-6, -4],
      [-12.4, -20],
    ],
    INK,
    2,
  );
  polyline(
    c,
    [
      [-6, -4],
      [-12.4, -20],
    ],
    wood(0.6),
    1.1,
  );
  trace(c, [
    [-12.4, -20],
    [-11.2, -21.4],
    [-11.6, -19.4],
  ]);
  c.fillStyle = wood(0.9);
  c.fill();
  trace(c, [
    [-11.4, -17.6],
    [-4, -15],
    [-6, -12.6],
    [-3.4, -11.6],
    [-8.6, -10.4],
    [-9.6, -13],
  ]);
  c.fillStyle = linear(c, -11, -17, -4, -10, [
    [0, "#efe4c8"],
    [1, "#a59272"],
  ]);
  c.fill();
  stroke(c, INK_SOFT, 0.55);
  polyline(
    c,
    [
      [-12, -18.6],
      [-15.6, -2],
      [-14, 2],
    ],
    "rgba(40, 32, 24, .55)",
    0.45,
  );
  polyline(
    c,
    [
      [-11, -16],
      [-2, -7],
    ],
    "rgba(40, 32, 24, .55)",
    0.45,
  );
  c.restore();
  // Floating flotsam.
  for (const [x, y, r] of [
    [16, 9, 2],
    [-17, 8, 1.6],
  ]) {
    trace(c, [
      [x - r, y],
      [x + r, y - 0.6],
      [x + r, y + 0.4],
      [x - r, y + 1],
    ]);
    c.fillStyle = wood(0.5);
    c.fill();
    stroke(c, INK_SOFT, 0.45);
  }
}

function drawCottage(c, x, y, w, depth, wall, roofLight, roofDark) {
  const h = w * 0.62;
  const ridge = h + w * 0.48;
  // Front gable wall (lit), side wall (shade), two roof planes.
  facet(
    c,
    [
      [x, y],
      [x, y - h],
      [x + w / 2, y - ridge],
      [x + w, y - h],
      [x + w, y],
    ],
    0.9,
    () => wall,
  );
  trace(c, [
    [x + w, y],
    [x + w, y - h],
    [x + w + depth, y - h - depth * 0.45],
    [x + w + depth, y - depth * 0.45],
  ]);
  c.fillStyle = linear(c, x + w, 0, x + w + depth, 0, [
    [0, "#8d7a5e"],
    [1, "#5b4e3d"],
  ]);
  c.fill();
  trace(c, [
    [x + w / 2, y - ridge],
    [x + w / 2 + depth, y - ridge - depth * 0.45],
    [x + w + depth + 0.6, y - h - depth * 0.45 + 0.4],
    [x + w + 0.6, y - h + 0.4],
  ]);
  c.fillStyle = linear(c, x + w / 2, y - ridge, x + w + depth, y - h, [
    [0, roofLight],
    [1, roofDark],
  ]);
  c.fill();
  c.save();
  c.clip();
  for (let i = 1; i < 4; i++) {
    const t = i / 4;
    polyline(
      c,
      [
        [x + w / 2 + (w / 2 + 0.6) * t, y - ridge + (ridge - h + 0.4) * t],
        [
          x + w / 2 + depth + (w / 2 + 0.6) * t,
          y - ridge - depth * 0.45 + (ridge - h + 0.4) * t,
        ],
      ],
      "rgba(40, 24, 16, .35)",
      0.45,
    );
  }
  c.restore();
  contour(
    c,
    [
      [x, y],
      [x, y - h],
      [x + w / 2, y - ridge],
      [x + w / 2 + depth, y - ridge - depth * 0.45],
      [x + w + depth + 0.6, y - h - depth * 0.45 + 0.4],
      [x + w + depth, y - depth * 0.45],
      [x + w, y],
    ],
    0.75,
  );
  polyline(
    c,
    [
      [x, y - h],
      [x + w / 2, y - ridge],
      [x + w + 0.6, y - h + 0.4],
    ],
    INK_SOFT,
    0.6,
  );
  polyline(
    c,
    [
      [x + w, y],
      [x + w, y - h],
    ],
    INK_SOFT,
    0.5,
  );
  // Door and a warm window.
  trace(c, [
    [x + w * 0.38, y],
    [x + w * 0.38, y - h * 0.62],
    [x + w * 0.62, y - h * 0.62],
    [x + w * 0.62, y],
  ]);
  c.fillStyle = "#3d2c20";
  c.fill();
  trace(c, [
    [x + w + depth * 0.3, y - h * 0.62 - depth * 0.14],
    [x + w + depth * 0.7, y - h * 0.62 - depth * 0.32],
    [x + w + depth * 0.7, y - h * 0.3 - depth * 0.32],
    [x + w + depth * 0.3, y - h * 0.3 - depth * 0.14],
  ]);
  c.fillStyle = "#f0c46c";
  c.fill();
}

function drawSettlement(c) {
  castShadow(c, -2, 4, 9, 22, 0.3);
  castShadow(c, 10, 6, 6, 14, 0.26);
  // Woodsmoke drifting from the chimney.
  for (const [x, y, r, a] of [
    [-2.6, -13.6, 1.5, 0.45],
    [-1, -16.6, 2.1, 0.32],
    [1.8, -19.4, 2.7, 0.2],
  ]) {
    ellipse(c, x, y, r, r * 0.8);
    c.fillStyle = `rgba(236, 230, 214, ${a})`;
    c.fill();
  }
  drawCottage(c, -12, 4, 10, 6, "#e3d1aa", "#c9774f", "#6c3626");
  facet(
    c,
    [
      [-4.4, -7.4],
      [-4.4, -12],
      [-2.6, -12.6],
      [-2.6, -8.4],
    ],
    0.72,
  );
  facet(
    c,
    [
      [-2.6, -8.4],
      [-2.6, -12.6],
      [-1.6, -12.9],
      [-1.6, -8.8],
    ],
    0.3,
  );
  contour(
    c,
    [
      [-4.4, -7.4],
      [-4.4, -12],
      [-2.6, -12.6],
      [-1.6, -12.9],
      [-1.6, -8.8],
    ],
    0.55,
  );
  drawCottage(c, 5, 6.6, 7, 4.4, "#d8c39b", "#9a6b48", "#4c3426");
  // Wattle fence and a kitchen garden.
  for (let i = 0; i < 6; i++) {
    const x = -16 + i * 2.2;
    polyline(
      c,
      [
        [x, 8.6 + i * 0.2],
        [x, 5.8 + i * 0.2],
      ],
      wood(0.35),
      0.8,
    );
  }
  polyline(
    c,
    [
      [-16.4, 6.8],
      [-4.6, 7.8],
    ],
    wood(0.6),
    0.6,
  );
  polyline(
    c,
    [
      [-16.4, 8],
      [-4.6, 9],
    ],
    wood(0.6),
    0.6,
  );
  for (const [x, y] of [
    [14, 5],
    [16, 3.4],
    [-15.6, 2],
  ]) {
    ellipse(c, x, y, 1.8, 1.4);
    c.fillStyle = radial(
      c,
      x,
      y,
      0,
      2,
      [
        [0, "#a6b779"],
        [1, "#4e6a3e"],
      ],
      x - 0.6,
      y - 0.5,
    );
    c.fill();
    stroke(c, INK_SOFT, 0.45);
  }
}

function frond(c, x, y, angle, length, light, dark) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.beginPath();
  c.moveTo(0, 0);
  c.quadraticCurveTo(length * 0.5, -length * 0.32, length, 0.4);
  c.quadraticCurveTo(length * 0.5, length * 0.12, 0, 0);
  c.fillStyle = linear(c, 0, -length * 0.3, 0, length * 0.1, [
    [0, light],
    [1, dark],
  ]);
  c.fill();
  stroke(c, "rgba(30, 44, 26, .7)", 0.45);
  c.restore();
}

function drawGarden(c) {
  castShadow(c, 1, 5, 10, 18, 0.28);
  // Two palms leaning over a tangle of ferns and blossom.
  for (const [x0, y0, x1, y1] of [
    [-5, 5, -8, -14],
    [4, 5, 7.6, -11],
  ]) {
    c.beginPath();
    c.moveTo(x0, y0);
    c.quadraticCurveTo(x0 + (x1 - x0) * 0.1, (y0 + y1) / 2, x1, y1);
    stroke(c, INK, 2.2);
    c.beginPath();
    c.moveTo(x0, y0);
    c.quadraticCurveTo(x0 + (x1 - x0) * 0.1, (y0 + y1) / 2, x1, y1);
    stroke(c, "#8f7452", 1.4);
    for (let k = 0; k < 5; k++) {
      const t = 0.15 + k * 0.18;
      const px = x0 + (x1 - x0) * t * t;
      const py = y0 + (y1 - y0) * t;
      polyline(
        c,
        [
          [px - 0.8, py],
          [px + 0.8, py - 0.3],
        ],
        "rgba(50, 36, 22, .6)",
        0.45,
      );
    }
    for (const [angle, length] of [
      [-2.7, 8],
      [-2.1, 7],
      [-1.3, 6],
      [-0.5, 7.4],
      [0.1, 8],
      [2.7, 5.6],
      [0.7, 5.6],
    ])
      frond(c, x1, y1, angle, length, "#a8bf72", "#3f5f37");
    ellipse(c, x1 + 0.6, y1 + 0.8, 1, 1);
    c.fillStyle = "#6b4a2a";
    c.fill();
  }
  // Undergrowth mounds.
  for (const [x, y, r, light, dark] of [
    [-12, 4, 4.6, "#9cb46e", "#3f5c36"],
    [-3, 6, 4.2, "#b5c47c", "#4c6a3c"],
    [7, 5.4, 4.6, "#93ad6a", "#3a5634"],
    [14, 3.6, 3.4, "#a6bd76", "#46623a"],
  ]) {
    ellipse(c, x, y, r, r * 0.72);
    c.fillStyle = radial(
      c,
      x,
      y,
      0,
      r * 1.15,
      [
        [0, light],
        [1, dark],
      ],
      x - r * 0.45,
      y - r * 0.45,
    );
    c.fill();
    stroke(c, "rgba(30, 44, 26, .7)", 0.6);
  }
  // Blossom and a pair of bright birds.
  for (const [x, y, color] of [
    [-13, 2, "#f0a07a"],
    [-10, 3.6, "#f6e2a0"],
    [-4, 4, "#e78478"],
    [-1.6, 5.6, "#f8efd6"],
    [6, 3.6, "#f0a07a"],
    [9, 4.6, "#f6e2a0"],
    [14, 2.4, "#e78478"],
  ]) {
    ellipse(c, x, y, 0.95, 0.95);
    c.fillStyle = color;
    c.fill();
    ellipse(c, x - 0.25, y - 0.25, 0.35, 0.35);
    c.fillStyle = "rgba(255, 255, 255, .7)";
    c.fill();
  }
  for (const [x, y, color] of [
    [13, -6, "#d8573f"],
    [16, -9, "#3f8fa0"],
  ]) {
    ellipse(c, x, y, 1.4, 0.8, -0.3);
    c.fillStyle = color;
    c.fill();
    trace(c, [
      [x - 0.6, y - 0.2],
      [x + 1.4, y - 2.4],
      [x + 0.8, y],
    ]);
    c.fill();
    stroke(c, INK_SOFT, 0.4);
  }
}

function drawLighthouse(c) {
  castShadow(c, 3, 4, 7, 24, 0.34);
  const base = 4;
  const top = -14;
  const halfBase = 5.6;
  const halfTop = 3.8;
  const tower = [
    [-halfBase, base],
    [-halfTop, top],
    [halfTop, top],
    [halfBase, base],
  ];
  // Lamp glow sits behind the tower so the beams read against the parchment.
  c.fillStyle = radial(c, 0, -19.6, 0, 16, [
    [0, "rgba(255, 228, 150, .6)"],
    [0.4, "rgba(255, 214, 120, .25)"],
    [1, "rgba(255, 214, 120, 0)"],
  ]);
  ellipse(c, 0, -19.6, 16, 16);
  c.fill();
  for (const side of [-1, 1]) {
    trace(c, [
      [0, -19.6],
      [side * 22, -25],
      [side * 22, -15.4],
    ]);
    c.fillStyle = linear(c, 0, 0, side * 22, 0, [
      [0, "rgba(255, 232, 160, .5)"],
      [1, "rgba(255, 232, 160, 0)"],
    ]);
    c.fill();
  }
  // Whitewashed tower with two ochre-red bands, rounded by shading.
  trace(c, tower);
  c.fillStyle = cylinderFill(c, -halfBase, halfBase, "#f6ecd3", "#8c8371");
  c.fill();
  c.save();
  trace(c, tower);
  c.clip();
  const halfAt = (y) =>
    halfBase + ((halfTop - halfBase) * (base - y)) / (base - top);
  for (const [lower, upper] of [
    [-1.2, -5.2],
    [-8.6, -12],
  ]) {
    c.beginPath();
    c.moveTo(-halfAt(lower), lower);
    c.ellipse(0, lower, halfAt(lower), 1.2, 0, Math.PI, 0, true);
    c.lineTo(halfAt(upper), upper);
    c.ellipse(0, upper, halfAt(upper), 1.1, 0, 0, Math.PI, false);
    c.closePath();
    c.fillStyle = cylinderFill(c, -halfBase, halfBase, "#c4664a", "#5a2a20");
    c.fill();
  }
  c.restore();
  // Door, windows and the stone footing.
  trace(c, [
    [-1.3, base + 0.4],
    [-1.3, 0.6],
    [0, -0.8],
    [1.3, 0.6],
    [1.3, base + 0.4],
  ]);
  c.fillStyle = "#3a2c22";
  c.fill();
  for (const y of [-7, -13.2]) {
    trace(c, [
      [-0.5, y],
      [0.5, y],
      [0.5, y + 1.6],
      [-0.5, y + 1.6],
    ]);
    c.fillStyle = "#3c3a36";
    c.fill();
  }
  trace(c, [
    [-6.8, base + 1.6],
    [-6.4, base - 0.6],
    [6.4, base - 0.6],
    [6.8, base + 1.6],
  ]);
  c.fillStyle = cylinderFill(c, -6.8, 6.8, stone(0.9), stone(0.3));
  c.fill();
  stroke(c, INK, 0.65);
  polyline(
    c,
    [
      [-halfBase, base],
      [-halfTop, top],
    ],
    HIGHLIGHT,
    0.8,
  );
  contour(c, tower, 0.9);
  // Gallery deck and railing.
  c.beginPath();
  c.ellipse(0, top, 5.8, 1.6, 0, 0, Math.PI * 2);
  c.fillStyle = "#3e3a34";
  c.fill();
  stroke(c, INK, 0.7);
  for (let i = 0; i <= 6; i++) {
    const x = -5.2 + (i * 10.4) / 6;
    polyline(
      c,
      [
        [x, top + 0.3],
        [x, top - 2],
      ],
      "rgba(36, 32, 28, .85)",
      0.45,
    );
  }
  polyline(
    c,
    [
      [-5.4, top - 2],
      [5.4, top - 2],
    ],
    "#2e2a25",
    0.7,
  );
  // Lantern room, glazed and glowing.
  trace(c, [
    [-2.8, top - 0.6],
    [-2.8, top - 5.8],
    [2.8, top - 5.8],
    [2.8, top - 0.6],
  ]);
  c.fillStyle = radial(c, 0, top - 3.2, 0, 4, [
    [0, "#fffbe6"],
    [0.5, "#ffe08a"],
    [1, "#d88a34"],
  ]);
  c.fill();
  stroke(c, INK, 0.7);
  for (const x of [-1, 1])
    polyline(
      c,
      [
        [x, top - 0.6],
        [x, top - 5.8],
      ],
      "rgba(48, 36, 24, .75)",
      0.45,
    );
  // Cupola roof, vent and finial.
  c.beginPath();
  c.moveTo(-3.8, top - 5.6);
  c.quadraticCurveTo(-2.2, top - 9.6, 0, top - 10.4);
  c.quadraticCurveTo(2.2, top - 9.6, 3.8, top - 5.6);
  c.closePath();
  c.fillStyle = linear(c, -3.8, 0, 3.8, 0, [
    [0, "#7a9690"],
    [0.4, "#4c6460"],
    [1, "#1f2b2a"],
  ]);
  c.fill();
  stroke(c, INK, 0.75);
  polyline(
    c,
    [
      [0, top - 10.4],
      [0, top - 12.4],
    ],
    INK,
    0.7,
  );
  ellipse(c, 0, top - 12.6, 0.8, 0.8);
  c.fillStyle = "#d9b468";
  c.fill();
  stroke(c, INK_SOFT, 0.4);
}

// ---------------------------------------------------------------------------
// Status seals

function drawSeal(c, x, y, color, rim, glyph) {
  ellipse(c, x + 0.6, y + 0.8, 4, 3.6);
  c.fillStyle = "rgba(24, 22, 18, .35)";
  c.fill();
  c.beginPath();
  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2;
    const r = i % 2 ? 3.7 : 4.1;
    c.lineTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
  }
  c.closePath();
  c.fillStyle = color;
  c.fill();
  c.fillStyle = radial(
    c,
    x,
    y,
    0,
    4.4,
    [
      [0, color],
      [0.75, color],
      [1, rim],
    ],
    x - 1.4,
    y - 1.6,
  );
  c.fill();
  stroke(c, "rgba(30, 22, 16, .75)", 0.6);
  ellipse(c, x, y, 2.6, 2.6);
  stroke(c, "rgba(30, 22, 16, .35)", 0.5);
  c.beginPath();
  c.arc(x, y, 3.3, Math.PI * 1.05, Math.PI * 1.55);
  stroke(c, "rgba(255, 246, 222, .6)", 0.55);
  glyph(x, y);
}

function drawStatusSeal(c, surveyed) {
  if (surveyed) {
    drawSeal(c, -20, 13.6, "#79b48a", "#2f5a40", (x, y) => {
      polyline(
        c,
        [
          [x - 1.5, y],
          [x - 0.3, y + 1.2],
          [x + 1.7, y - 1.3],
        ],
        "#173a28",
        0.95,
      );
    });
  } else {
    drawSeal(c, -20, 13.6, "#e3ad5d", "#8a5426", (x, y) => {
      ellipse(c, x, y, 0.9, 0.9);
      c.fillStyle = "#6e3e1c";
      c.fill();
    });
  }
}

function drawDiscoverySeal(c, secret) {
  drawSeal(
    c,
    -20,
    13.6,
    secret ? "#80614c" : "#c3774b",
    secret ? "#3a2a20" : "#6a321c",
    (x, y) => {
      trace(c, [
        [x, y - 1.7],
        [x + 1.2, y],
        [x, y + 1.7],
        [x - 1.2, y],
      ]);
      c.fillStyle = secret ? "#2a1d16" : "#4a1f10";
      c.fill();
    },
  );
}

function glowFor(active) {
  return active
    ? {
        shadowColor: "rgba(252, 222, 150, .95)",
        shadowBlur: 13,
        shadowOffsetY: 0,
      }
    : { shadowColor: "rgba(25, 29, 24, .45)", shadowBlur: 3, shadowOffsetY: 2 };
}

export function drawExplorationSite(
  c,
  site,
  x,
  y,
  size,
  surveyed = false,
  active = false,
) {
  c.save();
  c.translate(x, y);
  c.scale(size / 48, size / 48);
  const kind = siteKind(site);
  if (kind === "sounding") drawShallows(c, glowFor(active));
  else drawGround(c, surveyed, glowFor(active));
  const flag = surveyed ? "#7fbf92" : "#e2ab5c";
  switch (kind) {
    case "cliffs":
      drawHeadland(c);
      break;
    case "cairn":
      drawCairn(c, flag);
      break;
    case "lookout":
      drawLookout(c, flag);
      break;
    case "landing":
      drawLandingStage(c, flag);
      break;
    case "sounding":
      drawRowboatSounding(c);
      break;
    case "observatory":
      drawObservatory(c);
      break;
    default:
      drawSurveyStation(c, flag);
  }
  drawStatusSeal(c, surveyed);
  c.restore();
}

const WATER_DISCOVERIES = new Set([
  "Uncharted anchorage",
  "Reef shortcut",
  "Seasonal fishing ground",
  "Salvage site",
]);

export function drawDiscoverySite(
  c,
  site,
  x,
  y,
  size,
  active = false,
  secret = false,
) {
  c.save();
  c.translate(x, y);
  c.scale(size / 48, size / 48);
  if (WATER_DISCOVERIES.has(site.type)) drawShallows(c, glowFor(active));
  else drawGround(c, false, glowFor(active));
  switch (site.type) {
    case "Uncharted anchorage":
      drawAnchorMark(c);
      break;
    case "Hidden resource deposit":
      drawOreSeam(c);
      break;
    case "Ruins":
      drawRuins(c);
      break;
    case "Smuggler cove":
      drawLandingStage(c, "#984d3d", "#5d4a3c");
      break;
    case "Reef shortcut":
      drawSeaStacks(c);
      break;
    case "Seasonal fishing ground":
      drawShoal(c);
      break;
    case "Salvage site":
      drawWreck(c);
      break;
    case "Emerging settlement":
      drawSettlement(c);
      break;
    case "Rare ecosystem":
      drawGarden(c);
      break;
    default:
      drawLighthouse(c);
  }
  drawDiscoverySeal(c, secret);
  c.restore();
}
