import assert from "node:assert/strict";
import test from "node:test";
import { NOTICE_PRIORITY, noticeKind } from "../src/core/notices.js";

test("notices are classed by what they report", () => {
  assert.equal(noticeKind("A squall is building"), "danger");
  assert.equal(noticeKind("COMMISSION LAPSED · x"), "danger");
  assert.equal(
    noticeKind("3 contracts delivered. Earned 90 crowns."),
    "delivery",
  );
  assert.equal(
    noticeKind("Urgent dispatch to Thrymmor delivered. Earned 92 crowns."),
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
