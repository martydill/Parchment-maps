// Opt-in switch for the experimental WebGL fog (`?webglfog=`). "1"/"on"/"true"
// enables it on hardware GPUs; "force" also enables it on software renderers,
// for profiling. Anything else, including a missing parameter, leaves it off.
export function parseWebglFogMode(value) {
  const key = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (key === "force") return "force";
  return ["1", "on", "true"].includes(key) ? "on" : "off";
}

// Software rasterizers emulate the GPU on the CPU. There, Canvas 2D is also
// software, so every WebGL frame drawn into the 2D canvas must be read back
// from the GL context, which costs far more than the Canvas 2D fog it would
// replace (measured ~7x slower in Chromium on SwiftShader).
const SOFTWARE_RENDERERS =
  /swiftshader|llvmpipe|softpipe|software|basic render driver|mesa offscreen/i;

export function isSoftwareRenderer(name) {
  return typeof name === "string" && SOFTWARE_RENDERERS.test(name);
}

export function shouldUseWebglFog(mode, rendererName) {
  if (mode === "force") return true;
  return mode === "on" && !isSoftwareRenderer(rendererName);
}
