import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const [, , bundlePath, outputPath, workerPath] = process.argv;

if (!bundlePath || !outputPath) {
  throw new Error(
    "Usage: node scripts/assemble-single-html.mjs <bundle> <output> [season-worker]",
  );
}

const [html, css, javascript] = await Promise.all([
  readFile("index.html", "utf8"),
  readFile("styles.css", "utf8"),
  readFile(bundlePath, "utf8"),
]);

const stylesheetTag =
  /^(\s*)<link rel="stylesheet" href="\.\/styles\.css(?:\?[^"]*)?" \/>$/m;
const moduleTag =
  /^(\s*)<script type="module" src="\.\/src\/app\.js(?:\?[^"]*)?"><\/script>$/m;

if (!stylesheetTag.test(html) || !moduleTag.test(html)) {
  throw new Error("Could not find the expected stylesheet and module tags");
}

// Embed the menu materials and paintings in the downloadable game. Each image
// is inlined exactly once: JavaScript string literals become a shared variable,
// and stylesheet url() references read it through a custom property that the
// script sets, so an asset used in both places is not duplicated.
const assetPaths = [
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
const mimeTypes = {
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

let embeddedJavascript = javascript;
let embeddedCss = css;
const prelude = [];
for (const [index, path] of assetPaths.entries()) {
  const mime = mimeTypes[path.slice(path.lastIndexOf("."))];
  if (!mime) throw new Error(`Unsupported asset type: ${path}`);
  const data = await readFile(path);
  const dataUrl = `data:${mime};base64,${data.toString("base64")}`;
  const variable = `__embeddedAsset${index}`;
  const property = `--embedded-asset-${index}`;
  const jsReference = `"./${path}"`;
  const cssReference = `url("./${path}")`;
  const inJavascript = embeddedJavascript.includes(jsReference);
  const inCss = embeddedCss.includes(cssReference);

  if (!inJavascript && !inCss) {
    throw new Error(`Asset is not referenced by the game: ${path}`);
  }
  if (inJavascript) {
    embeddedJavascript = embeddedJavascript.replaceAll(jsReference, variable);
    prelude.push(`var ${variable} = "${dataUrl}";`);
  }
  if (inCss && inJavascript) {
    embeddedCss = embeddedCss.replaceAll(cssReference, `var(${property})`);
    prelude.push(
      `document.documentElement.style.setProperty("${property}", 'url("' + ${variable} + '")');`,
    );
  } else if (inCss) {
    embeddedCss = embeddedCss.replaceAll(cssReference, `url("${dataUrl}")`);
  }
  if (
    embeddedJavascript.includes(`./${path}`) ||
    embeddedCss.includes(`./${path}`)
  ) {
    throw new Error(`Asset has a reference that cannot be embedded: ${path}`);
  }
}
embeddedJavascript = `${prelude.join("\n")}\n${embeddedJavascript}`;

// The season worker's bundle travels as inert text, which the game turns into
// a worker when it needs one (see createSeasonWorker in src/app.js).
const workerTag = workerPath
  ? `<script type="text/plain" id="seasonWorkerSource">${(
      await readFile(workerPath, "utf8")
    ).replaceAll("</script", "<\\/script")}</script>\n`
  : "";

const packagedHtml = html
  .replace(
    stylesheetTag,
    (_, indentation) =>
      `${indentation}<style>\n${embeddedCss.replaceAll("</style", "<\\/style")}\n${indentation}</style>`,
  )
  .replace(
    moduleTag,
    (_, indentation) =>
      // Keep the module type: like the original external module, an inline
      // module runs only after the document is parsed, so the game can find
      // elements that follow the script tag in index.html.
      `${workerTag && `${indentation}${workerTag}`}${indentation}<script type="module">\n${embeddedJavascript.replaceAll("</script", "<\\/script")}\n${indentation}</script>`,
  );

await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, packagedHtml);

console.log(`Created ${outputPath}`);
