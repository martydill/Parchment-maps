import { causticPoint } from "./sea-optics.js";
import { wrap } from "./math.js";

// Interfering wave fronts make an irregular light field. All longitude waves
// complete an integer number of periods, so the pattern crosses the world seam.
function lightField(x, y, time, worldWidth, frequencies, point) {
  const warped = causticPoint(x, y, time, worldWidth, point);
  const longitude = (wrap(warped.x, worldWidth) / worldWidth) * Math.PI * 2;
  return (
    Math.sin(longitude * frequencies[0] + warped.y * 0.049 + time * 0.37) *
      0.56 +
    Math.sin(longitude * frequencies[1] - warped.y * 0.067 - time * 0.29) *
      0.31 +
    Math.cos(longitude * frequencies[2] + warped.y * 0.031 - time * 0.19) *
      0.24 +
    Math.sin(longitude * frequencies[3] + warped.y * 0.083 + time * 0.23) *
      0.13 -
    0.16
  );
}

// Trace smooth contours rather than drawing the sampling grid. Some portions
// dissolve in the slowly moving light envelope, leaving broken, unequal ribbons.
export function causticContours(bounds, time, worldWidth, detail = 1) {
  if (
    worldWidth <= 0 ||
    bounds.right <= bounds.left ||
    bounds.bottom <= bounds.top
  )
    return [];
  const columns = Math.max(
    2,
    Math.ceil(worldWidth / (detail >= 0.9 ? 16 : 24)),
  );
  const spacing = worldWidth / columns;
  const first = Math.floor(bounds.left / spacing),
    last = Math.ceil(bounds.right / spacing);
  const top = Math.floor(bounds.top / spacing),
    bottom = Math.ceil(bounds.bottom / spacing);
  const stride = last - first + 1;
  const cellRows = bottom - top;
  const samples = new Float64Array(stride * (bottom - top + 1));
  const sampleIndex = (column, row) => (row - top) * stride + column - first;

  // The light envelope dissolves whole cells. Only the corners of the cells
  // it keeps are ever read, so the light field is sampled there alone.
  const kept = new Uint8Array((last - first) * cellRows);
  const needed = new Uint8Array(samples.length);
  for (let column = first; column < last; column++) {
    const longitude =
      ((((column % columns) + columns) % columns) / columns) * Math.PI * 2;
    for (let row = top; row < bottom; row++) {
      const swell = Math.sin(
        longitude * 11 + row * spacing * 0.019 + time * 0.17,
      );
      // The cross term weighs at most 0.55, so it cannot dissolve a cell whose
      // swell is at least -0.09; even rounded, their sum stays above -0.65.
      if (
        swell < -0.09 &&
        swell +
          Math.cos(longitude * 17 - row * spacing * 0.026 - time * 0.13) *
            0.55 <
          -0.65
      )
        continue;
      kept[(column - first) * cellRows + row - top] = 1;
      const index = sampleIndex(column, row);
      needed[index] = 1;
      needed[index + 1] = 1;
      needed[index + stride] = 1;
      needed[index + stride + 1] = 1;
    }
  }
  const frequencies = [137, 91, 213, 57].map((wavelength) =>
    Math.max(1, Math.round(worldWidth / wavelength)),
  );
  const point = {};
  for (let row = top; row <= bottom; row++) {
    for (let column = first; column <= last; column++) {
      const index = sampleIndex(column, row);
      if (!needed[index]) continue;
      samples[index] = lightField(
        column * spacing,
        row * spacing,
        time,
        worldWidth,
        frequencies,
        point,
      );
    }
  }

  // Each crossing is a vertex shared by at most the two cells beside it, so
  // it has at most two links: the first and second edges joined to it.
  const vertexAt = new Int32Array(samples.length * 2);
  const xs = [],
    ys = [],
    firstLink = [],
    secondLink = [],
    edgeA = [],
    edgeB = [];
  const vertex = (column, row, horizontal) => {
    const index = sampleIndex(column, row);
    const key = index * 2 + (horizontal ? 0 : 1);
    if (!vertexAt[key]) {
      const a = samples[index],
        b = samples[index + (horizontal ? 1 : stride)];
      const t = a / (a - b);
      xs.push((column + (horizontal ? t : 0)) * spacing);
      ys.push((row + (horizontal ? 0 : t)) * spacing);
      firstLink.push(-1);
      secondLink.push(-1);
      vertexAt[key] = xs.length;
    }
    return vertexAt[key] - 1;
  };
  const pointForSide = (side, column, row) =>
    vertex(
      column + (side === 1 ? 1 : 0),
      row + (side === 2 ? 1 : 0),
      side % 2 === 0,
    );
  const link = (point, edge) => {
    if (firstLink[point] < 0) firstLink[point] = edge;
    else secondLink[point] = edge;
  };
  const connect = (a, b) => {
    const edge = edgeA.length;
    edgeA.push(a);
    edgeB.push(b);
    link(a, edge);
    link(b, edge);
  };
  const crossings = [0, 0, 0, 0];
  for (let column = first; column < last; column++) {
    for (let row = top; row < bottom; row++) {
      if (!kept[(column - first) * cellRows + row - top]) continue;
      const index = sampleIndex(column, row);
      const v0 = samples[index],
        v1 = samples[index + 1],
        v2 = samples[index + stride + 1],
        v3 = samples[index + stride];
      const a0 = v0 >= 0,
        a1 = v1 >= 0,
        a2 = v2 >= 0,
        a3 = v3 >= 0;
      let count = 0;
      if (a0 !== a1) crossings[count++] = 0;
      if (a1 !== a2) crossings[count++] = 1;
      if (a2 !== a3) crossings[count++] = 2;
      if (a3 !== a0) crossings[count++] = 3;
      if (!count) continue;
      if (count === 2) {
        const a = pointForSide(crossings[0], column, row);
        connect(a, pointForSide(crossings[1], column, row));
      } else {
        // Resolve saddles using the central field value, avoiding X-shaped joins.
        const center = (0 + v0 + v1 + v2 + v3) / 4;
        if (center >= 0 === a0) {
          const a = pointForSide(0, column, row);
          connect(a, pointForSide(1, column, row));
          const b = pointForSide(2, column, row);
          connect(b, pointForSide(3, column, row));
        } else {
          const a = pointForSide(0, column, row);
          connect(a, pointForSide(3, column, row));
          const b = pointForSide(1, column, row);
          connect(b, pointForSide(2, column, row));
        }
      }
    }
  }
  const visited = new Uint8Array(edgeA.length);
  const paths = [];
  const trace = (start) => {
    const path = [];
    let current = start;
    for (;;) {
      path.push({ x: xs[current], y: ys[current] });
      let edge = firstLink[current];
      if (edge < 0 || visited[edge]) {
        edge = secondLink[current];
        if (edge < 0 || visited[edge]) break;
      }
      visited[edge] = 1;
      current = edgeA[edge] === current ? edgeB[edge] : edgeA[edge];
      if (current === start) {
        path.push({ x: xs[current], y: ys[current] });
        break;
      }
    }
    // Tiny intersections flicker like isolated dashes. Keep only flowing arcs.
    if (path.length >= 3) paths.push(path);
  };
  for (let point = 0; point < xs.length; point++)
    if (firstLink[point] >= 0 && secondLink[point] < 0) trace(point);
  for (let edge = 0; edge < edgeA.length; edge++)
    if (!visited[edge]) trace(edgeA[edge]);
  return paths;
}
