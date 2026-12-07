# Plan: shrinking `src/app.js`

`src/app.js` is 12,123 lines. It holds about 570 top-level definitions,
83 module-level `let` variables, 237 `document.getElementById` calls, and it
calls `addNews` 75 times and `showMessage` 89 times. Most domain rules already
live in `src/core/`. What remains in `app.js` is **orchestration**: code that
reads and writes the shared `game`/`ship` objects and loose `let` flags, then
reports to the player through `addNews`, `showMessage` and `playCue`. That
coupling is why the code is still there. The plan removes the coupling first
and then moves code in slices of about 300–800 lines, each with tests.

Target: `app.js` becomes a composition root of about 1,500 lines. It covers
bootstrap, module wiring, the frame loop and event-listener registration.

## Guiding conventions

| Folder                                | What goes there                                                                                       | Tests                                                                                  |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `src/core/`                           | Pure, deterministic rules (unchanged role).                                                           | Covered by the existing 95% gate.                                                      |
| `src/game/` (new)                     | Stateful game systems that mutate a `session`/`game` passed in. No DOM, no Canvas.                    | Node tests with fixture state and a recording `effects` object; added to the 95% gate. |
| `src/data/` (new)                     | Static authored tables (routes, event templates, presets).                                            | Referential-integrity tests.                                                           |
| `src/ui/` (existing)                  | DOM rendering. Split each panel into a pure `…Model(state)` function and a thin `render…(el, model)`. | Test the model functions; the browser checks cover the DOM side.                       |
| `src/render/` or `src/*-rendering.js` | Canvas drawing.                                                                                       | Fake-context tests, as the existing rendering tests do.                                |
| `src/input/` (new)                    | Keyboard, joystick, tap and drag handling. Pure gesture math goes to `src/core/`.                     | Pure parts unit-tested.                                                                |

Two enabling abstractions make every later step possible:

1. **`session` object**: one object replaces the loose module `let`s
   (`currentPort`, `nearPort`, `selectedTown`, `selectedMerchant`,
   `pendingCombat`, `broadside`, `debugPaused`, `gameStarted`, timers and
   similar). An extracted module cannot reassign a binding that `app.js` owns,
   but it can set `session.currentPort`.
2. **`effects` interface**: `{ news(title, body), notify(text, seconds),
cue(name, opts), save() }`. Game modules call this interface instead of the
   DOM or audio. `app.js` supplies the real implementation, and tests pass a
   recorder that collects calls so they can assert on messages.

Modules take dependencies explicitly, for example
`createCalendar({ game, session, world, effects })`, rather than importing
singletons. This keeps them testable without a browser.

## Phase 0: Guardrails (no behavior change)

- Record a baseline: `npm run test:gameplay`, `test:ui` and `test:automation`
  all pass, and save the output of a fixed-seed headless voyage
  (`npm run automate -- --seconds 180` with a set seed). Re-run the same voyage
  after each phase and diff the result to catch behavior drift.
- Add `src/game/*.js` to `--test-coverage-include` in `test:coverage`.
- Introduce the `session` object and the `effects` interface inside `app.js`.
  Convert the `let` globals mechanically, a few at a time, and commit each
  batch. This is the largest risk-free enabler.

## Phase 1: Static data → `src/data/` (about 650 lines, low risk)

| Move                                                            | From (line, approx.) | To                                          |
| --------------------------------------------------------------- | -------------------- | ------------------------------------------- |
| `contractRoutes`, `contractCargoNames`                          | 1414–1556            | `src/data/contract-routes.js`               |
| `eventTemplates`                                                | 1589–1696            | `src/data/world-events.js`                  |
| `merchantRoutePaths`, `merchantColors`, `merchantVesselClasses` | 1696–2040, 2216–2235 | `src/data/merchant-lanes.js`                |
| `DEBUG_DAMAGE_PRESETS`, `debugWeatherPatterns`                  | 953, 11528           | `src/data/debug-presets.js`                 |
| `ARC_STAGE_PHRASES`, `TIER_LABELS`, storage keys (`*_KEY`)      | scattered            | `src/data/labels.js`, `src/storage-keys.js` |

Tests: every port name in routes, lanes and templates exists in `world-data`.
Contract routes are symmetric where intended. Every template good is a key in
`goods`. Lanes have at least two points and stay in world bounds. Export
`merchantRoutePaths` as a factory, because the bootstrap mutates it today.

## Phase 2: World construction → `src/game/world-setup.js` (about 250 lines)

Move `transformWorldData` (759–842), lane baking and the land-crossing
invariant (2040–2097), course-planner setup, `onLand`, and the visibility land
geometry (4463–4493) into `buildWorld(mapSeed)`. It returns
`{ WORLD, ports, lands, lanes, seaField, planCourse, planEstimateCourse, onLand, … }`.

Tests: the same seed gives identical output, and different seeds give
different output. No baked lane segment crosses land, which turns today's
`console.warn` into an assertion. Ports remain in the sea field's harbor cells.

## Phase 3: Save/load → `src/game/save-game.js` (about 300 lines, high value)

`loadGameState` (4726–4944) is mostly normalization. Split it into:

- `serializeGame({ game, session, ship, … })`, which returns a plain object.
- `restoreGame(saved, { ports, goods, mapSeed, generateScenario })`, which
  returns normalized state and runs no side effects. `app.js` then applies the
  result, wipes wakes and restores the explored-map image.

Tests: commit fixture saves that represent each historical shape, including a
pre-scenario legacy save, a save without `voyageLedger` and a save in
mid-broadside. Round-trip `serialize → restore` and confirm the result is
equal. Unreadable saves go to the backup key. This test suite protects the
"preserve save compatibility" rule in AGENTS.md.

## Phase 4: Pure helpers with hidden globals (about 900 lines)

These functions only _read_ globals. Turn each one into a parameterized
function in `src/core/` or `src/game/`, and leave a one-line wrapper in
`app.js` until the call sites move:

- **Wrap geometry:** `wrapX`, `nearestWrappedX`, `wrappedDistance` and
  `worldCopiesNear` take `width`. Merge them into `core/geometry.js` if they
  duplicate it.
- **Weather and sea:** `getInterpolatedWeather`, `weatherInSeaZone`,
  `currentVisibilityKm`, `currentWeather`, `currentStormArc`,
  `stormArcPhrase`, `localCurrent` and `seamanshipBonus` go to
  `src/game/conditions.js`.
- **Ship condition:** `applyShipUpgrades`, `operationalShipStats`,
  `shipDamageState`, `passageWear`, `projectedPassageHull`,
  `hullConditionReadout`, `cargoCapacities`, `cargoCount` and
  `seaProvisionStatus` go to `src/game/ship-condition.js`.
- **Markets:** `pricingOptions`, `buyPriceFor`, `sellPriceFor`,
  `eventPriceMultiplier`, `lawPriceMultiplier`, `dynamicEventModifiers`,
  `marketAssessment`, `economyState`, `economyCondition`, `legalStatusAt` and
  `bestTradeOpportunity` go to `src/game/market.js`.
- **Routes and estimates:** `routesFrom`, `routeBetween`, `orientRoute`,
  `routeDistanceBetween`, `routeRisk`, `hostileRiskBetween`,
  `voyageEstimateFor`, `portVoyageEstimate` and `deliveryReserve` go to
  `src/game/route-planning.js`.
- **Objectives:** `objectiveFor`, `objectivePort` and the pure part of
  `followCurrentObjective` go to `src/game/objectives.js`.
- **Combat math:** `encounterRollLike`, `combatCargoValue`,
  `combatLocationAdvantage`, `combatOfficerBonus`, `combatOfficerNote`,
  `prizedCargoLot`, `combatActionOptions`, `describeCombatPreview` and
  `describeCombatConsequence` go to `src/game/combat-rules.js`.
- **Visibility and exploration:** the polygon part of
  `buildVisibilityPolygon`, `isWorldPointExplored`, `nearestKnownPort`,
  `discoveryAtPoint` and `pointCurrentlyVisible` go to
  `src/core/visibility.js`. The mask and canvas sampling stay injected.

Tests: boundary cases for each module, such as wrap-seam distances, zero
hull, an empty hold, a closed market, an unknown port and an absent law.

## Phase 5: Daily simulation → `src/game/calendar.js` (about 800 lines)

Move `runCalendarDay`, `advanceDays`, `passClockBoundaries`,
`settleElapsedTime`, `runWatchProcesses`, the voyage-time helpers
(3114–3157), `initializeWorldSchedule`, `ensureFutureEvents`,
`processWorldEventsForDay`, `processRegionalCrisesForDay`,
`processFactionWarsForDay`, `applyWarOccupation`,
`processWarRaidsForDay`, `settleHarborWorksUpkeep`, `initializeEconomy`,
`runEconomyDay`, `maybeStartShortage`, `announceFortuneTier`,
`processOfficerAmbitions`, `updateMilestoneCompletion` and `runRivalDay`
together with `applyRivalEvents`.

Every news item goes through `effects.news`. Tests run a seeded game for N days
and check:

- Wages are paid or fall into arrears on the right days.
- Shortages start and expire.
- Wars occupy ports.
- Upkeep is charged.
- The same seed produces the same news log.

## Phase 6: Player actions → `src/game/actions/*.js` (about 1,200 lines)

Each player verb becomes a function that returns `{ ok, reason }` and reports
through `effects`. Panels call these functions instead of reaching into
`app.js`.

- **`contracts-flow.js`:** `makeContractOffer`, `makeSurveyContractOffer`,
  `ensureContractOffers`, `acceptContract`, `completeSurveyContracts`,
  `surveyLeadFor`, `contractRewardFor`, `resolveContractsAtPort`,
  `revealContractDestination`.
- **`intel-flow.js`:** `makeIntelOffers`, `ensureIntelOffers`, `buyIntel`,
  `performIntelAction`, plus the rumor functions (`activeRumorLeads` through
  `checkRumorLeads`).
- **`exploration-flow.js`:** `claimDiscovery`,
  `handleDiscoveryDisposition`, `explorationHazardContext`,
  `undertakeExpedition`, `applyExpeditionAftermath`, `expeditionReport` (data
  part), `revealExplorationSurvey`.
- **`port-actions.js`:** `grantShoreLeave`, `passConvoyLaw` and
  `canPassConvoyLaw`, `renameFlagship`, `refitFlagship`,
  `shiftFactionInfluence`, `changeStanding`, `applyCrewVoyageEvent`,
  `resolveCrisisIntervention`, `rememberMarket`, plus the non-DOM half of
  `departPort` and `openPort` (docking settlement, then a view model).
- **`rival-actions.js`:** `challengeRival`, `mergeWithRival`, `answerRumor`,
  `rivalsAtDocking`, `rivalDuelStrength`.
- **`shipwreck.js` glue:** `checkFlagshipFoundering`,
  `settlePendingShipwreck`, `recordVoyageOnLeaderboard`,
  `completeLegacyCapstoneAndRecord`.

Tests for each verb: the success path, each refusal reason (not enough coins,
full hold, wrong port) and the emitted news and notices.

## Phase 7: Traffic and fleet runtime → `src/game/traffic.js` (about 500 lines)

Move `initializeMerchantShips`, `chooseMerchantCargo`,
`chooseNextMerchantLeg`, `deliverMerchantCargo`, `updateMerchantShips`,
`merchantEta`, `merchantActivityLine`, rival sighting tracking,
`fleetContext`, `updateFleetShips`, `reportFleetEvents`, the fleet route and
lay-up helpers, and `nearestVisibleMerchant`/`nearestFleetShip`. Also move the
offshore fleet plans (2133).

Tests: merchants advance along lanes across the wrap seam, deliver and pick a
new leg, and ETA stays monotonic as they sail.

## Phase 8: Underway simulation → `src/game/helm.js` and `src/game/underway.js` (about 700 lines)

Break `update(dt)` (8455–8799) into named steps:

- `steer(ship, input, edge, dt)`: pure. It covers turn, thrust, anchoring and
  edge recovery.
- `applySeaForces(ship, conditions, dt)`: current, wind and wear.
- `detectHarbor(ship, ports, session)`: dock and release hysteresis with
  `DOCK_RADIUS`/`DOCK_RELEASE_RADIUS`.
- `resolveUnderwayDanger`, `updateSeaWarning` (state part) and
  `hazardSpeedAdvice`.
- `updateSeaRaid`, `raiderSpawnWater`, `raiderOpenWater`,
  `raiderRouteToward`, `raiderEncounter` and `checkCreatureEncounters` go to
  `src/game/sea-threats.js`.

`app.js` keeps a roughly 40-line `update` that calls them in order. Tests:
anchored ship departs on input, ship cannot leave the north or south edge,
docking hysteresis, hazards at speed versus at a safe speed, raiders spawn
only in open water.

## Phase 9: Combat and broadside (about 1,100 lines)

- **`src/game/combat-session.js`:** `openCombatEncounter` (state),
  `chooseCombatAction`, `applyCombatResult`, `closeCombatEncounter` (state),
  `removeCombatCargo`.
- **`src/game/broadside-session.js`:** `startBroadside`, `enterBroadside`,
  `rememberBroadside`, `resumeSavedBroadside`, `queueBroadsideFire`,
  `selectBroadsideAmmo`, `handleBroadsideEvents`, `updateBroadside`,
  `finishBroadside`, `syncBroadsideWorld`, and the encounter-intro timing
  (`startEncounterIntro` and `finishEncounterIntro` state).
- **`src/ui/combat-panel.js`:** `renderCombatStats`, `renderCombatShips`,
  `renderCombatActions`, the tooltips, and the combat report open, close and
  guard logic.
- **`src/ui/broadside-hud.js`:** `broadsideMeters`, `updateBroadsideHud`.
- **`src/broadside-rendering.js`:** `drawBroadsideArcs`,
  `drawBroadsideLayer`, `broadsideShakeOffset`.
- **`src/encounter-audio.js`:** `unlockEncounterAudio` and the drums.

Tests: a full duel driven by a fixed RNG reaches victory, defeat and escape;
saving and resuming mid-duel works; cargo prizes are taken.

## Phase 10: Rendering (about 1,800 lines)

- `render()` (7441–7973) becomes `src/render/frame.js`. The pure
  `buildFrameScene(state, camera, quality)` returns visible ports, ships,
  labels and layer flags and goes to `src/core/`. The draw half consumes that
  scene.
- `drawDynamicTradeWorld` (6901–7255) goes to
  `src/render/trade-world-rendering.js`.
- `renderFog`, the mist, grain and horizon stamps (6745–6900),
  `punchCurrentVisibility`, `updateVisualVisibility` and
  `punchNearShoreTerrain` go to `src/render/fog-rendering.js`.
- `drawHarborLights`, `getHarborGlowStamp`, `drawNavigationalHazards`,
  `drawTradingPostFlag`, `drawPortLabels` and `drawAnimatedRoughSeas` move
  into separate `*-rendering.js` modules.
- `drawMenuPort`, `drawPortCityPlan`, `placeCityLabels` and
  `animatePortPanels` go to `src/ui/port-art-surfaces.js`.

Tests: scene-builder culling across the wrap seam, label collision inputs,
and fake-context smoke tests in the style of `test/rendering.test.js`.

## Phase 11: DOM panels and HUD (about 2,000 lines)

Pattern: `xxxModel(state) → plain object` (tested) and
`renderXxx(elements, model)` (thin).

- **Notices** (`showMessage`, queue, `placeMessage`, `hideMessage`,
  `openNoticePanel`): `src/ui/notices.js`. The placement math is pure and gets
  tests.
- **Harbor screens** (`renderHarborPresentation`, `renderHarborBrief`,
  `renderPortCity`, `renderDepartureReadiness`, `renderTownOverview`,
  `openTownDetails`/`closeTownDetails`, `openHarborService`, and the DOM half
  of `openPort`): `src/ui/harbor-screens.js`.
- **Vessel details** (`openVesselDetails`): extend
  `src/ui/vessel-inspection.js`.
- **Ledger, ship register, leaderboard, chart, menu, new-game confirm:**
  `src/ui/ledger-screen.js`, `src/ui/ship-register.js`, and existing
  `leaderboard-panel.js` / `chart-panel.js`.
- **Settings** (graphics, adaptive resolution, WebGL, audio):
  `src/ui/settings-menu.js`. Persistence logic goes to
  `src/game/preferences.js`.
- **Debug tools** (11510–11800): `src/ui/debug-menu.js`. `runDebugEncounter`
  state goes to `src/game/debug-scenarios.js`.
- **`panelContext`** (5200–5410): replace it with the `actions` modules from
  Phase 6. This removes about 200 lines of closures.

## Phase 12: Input → `src/input/` (about 500 lines)

Move keyboard handling and `HELM_KEY_FOCUS_TRAPS`, the joystick (`moveJoy`,
`endJoy`), the canvas tap-versus-drag logic (9050–9130), chart dragging,
`changeZoom`, `screenToWorld` and `readInput`.

Pure gesture math goes to `src/core/gestures.js`: tap threshold, joystick
vector and dead zone, zoom clamp, screen-to-world conversion with wrap. Mouse,
touch and keyboard each get a test, per AGENTS.md.

## Phase 13: Composition root

What remains in `app.js`:

1. Boot (seed, storage, startup profile, map opening).
2. `buildWorld`, then create the session and effects.
3. Instantiate the systems.
4. Register the UI and input modules.
5. `loop(now)` and `advanceGameFrame`.
6. Restore the save and start.

## Ordering, sizing and risk

| Order | Phase                   | Lines out | Risk   | Why this position                                      |
| ----- | ----------------------- | --------: | ------ | ------------------------------------------------------ |
| 1     | 0 Guardrails, `session` |         0 | Low    | Unblocks everything                                    |
| 2     | 1 Data                  |      ~650 | Low    | Mechanical; immediate size win                         |
| 3     | 3 Save/load             |      ~300 | Medium | Highest-value tests (save compatibility)               |
| 4     | 4 Pure helpers          |      ~900 | Low    | Later phases depend on these                           |
| 5     | 2 World setup           |      ~250 | Medium | Removes import-time side effects                       |
| 6     | 5 Calendar              |      ~800 | Medium | Most domain logic per line                             |
| 7     | 6 Actions               |    ~1,200 | Medium | Removes `panelContext`                                 |
| 8     | 7 Traffic               |      ~500 | Medium |                                                        |
| 9     | 8 Underway              |      ~700 | High   | Hot path; compare against the fixed-seed voyage        |
| 10    | 9 Combat                |    ~1,100 | High   | Many modal and focus states                            |
| 11    | 11 Panels               |    ~2,000 | Medium | DOM; rely on `test:ui`                                 |
| 12    | 10 Rendering            |    ~1,800 | Medium | Watch frame-time; avoid per-frame allocation in models |
| 13    | 12 Input, 13 Root       |      ~700 | Medium |                                                        |

Total: about 10,900 lines move out of `app.js`. Ship each phase as its own pull
request, or several for the large phases. Each pull request must pass format,
lint, `npm test`, `test:coverage`, and the three browser checks, and its
fixed-seed headless voyage must match the baseline.

## Pitfalls to watch

- **Import-time side effects.** Large parts of the file run at module load and
  depend on order (for example lane mutation in place, or `ports` being
  transformed before `portsByName`). Turn each into a factory and call it from
  the root in the same order.
- **Cache-busting query strings** (`?v=11`). New modules that `app.js`
  imports should follow the same convention, and the `npm run package` bundle
  must still build. `test/package.test.js` covers this.
- **Hot-path performance.** Keep render and update helpers free of
  per-frame object allocation. Reuse scratch objects as the current code does
  (for example `shipScreen` and `passageHullSample`).
- **Automation API** (`src/automation.js`). It reaches into app state.
  Re-point it at `session` and `game` in Phase 0 and keep `test:automation`
  green.
- **Wrapping world.** Every extracted spatial function takes the world width
  explicitly and has a seam test.

## Results

The plan has been carried out. `src/app.js` went from 12,123 lines to 3,183.
The 1,500-line target was not reached; see "What remains" below.

- **New modules:** 54 under `src/`, in `src/data/`, `src/game/`, `src/ui/`,
  `src/input/` and the rendering files.
- **New test files:** 35.
- **Tests:** the suite grew from 1,373 to 1,660 tests.
- **Coverage gate:** extended from `src/core` to `src/core`, `src/game` and
  `src/data`. Coverage is 98.6% of lines, 97.9% of branches and 98.3% of
  functions.

### How each step was checked

- The fixed-seed headless voyage (`--seed baseline --seconds 600`) produced
  sample-for-sample identical telemetry to the baseline.
- Format, lint, `npm test`, `test:coverage` and the three browser checks
  passed.
- Scripted Chromium checks compared the branch against the original checkout:
  - harbor screens
  - chart, tap and drag
  - helm joystick and keys
  - sea warnings
  - settings and debug persistence
  - tab keyboard navigation
  - combat choices and their tooltips
  - broadside duel save, resume and strike

### Deviations from the plan

- **Rendering files:** the new rendering modules (`world-rendering.js` and
  others) sit in `src/` next to the existing `*-rendering.js` files, not in a
  `src/render/` folder.
- **Vessel details:** this went to a new `src/ui/vessel-details.js` rather than
  extending `vessel-inspection.js`.
- **`panelContext`:** it was slimmed rather than removed. `panels.js` and
  `port-panels.js` now import 43 core and data names directly. The context
  still carries live state and app callbacks.
- **Modules the plan did not list:**
  - `game/arrival.js` (harbor dues, customs, passage wear and contracts on
    docking)
  - `game/sight.js` (lookout sight lines)
  - `ui/panel-wiring.js`
  - `ui/notices.js` with `core/notices.js`
  - `core/gestures.js`
- **Ordering:** phases were done roughly in the order in the table, as commits
  on one branch rather than one pull request per phase.

### What remains in `app.js`

The remaining code is mostly wiring:

- factory instantiation and the lazy arrows between modules;
- DOM event listeners that hand off to extracted modules;
- the frame loop.

It also still holds some larger blocks that could move in a later pass:

| Block                                                                          | Lines |
| ------------------------------------------------------------------------------ | ----: |
| `resize` and render-quality management                                         |  ~190 |
| broadside and combat DOM glue (`chooseCombatAction` through `finishBroadside`) |  ~150 |
| `generateScenario`                                                             |   ~80 |
| `loadParchmentTexture`                                                         |   ~80 |
| `portSeason`, `applyGraphicsProfile`, `departPort`                             |       |

Each of these mainly touches the DOM or Canvas, so moving it adds little that
unit tests can check.
