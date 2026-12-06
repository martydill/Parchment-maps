// Profiles the real game's render() in Chromium. Each configuration loads a
// seeded automation voyage, sails it for a while, then times a fixed run of
// rendered frames and records a V8 CPU profile of them. The report lists the
// per-frame cost and the functions with the largest inclusive time.
//
//   npm run profile:render -- --frames 180 --output .context/render-profile
//   npm run profile:render -- --configs high,high+glfog
//
// A config is a graphics tier, optionally with "+webgl" (the WebGL
// compositor) and/or "+glfog" (the experimental WebGL fog, forced on even
// with a software GPU via ?webglfog=force).
//
// For numbers from a real graphics card, run it on a desktop with a window:
//
//   npm run profile:render -- --headed --channel chrome --configs high,high+glfog
//
// "record" times only the main-thread work of render(): JavaScript plus the
// Canvas 2D calls being recorded. "flush" also waits for the canvas to be
// rasterized by reading back one pixel, which includes GPU-process work. In a
// headless container the GPU is SwiftShader (a CPU emulation), so treat flush
// timings as relative, not as what a player's graphics card would take.
import { mkdir, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { serveGame } from "./automate.mjs";

const { values } = parseArgs({
  options: {
    frames: { type: "string", default: "180" },
    seed: { type: "string", default: "baseline" },
    sail: { type: "string", default: "40" },
    width: { type: "string", default: "1440" },
    height: { type: "string", default: "900" },
    top: { type: "string", default: "25" },
    configs: {
      type: "string",
      default: "low,medium,high,high+glfog,high+webgl",
    },
    output: { type: "string", default: ".context/render-profile" },
    headed: { type: "boolean", default: false },
    channel: { type: "string" },
  },
});
const frames = Number(values.frames);
const sailSeconds = Number(values.sail);
const viewport = { width: Number(values.width), height: Number(values.height) };
const output = resolve(values.output);

// Inclusive ("total") and exclusive ("self") milliseconds per function. A
// function that recurses is counted once per sample.
export function summarizeProfile(profile) {
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
  const parents = new Map();
  for (const node of profile.nodes)
    for (const child of node.children || []) parents.set(child, node.id);
  const keyOf = (node) => {
    const { functionName, url, lineNumber } = node.callFrame;
    const file = url ? basename(new URL(url).pathname) : "";
    return `${functionName || "(anonymous)"} ${file}${file ? `:${lineNumber + 1}` : ""}`;
  };
  const totals = new Map();
  const selfs = new Map();
  let sampled = 0;
  profile.samples.forEach((id, index) => {
    const ms = (profile.timeDeltas[index + 1] ?? 0) / 1000;
    sampled += ms;
    const leaf = nodes.get(id);
    const leafKey = keyOf(leaf);
    selfs.set(leafKey, (selfs.get(leafKey) || 0) + ms);
    const seen = new Set();
    for (
      let current = id;
      current !== undefined;
      current = parents.get(current)
    ) {
      const key = keyOf(nodes.get(current));
      if (seen.has(key)) continue;
      seen.add(key);
      totals.set(key, (totals.get(key) || 0) + ms);
    }
  });
  return { sampled, totals, selfs };
}

const percentile = (sorted, p) =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];

function stats(times) {
  const sorted = [...times].sort((a, b) => a - b);
  const mean = times.reduce((sum, t) => sum + t, 0) / times.length;
  return {
    mean: +mean.toFixed(2),
    p50: +percentile(sorted, 0.5).toFixed(2),
    p95: +percentile(sorted, 0.95).toFixed(2),
  };
}

async function profileConfig(browser, url, config) {
  const [tier, ...extras] = config.split("+");
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    reducedMotion: "no-preference",
  });
  await context.addInitScript(
    ({ tier, webgl }) => {
      localStorage.setItem("parchment-maps-graphics", tier);
      localStorage.setItem("parchment-maps-webgl-effects", String(webgl));
    },
    { tier, webgl: extras.includes("webgl") },
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  const target = new URL(url);
  target.searchParams.set("automation", "step");
  target.searchParams.set("seed", values.seed);
  if (extras.includes("glfog")) target.searchParams.set("webglfog", "force");
  await page.goto(target.href, { waitUntil: "load" });
  await page.waitForFunction(
    () => window.parchmentAutomation?.version === 1,
    null,
    {
      timeout: 60000,
    },
  );
  // Sail out of the first harbour so the frame shows open sea and coast.
  await page.evaluate((seconds) => {
    const api = window.parchmentAutomation;
    for (let left = seconds * 30; left > 0; left -= 1800)
      api.step(Math.min(1800, left));
  }, sailSeconds);

  const run = (flush) =>
    page.evaluate(
      ({ frames, flush }) => {
        const api = window.parchmentAutomation;
        const canvas = document.getElementById("game");
        const ctx = canvas.getContext("2d");
        for (let i = 0; i < 20; i++) {
          api.step(1);
          api.render();
        }
        if (flush) ctx.getImageData(0, 0, 1, 1);
        const times = [];
        for (let i = 0; i < frames; i++) {
          api.step(1);
          const start = performance.now();
          api.render();
          if (flush) ctx.getImageData(0, 0, 1, 1);
          times.push(performance.now() - start);
        }
        return times;
      },
      { frames, flush },
    );

  const cdp = await context.newCDPSession(page);
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", { interval: 100 });
  await cdp.send("Profiler.start");
  const record = await run(false);
  const { profile } = await cdp.send("Profiler.stop");
  const flush = await run(true);
  const snapshot = await page.evaluate(() => {
    const s = window.parchmentAutomation.snapshot();
    return { seconds: s.seconds, destination: s.destination };
  });
  await page.screenshot({ path: resolve(output, `${config}.png`) });
  await writeFile(
    resolve(output, `${config}.cpuprofile`),
    JSON.stringify(profile),
  );
  await context.close();

  const { sampled, totals, selfs } = summarizeProfile(profile);
  const top = (map) =>
    [...map]
      .filter(([key]) => !key.startsWith("(") && !key.startsWith("run "))
      .sort((a, b) => b[1] - a[1])
      .slice(0, Number(values.top))
      .map(([fn, ms]) => ({
        fn,
        msPerFrame: +(ms / frames).toFixed(3),
        share: +((100 * ms) / sampled).toFixed(1),
      }));
  return {
    config,
    snapshot,
    errors,
    recordMs: stats(record),
    flushMs: stats(flush),
    inclusive: top(totals),
    self: top(selfs),
  };
}

const server = await serveGame();
const browser = await chromium.launch({
  headless: !values.headed,
  ...(values.channel ? { channel: values.channel } : {}),
});
await mkdir(output, { recursive: true });
const results = [];
try {
  const renderer = await (async () => {
    const page = await browser.newPage();
    const name = await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      const info = gl?.getExtension("WEBGL_debug_renderer_info");
      return gl
        ? gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
        : "none";
    });
    await page.close();
    return name;
  })();
  for (const config of values.configs.split(",")) {
    const result = await profileConfig(browser, server.url, config);
    results.push(result);
    console.log(
      `${config.padEnd(12)} record ${result.recordMs.mean} ms (p95 ${result.recordMs.p95})` +
        `  flush ${result.flushMs.mean} ms (p95 ${result.flushMs.p95})`,
    );
    for (const row of result.inclusive.slice(0, 12))
      console.log(
        `    ${row.msPerFrame.toFixed(2).padStart(7)} ms  ${row.share.toFixed(1).padStart(5)}%  ${row.fn}`,
      );
    if (result.errors.length) console.log("    errors:", result.errors);
  }
  await writeFile(
    resolve(output, "report.json"),
    JSON.stringify(
      { renderer, viewport, frames, sailSeconds, results },
      null,
      2,
    ),
  );
  console.log(`GPU: ${renderer}\nReport: ${resolve(output, "report.json")}`);
} finally {
  await browser.close();
  await server.close();
}
