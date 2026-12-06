# Repository Guide

## Project overview

Parchment Maps is a dependency-free, browser-based merchant sailing game. It is implemented with HTML, CSS, JavaScript ES modules, and the Canvas
2D API. The application does not use a build step or a front-end framework.

## Important paths

- `index.html` contains the application shell, HUD, dialogs, and panels.
- `styles.css` contains all visual styling and responsive behavior.
- `src/app.js` owns browser integration, rendering, input, world data, and the
  main game loop.
- `src/core/` contains reusable game-domain modules. Keep logic here when it
  can be independent of the DOM and Canvas APIs.
- `test/` contains Node.js tests for the matching modules in `src/core/`.
- `eslint.config.js` contains the JavaScript lint configuration.

## Development commands

Run commands from the repository root:

- `npm test` runs the complete Node.js test suite.
- `npm run test:coverage` runs the tests and requires 95% line, function, and
  branch coverage for `src/core/*.js`.
- `npm run lint` checks JavaScript with ESLint.
- `npm run format` formats the repository with Prettier.
- `npm run format:check` verifies formatting without changing files.

There is no development-server dependency. To exercise the application in a
browser, serve the repository root with any static HTTP server rather than
opening `index.html` directly, because the application uses ES modules. For
example:

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

## Headless voyages and developer tools

Run a self-playing headless voyage with `npm run automate -- --seconds 180`.
See [automated voyages](./docs/automation.md) for setup, reproducible tuning
runs, the browser control API, and demo recording.

Profile rendering with `npm run profile:render`. See
[rendering performance](./docs/rendering-performance.md) for the method, the
baseline results, and the experimental WebGL fog (`?webglfog=1`).

Developer tools (encounter spawning, weather, time of day, ship type) are hidden
during ordinary play. Open the game with `?debug` to show the Debug button; the
choice is remembered until you open it with `?debug=0`.

## Change guidelines

- Use modern JavaScript and ES module `import`/`export` syntax.
- Do not add a framework or runtime dependency unless the task explicitly
  requires it.
- Keep deterministic calculations and state transitions in `src/core/`; keep
  DOM access, Canvas drawing, and event wiring in `src/app.js`.
- Preserve save compatibility when changing persisted state. Add normalization
  or migration behavior for fields that may be absent from older saves.
- Account for the horizontally wrapping world when changing navigation,
  distances, routes, visibility, or camera behavior.
- Keep mouse, touch, and keyboard controls working when changing interaction
  code.
- Match each core behavior change with focused tests in `test/`, including
  boundary cases and failure paths.
- Do not edit generated coverage output or commit local server artifacts.

## Required validation

For every code change, run the formatter, linter, and tests before committing:

```sh
npm run format
npm run lint
npm test
npm run test:coverage
```

When a change touches `src/app.js`, `src/automation.js`, `index.html`, or
`styles.css`, also run the browser checks. They drive the real game in
Chromium and catch runtime errors that the Node.js tests cannot reach, such
as a crash while docking. They need the `playwright` package installed.

```sh
npm run test:gameplay
npm run test:ui
npm run test:automation
```
