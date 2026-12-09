// Measures the rendering work of each frame in the real game. The page runs
// its own loop (demo automation), but on a virtual display clock: every frame
// is exactly 1/hz seconds after the last however long this machine takes to
// draw it, so the per-frame workload matches that refresh rate. Canvas calls,
// canvas reallocations, and full-sheet copies are counted per frame; the
// main-thread time of each frame is measured too, but in a headless browser
// without a GPU it includes software rasterization, so compare it only
// between runs on the same machine.
import { writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { serveGame } from "./automate.mjs";
import { seasonAtDay } from "../src/core/seasons.js";

const { values } = parseArgs({
  options: {
    hz: { type: "string", default: "60" },
    frames: { type: "string", default: "300" },
    // With the default seed this starts some 20 seconds of open water
    // among islands. The merchant calls at a harbor every 5 to 30 seconds,
    // so other values may land in port.
    warmup: { type: "string", default: "190" },
    graphics: { type: "string", default: "high" },
    width: { type: "string", default: "1600" },
    height: { type: "string", default: "900" },
    seed: { type: "string", default: "baseline" },
    season: { type: "boolean", default: false },
    tasks: { type: "boolean", default: false },
    output: { type: "string", default: ".context/profile-render.json" },
    headed: { type: "boolean", default: false },
    help: { type: "boolean", default: false },
  },
});
if (values.help) {
  console.log(
    "npm run profile:render -- [--hz 60] [--frames 300] [--warmup 190] [--graphics low|medium|high] [--width 1600] [--height 900] [--seed NAME] [--season] [--tasks] [--output FILE] [--headed]\n" +
      "--warmup sails that many simulation seconds before recording. --season instead\n" +
      "sails to just before the next seasonal pigment change and records through it.\n" +
      "--tasks runs each frame as its own task, so drawing finishes and worker replies\n" +
      "arrive between frames as in the browser; --season always does. Without it every\n" +
      "frame runs in one task, which measures drawing calls more steadily.\n" +
      "The report names the scene (at sea, or docked) and counts frames behind the harbor screen.",
  );
  process.exit(0);
}
const hz = Number(values.hz);
const frameCount = Number(values.frames);
const warmup = Number(values.warmup);
if (!(hz >= 10 && hz <= 360)) throw new RangeError("hz must be 10 to 360");
if (!Number.isInteger(frameCount) || frameCount < 10)
  throw new RangeError("frames must be an integer of at least 10");
if (!(warmup >= 0)) throw new RangeError("warmup must be zero or more");
// The season worker's sheet arrives as a message, which needs a task boundary.
const tasks = values.tasks || values.season;

// Runs in the page before any game script.
function instrument(graphics) {
  localStorage.setItem("parchment-maps-graphics", graphics);
  const realNow = performance.now.bind(performance);
  const realFrame = window.requestAnimationFrame.bind(window);
  let virtual = false;
  let now = 0;
  let queue = [];
  // Within a frame the virtual clock runs at real speed, so time-budgeted
  // work (sliced chart bakes) stops when its budget is spent, as it would in
  // a browser; it stops short of the next frame's timestamp, so the clock
  // never runs backwards however long a frame really takes.
  let frameStarted = null;
  let frameLimit = 0;
  performance.now = () => {
    if (!virtual) return realNow();
    if (frameStarted === null) return now;
    return now + Math.min(realNow() - frameStarted, frameLimit);
  };
  window.requestAnimationFrame = (callback) => {
    if (!virtual) return realFrame(callback);
    queue.push(callback);
    return queue.length;
  };
  const frame = {};
  const reset = () =>
    Object.assign(frame, {
      calls: 0,
      clips: 0,
      text: 0,
      images: 0,
      resizes: 0,
      sheetCopies: 0,
    });
  reset();
  const proto = window.CanvasRenderingContext2D.prototype;
  const drawImage = proto.drawImage;
  for (const name of [
    "fill",
    "stroke",
    "clip",
    "fillRect",
    "strokeRect",
    "fillText",
    "strokeText",
    "drawImage",
    "putImageData",
    "getImageData",
  ]) {
    const original = proto[name];
    proto[name] = function (...args) {
      frame.calls++;
      if (name === "clip") frame.clips++;
      else if (name === "fillText" || name === "strokeText") frame.text++;
      else if (name === "drawImage") {
        frame.images++;
        // A copy of a whole world-sized sheet (a chart bake landing).
        if (args[0].width * args[0].height >= 8_000_000) frame.sheetCopies++;
      }
      return original.apply(this, args);
    };
  }
  for (const dimension of ["width", "height"]) {
    const descriptor = Object.getOwnPropertyDescriptor(
      window.HTMLCanvasElement.prototype,
      dimension,
    );
    Object.defineProperty(window.HTMLCanvasElement.prototype, dimension, {
      get: descriptor.get,
      set(value) {
        frame.resizes++;
        descriptor.set.call(this, value);
      },
    });
  }
  const probe = document.createElement("canvas");
  probe.width = probe.height = 1;
  const probeContext = probe.getContext("2d");
  window.__renderProfiler = {
    start() {
      virtual = true;
      now = realNow();
    },
    // With `tasks`, each frame ends its task: the browser then finishes the
    // drawing queued on every canvas and delivers messages (the season
    // worker's sheet) before the next frame, and a frame's time includes that.
    async run(count, interval, tasks) {
      const game = document.getElementById("game");
      const records = [];
      const channel = tasks ? new MessageChannel() : null;
      const nextTask = () =>
        new Promise((resolve) => {
          channel.port1.onmessage = () => resolve();
          channel.port2.postMessage(0);
        });
      for (let index = 0; index < count; index++) {
        now += interval;
        const callbacks = queue;
        queue = [];
        reset();
        const started = realNow();
        frameStarted = started;
        frameLimit = interval * 0.95;
        for (const callback of callbacks) callback(now);
        frameStarted = null;
        // Reading the frame as an image source makes the browser finish the
        // canvas work queued so far, without copying pixels back to the CPU.
        drawImage.call(probeContext, game, 0, 0, 1, 1);
        if (tasks) await nextTask();
        records.push({
          ms: realNow() - started,
          ...frame,
          // The harbor screen hides the whole world while it is shown.
          harbor:
            document.getElementById("portPanel")?.style.display === "grid",
        });
      }
      return records;
    },
  };
}

const quantile = (sorted, q) =>
  sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
function stats(list) {
  const sorted = [...list].sort((a, b) => a - b);
  return {
    mean: list.reduce((sum, value) => sum + value, 0) / list.length,
    p50: quantile(sorted, 0.5),
    p95: quantile(sorted, 0.95),
    p99: quantile(sorted, 0.99),
    max: sorted.at(-1),
  };
}

const server = await serveGame();
let browser;
try {
  browser = await chromium.launch({ headless: !values.headed });
  const context = await browser.newContext({
    viewport: { width: Number(values.width), height: Number(values.height) },
    deviceScaleFactor: 1,
    reducedMotion: "no-preference",
  });
  await context.addInitScript(instrument, values.graphics);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  const warnings = [];
  page.on("console", (message) => {
    if (message.type() === "warning" || message.type() === "error")
      warnings.push(message.text());
  });
  await page.goto(
    `${server.url}/?automation=demo&speed=1&seed=${encodeURIComponent(values.seed)}`,
  );
  await page.waitForFunction(() => window.parchmentAutomation?.version === 1, {
    timeout: 180_000,
  });
  await page.evaluate(() => window.__renderProfiler.start());
  const interval = 1000 / hz;
  let changeDay = null;
  if (values.season) {
    // Sail without drawing to shortly before the sunrise that changes the
    // chart's seasonal pigments.
    changeDay = await page.evaluate((changes) => {
      const api = window.parchmentAutomation;
      let game = api.snapshot().game;
      // A day turns over at sunrise (0.25); stop a few hours before it. Shore
      // leave can skip whole days, so a missed change falls to the next one.
      for (const target of changes) {
        if (target <= game.day) continue;
        const near = () =>
          game.day >= target ||
          (game.day === target - 1 &&
            game.timeOfDay >= 0.1 &&
            game.timeOfDay < 0.25);
        for (let ticks = 0; !near() && ticks < 30 * 3600; ticks += 5)
          game = api.step(5).game;
        if (game.day === target - 1) return target;
      }
      throw new Error("No seasonal pigment change within two years");
    }, seasonChanges());
  } else if (warmup > 0) {
    await page.evaluate(
      (ticks) => {
        const api = window.parchmentAutomation;
        for (let left = ticks; left > 0; left -= 1800)
          api.step(Math.min(1800, left));
      },
      Math.round(warmup * 30),
    );
  }
  // Half a second of display frames lets frame pacing and caches settle.
  await page.evaluate(
    ([count, step, tasks]) => window.__renderProfiler.run(count, step, tasks),
    [Math.ceil(hz / 2), interval, tasks],
  );
  // Where the ship is decides what is drawn: open water, or a harbor whose
  // screen hides the world.
  const scene = () =>
    page.evaluate(() => {
      const { currentPort, seconds } = window.parchmentAutomation.snapshot();
      return { seconds, port: currentPort };
    });
  const sceneStart = await scene();
  const records = await page.evaluate(
    ([count, step, tasks]) => window.__renderProfiler.run(count, step, tasks),
    [frameCount, interval, tasks],
  );
  const sceneEnd = await scene();
  const calls = stats(records.map((record) => record.calls));
  const ms = stats(records.map((record) => record.ms));
  const spikeLimit = calls.p50 * 2.5;
  const summary = {
    hz,
    frames: frameCount,
    graphics: values.graphics,
    viewport: `${values.width}x${values.height}`,
    taskPerFrame: tasks,
    seasonChangeDay: changeDay,
    scene: {
      start: sceneStart,
      end: sceneEnd,
      harborFrames: records.filter((record) => record.harbor).length,
    },
    canvasCallsPerFrame: calls,
    peakToMedianCalls: calls.max / calls.p50,
    spikeFrames: records.filter((r) => r.calls > spikeLimit).length,
    mainThreadMs: ms,
    canvasReallocations: records.reduce((sum, r) => sum + r.resizes, 0),
    worldSheetCopies: records.reduce((sum, r) => sum + r.sheetCopies, 0),
    slowestFrames: records
      .map((record, index) => ({ index, ...record }))
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 5),
    errors,
    warnings,
  };
  const output = resolve(values.output);
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify({ summary, records }, null, 2));
  const round = (value) => Math.round(value * 10) / 10;
  const line = (label, s) =>
    `${label.padEnd(22)} mean ${round(s.mean)}  p50 ${round(s.p50)}  p95 ${round(s.p95)}  p99 ${round(s.p99)}  max ${round(s.max)}`;
  console.log(
    `${hz} Hz, ${frameCount} frames, ${values.graphics} graphics, ${summary.viewport}` +
      (tasks ? ", one task per frame" : "") +
      (changeDay ? `, through the pigment change on day ${changeDay}` : ""),
  );
  const place = ({ port, seconds }) =>
    `${port ? `docked at ${port}` : "at sea"} (${round(seconds)} s)`;
  console.log(
    (sceneStart.port === sceneEnd.port
      ? `scene: ${place(sceneStart)} to ${round(sceneEnd.seconds)} s`
      : `scene: ${place(sceneStart)}, then ${place(sceneEnd)}`) +
      `; ${summary.scene.harborFrames} of ${frameCount} frames behind the harbor screen`,
  );
  console.log(line("canvas calls/frame", calls));
  console.log(line("main-thread ms/frame", ms));
  console.log(
    `frames over 2.5x median calls: ${summary.spikeFrames}; ` +
      `canvas reallocations: ${summary.canvasReallocations}; ` +
      `world-sheet copies: ${summary.worldSheetCopies}`,
  );
  console.log(
    "slowest frames: " +
      summary.slowestFrames
        .map(
          (r) =>
            `#${r.index} ${round(r.ms)}ms/${r.calls} calls/${r.resizes} re`,
        )
        .join(", "),
  );
  console.log(`per-frame records: ${output}`);
  if (warnings.length) console.log(`page warnings:\n${warnings.join("\n")}`);
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
  }
} finally {
  await browser?.close();
  await server.close();
}

// The days of the first two years on which the chart's pigments change.
function seasonChanges() {
  const changes = [];
  for (let day = 2; day <= 96; day++)
    if (seasonAtDay(day).key !== seasonAtDay(day - 1).key) changes.push(day);
  return changes;
}
