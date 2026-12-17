import assert from "node:assert/strict";
import test from "node:test";

import {
  createMerchantScenario,
  LEGACY_SCENARIO,
  legacyScenarioInProgress,
  normalizeMerchantScenario,
  replaceRestrictedScenario,
  SCENARIO_LAWS,
  scenarioCandidates,
  scenarioLawAllows,
  scenarioDailyTransfer,
  scenarioLawPriceMultiplier,
  scenarioOf,
  scenarioShortagePriceMultiplier,
  possessive,
  theFaction,
} from "../src/core/merchant-scenario.js";
import { goods, ports as worldPorts } from "../src/world-data.js";
import { currentObjective } from "../src/core/guidance.js";
import { harborSuggestion } from "../src/core/harbor-suggestion.js";
import { createGameState } from "../src/core/state.js";
import { jurisdictionLaw } from "../src/core/jurisdictions.js";
import { PORT_NAMES } from "../src/names.js";

const testGoods = {
  iron: { name: "Dwarf-forged Iron", base: 18 },
  salt: { name: "Whitecliff Salt", base: 8 },
  silk: { name: "Starweave Silk", base: 34 },
  garments: { name: "Court Garments", base: 52 },
};

function faction(name, influence) {
  return { name, influence };
}

const testPorts = [
  {
    name: "Home",
    x: 0,
    y: 0,
    factions: [faction("Crown", 40), faction("Guild", 30)],
    routes: [{ name: "The Iron Lane", to: "Forge" }],
    demand: { iron: 1.28, salt: 1.04 },
  },
  {
    name: "Forge",
    x: 100,
    y: 0,
    factions: [faction("Smiths", 50), faction("Crown", 20)],
    routes: [],
    demand: { iron: 0.78, silk: 1.28, garments: 1.28 },
  },
  {
    name: "Loom",
    x: 200,
    y: 0,
    factions: [faction("Weavers", 45), faction("Abbey", 45)],
    routes: [{ name: "Silk Road", to: "Forge and Home" }],
    demand: { silk: 0.78, salt: 1.3, garments: 0.8 },
  },
  {
    name: "Salt Pans",
    x: 900,
    y: 0,
    factions: [faction("Brine", 60)],
    routes: [],
    demand: { salt: 0.7 },
  },
  { name: "Empty", x: 50, y: 50, factions: [], routes: [], demand: {} },
];

const testLinks = [
  { a: "Home", b: "Forge" },
  { a: "Forge", b: "Loom" },
  { a: "Loom", b: "Salt Pans" },
  { a: "Home", b: "Home" },
  { a: "Home", b: "Nowhere" },
  { a: "Empty", b: "Forge" },
];

const options = {
  ports: testPorts,
  goods: testGoods,
  links: testLinks,
  homePortName: "Home",
  distance: (a, b) => Math.abs(a.x - b.x),
};

test("scenario candidates pair an importing port with a cheap linked supplier", () => {
  const candidates = scenarioCandidates(options);
  assert.deepEqual(
    candidates.map((entry) => `${entry.port}:${entry.good}`),
    ["Home:iron", "Forge:silk", "Forge:garments", "Loom:salt"],
  );
  const home = candidates[0];
  assert.deepEqual(home.suppliers, ["Forge"]);
  assert.equal(home.faction, "Crown");
  // Ties in influence settle by name so every seed reads the same ruler.
  assert.equal(candidates[3].faction, "Abbey");
  assert.deepEqual(candidates[3].suppliers, ["Salt Pans"]);
});

test("scenario suppliers must list the good on their market board", () => {
  const withMarkets = testPorts.map((port) =>
    port.name === "Forge"
      ? { ...port, market: ["silk"] }
      : port.name === "Loom"
        ? { ...port, market: ["garments"] }
        : port,
  );
  // Forge no longer sells iron; Loom sells garments but not silk. Loom's own
  // missing salt listing does not matter, since cargo sells anywhere.
  assert.deepEqual(
    scenarioCandidates({ ...options, ports: withMarkets }).map(
      (entry) => `${entry.port}:${entry.good}`,
    ),
    ["Forge:garments", "Loom:salt"],
  );
});

test("scenarios are deterministic per seed and vary across seeds", () => {
  const first = createMerchantScenario("seed-a", options);
  assert.deepEqual(createMerchantScenario("seed-a", options), first);
  const ids = new Set(
    Array.from(
      { length: 40 },
      (_, index) => createMerchantScenario(`seed-${index}`, options).id,
    ),
  );
  assert.ok(ids.size >= 4, `expected varied scenarios, got ${[...ids]}`);
  const kinds = new Set([...ids].map((id) => id.split(":")[2]));
  assert.deepEqual([...kinds].sort(), Object.keys(SCENARIO_LAWS).sort());
});

test("generated scenarios describe their shortage, faction and law", () => {
  const scenarios = Array.from({ length: 60 }, (_, index) =>
    createMerchantScenario(`s${index}`, options),
  );
  const home = scenarios.find(
    (entry) => entry.port === "Home" && entry.law.kind === "convoy",
  );
  assert.equal(home.good, "iron");
  assert.equal(home.supplier, "Forge");
  assert.equal(home.routeName, "The Iron Lane");
  assert.equal(home.law.title, "Iron Lane Convoy Charter");
  assert.equal(home.faction, "Crown");
  assert.equal(home.profitTarget, 50);
  assert.match(home.description, /Home is paying exceptional prices/);
  assert.match(home.law.effect, /Crown escorts/);

  const salt = scenarios.find((entry) => entry.good === "salt");
  assert.equal(salt.port, "Loom");
  assert.equal(salt.profitTarget, 30);
  // No named route joins the pans to the loom: the lane takes the supplier's name.
  assert.equal(salt.routeName, "");

  const forge = scenarios.find(
    (entry) => entry.port === "Forge" && entry.good === "garments",
  );
  // The cheaper supplier is preferred, and the route is found from either side.
  assert.equal(forge.supplier, "Loom");
  assert.equal(forge.routeName, "Silk Road");
  assert.ok(forge.profitTarget <= 120);

  const tariff = scenarios.find((entry) => entry.law.kind === "tariff");
  assert.match(tariff.law.title, /Free Import Act/);
  const staple = scenarios.find((entry) => entry.law.kind === "staple");
  assert.match(staple.law.title, /Staple Right/);
  const unnamed = scenarios.find(
    (entry) => entry.law.kind === "convoy" && !entry.routeName,
  );
  assert.equal(unnamed.law.title, "Salt Pans lane Convoy Charter");
});

test("scenarios favor shortages near home and fall back when the map has none", () => {
  for (let index = 0; index < 30; index += 1)
    assert.equal(
      createMerchantScenario(`n${index}`, { ...options, nearest: 1 }).port,
      "Home",
    );
  assert.equal(
    createMerchantScenario("x", { ...options, links: [] }),
    LEGACY_SCENARIO,
  );
  // An unknown home port measures from the first port; default distance is flat.
  const scenario = createMerchantScenario("x", {
    ports: testPorts,
    goods: { ...testGoods, iron: { name: "Iron" } },
    links: testLinks,
    homePortName: "Missing",
  });
  assert.ok(testPorts.some((port) => port.name === scenario.port));
});

test("the real world map supports many different scenarios", () => {
  const demand = (port) =>
    Object.fromEntries(
      Object.entries(goods).map(([key, good]) => {
        const imports = port.imports.join(" ").toLowerCase();
        const local = [...port.resources, ...port.exports]
          .join(" ")
          .toLowerCase();
        return [
          key,
          port.bias?.[key] ??
            (good.terms.some((term) => imports.includes(term))
              ? 1.28
              : good.terms.some((term) => local.includes(term))
                ? 0.78
                : 1.04),
        ];
      }),
    );
  const ports = worldPorts.map((port) => ({ ...port, demand: demand(port) }));
  const links = ports.flatMap((port) =>
    ports
      .filter((other) =>
        port.routes.some((route) => route.to.includes(other.name)),
      )
      .map((other) => ({ a: port.name, b: other.name })),
  );
  const scenarios = Array.from({ length: 50 }, (_, index) =>
    createMerchantScenario(`world-${index}`, {
      ports,
      goods,
      links,
      homePortName: ports[0].name,
      distance: (a, b) => Math.hypot(a.x - b.x, a.y - b.y),
    }),
  );
  assert.ok(new Set(scenarios.map((entry) => entry.port)).size >= 3);
  assert.ok(new Set(scenarios.map((entry) => entry.good)).size >= 3);
  assert.ok(new Set(scenarios.map((entry) => entry.faction)).size >= 3);
  for (const scenario of scenarios) {
    const port = ports.find((entry) => entry.name === scenario.port);
    assert.ok(port.factions.some((entry) => entry.name === scenario.faction));
    assert.ok(scenario.suppliers.includes(scenario.supplier));
    const dominantFaction = port.factions
      .slice()
      .sort((a, b) => b.influence - a.influence)[0].name;
    assert.ok(
      ["legal", "taxed"].includes(
        jurisdictionLaw(scenario.port, scenario.good, { dominantFaction }),
      ),
      `${scenario.port} restricts ${scenario.good}`,
    );
  }
});

test("scenarios never send the trade through a port that restricts it", () => {
  // Drazh Ovek rations grain and licenses iron; Velquorin bans coal.
  const lawPorts = [
    {
      name: PORT_NAMES.drazhOvek,
      factions: [faction("Guild", 40)],
      routes: [],
      demand: { grain: 1.3, iron: 1.3, salt: 1.3 },
    },
    {
      name: "Farm",
      factions: [faction("Grange", 40)],
      routes: [],
      demand: { grain: 0.7, iron: 0.7, salt: 0.7 },
    },
    {
      name: "Coal Town",
      factions: [faction("Miners", 40)],
      routes: [],
      demand: { coal: 1.3 },
    },
    {
      name: PORT_NAMES.velquorin,
      factions: [faction("Guild", 40)],
      routes: [],
      demand: { coal: 0.7 },
    },
  ];
  const lawGoods = {
    grain: { name: "Grain", base: 6 },
    iron: { name: "Iron", base: 18 },
    salt: { name: "Salt", base: 8 },
    coal: { name: "Coal", base: 7 },
  };
  const candidates = scenarioCandidates({
    ports: lawPorts,
    goods: lawGoods,
    links: [
      { a: PORT_NAMES.drazhOvek, b: "Farm" },
      { a: "Coal Town", b: PORT_NAMES.velquorin },
    ],
  });
  // Only salt, which Drazh Ovek leaves untaxed, survives at Drazh Ovek; and
  // Coal Town cannot be fed from a port that forbids coal.
  assert.deepEqual(
    candidates.map((entry) => `${entry.port}:${entry.good}`),
    [`${PORT_NAMES.drazhOvek}:salt`],
  );
  assert.equal(
    scenarioLawAllows(PORT_NAMES.drazhOvek, "spice", "", "port"),
    true,
  );
  assert.equal(
    scenarioLawAllows(PORT_NAMES.drazhOvek, "iron", "", "port"),
    false,
  );
  assert.equal(
    scenarioLawAllows(PORT_NAMES.drazhOvek, "iron", "", "supplier"),
    true,
  );
  assert.equal(
    scenarioLawAllows(PORT_NAMES.drazhOvek, "grain", "", "supplier"),
    false,
  );
  // A Commons majority turns a licensed good into a taxed one.
  assert.equal(
    scenarioLawAllows(PORT_NAMES.drazhOvek, "iron", "Free Commons", "port"),
    true,
  );
});

test("a saved scenario that customs would confiscate is replaced before it begins", () => {
  const restricted = {
    ...createMerchantScenario("seed-a", options),
    id: "drazh-grain",
    port: PORT_NAMES.drazhOvek,
    good: "grain",
    faction: "Guild",
  };
  const fresh = createMerchantScenario("seed-b", options);
  const replacement = () => fresh;
  assert.equal(replaceRestrictedScenario(restricted, { replacement }), fresh);
  // Once the shortage has begun the player keeps the scenario they started.
  for (const progress of [
    { savedGame: { milestone: { shortageProfit: 4 } } },
    { savedGame: { milestone: { lawChanged: true } } },
    { savedEvents: { shortage: { active: true } } },
    { savedEvents: { ironShortage: { active: true } } },
  ])
    assert.equal(
      replaceRestrictedScenario(restricted, { ...progress, replacement }),
      restricted,
    );
  // A lawful scenario, the legacy campaign and missing inputs stay as they are.
  const lawful = createMerchantScenario("seed-a", options);
  assert.equal(replaceRestrictedScenario(lawful, { replacement }), lawful);
  assert.equal(
    replaceRestrictedScenario(LEGACY_SCENARIO, { replacement }),
    LEGACY_SCENARIO,
  );
  assert.equal(replaceRestrictedScenario(restricted), restricted);
  assert.equal(replaceRestrictedScenario(null, { replacement }), null);
  assert.equal(
    replaceRestrictedScenario(restricted, { replacement: () => null }),
    restricted,
  );
});

test("saved scenarios survive normalization and invalid ones fall back", () => {
  const scenario = createMerchantScenario("seed-a", options);
  const context = {
    portNames: testPorts.map((port) => port.name),
    goodKeys: Object.keys(testGoods),
  };
  const restored = normalizeMerchantScenario(
    JSON.parse(JSON.stringify(scenario)),
    context,
  );
  assert.deepEqual(restored, scenario);

  const fallback = { id: "fallback" };
  for (const broken of [
    null,
    "text",
    { ...scenario, port: "Atlantis" },
    { ...scenario, good: "gold" },
    { ...scenario, supplier: "Atlantis" },
    { ...scenario, suppliers: "Forge" },
    { ...scenario, suppliers: ["Atlantis"] },
    { ...scenario, faction: "" },
    { ...scenario, law: null },
    { ...scenario, law: { ...scenario.law, kind: "decree" } },
    { ...scenario, law: { ...scenario.law, title: 4 } },
  ])
    assert.equal(
      normalizeMerchantScenario(broken, { ...context, fallback }),
      fallback,
    );
  assert.equal(normalizeMerchantScenario(undefined), LEGACY_SCENARIO);

  // Missing text and numbers are filled in; law numbers come from the archetype.
  const sparse = normalizeMerchantScenario(
    {
      port: scenario.port,
      good: scenario.good,
      supplier: scenario.supplier,
      suppliers: [...scenario.suppliers, "Atlantis"],
      faction: scenario.faction,
      multiplier: -1,
      profitTarget: Number.NaN,
      law: { kind: "staple", title: "Old Law", dailyTransfer: 99 },
    },
    context,
  );
  assert.deepEqual(sparse.suppliers, scenario.suppliers);
  assert.equal(sparse.id, `${scenario.port}:${scenario.good}`);
  assert.equal(sparse.goodName, scenario.good);
  assert.equal(sparse.routeName, "");
  assert.equal(sparse.multiplier, 1.72);
  assert.equal(sparse.profitTarget, 50);
  assert.equal(sparse.title, `${scenario.port} Shortage`);
  assert.equal(sparse.description, "");
  assert.equal(sparse.law.dailyTransfer, SCENARIO_LAWS.staple.dailyTransfer);
  assert.equal(sparse.law.previousTitle, "Standing Ordinance");
  assert.equal(sparse.law.previousText, "");
  assert.equal(sparse.law.effect, "");
});

test("older saves keep the iron emergency only once it has begun", () => {
  assert.equal(legacyScenarioInProgress(), false);
  assert.equal(legacyScenarioInProgress({ milestone: {} }, {}), false);
  assert.ok(legacyScenarioInProgress({ laws: { amberConvoy: true } }));
  assert.ok(legacyScenarioInProgress({ milestone: { lawChanged: true } }));
  assert.ok(
    legacyScenarioInProgress({ milestone: { shortageExploited: true } }),
  );
  assert.ok(legacyScenarioInProgress({ milestone: { shortageProfit: 4 } }));
  assert.ok(legacyScenarioInProgress({}, { ironShortage: { active: true } }));
});

test("scenario prices and transfers apply only to the scenario good and ports", () => {
  const scenario = createMerchantScenario("seed-a", options);
  const { port, supplier, good, law } = scenario;
  assert.equal(scenarioLawPriceMultiplier(scenario, false, port, good), 1);
  assert.equal(scenarioLawPriceMultiplier(scenario, true, port, "other"), 1);
  assert.equal(
    scenarioLawPriceMultiplier(scenario, true, port, good),
    law.portMultiplier,
  );
  assert.equal(
    scenarioLawPriceMultiplier(scenario, true, supplier, good),
    law.supplierMultiplier,
  );
  assert.equal(scenarioLawPriceMultiplier(scenario, true, "Far", good), 1);
  assert.equal(
    scenarioShortagePriceMultiplier(scenario, true, port, good),
    1.72,
  );
  assert.equal(scenarioShortagePriceMultiplier(scenario, false, port, good), 1);
  assert.equal(scenarioShortagePriceMultiplier(scenario, true, "Far", good), 1);
  assert.equal(scenarioShortagePriceMultiplier(scenario, true, port, "x"), 1);
  assert.equal(scenarioDailyTransfer(scenario, 40), law.dailyTransfer);
  assert.equal(scenarioDailyTransfer(scenario, 11), 1);
  assert.equal(scenarioDailyTransfer(scenario, 4), 0);
  assert.equal(scenarioDailyTransfer(scenario, undefined), 0);
});

test("scenario accessors default to the legacy campaign", () => {
  assert.equal(scenarioOf(undefined), LEGACY_SCENARIO);
  assert.equal(scenarioOf({}), LEGACY_SCENARIO);
  const scenario = createMerchantScenario("seed-a", options);
  assert.equal(scenarioOf({ scenario }), scenario);
});

test("guidance and harbor hints follow a seeded scenario", () => {
  const scenario = createMerchantScenario("seed-a", {
    ...options,
    nearest: 1,
  });
  const g = createGameState();
  g.scenario = scenario;
  g.completedContracts = 3;
  let objective = currentObjective({ game: g });
  assert.equal(objective.destination, scenario.suppliers[0]);
  assert.match(objective.detail, new RegExp(`${scenario.profitTarget} crowns`));
  g.milestone.shortageProfit = 5;
  assert.equal(currentObjective({ game: g }).destination, scenario.port);
  g.milestone.shortageExploited = true;
  objective = currentObjective({ game: g });
  assert.match(objective.title, new RegExp(scenario.faction));
  assert.equal(objective.destination, scenario.port);
  g.factionStanding[scenario.faction] = 20;
  objective = currentObjective({ game: g, currentPortName: scenario.port });
  assert.equal(objective.action, "politics");
  assert.match(objective.title, new RegExp(scenario.law.title));

  const hint = harborSuggestion(g, scenario.port, false);
  assert.equal(hint.tab, "politics");
  g.milestone.shortageExploited = false;
  g.cargo[scenario.good] = 2;
  assert.equal(harborSuggestion(g, scenario.port, true).good, scenario.good);
  g.cargo[scenario.good] = 0;
  assert.equal(
    harborSuggestion(g, scenario.port, true).port,
    scenario.suppliers[0],
  );
  // A good other than iron needs no "not Iron Ore" warning.
  g.scenario = { ...scenario, good: "salt", goodName: "Salt" };
  assert.doesNotMatch(
    harborSuggestion(g, scenario.port, true).detail,
    /Iron Ore/,
  );
  g.milestone.shortageProfit = 0;
  assert.doesNotMatch(currentObjective({ game: g }).detail, /Iron Ore/);
});

test("shortage guidance warns when customs restrict the scenario good", () => {
  const g = createGameState();
  g.completedContracts = 3;
  g.scenario = {
    ...createMerchantScenario("seed-a", options),
    port: PORT_NAMES.drazhOvek,
    good: "grain",
    goodName: "Grain",
  };
  // The standing law applies by default: Drazh Ovek rations grain.
  assert.match(
    currentObjective({ game: g }).detail,
    /Warning: .* rations grain; customs confiscate anything over 2 units/,
  );
  const detail = (status) =>
    currentObjective({ game: g, legalStatusAt: () => status }).detail;
  assert.match(detail("prohibited"), /prohibits grain; customs seize it/);
  assert.match(detail("licensed"), /requires a commodity permit/);
  assert.doesNotMatch(detail("legal"), /Warning|permit/);
  assert.doesNotMatch(detail("taxed"), /Warning|permit/);
});

test("theFaction reads a faction's name with the article it takes", () => {
  assert.equal(theFaction("Storm Captains"), "the Storm Captains");
  assert.equal(theFaction("The Ivory Crown"), "the Ivory Crown");
  assert.equal(theFaction("House Lethar"), "House Lethar");
  assert.equal(theFaction("Householders"), "the Householders");
  assert.equal(theFaction(undefined), "the ");
});

test("possessive gives a plural name ending in s the apostrophe alone", () => {
  assert.equal(possessive("the Storm Captains"), "the Storm Captains’");
  assert.equal(possessive("the Furnace Compact"), "the Furnace Compact’s");
  assert.equal(possessive("House Lethar"), "House Lethar’s");
  assert.equal(possessive(undefined), "’s");
});
