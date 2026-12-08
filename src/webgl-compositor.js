// Optional WebGL2 post-process for the finished Canvas 2D frame. The 2D canvas
// stays the source of truth (and the only path on lower tiers or without
// WebGL2): each frame it is uploaded as a texture, a half-resolution bright
// pass feeds a mip-chain bloom, and one full-screen shader composites bloom,
// sea shimmer, time-of-day grading, and paper grain onto an overlay canvas.
// Any failure — no WebGL2, a shader error, a lost context — hides the overlay
// and leaves the 2D canvas on screen.

// The chart's darkened edges, applied to every scene sample exactly as the
// Canvas 2D path paints them over the finished frame (see vignetteShape): a
// radial gradient from clear to a tint, interpolated unpremultiplied, drawn
// source-over. Done here, the vignette stays beneath the bloom and grade.
const VIGNETTE = `
uniform vec2 uResolution;
uniform vec4 uVignette;
uniform vec4 uVignetteTint;
vec3 vignette(vec3 c, vec2 uv) {
  float d = distance(uv * uResolution, uVignette.xy);
  float t = clamp((d - uVignette.z) / max(uVignette.w - uVignette.z, 1e-3), 0.0, 1.0);
  float a = uVignetteTint.a * t;
  return c * (1.0 - a) + uVignetteTint.rgb * t * a;
}
vec3 scene(vec2 uv) {
  return vignette(texture(uScene, uv).rgb, uv);
}`;

const VERTEX = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

// Soft-knee threshold on the brightest channel, favouring saturated light
// (lanterns, harbour lamps) over pale parchment of similar brightness.
const BRIGHT = `#version 300 es
precision mediump float;
uniform sampler2D uScene;
uniform float uThreshold;
${VIGNETTE}
in vec2 vUv;
out vec4 outColor;
void main() {
  vec3 c = scene(vUv);
  float peak = max(c.r, max(c.g, c.b));
  float knee = 0.12;
  float soft = clamp(peak - uThreshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee);
  float weight = max(soft, peak - uThreshold) / max(peak, 1e-4);
  float chroma = peak - min(c.r, min(c.g, c.b));
  weight *= 0.55 + 0.45 * smoothstep(0.05, 0.35, chroma) + step(0.97, peak);
  outColor = vec4(c * weight, 1.0);
}`;

const COMPOSITE = `#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform vec2 uBloomTexel;
uniform float uPixelRatio;
uniform float uTime;
uniform float uShimmer;
uniform float uBloomStrength;
uniform float uGrain;
uniform float uSaturation;
uniform float uContrast;
uniform vec3 uGain;
uniform vec3 uLift;
${VIGNETTE}
in vec2 vUv;
out vec4 outColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// The chart's sea is teal (blue over red); parchment and land are warm.
float seaMask(vec3 c) {
  return smoothstep(0.015, 0.09, c.b - c.r);
}
vec3 bloomLevel(float lod) {
  vec2 t = uBloomTexel * exp2(lod) * 0.75;
  return 0.25 * (textureLod(uBloom, vUv + vec2(t.x, t.y), lod).rgb +
                 textureLod(uBloom, vUv + vec2(-t.x, t.y), lod).rgb +
                 textureLod(uBloom, vUv + vec2(t.x, -t.y), lod).rgb +
                 textureLod(uBloom, vUv + vec2(-t.x, -t.y), lod).rgb);
}
void main() {
  vec3 base = scene(vUv);
  if (uShimmer > 0.0) {
    float sea = seaMask(base);
    if (sea > 0.0) {
      vec2 p = vUv * uResolution / uPixelRatio;
      float a = sin(p.y * 0.05 + uTime * 1.7 + sin(p.x * 0.021 + uTime * 0.6) * 1.4);
      float b = sin(p.x * 0.041 - uTime * 1.3 + sin(p.y * 0.017 - uTime * 0.5) * 1.6);
      vec2 offset = vec2(a, b) * uShimmer * uPixelRatio * sea / uResolution;
      vec3 shifted = scene(vUv + offset);
      // Only borrow from water, so coastlines and hulls never smear.
      base = mix(base, shifted, seaMask(shifted));
      base += sea * a * b * 0.012 * uShimmer;
    }
  }
  vec3 bloom = bloomLevel(1.0) * 0.32 + bloomLevel(2.0) * 0.28 +
               bloomLevel(3.0) * 0.24 + bloomLevel(4.0) * 0.16;
  vec3 c = base + bloom * uBloomStrength;
  c = c * uGain + uLift;
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(luma), c, uSaturation);
  c = (c - 0.5) * uContrast + 0.5;
  // Static paper: fine tooth plus long horizontal fibres, strongest in the
  // midtones where real paper texture shows through ink washes.
  vec2 g = gl_FragCoord.xy / uPixelRatio;
  float tooth = hash(floor(g)) - 0.5;
  float fibre = noise(g * vec2(0.06, 0.5)) - 0.5;
  float midtone = 1.0 - abs(luma * 2.0 - 1.0);
  c += (tooth * 0.6 + fibre * 0.5) * uGrain * (0.45 + 0.55 * midtone);
  outColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Compositor shader failed: ${log}`);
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
    throw new Error(`Compositor link failed: ${gl.getProgramInfoLog(program)}`);
  const uniforms = {};
  for (const name of names)
    uniforms[name] = gl.getUniformLocation(program, name);
  return { program, uniforms };
}

function makeTexture(gl, mipmapped) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MIN_FILTER,
    mipmapped ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

// `source` is the Canvas 2D element. The overlay canvas is inserted right
// after it, ignores pointer input, and is only shown while compositing.
export function createWebglCompositor(source, { document: doc } = {}) {
  const ownerDocument = doc || source.ownerDocument;
  const overlay = ownerDocument.createElement("canvas");
  overlay.id = `${source.id || "canvas"}Compositor`;
  overlay.className = "compositor-overlay";
  overlay.setAttribute("aria-hidden", "true");
  overlay.hidden = true;
  source.after(overlay);

  let gl = null;
  let resources = null;
  let enabled = false;
  let active = false;
  let lost = false;
  let failed = false;
  let bloomWidth = 0;
  let bloomHeight = 0;

  function setActive(next) {
    if (active === next) return;
    active = next;
    overlay.hidden = !next;
    source.classList.toggle("composited", next);
  }

  function release() {
    if (!gl || !resources || gl.isContextLost()) {
      resources = null;
      return;
    }
    gl.deleteProgram(resources.bright.program);
    gl.deleteProgram(resources.composite.program);
    gl.deleteTexture(resources.scene);
    gl.deleteTexture(resources.bloom);
    gl.deleteFramebuffer(resources.framebuffer);
    gl.deleteVertexArray(resources.vao);
    resources = null;
  }

  function init() {
    if (resources) return true;
    if (failed || lost) return false;
    try {
      gl =
        gl ||
        overlay.getContext("webgl2", {
          alpha: false,
          antialias: false,
          depth: false,
          stencil: false,
          premultipliedAlpha: false,
          preserveDrawingBuffer: false,
        });
      if (!gl) throw new Error("WebGL2 is unavailable");
      const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
      const vignetteUniforms = ["uResolution", "uVignette", "uVignetteTint"];
      const bright = link(gl, vertex, BRIGHT, [
        "uScene",
        "uThreshold",
        ...vignetteUniforms,
      ]);
      const composite = link(gl, vertex, COMPOSITE, [
        "uScene",
        "uBloom",
        "uBloomTexel",
        "uPixelRatio",
        "uTime",
        "uShimmer",
        "uBloomStrength",
        "uGrain",
        "uSaturation",
        "uContrast",
        "uGain",
        "uLift",
        ...vignetteUniforms,
      ]);
      gl.deleteShader(vertex);
      resources = {
        bright,
        composite,
        scene: makeTexture(gl, false),
        bloom: makeTexture(gl, true),
        framebuffer: gl.createFramebuffer(),
        // WebGL2 requires a bound VAO even though the triangle is generated
        // from gl_VertexID.
        vao: gl.createVertexArray(),
      };
      bloomWidth = 0;
      bloomHeight = 0;
      return true;
    } catch (error) {
      console.warn("WebGL compositor disabled:", error.message);
      failed = true;
      release();
      setActive(false);
      return false;
    }
  }

  function sizeTargets(width, height) {
    if (overlay.width !== width) overlay.width = width;
    if (overlay.height !== height) overlay.height = height;
    const bw = Math.max(1, Math.ceil(width / 2));
    const bh = Math.max(1, Math.ceil(height / 2));
    if (bw === bloomWidth && bh === bloomHeight) return;
    bloomWidth = bw;
    bloomHeight = bh;
    gl.bindTexture(gl.TEXTURE_2D, resources.bloom);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      bw,
      bh,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, resources.framebuffer);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      resources.bloom,
      0,
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // Uploads the vignette in device pixels; y runs up in GL, and the scene
  // texture is flipped to match. Without a shape the edges stay clear.
  function setVignette(uniforms, shape, pixelRatio, height) {
    gl.uniform4f(
      uniforms.uVignette,
      (shape?.x ?? 0) * pixelRatio,
      height - (shape?.y ?? 0) * pixelRatio,
      (shape?.inner ?? 0) * pixelRatio,
      (shape?.outer ?? 0) * pixelRatio,
    );
    const [r, g, b] = shape?.color ?? [0, 0, 0];
    gl.uniform4f(
      uniforms.uVignetteTint,
      r / 255,
      g / 255,
      b / 255,
      shape?.alpha ?? 0,
    );
  }

  overlay.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    lost = true;
    resources = null;
    setActive(false);
  });
  overlay.addEventListener("webglcontextrestored", () => {
    lost = false;
  });

  return {
    overlay,
    get active() {
      return active;
    },
    // False once WebGL2 or the shaders have failed; the 2D path remains.
    get supported() {
      return !failed;
    },
    setEnabled(next) {
      enabled = Boolean(next);
      // Initialise eagerly so `supported` is accurate for the settings text.
      if (enabled) init();
      else setActive(false);
    },
    // Composites the source canvas's current contents. Returns whether the
    // overlay now shows the frame; on false the 2D canvas is visible instead.
    // `vignette` is a vignetteShape() in CSS pixels, darkening the edges
    // beneath the grade.
    present(
      grade,
      { time = 0, pixelRatio = 1, cssWidth, cssHeight, vignette } = {},
    ) {
      if (!enabled || !grade || !init()) {
        setActive(false);
        return false;
      }
      const width = source.width;
      const height = source.height;
      if (width < 2 || height < 2) {
        setActive(false);
        return false;
      }
      sizeTargets(width, height);
      if (cssWidth) overlay.style.width = `${cssWidth}px`;
      if (cssHeight) overlay.style.height = `${cssHeight}px`;
      const { bright, composite, scene, bloom, framebuffer, vao } = resources;
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, scene);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        source,
      );

      // Bright pass at half resolution; with an exact 2:1 ratio each bilinear
      // tap averages a 2×2 block, so lone lantern pixels are not skipped.
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.viewport(0, 0, bloomWidth, bloomHeight);
      gl.useProgram(bright.program);
      gl.uniform1i(bright.uniforms.uScene, 0);
      gl.uniform1f(bright.uniforms.uThreshold, grade.bloomThreshold);
      gl.uniform2f(bright.uniforms.uResolution, width, height);
      setVignette(bright.uniforms, vignette, pixelRatio, height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, bloom);
      gl.generateMipmap(gl.TEXTURE_2D);

      gl.viewport(0, 0, width, height);
      gl.useProgram(composite.program);
      const u = composite.uniforms;
      gl.uniform1i(u.uScene, 0);
      gl.uniform1i(u.uBloom, 1);
      gl.uniform2f(u.uResolution, width, height);
      gl.uniform2f(u.uBloomTexel, 1 / bloomWidth, 1 / bloomHeight);
      gl.uniform1f(u.uPixelRatio, Math.max(0.25, pixelRatio));
      gl.uniform1f(u.uTime, time);
      gl.uniform1f(u.uShimmer, grade.shimmer);
      gl.uniform1f(u.uBloomStrength, grade.bloomStrength);
      gl.uniform1f(u.uGrain, grade.grain);
      gl.uniform1f(u.uSaturation, grade.saturation);
      gl.uniform1f(u.uContrast, grade.contrast);
      gl.uniform3fv(u.uGain, grade.gain);
      gl.uniform3fv(u.uLift, grade.lift);
      setVignette(u, vignette, pixelRatio, height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      setActive(true);
      return true;
    },
    dispose() {
      enabled = false;
      setActive(false);
      release();
      overlay.remove();
    },
  };
}
