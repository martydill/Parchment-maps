// Globals provided by the browser (src/, plus page callbacks in scripts/), by
// its workers (src/season-sheet-worker.js), and
// by Node.js (test/, scripts/). Declaring them lets `no-undef` catch genuinely
// undeclared identifiers, such as a variable referenced outside its scope.
const runtimeGlobals = Object.fromEntries(
  [
    "Blob",
    "DOMMatrix",
    "Event",
    "Image",
    "MessageChannel",
    "OffscreenCanvas",
    "Path2D",
    "ResizeObserver",
    "URL",
    "URLSearchParams",
    "Worker",
    "addEventListener",
    "clearTimeout",
    "confirm",
    "createImageBitmap",
    "console",
    "devicePixelRatio",
    "document",
    "getComputedStyle",
    "innerHeight",
    "innerWidth",
    "localStorage",
    "location",
    "matchMedia",
    "navigator",
    "performance",
    "postMessage",
    "process",
    "requestAnimationFrame",
    "setTimeout",
    "structuredClone",
    "window",
  ].map((name) => [name, "readonly"]),
);

export default [
  {
    ignores: ["coverage/**"],
  },
  {
    files: ["**/*.js", "**/*.mjs"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: runtimeGlobals,
    },
    rules: {
      "no-undef": "error",
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
];
