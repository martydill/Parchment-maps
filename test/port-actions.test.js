import assert from "node:assert/strict";
import test from "node:test";
import { goods, ports } from "../src/world-data.js";
import { getTestWorld } from "./helpers/test-world.js";

const uiNames = (world) => world.effects.log.ui.map((call) => call.name);
const messages = (world) => world.effects.log.messages.map((m) => m.text);

function docked(overrides) {
  const world = getTestWorld(overrides);
  world.session.currentPort = ports[0];
  world.game.coins = 2000;
  return world;
}

test("battle honors are logged and announced", () => {
  const world = getTestWorld();
  world.announceHonors([
    { name: "Iron Keel", description: "Rammed a raider." },
    { name: "Storm Rider", description: "Outran a gale." },
  ]);
  assert.deepEqual(
    world.game.news.map((item) => item.title),
    ["Battle honor: Storm Rider", "Battle honor: Iron Keel"],
  );
  assert.deepEqual(messages(world), [
    "HONOR AWARDED · Iron Keel",
    "HONOR AWARDED · Storm Rider",
  ]);
  world.announceHonors([]);
});

test("renaming the flagship records the name and stops after punctuation", () => {
  const world = getTestWorld();
  assert.equal(world.renameFlagship("Gull"), true);
  assert.equal(world.game.flagship.name, "Gull");
  assert.equal(messages(world)[0], "She sails now as Gull.");
  world.renameFlagship("Fortune & Co.");
  assert.equal(messages(world)[1], "She sails now as Fortune & Co.");
  assert.equal(world.renameFlagship("Fortune & Co."), false);
  assert.match(messages(world)[2], /already bears/);
  assert.deepEqual(uiNames(world), [
    "renderShipPanel",
    "saveGameState",
    "renderShipPanel",
    "saveGameState",
  ]);
});

test("a refit needs a port and crowns, and charges for the new livery", () => {
  const atSea = getTestWorld();
  assert.equal(atSea.refitFlagship({ hull: "tar" }), false);
  assert.match(messages(atSea)[0], /Dock at a port/);

  const world = docked();
  assert.equal(world.refitFlagship({ hull: "tar" }), true);
  assert.ok(world.game.coins < 2000);
  assert.equal(world.game.flagship.livery.hull, "tar");
  assert.match(messages(world)[0], /^REFIT COMPLETE/);
  assert.equal(world.refitFlagship({ hull: "tar" }), false, "unchanged");
  world.game.coins = 0;
  assert.equal(world.refitFlagship({ hull: "oxblood" }), false);
  assert.match(messages(world).at(-1), /costs \d+ crowns/);
});

test("the convoy law passes only once the guild backs it", () => {
  const blocked = docked({ canPassConvoyLaw: () => false });
  blocked.passConvoyLaw();
  assert.match(messages(blocked)[0], /not yet secured/);
  assert.equal(blocked.game.laws.charter, false);

  let milestones = 0;
  const world = docked({
    canPassConvoyLaw: () => true,
    updateMilestoneCompletion: () => milestones++,
  });
  const plan = world.scenario();
  world.worldEvents.shortage.active = true;
  const relief = world.economyState(world.getPortByName(plan.port), plan.good);
  const stock = relief.stock;
  world.passConvoyLaw();
  assert.equal(world.game.laws.charter, true);
  assert.equal(world.game.milestone.lawChanged, true);
  assert.equal(world.worldEvents.shortage.active, false);
  assert.ok(relief.stock >= stock);
  assert.equal(world.game.news[0].title, `${plan.law.title} Passed`);
  assert.equal(milestones, 1);
});

test("shore leave rests the crew for crowns and passes the day", () => {
  const atSea = getTestWorld();
  assert.equal(atSea.grantShoreLeave().ok, false);

  const world = docked();
  world.game.operations.morale = 30;
  const result = world.grantShoreLeave();
  assert.equal(result.ok, true);
  assert.ok(world.game.day > 1);
  assert.ok(world.game.operations.morale > 30);
  assert.match(messages(world)[0], /^Shore leave restored the crew/);
  assert.ok(world.game.marketNotes[ports[0].name], "market remembered");
  assert.deepEqual(uiNames(world).slice(-3), [
    "renderPortSystems",
    "updateHud",
    "saveGameState",
  ]);

  const broke = docked();
  broke.game.coins = 0;
  assert.deepEqual(broke.grantShoreLeave(), {
    ok: false,
    reason: "Not enough crowns for shore leave.",
  });
});

test("shore leave reports wages that fell due ashore", () => {
  const world = docked();
  world.game.day = 7;
  world.grantShoreLeave();
  const text = messages(world).find((line) => line.startsWith("Shore leave"));
  assert.match(text, /crowns in wages and dues paid while ashore/);
});

test("cargo requirements read as a list of goods", () => {
  const world = getTestWorld();
  assert.equal(
    world.describeCargoRequirements({ grain: 3, mystery: 2 }),
    `3 ${goods.grain.name} + 2 mystery`,
  );
  assert.equal(world.describeCargoRequirements(null), "");
});

test("a crisis intervention settles the crisis and rewards standing", () => {
  const world = docked();
  const faction = world.dominantFaction(ports[0]).name;
  const standing = world.game.factionStanding[faction] || 0;
  world.resolveCrisisIntervention(
    {
      state: { active: [] },
      coins: 1500,
      template: {
        id: "famine",
        title: "Famine",
        resolvedRegional: { unrest: -5 },
      },
    },
    "Grain arrived.",
    6,
  );
  assert.equal(world.game.coins, 1500);
  assert.equal(world.game.factionStanding[faction], standing + 6);
  assert.equal(world.game.news[0].title, "Famine: intervention succeeds");
  assert.match(messages(world)[0], /^STORY ARC RESOLVED/);
  world.resolveCrisisIntervention(
    {
      state: { active: [] },
      template: { title: "Riot", resolvedRegional: { unrest: -2 } },
    },
    "Quiet.",
    1,
  );
  assert.equal(world.game.coins, 1500, "no coin change without a purse");
});

test("the voyage mentor is the most loyal officer, if any is loyal enough", () => {
  const world = getTestWorld();
  assert.equal(world.leadingVoyageMentor({ officers: [] }), null);
  const mentor = world.leadingVoyageMentor({
    officers: [
      { id: "navigator", loyalty: 75 },
      { id: "surgeon", loyalty: 90 },
      { id: "naturalist", loyalty: 40 },
    ],
  });
  assert.equal(mentor, "surgeon");
});

test("a crew voyage event repairs, stocks and lifts the crew", () => {
  const world = getTestWorld();
  const { operations } = world.game;
  operations.components.hull = 50;
  operations.provisions = 5;
  operations.morale = 40;
  world.applyCrewVoyageEvent({
    repair: { hull: 20, keelson: 5 },
    provisions: 40,
    morale: 10,
    officer: "navigator",
    officerLoyalty: 5,
    title: "Hands to the pumps",
    body: "The crew patched her.",
    roleLabel: "Deck crew",
    traitLabel: "Shipwrights",
  });
  assert.equal(operations.components.hull, 70);
  assert.equal(world.game.operations.provisions, 30);
  assert.equal(world.game.operations.morale, 50);
  assert.match(world.game.news[0].body, /Deck crew gained Shipwrights/);
  assert.equal(messages(world)[0], "CREW PROGRESSION · Shipwrights gained.");
  world.applyCrewVoyageEvent({ morale: 0, title: "t", body: "b" });
});
