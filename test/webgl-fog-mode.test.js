import assert from "node:assert/strict";
import test from "node:test";
import {
  isSoftwareRenderer,
  parseWebglFogMode,
  shouldUseWebglFog,
} from "../src/core/webgl-fog-mode.js";

test("the WebGL fog is off unless explicitly requested", () => {
  for (const value of [null, undefined, "", "0", "off", "yes", 1, {}])
    assert.equal(parseWebglFogMode(value), "off");
  for (const value of ["1", "on", "TRUE", " true "])
    assert.equal(parseWebglFogMode(value), "on");
  assert.equal(parseWebglFogMode("Force"), "force");
});

test("software GPU emulators are recognised by their renderer string", () => {
  for (const name of [
    "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)",
    "llvmpipe (LLVM 15.0.7, 256 bits)",
    "Microsoft Basic Render Driver",
    "Google SwiftShader",
  ])
    assert.equal(isSoftwareRenderer(name), true, name);
  for (const name of [
    "ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)",
    "ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Direct3D11 vs_5_0 ps_5_0)",
    "Adreno (TM) 740",
    "",
    undefined,
  ])
    assert.equal(isSoftwareRenderer(name), false, name);
});

test("hardware GPUs use the WebGL fog when on; force overrides the guard", () => {
  const hardware = "ANGLE (Apple, ANGLE Metal Renderer: Apple M2)";
  const software = "SwiftShader driver";
  assert.equal(shouldUseWebglFog("on", hardware), true);
  assert.equal(shouldUseWebglFog("on", software), false);
  assert.equal(shouldUseWebglFog("force", software), true);
  assert.equal(shouldUseWebglFog("off", hardware), false);
});
