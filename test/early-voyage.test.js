import assert from "node:assert/strict";
import test from "node:test";

import {
  EARLY_GRACE_DAYS,
  EARLY_GRACE_DELIVERIES,
  deferPastEarlyGrace,
  gracefulCustomsClearance,
  inEarlyVoyageGrace,
  STORYLINE_ONSET_DAYS,
  storylineOpen,
} from "../src/core/early-voyage.js";

test("the early grace ends after a few deliveries or a few days", () => {
  assert.equal(inEarlyVoyageGrace({ completedContracts: 0, day: 1 }), true);
  assert.equal(inEarlyVoyageGrace(), true);
  assert.equal(
    inEarlyVoyageGrace({
      completedContracts: EARLY_GRACE_DELIVERIES - 1,
      day: EARLY_GRACE_DAYS - 1,
    }),
    true,
  );
  assert.equal(
    inEarlyVoyageGrace({ completedContracts: EARLY_GRACE_DELIVERIES, day: 1 }),
    false,
  );
  assert.equal(
    inEarlyVoyageGrace({ completedContracts: 0, day: EARLY_GRACE_DAYS }),
    false,
  );
  // A malformed delivery count reads as none; a malformed day ends the grace.
  assert.equal(inEarlyVoyageGrace({ completedContracts: "x", day: 2 }), true);
  assert.equal(inEarlyVoyageGrace({ day: Number.NaN }), false);
});

test("waived customs admit the ship without inspection or charges", () => {
  const state = { portBans: {} };
  const clearance = gracefulCustomsClearance(state);
  assert.equal(clearance.state, state);
  assert.equal(clearance.admitted, true);
  assert.equal(clearance.inspected, false);
  assert.equal(clearance.waived, true);
  assert.deepEqual(clearance.confiscated, []);
  assert.equal(clearance.fine + clearance.remoteFee, 0);
});

test("world events are deferred past the grace period, keeping their spacing", () => {
  assert.equal(deferPastEarlyGrace(2, 2), EARLY_GRACE_DAYS);
  assert.equal(deferPastEarlyGrace(5, 2), EARLY_GRACE_DAYS + 3);
  // A schedule that already starts after the grace period is unchanged.
  assert.equal(deferPastEarlyGrace(9, EARLY_GRACE_DAYS + 1), 9);
});

test("storylines held by the grace period open on staggered days", () => {
  assert.equal(storylineOpen("officerFavors", { day: 1 }), false);
  assert.equal(
    storylineOpen("officerFavors", { day: EARLY_GRACE_DAYS }),
    false,
  );
  assert.equal(
    storylineOpen("officerFavors", { day: STORYLINE_ONSET_DAYS.officerFavors }),
    true,
  );
  assert.ok(
    STORYLINE_ONSET_DAYS.rivalSchemes > STORYLINE_ONSET_DAYS.officerFavors,
  );
  assert.equal(
    storylineOpen("rivalSchemes", { day: STORYLINE_ONSET_DAYS.officerFavors }),
    false,
  );
  // Unknown storylines open with the end of the grace period.
  assert.equal(storylineOpen("other", { day: EARLY_GRACE_DAYS }), true);
  // Deliveries end the grace early, but not the onset day.
  assert.equal(
    storylineOpen("officerFavors", { day: 3, completedContracts: 5 }),
    false,
  );
  assert.equal(
    storylineOpen("other", { day: 3, completedContracts: 5 }),
    false,
  );
  assert.equal(storylineOpen("other"), false);
});
