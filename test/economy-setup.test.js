import assert from "node:assert/strict";
import test from "node:test";
import { createEconomySetup } from "../src/game/economy-setup.js";
import { PORT_NAMES } from "../src/names.js";
import { goods, ports, productionChains } from "../src/world-data.js";
import { createFixture } from "./helpers/game-fixture.js";

function setup() {
  const { game } = createFixture();
  const scenarios = [];
  const economy = createEconomySetup({
    game,
    mapSeed: "economy-test",
    generateScenario: (seed) => {
      scenarios.push(seed);
      return { seed };
    },
  });
  return { game, economy, scenarios };
}

test("a new voyage's economy covers every port and good", () => {
  const { game, economy, scenarios } = setup();
  economy.initializeEconomy();
  for (const port of ports) {
    for (const key of Object.keys(goods)) {
      assert.ok(game.economy[port.name][key].target > 0);
      assert.ok([0.78, 1.04, 1.28].includes(port.bias[key]) || port.bias[key]);
    }
    for (const chain of productionChains)
      assert.ok([1.25, 0.7, 0.18].includes(port.industries[chain.id]));
    assert.ok(game.regionalEconomy[port.name]);
  }
  assert.deepEqual(scenarios, ["economy-test"]);
  assert.deepEqual(game.scenario, { seed: "economy-test" });
});

test("regional identities are fixed for the opening ports", () => {
  const { game, economy } = setup();
  economy.initializeEconomy();
  assert.equal(game.economy[PORT_NAMES.narthkel].iron.stock, 48);
  assert.equal(game.economy[PORT_NAMES.orvessaQuay].iron.stock, 15);
  assert.equal(game.economy[PORT_NAMES.kavrenQuay].silk.stock, 9);
});

test("port specifications scale labour with population and name local goods", () => {
  const { economy } = setup();
  const specs = economy.regionalPortSpecifications();
  assert.equal(specs.length, ports.length);
  for (const [index, spec] of specs.entries()) {
    assert.equal(spec.name, ports[index].name);
    assert.ok(spec.labor >= 0.7 && spec.labor <= 1.35);
    assert.ok([0, 1, 2].includes(spec.infrastructure));
    for (const key of spec.extractiveGoods) assert.ok(!goods[key].processed);
  }
});

test("prosperity sets each port's infrastructure tier", () => {
  const { economy } = setup();
  const specs = economy.regionalPortSpecifications();
  const tier = (prosperity) =>
    specs[ports.findIndex((port) => port.prosperity === prosperity)]
      ?.infrastructure;
  if (ports.some((port) => port.prosperity === "High"))
    assert.equal(tier("High"), 1);
  if (ports.some((port) => port.prosperity === "Booming"))
    assert.equal(tier("Booming"), 2);
});

test("a fresh hold is empty for every good", () => {
  const { game, economy } = setup();
  game.cargo.silk = 5;
  game.cargoLots = [{ key: "silk" }];
  economy.initializeCargoState();
  for (const key of Object.keys(goods)) {
    assert.equal(game.cargo[key], 0);
    assert.deepEqual(game.cargoCost[key], []);
  }
  assert.deepEqual(game.cargoLots, []);
});
