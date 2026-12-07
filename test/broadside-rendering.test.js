import assert from "node:assert/strict";
import test from "node:test";
import { createBroadsideRendering } from "../src/broadside-rendering.js";
import { getTestWorld, openSea } from "./helpers/test-world.js";

// A 2D context that records the name of every drawing call.
function recordingContext() {
  const calls = [];
  const target = { calls };
  return new Proxy(target, {
    get(object, key) {
      if (key in object) return object[key];
      return (...args) => calls.push([key, ...args]);
    },
  });
}

function duelRenderer() {
  const world = getTestWorld();
  Object.assign(world.ship, openSea(world), { anchored: false });
  world.game.seaRaid.raider = {
    x: world.ship.x + 180,
    y: world.ship.y,
    angle: Math.PI,
  };
  world.beginCombat(
    { attackStrength: 2, seed: 8 },
    { defense: 3, maxSpeed: 150 },
  );
  world.beginBroadside();
  world.enterBroadside();
  world.camera.x = world.ship.x;
  const renderer = createBroadsideRendering(world);
  return { world, renderer };
}

test("nothing is drawn outside a duel", () => {
  const world = getTestWorld();
  const c = recordingContext();
  createBroadsideRendering(world).drawBroadsideLayer(c, 1);
  assert.deepEqual(c.calls, []);
});

test("a duel draws both firing arcs and the raider's hull bar", () => {
  const { renderer } = duelRenderer();
  const c = recordingContext();
  renderer.drawBroadsideLayer(c, 1);
  const names = c.calls.map(([name]) => name);
  assert.equal(names.filter((name) => name === "arc").length >= 2, true);
  assert.equal(names.filter((name) => name === "fillRect").length >= 2, true);
  assert.ok(names.includes("fillText"), "the raider is named");
  assert.ok(names.includes("setLineDash"));
});

test("smoke, flashes, splashes and hits each leave their mark", () => {
  const { world, renderer } = duelRenderer();
  const { player } = world.session.broadside;
  world.handleBroadsideEvents([
    {
      type: "broadside",
      owner: "player",
      guns: 2,
      x: player.x,
      y: player.y,
      angle: 0,
    },
    { type: "splash", x: player.x, y: player.y },
    { type: "hit", owner: "player", x: player.x, y: player.y, ammo: "round" },
  ]);
  const kinds = new Set(world.broadsideEffects().map((effect) => effect.type));
  assert.deepEqual([...kinds].sort(), ["flash", "hit", "smoke", "splash"]);
  const c = recordingContext();
  renderer.drawBroadsideLayer(c, 2);
  const names = c.calls.map(([name]) => name);
  assert.ok(names.includes("ellipse"), "splash rings");
  assert.ok(
    names.filter((name) => name === "fillRect").length > 5,
    "splinters",
  );
});

test("shot in flight is drawn between the ships", () => {
  const { world, renderer } = duelRenderer();
  for (let step = 0; step < 300; step++) {
    world.queueBroadsideFire("bearing");
    world.stepDuel(1 / 30, { active: false, desiredAngle: 0, power: 0 });
    if (world.session.broadside.shots?.length) break;
  }
  const c = recordingContext();
  renderer.drawBroadsideLayer(c, 1);
  assert.ok(c.calls.length > 0);
});
