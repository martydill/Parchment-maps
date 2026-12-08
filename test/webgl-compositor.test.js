import assert from "node:assert/strict";
import test from "node:test";
import { createWebglCompositor } from "../src/webgl-compositor.js";
import { compositorGrade, vignetteShape } from "../src/core/post-grade.js";
import { sceneLighting } from "../src/core/lighting.js";

// A minimal WebGL2 stand-in that records calls; every method not listed
// returns a fresh handle so resource creation succeeds.
function fakeGl({ compileOk = true, linkOk = true } = {}) {
  const calls = [];
  let lost = false;
  const base = {
    VERTEX_SHADER: 1,
    FRAGMENT_SHADER: 2,
    TEXTURE_2D: 3,
    FRAMEBUFFER: 4,
    calls,
    getShaderParameter: () => compileOk,
    getProgramParameter: () => linkOk,
    getShaderInfoLog: () => "bad shader",
    getUniformLocation: (program, name) => ({ uniform: name }),
    getProgramInfoLog: () => "bad link",
    isContextLost: () => lost,
    lose() {
      lost = true;
    },
  };
  return new Proxy(base, {
    get(target, key) {
      if (key in target) return target[key];
      return (...args) => {
        calls.push({ method: key, args });
        return { handle: key };
      };
    },
  });
}

function fakeElement(tag) {
  const listeners = {};
  const classes = new Set();
  return {
    tag,
    id: "",
    width: 0,
    height: 0,
    hidden: false,
    style: {},
    attributes: {},
    removed: false,
    context: null,
    contextRequests: 0,
    listeners,
    classList: {
      toggle(name, on) {
        if (on) classes.add(name);
        else classes.delete(name);
      },
      contains: (name) => classes.has(name),
    },
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    addEventListener(type, handler) {
      listeners[type] = handler;
    },
    getContext(type) {
      this.contextRequests++;
      return type === "webgl2" ? this.context : null;
    },
    after(node) {
      this.next = node;
    },
    remove() {
      this.removed = true;
    },
  };
}

function setup(gl) {
  const overlays = [];
  const document = {
    createElement(tag) {
      const element = fakeElement(tag);
      element.context = gl;
      overlays.push(element);
      return element;
    },
  };
  const source = fakeElement("canvas");
  source.id = "game";
  source.width = 800;
  source.height = 600;
  source.ownerDocument = document;
  const compositor = createWebglCompositor(source);
  return { compositor, source, overlay: overlays[0] };
}

const GRADE = compositorGrade(sceneLighting(0));

function silenceWarnings(fn) {
  const warn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args.join(" "));
  try {
    fn();
  } finally {
    console.warn = warn;
  }
  return warnings;
}

test("the overlay sits after the 2D canvas, hidden and inert until used", () => {
  const { compositor, source, overlay } = setup(fakeGl());
  assert.equal(source.next, overlay);
  assert.equal(overlay.id, "gameCompositor");
  assert.equal(overlay.className, "compositor-overlay");
  assert.equal(overlay.attributes["aria-hidden"], "true");
  assert.equal(overlay.hidden, true);
  assert.equal(compositor.active, false);
  assert.equal(compositor.overlay, overlay);
  // Disabled tiers never touch WebGL.
  assert.equal(compositor.present(GRADE), false);
  assert.equal(overlay.contextRequests, 0);
});

test("on high tier the finished frame is uploaded, bloomed, and composited", () => {
  const gl = fakeGl();
  const { compositor, source, overlay } = setup(gl);
  compositor.setEnabled(true);
  assert.equal(compositor.supported, true);
  assert.equal(
    compositor.present(GRADE, {
      time: 2,
      pixelRatio: 2,
      cssWidth: 400,
      cssHeight: 300,
    }),
    true,
  );
  assert.equal(compositor.active, true);
  assert.equal(overlay.hidden, false);
  assert.ok(source.classList.contains("composited"));
  assert.equal(overlay.width, 800);
  assert.equal(overlay.height, 600);
  assert.equal(overlay.style.width, "400px");
  assert.equal(overlay.style.height, "300px");
  const methods = gl.calls.map((call) => call.method);
  const upload = gl.calls.find(
    (call) => call.method === "texImage2D" && call.args.at(-1) === source,
  );
  assert.ok(upload, "the 2D canvas is the texture source");
  assert.equal(methods.filter((m) => m === "drawArrays").length, 2);
  assert.ok(methods.includes("generateMipmap"));
  const half = gl.calls.find(
    (call) => call.method === "viewport" && call.args[2] === 400,
  );
  assert.deepEqual(half.args, [0, 0, 400, 300]);
  // Same size next frame: the bloom target is not reallocated.
  const allocations = () =>
    gl.calls.filter(
      (call) => call.method === "texImage2D" && call.args.at(-1) === null,
    ).length;
  const before = allocations();
  compositor.present(GRADE);
  assert.equal(allocations(), before);
  source.width = 1001;
  compositor.present(GRADE);
  assert.equal(allocations(), before + 1);
  assert.equal(overlay.width, 1001);
});

test("disabling the tier or a missing grade hands the frame back to 2D", () => {
  const { compositor, source, overlay } = setup(fakeGl());
  compositor.setEnabled(true);
  compositor.present(GRADE);
  assert.equal(compositor.present(null), false);
  assert.equal(overlay.hidden, true);
  assert.equal(source.classList.contains("composited"), false);
  compositor.present(GRADE);
  compositor.setEnabled(false);
  assert.equal(compositor.active, false);
  assert.equal(overlay.hidden, true);
});

test("a degenerate source size is never composited", () => {
  const { compositor, source } = setup(fakeGl());
  compositor.setEnabled(true);
  source.width = 1;
  assert.equal(compositor.present(GRADE), false);
  assert.equal(compositor.active, false);
});

test("browsers without WebGL2 keep the Canvas 2D path", () => {
  const { compositor, source } = setup(null);
  const warnings = silenceWarnings(() => compositor.setEnabled(true));
  assert.match(warnings[0], /WebGL2 is unavailable/);
  assert.equal(compositor.supported, false);
  assert.equal(compositor.present(GRADE), false);
  assert.equal(source.classList.contains("composited"), false);
});

test("shader compile and link failures disable the compositor", () => {
  for (const options of [{ compileOk: false }, { linkOk: false }]) {
    const { compositor } = setup(fakeGl(options));
    const warnings = silenceWarnings(() => compositor.setEnabled(true));
    assert.match(warnings[0], /bad (shader|link)/);
    assert.equal(compositor.supported, false);
    assert.equal(compositor.present(GRADE), false);
  }
});

test("a lost context falls back to 2D and rebuilds once restored", () => {
  const gl = fakeGl();
  const { compositor, source, overlay } = setup(gl);
  compositor.setEnabled(true);
  compositor.present(GRADE);
  let prevented = false;
  gl.lose();
  overlay.listeners.webglcontextlost({
    preventDefault: () => (prevented = true),
  });
  assert.equal(prevented, true);
  assert.equal(compositor.active, false);
  assert.equal(source.classList.contains("composited"), false);
  assert.equal(compositor.present(GRADE), false);
  overlay.listeners.webglcontextrestored();
  const programs = gl.calls.filter((c) => c.method === "createProgram").length;
  assert.equal(compositor.present(GRADE), true);
  assert.equal(
    gl.calls.filter((c) => c.method === "createProgram").length,
    programs + 2,
  );
  // A lost context's handles are never deleted on dispose.
  gl.lose();
  compositor.dispose();
});

test("dispose releases GPU resources and removes the overlay", () => {
  const gl = fakeGl();
  const { compositor, overlay } = setup(gl);
  compositor.setEnabled(true);
  compositor.present(GRADE);
  compositor.dispose();
  const methods = gl.calls.map((call) => call.method);
  for (const method of [
    "deleteProgram",
    "deleteTexture",
    "deleteFramebuffer",
    "deleteVertexArray",
  ])
    assert.ok(methods.includes(method), method);
  assert.equal(overlay.removed, true);
  assert.equal(compositor.active, false);
  assert.equal(compositor.present(GRADE), false);
});

test("both passes darken the edges with the vignette in device pixels", () => {
  const gl = fakeGl();
  const { compositor } = setup(gl);
  compositor.setEnabled(true);
  compositor.present(GRADE, {
    pixelRatio: 2,
    vignette: vignetteShape(400, 300),
  });
  const shapes = gl.calls.filter(
    (call) =>
      call.method === "uniform4f" && call.args[0]?.uniform === "uVignette",
  );
  const tints = gl.calls.filter(
    (call) =>
      call.method === "uniform4f" && call.args[0]?.uniform === "uVignetteTint",
  );
  assert.equal(shapes.length, 2, "the bright and composite passes");
  // GL rows run upward, so the center row is measured from the bottom.
  for (const call of shapes)
    assert.deepEqual(call.args.slice(1), [400, 300, 150, 576]);
  for (const call of tints)
    assert.deepEqual(call.args.slice(1), [32 / 255, 20 / 255, 10 / 255, 0.32]);
  const resolutions = gl.calls.filter(
    (call) =>
      call.method === "uniform2f" && call.args[0]?.uniform === "uResolution",
  );
  assert.equal(resolutions.length, 2);
  for (const call of resolutions)
    assert.deepEqual(call.args.slice(1), [800, 600]);

  // Without a shape the edges stay clear.
  gl.calls.length = 0;
  compositor.present(GRADE);
  const clear = gl.calls.filter((call) => call.method === "uniform4f");
  assert.ok(clear.length >= 4);
  for (const call of clear) assert.equal(call.args.at(-1), 0);
});
