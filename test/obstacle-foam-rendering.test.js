import assert from "node:assert/strict";
import test from "node:test";
import { createObstacleFoamRendering } from "../src/obstacle-foam-rendering.js";

function target() {
  const calls = [];
  const context = new Proxy(
    { globalAlpha: 0.6 },
    {
      get(object, name) {
        return name in object
          ? object[name]
          : (...args) => calls.push([name, ...args]);
      },
      set(object, name, value) {
        object[name] = value;
        calls.push([name, value]);
        return true;
      },
    },
  );
  return { context, calls };
}
const options = {
  camera: { x: 250, y: 250, zoom: 1 },
  time: 0,
  roughness: 0.7,
  windAngle: 0,
  detail: 1,
  view: { left: 100, right: 400, top: 100, bottom: 400 },
  reducedMotion: false,
};
const poly = [
  [200, 200],
  [280, 200],
  [280, 280],
  [200, 280],
];
const make = () =>
  createObstacleFoamRendering({
    WORLD: { w: 1000, h: 1000 },
    coasts: [
      {
        poly,
        waterline: poly.map(([x, y]) => [x, y + 4]),
        shoreline: [{ kind: "rock" }],
      },
    ],
    currents: [],
  });

test("foam draws retained broken filaments over troughs and keeps inherited opacity", () => {
  const renderer = make(),
    recording = target();
  renderer.draw(recording.context, options);
  assert.ok(
    recording.calls.some(
      ([name, style]) =>
        name === "strokeStyle" && style.startsWith("rgba(250,247,221,"),
    ),
  );
  assert.ok(
    recording.calls.some(
      ([name, style]) =>
        name === "strokeStyle" && style.startsWith("rgba(30,90,91,"),
    ),
  );
  assert.ok(recording.calls.filter(([name]) => name === "lineTo").length > 20);
  assert.equal(recording.context.globalAlpha, 0.6);
  assert.equal(recording.calls.at(-1)[0], "restore");
});

test("foam strokes each shade once per pass with every filament still drawn", () => {
  const renderer = make(),
    recording = target();
  // Let the parcels age so their fades spread across several shades.
  for (let time = 0; time <= 6; time += 0.25)
    renderer.draw(target().context, { ...options, time });
  renderer.draw(recording.context, { ...options, time: 6.25 });
  const passes = [[], []];
  let pass = -1;
  let style = null;
  let filaments = 0;
  for (const [name, value] of recording.calls) {
    if (name === "lineWidth") pass++;
    else if (name === "strokeStyle") style = value;
    else if (name === "stroke") passes[pass].push(style);
    else if (name === "moveTo" && pass === 0) filaments++;
  }
  for (const shades of passes) {
    assert.ok(shades.length > 1);
    assert.equal(new Set(shades).size, shades.length);
  }
  assert.ok(passes[0].every((shade) => shade.startsWith("rgba(30,90,91,")));
  assert.ok(passes[1].every((shade) => shade.startsWith("rgba(250,247,221,")));
  // The underpaint moves to the start of each filament exactly once.
  assert.ok(filaments > passes[0].length);
});

test("foam freezes under reduced motion and follows horizontally wrapped cameras", () => {
  const renderer = make(),
    first = target(),
    frozen = target(),
    wrapped = target();
  renderer.draw(first.context, { ...options, reducedMotion: true });
  renderer.draw(frozen.context, { ...options, time: 100, reducedMotion: true });
  assert.deepEqual(first.calls, frozen.calls);
  renderer.draw(wrapped.context, {
    ...options,
    camera: { ...options.camera, x: 1250 },
    view: { ...options.view, left: 1100, right: 1400 },
    reducedMotion: true,
  });
  const positions = (calls) =>
    calls.filter(([name]) => name === "lineTo" || name === "moveTo");
  const a = positions(first.calls),
    b = positions(wrapped.calls);
  assert.equal(a.length, b.length);
  for (let i = 0; i < a.length; i++) {
    assert.equal(a[i][0], b[i][0]);
    assert.ok(Math.abs(b[i][1] - a[i][1] - 1000) < 1e-9);
    assert.equal(a[i][2], b[i][2]);
  }
});

test("harbor masks follow the same world copy and distant walls are culled", () => {
  const original = globalThis.Path2D;
  globalThis.Path2D = class {
    rect() {}
    moveTo() {}
    lineTo() {}
    closePath() {}
  };
  try {
    const renderer = make();
    renderer.setHarbors([
      {
        poly: [
          [300, 300],
          [340, 300],
          [340, 306],
          [300, 306],
        ],
        kind: "harbor",
      },
      {
        poly: [
          [700, 700],
          [710, 700],
          [710, 710],
        ],
        kind: "harbor",
      },
    ]);
    const recording = target();
    renderer.draw(recording.context, {
      ...options,
      camera: { ...options.camera, x: 1250 },
      view: { ...options.view, left: 1100, right: 1400 },
    });
    assert.equal(recording.calls.filter(([name]) => name === "clip").length, 1);
    assert.ok(
      recording.calls.some(([name, x]) => name === "translate" && x === 1000),
    );
    assert.ok(
      recording.calls.some(([name, x]) => name === "translate" && x === -1000),
    );
  } finally {
    if (original === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = original;
  }
});

test("only footprints that some filament comes near clip the foam", () => {
  const original = globalThis.Path2D;
  globalThis.Path2D = class {
    rect() {}
    moveTo() {}
    lineTo() {}
    closePath() {}
  };
  try {
    const pier = (x, y) => ({
      poly: [
        [x, y],
        [x + 30, y],
        [x + 30, y + 6],
        [x, y + 6],
      ],
      kind: "harbor",
    });
    const clips = (harbors, camera = options.camera, view = options.view) => {
      const renderer = make();
      renderer.setHarbors(harbors);
      const recording = target();
      renderer.draw(recording.context, { ...options, camera, view });
      return recording.calls.filter(([name]) => name === "clip").length;
    };
    // A footprint inland, behind the rock face, masks no foam (it sheds none
    // of its own), so the pass draws unclipped; a pier against the face,
    // which foam washes around, clips.
    assert.equal(clips([pier(230, 236)]), 0);
    assert.equal(clips([pier(280, 240)]), 1);
    assert.equal(clips([pier(230, 236), pier(280, 240)]), 1);
    // The same holds for the world copy east of the seam.
    assert.equal(
      clips(
        [pier(230, 236), pier(280, 240)],
        { ...options.camera, x: 1250 },
        { ...options.view, left: 1100, right: 1400 },
      ),
      1,
    );
  } finally {
    if (original === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = original;
  }
});

test("parcels too faint for any foam shade are left out of the strokes", () => {
  const renderer = make();
  // Newborn and expiring parcels round to transparent shades.
  for (let time = 0; time <= 20; time += 0.25) {
    const recording = target();
    renderer.draw(recording.context, { ...options, time });
    for (const [name, value] of recording.calls)
      if (name === "strokeStyle") assert.ok(!value.endsWith(",0)"), value);
  }
});

test("the flow field is built once on first draw and again after harbors change", () => {
  const original = globalThis.Path2D;
  globalThis.Path2D = class {
    rect() {}
    moveTo() {}
    lineTo() {}
    closePath() {}
  };
  try {
    const renderer = make();
    assert.equal(renderer.ready, false, "creation builds nothing");
    renderer.setHarbors([]);
    renderer.setHarbors([
      {
        poly: [
          [500, 500],
          [540, 500],
          [540, 540],
        ],
      },
    ]);
    assert.equal(renderer.ready, false, "setting harbors defers the build");
    const first = target();
    renderer.draw(first.context, { ...options, time: 2000 });
    assert.equal(renderer.ready, true);
    // A rebuilt field draws the same foam as a fresh renderer given the same
    // harbors, so deferring changes nothing visible.
    const fresh = make();
    fresh.setHarbors([
      {
        poly: [
          [500, 500],
          [540, 500],
          [540, 540],
        ],
      },
    ]);
    const second = target();
    fresh.draw(second.context, { ...options, time: 2000 });
    assert.deepEqual(second.calls, first.calls);
    renderer.setHarbors([]);
    assert.equal(renderer.ready, false, "new harbors discard the old field");
    renderer.draw(target().context, { ...options, time: 2100 });
    assert.equal(renderer.ready, true);
  } finally {
    if (original === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = original;
  }
});
