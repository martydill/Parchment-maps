import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import test from "node:test";

const run = promisify(execFile);

const paths = [
  "assets/map-opening/table-weathered.jpg",
  "assets/map-opening/parchment-weathered.jpg",
  "assets/vessels/cutter.webp",
  "assets/vessels/sloop.webp",
  "assets/vessels/carrack.webp",
  "assets/vessels/barque.webp",
  "assets/vessels/brig.webp",
  "assets/vessels/dhow.webp",
  "assets/expeditions/scout.webp",
  "assets/expeditions/expedition.webp",
  "assets/expeditions/deep.webp",
];
const mimeFor = (path) =>
  path.endsWith(".webp") ? "image/webp" : "image/jpeg";
const occurrences = (text, fragment) => text.split(fragment).length - 1;

async function assemble(bundleSource, workerSource) {
  const directory = await mkdtemp(join(tmpdir(), "parchment-package-"));
  try {
    const bundle = join(directory, "game.js");
    const output = join(directory, "game.html");
    const worker = join(directory, "season-worker.js");
    await writeFile(bundle, bundleSource);
    if (workerSource) await writeFile(worker, workerSource);
    await run(process.execPath, [
      "scripts/assemble-single-html.mjs",
      bundle,
      output,
      ...(workerSource ? [worker] : []),
    ]);
    return await readFile(output, "utf8");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("single-file packaging embeds every image exactly once and escapes script endings", async () => {
  // The parchment is referenced twice in script and once in the stylesheet.
  const references = [...paths, paths[1]].map((path) => `./${path}`);
  const html = await assemble(
    `const materials = ${JSON.stringify(references)}; const ending = "</script>";`,
  );

  for (const path of paths) {
    const bytes = await readFile(path);
    const dataUrl = `data:${mimeFor(path)};base64,${bytes.toString("base64")}`;
    assert.equal(occurrences(html, dataUrl), 1, path);
    assert.ok(!html.includes(`./${path}`), path);
  }
  assert.ok(html.includes('const ending = "<\\/script>";'));
  assert.ok(!html.includes('src="./src/app.js'));
  assert.ok(!html.includes('href="./styles.css'));
});

test("single-file packaging shares script-embedded images with the stylesheet", async () => {
  const html = await assemble(
    `const materials = ${JSON.stringify(paths.map((path) => `./${path}`))};`,
  );
  const stylesheet = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  const script = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];

  assert.ok(stylesheet.includes("var(--embedded-asset-1)"));
  assert.ok(!stylesheet.includes("data:image/jpeg;base64,"));
  assert.ok(
    script.includes(
      `document.documentElement.style.setProperty("--embedded-asset-1", 'url("' + __embeddedAsset1 + '")');`,
    ),
  );
  assert.ok(script.includes("const materials = [__embeddedAsset0,"));
  assert.ok(
    script.indexOf("var __embeddedAsset1 = ") <
      script.indexOf("const materials"),
  );
});

test("single-file packaging inlines stylesheet-only images directly", async () => {
  const scriptPaths = paths.filter((path) => !path.includes("parchment"));
  const html = await assemble(
    `const materials = ${JSON.stringify(scriptPaths.map((path) => `./${path}`))};`,
  );
  const stylesheet = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  const paper = await readFile("assets/map-opening/parchment-weathered.jpg");

  assert.ok(
    stylesheet.includes(
      `url("data:image/jpeg;base64,${paper.toString("base64")}")`,
    ),
  );
  assert.doesNotMatch(html, /--embedded-asset-1\b/);
  assert.doesNotMatch(html, /__embeddedAsset1\b/);
});

test("single-file packaging rejects images the game never references", async () => {
  const referenced = paths.filter((path) => !path.endsWith("dhow.webp"));
  await assert.rejects(
    assemble(
      `const materials = ${JSON.stringify(referenced.map((path) => `./${path}`))};`,
    ),
    /Asset is not referenced by the game: assets\/vessels\/dhow\.webp/,
  );
});

test("single-file packaging rejects references it cannot replace", async () => {
  await assert.rejects(
    assemble(
      `const materials = ${JSON.stringify(paths.map((path) => `./${path}`))}; const stray = './assets/vessels/brig.webp';`,
    ),
    /Asset has a reference that cannot be embedded: assets\/vessels\/brig\.webp/,
  );
});

test("single-file packaging keeps the game script deferred until the page is parsed", async () => {
  // The game reads elements that follow its script tag in index.html. A classic
  // inline script would run before they exist; an inline module waits for them.
  const html = await assemble(
    `const materials = ${JSON.stringify(paths.map((path) => `./${path}`))};`,
  );

  assert.match(html, /<script type="module">\nvar __embeddedAsset/);
  assert.equal(occurrences(html, "<script>"), 0);
});

test("single-file packaging carries the season worker as inert text", async () => {
  const bundle = `const materials = ${JSON.stringify(paths.map((path) => `./${path}`))};`;
  const html = await assemble(bundle, `const end = "</script>"; bake("$&");`);
  assert.ok(
    html.includes(
      `<script type="text/plain" id="seasonWorkerSource">const end = "<\\/script>"; bake("$&");</script>`,
    ),
  );
  assert.match(html, /<script type="module">\nvar __embeddedAsset/);
  assert.doesNotMatch(await assemble(bundle), /seasonWorkerSource/);
});
