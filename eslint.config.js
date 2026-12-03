// Globals provided by the browser (src/, plus page callbacks in scripts/) and
// by Node.js (test/, scripts/). Declaring them lets `no-undef` catch genuinely
// undeclared identifiers, such as a variable referenced outside its scope.
const runtimeGlobals = Object.fromEntries(
  [
    "DOMMatrix",
    "Event",
    "Image",
    "Path2D",
    "ResizeObserver",
    "URL",
    "URLSearchParams",
    "addEventListener",
    "clearTimeout",
    "confirm",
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
