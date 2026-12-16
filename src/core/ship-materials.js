import { litChannels } from "./lighting.js";

// Cut evenly spaced cloth seams through a bowed triangle in model space.
// Adjacent triangles share the same seam stations, including torn sail cells.
export function sailStitchLines(vertices) {
  const left = Math.min(...vertices.map(([x]) => x));
  const right = Math.max(...vertices.map(([x]) => x));
  const lines = [];
  for (let across = Math.ceil(left / 3) * 3; across < right; across += 3) {
    const points = [];
    for (let index = 0; index < vertices.length; index++) {
      const a = vertices[index];
      const b = vertices[(index + 1) % vertices.length];
      if (
        (a[0] <= across && b[0] > across) ||
        (b[0] <= across && a[0] > across)
      ) {
        const ratio = (across - a[0]) / (b[0] - a[0]);
        points.push(a.map((value, axis) => value + (b[axis] - value) * ratio));
      }
    }
    if (
      points.length === 2 &&
      Math.hypot(...points[0].map((value, axis) => value - points[1][axis])) >
        0.001
    )
      lines.push(points);
  }
  return lines;
}

// Ship pigments are washed into the chart's printed palette: partly
// desaturated, toned toward sepia, and lifted slightly toward the paper so
// lit timber and canvas sit in the map instead of floating above it.
export const PARCHMENT_PAPER = Object.freeze([233, 221, 190]);
const GRADE_CACHE_LIMIT = 2048;
const gradeCache = new Map();

function parseColor(color) {
  if (/^#[0-9a-f]{6}$/i.test(color))
    return [1, 3, 5].map((offset) =>
      Number.parseInt(color.slice(offset, offset + 2), 16),
    );
  const match = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(color);
  return match ? match.slice(1).map(Number) : null;
}

// Graded pigments for the default grade, keyed by color alone, and for other
// grades by color and grade. Colors that are not pigments pass through and
// are remembered as they are, so a stroke style is not parsed every frame.
const defaultGrades = new Map();

function remember(cache, key, result) {
  if (cache.size >= GRADE_CACHE_LIMIT) cache.clear();
  cache.set(key, result);
  return result;
}

function gradeChannels(channels, desaturate, sepia, paper) {
  const luminance = channels[0] * 0.3 + channels[1] * 0.59 + channels[2] * 0.11;
  const toned = [luminance * 1.08, luminance * 0.97, luminance * 0.78];
  const graded = channels.map((value, axis) => {
    const grey = value + (luminance - value) * desaturate;
    const sepiaTone = grey + (toned[axis] - grey) * sepia;
    const lifted = sepiaTone + (PARCHMENT_PAPER[axis] - sepiaTone) * paper;
    return Math.max(0, Math.min(255, Math.round(lifted)));
  });
  return `rgb(${graded.join(",")})`;
}

export function parchmentGrade(color, options) {
  if (typeof color !== "string") return color;
  if (options === undefined) {
    const cached = defaultGrades.get(color);
    if (cached !== undefined) return cached;
    const channels = parseColor(color);
    return remember(
      defaultGrades,
      color,
      channels ? gradeChannels(channels, 0.32, 0.22, 0.12) : color,
    );
  }
  const { desaturate = 0.32, sepia = 0.22, paper = 0.12 } = options;
  const key = `${color}|${desaturate}|${sepia}|${paper}`;
  const cached = gradeCache.get(key);
  if (cached !== undefined) return cached;
  const channels = parseColor(color);
  return remember(
    gradeCache,
    key,
    channels ? gradeChannels(channels, desaturate, sepia, paper) : color,
  );
}

// Default grades of rgb() pigments by their packed channels, so a lit face
// needs neither a color string to look up nor one to parse.
const channelGrades = new Map();

// parchmentGrade(`rgb(${red},${green},${blue})`).
export function parchmentGradeChannels(red, green, blue) {
  if (!(isChannel(red) && isChannel(green) && isChannel(blue)))
    return parchmentGrade(`rgb(${red},${green},${blue})`);
  const key = (red * 256 + green) * 256 + blue;
  const cached = channelGrades.get(key);
  if (cached !== undefined) return cached;
  return remember(
    channelGrades,
    key,
    gradeChannels([red, green, blue], 0.32, 0.22, 0.12),
  );
}

const isChannel = (value) =>
  Number.isInteger(value) && value >= 0 && value <= 255;

// parchmentGrade(litPigment(color, normal, lighting)).
export function gradedLitPigment(color, normal, lighting) {
  const lit = litChannels(color, normal, lighting);
  return lit
    ? parchmentGradeChannels(lit[0], lit[1], lit[2])
    : parchmentGrade(color);
}
