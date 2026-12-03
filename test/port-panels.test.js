import assert from "node:assert/strict";
import test from "node:test";
import { SHIP_CLASSES, SHIP_UPGRADES } from "../src/core/upgrades.js";
import { upgradeEffects } from "../src/ui/port-panels.js";

test("every ship class and fitting names each of its effects", () => {
  const items = [
    ...Object.values(SHIP_CLASSES),
    ...Object.values(SHIP_UPGRADES).flat(),
  ];
  for (const item of items)
    assert.doesNotMatch(upgradeEffects(item), /undefined/, item.name);
  assert.match(upgradeEffects(SHIP_CLASSES.carrack), /\+30 ft waterline/);
});
