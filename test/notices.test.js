import assert from "node:assert/strict";
import test from "node:test";
import {
  NOTICE_PRIORITY,
  NOTICE_REARM_SECONDS,
  createNoticeGates,
  fireNoticeGate,
  noticeKind,
  tickNoticeGate,
} from "../src/core/notices.js";

test("notices are classed by what they report", () => {
  assert.equal(noticeKind("A squall is building"), "danger");
  assert.equal(noticeKind("COMMISSION LAPSED · x"), "danger");
  assert.equal(noticeKind("AGROUND · The keel scrapes the shoal"), "danger");
  assert.equal(
    noticeKind("3 contracts delivered. Earned 90 crowns."),
    "delivery",
  );
  assert.equal(
    noticeKind("Urgent dispatch to Thrymmor delivered. Earned 92 crowns."),
    "delivery",
  );
  assert.equal(
    noticeKind(
      "Cargo to Mirelune delivered late. Paid 33 crowns, a reduced fee.",
    ),
    "delivery",
  );
  assert.equal(
    noticeKind(
      "Fish to Thrymmor spoiled in the hold and was refused without payment.",
    ),
    "delivery",
  );
  assert.equal(noticeKind("DISCOVERY · A reef"), "discovery");
  assert.equal(
    noticeKind("PORT NEWS: Kavren Quay is suffering a shortage of salt."),
    "normal",
  );
  assert.equal(noticeKind(undefined), "normal");
});

test("delivery confirmations outrank port news", () => {
  assert.ok(NOTICE_PRIORITY.delivery > NOTICE_PRIORITY.normal);
  assert.ok(NOTICE_PRIORITY.danger > NOTICE_PRIORITY.discovery);
});

test("a repeating warning shows once per incident and rearms after quiet", () => {
  let { shallows: gate } = createNoticeGates();
  let fired = fireNoticeGate(gate);
  assert.equal(fired.show, true);
  gate = fired.gate;
  // Still pressed against the coast: no repeat.
  gate = tickNoticeGate(gate, 1);
  fired = fireNoticeGate(gate);
  assert.equal(fired.show, false);
  gate = fired.gate;
  // Clear, but not for long enough.
  gate = tickNoticeGate(gate, NOTICE_REARM_SECONDS - 1);
  assert.equal(fireNoticeGate(gate).show, false);
  // Clear for the full spell: armed again.
  gate = tickNoticeGate(gate, 1);
  assert.equal(gate.armed, true);
  // A negative step never counts as quiet time.
  assert.equal(tickNoticeGate({ armed: false, quietFor: 0 }, -5).quietFor, 0);
});

test("a warning held back by the screen stays armed", () => {
  const gate = createNoticeGates().edge;
  const held = fireNoticeGate(gate, false);
  assert.equal(held.show, false);
  assert.equal(held.gate.armed, true);
  assert.equal(fireNoticeGate(held.gate).show, true);
});
