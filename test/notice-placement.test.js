import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_QUEUED_NOTICES,
  NOTICE_MARGIN,
  dialogBandTop,
  enqueueNotice,
  headerGapPlacement,
  noticeMustWait,
} from "../src/core/notices.js";

const showing = {
  remaining: 2,
  sinceShownMs: 300,
  showing: true,
  kind: "normal",
  currentKind: "delivery",
};

test("a lesser notice waits behind a fresh, important one", () => {
  assert.equal(noticeMustWait(showing), true);
  assert.equal(noticeMustWait({ ...showing, kind: "danger" }), false);
  assert.equal(noticeMustWait({ ...showing, remaining: 0.3 }), false);
  assert.equal(noticeMustWait({ ...showing, sinceShownMs: 1600 }), false);
  assert.equal(noticeMustWait({ ...showing, showing: false }), false);
  assert.equal(
    noticeMustWait({ ...showing, kind: "normal", currentKind: "" }),
    false,
    "an unmarked notice counts as normal",
  );
  assert.equal(noticeMustWait({ ...showing, currentKind: undefined }), false);
});

test("the waiting queue is short and holds each text once", () => {
  const queue = [];
  assert.equal(enqueueNotice(queue, { text: "a", seconds: 1 }), true);
  assert.equal(enqueueNotice(queue, { text: "a", seconds: 2 }), false);
  for (let n = 0; queue.length < MAX_QUEUED_NOTICES; n++)
    enqueueNotice(queue, { text: `n${n}`, seconds: 1 });
  assert.equal(enqueueNotice(queue, { text: "late", seconds: 1 }), false);
  assert.equal(queue.length, MAX_QUEUED_NOTICES);
});

test("in a harbor header the notice sits between name and purse", () => {
  const header = { top: 10, height: 60 };
  const placed = headerGapPlacement({
    identityRight: 200,
    identityBottom: 60,
    stats: { left: 800, top: 20 },
    header,
    height: 30,
  });
  assert.deepEqual(placed, { left: 500, maxWidth: 540, top: 25 });
  const narrow = headerGapPlacement({
    identityRight: 200,
    identityBottom: 60,
    stats: { left: 430, top: 20 },
    header,
    height: 30,
  });
  assert.equal(narrow, null, "too narrow a gap");
  const wrapped = headerGapPlacement({
    identityRight: 200,
    identityBottom: 60,
    stats: { left: 800, top: 70 },
    header,
    height: 30,
  });
  assert.equal(wrapped, null, "readouts on their own row");
  const tall = headerGapPlacement({
    identityRight: 0,
    identityBottom: 60,
    stats: { left: 400, top: 0 },
    header: { top: 0, height: 10 },
    height: 40,
  });
  assert.equal(tall.top, NOTICE_MARGIN, "never above the screen's edge");
  assert.equal(tall.maxWidth, 400 - NOTICE_MARGIN * 4);
});

test("beside a dialog the notice takes the band above, else below", () => {
  const base = { height: 30, viewHeight: 800 };
  assert.equal(dialogBandTop({ ...base, paperTop: 100, paperBottom: 700 }), 35);
  assert.equal(dialogBandTop({ ...base, paperTop: 20, paperBottom: 700 }), 735);
  assert.equal(
    dialogBandTop({ ...base, paperTop: 0, paperBottom: 800 }),
    NOTICE_MARGIN,
  );
  assert.equal(
    dialogBandTop({
      height: 30,
      viewHeight: 800,
      paperTop: 42,
      paperBottom: 0,
    }),
    NOTICE_MARGIN,
  );
});
