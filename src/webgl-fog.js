// Experimental WebGL2 renderer for the exploration haze (enable with
// `?webglfog=1`). It reproduces the Canvas 2D fog pass on the GPU:
//
//   wash gradient → paper grain → mist banks → minus a 14px-blurred horizon
//   mask → minus the crisp mask inside the ship's clarity radius
//
// The horizon mask itself is still drawn with Canvas 2D (polygons and the
// explored-water bitmap) and uploaded as a texture; the blur, the four
// compositing layers, and the radial clarity gradient become one separable
// blur and one full-screen shader. The result is a premultiplied-alpha canvas
// the caller draws into the frame exactly where the 2D fog canvas went.
// `render` returns false when WebGL2 is unavailable, a shader fails, or the
// context is lost, so the caller can fall back to the Canvas 2D path.
import { gaussianTaps } from "./core/blur-kernel.js";

const MAX_TAPS = 24;

const VERTEX = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

// Separable Gaussian on the mask's alpha. Textures keep the uploaded
// orientation (t = 0 is the canvas's top row) through every pass.
const BLUR = `#version 300 es
precision mediump float;
uniform sampler2D uSource;
uniform vec2 uStep;
uniform int uTaps;
uniform float uOffsets[${MAX_TAPS}];
uniform float uWeights[${MAX_TAPS}];
uniform bool uFromAlpha;
in vec2 vUv;
out vec4 outColor;
float tap(vec2 uv) {
  vec4 c = texture(uSource, uv);
  return uFromAlpha ? c.a : c.r;
}
void main() {
  float sum = tap(vUv) * uWeights[0];
  for (int i = 1; i < ${MAX_TAPS}; i++) {
    if (i >= uTaps) break;
    vec2 d = uStep * uOffsets[i];
    sum += (tap(vUv + d) + tap(vUv - d)) * uWeights[i];
  }
  outColor = vec4(sum, 0.0, 0.0, 1.0);
}`;

const COMPOSITE = `#version 300 es
precision highp float;
uniform sampler2D uMask;
uniform sampler2D uBlurred;
uniform sampler2D uGrain;
uniform sampler2D uMist;
uniform vec2 uCss;
uniform vec4 uWash0;
uniform vec4 uWash1;
uniform vec4 uWash2;
uniform float uWashMid;
uniform float uGrainAlpha;
uniform vec4 uMistRect;
uniform bool uMistOn;
uniform vec2 uShip;
uniform float uClarityRadius;
in vec2 vUv;
out vec4 outColor;

vec4 over(vec4 dst, vec4 src) {
  return src + dst * (1.0 - src.a);
}
void main() {
  vec2 tc = vec2(vUv.x, 1.0 - vUv.y);
  vec2 css = tc * uCss;
  float y = tc.y;
  vec4 wash = y < uWashMid
    ? mix(uWash0, uWash1, y / uWashMid)
    : mix(uWash1, uWash2, (y - uWashMid) / (1.0 - uWashMid));
  vec4 color = vec4(wash.rgb * wash.a, wash.a);
  if (uGrainAlpha > 0.0)
    color = over(color, texture(uGrain, css / 128.0) * uGrainAlpha);
  if (uMistOn) {
    vec2 m = (css - uMistRect.xy) / uMistRect.zw;
    if (all(greaterThanEqual(m, vec2(0.0))) && all(lessThanEqual(m, vec2(1.0))))
      color = over(color, texture(uMist, m));
  }
  // destination-out with the feathered horizon.
  color *= 1.0 - texture(uBlurred, tc).r;
  // destination-out with the crisp mask, bounded by the clarity gradient
  // (stops 0 → .85, .38 → .65, 1 → 0).
  float r = length(css - uShip) / max(uClarityRadius, 1e-3);
  float clarity = r < 0.38
    ? mix(0.85, 0.65, r / 0.38)
    : mix(0.65, 0.0, clamp((r - 0.38) / 0.62, 0.0, 1.0));
  color *= 1.0 - texture(uMask, tc).a * clarity;
  outColor = color;
}`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Fog shader failed: ${log}`);
  }
  return shader;
}

function link(gl, vertex, fragmentSource, names) {
  const program = gl.createProgram();
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(`Fog link failed: ${gl.getProgramInfoLog(program)}`);
  const uniforms = {};
  for (const name of names)
    uniforms[name] = gl.getUniformLocation(program, name);
  return { program, uniforms };
}

function makeTexture(gl, wrap) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return texture;
}

const color = ({ r, g, b, a }) => [r / 255, g / 255, b / 255, a];

export function createWebglFog({ document: doc = globalThis.document } = {}) {
  const canvas = doc.createElement("canvas");
  let gl = null;
  let resources = null;
  let failed = false;
  let lost = false;
  let targetWidth = 0;
  let targetHeight = 0;
  let mistVersion = -1;
  let grainSource = null;
  let kernelSigma = NaN;
  let kernel = null;

  function init() {
    if (resources) return true;
    if (failed || lost) return false;
    try {
      gl =
        gl ||
        canvas.getContext("webgl2", {
          alpha: true,
          premultipliedAlpha: true,
          antialias: false,
          depth: false,
          stencil: false,
          // The fog is reused on frames the cadence skips.
          preserveDrawingBuffer: true,
        });
      if (!gl) throw new Error("WebGL2 is unavailable");
      const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
      const blur = link(gl, vertex, BLUR, [
        "uSource",
        "uStep",
        "uTaps",
        "uOffsets",
        "uWeights",
        "uFromAlpha",
      ]);
      const composite = link(gl, vertex, COMPOSITE, [
        "uMask",
        "uBlurred",
        "uGrain",
        "uMist",
        "uCss",
        "uWash0",
        "uWash1",
        "uWash2",
        "uWashMid",
        "uGrainAlpha",
        "uMistRect",
        "uMistOn",
        "uShip",
        "uClarityRadius",
      ]);
      gl.deleteShader(vertex);
      resources = {
        blur,
        composite,
        mask: makeTexture(gl, gl.CLAMP_TO_EDGE),
        pingTexture: makeTexture(gl, gl.CLAMP_TO_EDGE),
        pongTexture: makeTexture(gl, gl.CLAMP_TO_EDGE),
        grain: makeTexture(gl, gl.REPEAT),
        mist: makeTexture(gl, gl.CLAMP_TO_EDGE),
        ping: gl.createFramebuffer(),
        pong: gl.createFramebuffer(),
        vao: gl.createVertexArray(),
      };
      targetWidth = targetHeight = 0;
      mistVersion = -1;
      grainSource = null;
      return true;
    } catch (error) {
      console.warn("WebGL fog disabled:", error.message);
      failed = true;
      resources = null;
      return false;
    }
  }

  function sizeTargets(width, height) {
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    if (width === targetWidth && height === targetHeight) return;
    targetWidth = width;
    targetHeight = height;
    for (const [texture, framebuffer] of [
      [resources.pingTexture, resources.ping],
      [resources.pongTexture, resources.pong],
    ]) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        width,
        height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null,
      );
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        texture,
        0,
      );
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function upload(texture, source) {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      source,
    );
  }

  function blurPass(source, fromAlpha, framebuffer, step) {
    const { blur } = resources;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.useProgram(blur.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, source);
    gl.uniform1i(blur.uniforms.uSource, 0);
    gl.uniform2f(blur.uniforms.uStep, step[0], step[1]);
    gl.uniform1i(blur.uniforms.uTaps, kernel.offsets.length);
    gl.uniform1fv(blur.uniforms.uOffsets, kernel.paddedOffsets);
    gl.uniform1fv(blur.uniforms.uWeights, kernel.paddedWeights);
    gl.uniform1i(blur.uniforms.uFromAlpha, fromAlpha ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  canvas.addEventListener?.("webglcontextlost", (event) => {
    event.preventDefault();
    lost = true;
    resources = null;
  });
  canvas.addEventListener?.("webglcontextrestored", () => {
    lost = false;
  });

  return {
    canvas,
    get supported() {
      return !failed;
    },
    // The GL renderer string ("" without WebGL2), for the software guard.
    get renderer() {
      if (!init()) return "";
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      return String(
        gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
      );
    },
    // Draws the fog for the current frame into `canvas` (sized like `mask`).
    // All positions are in viewport CSS pixels except `blur`, which is in
    // mask pixels like the Canvas filter it replaces.
    render({
      mask,
      cssWidth,
      cssHeight,
      wash,
      grain,
      grainAlpha = 0,
      mist,
      blur = 14,
      ship,
      clarityRadius,
    }) {
      if (!init()) return false;
      const width = mask.width;
      const height = mask.height;
      if (width < 2 || height < 2) return false;
      sizeTargets(width, height);
      if (blur !== kernelSigma) {
        kernelSigma = blur;
        const taps = gaussianTaps(blur, MAX_TAPS);
        const pad = (values) => {
          const out = new Float32Array(MAX_TAPS);
          out.set(values);
          return out;
        };
        kernel = {
          ...taps,
          paddedOffsets: pad(taps.offsets),
          paddedWeights: pad(taps.weights),
        };
      }
      const r = resources;
      gl.bindVertexArray(r.vao);
      gl.disable(gl.BLEND);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      upload(r.mask, mask);
      if (grain && grain !== grainSource) {
        grainSource = grain;
        upload(r.grain, grain);
      }
      if (mist && mist.version !== mistVersion) {
        mistVersion = mist.version;
        upload(r.mist, mist.layer);
      }

      gl.viewport(0, 0, width, height);
      blurPass(r.mask, true, r.ping, [1 / width, 0]);
      blurPass(r.pingTexture, false, r.pong, [0, 1 / height]);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      const { composite } = r;
      const u = composite.uniforms;
      gl.useProgram(composite.program);
      const units = [
        [u.uMask, r.mask],
        [u.uBlurred, r.pongTexture],
        [u.uGrain, r.grain],
        [u.uMist, r.mist],
      ];
      units.forEach(([location, texture], index) => {
        gl.activeTexture(gl.TEXTURE0 + index);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.uniform1i(location, index);
      });
      gl.uniform2f(u.uCss, cssWidth, cssHeight);
      gl.uniform4fv(u.uWash0, color(wash[0]));
      gl.uniform4fv(u.uWash1, color(wash[1]));
      gl.uniform4fv(u.uWash2, color(wash[2]));
      gl.uniform1f(u.uWashMid, wash[1].offset);
      gl.uniform1f(u.uGrainAlpha, grain ? grainAlpha : 0);
      gl.uniform1i(u.uMistOn, mist ? 1 : 0);
      if (mist)
        gl.uniform4f(u.uMistRect, mist.x, mist.y, mist.width, mist.height);
      gl.uniform2f(u.uShip, ship.x, ship.y);
      gl.uniform1f(u.uClarityRadius, clarityRadius);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      return true;
    },
  };
}
