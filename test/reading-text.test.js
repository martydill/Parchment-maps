import assert from "node:assert/strict";
import test from "node:test";
import {
  distinctBlocks,
  MIN_DEDUPLICATED_LENGTH,
  sentenceChunks,
} from "../src/core/reading-text.js";

test("sentenceChunks never splits a sentence across paragraphs", () => {
  const text =
    "The Crown grew from the port. It controls the navy and customs. " +
    "Its identity is sustained by local loyalties, practical favors, and a shared belief.";
  const chunks = sentenceChunks(text, 12);
  assert.deepEqual(chunks, [
    "The Crown grew from the port. It controls the navy and customs.",
    "Its identity is sustained by local loyalties, practical favors, and a shared belief.",
  ]);
  for (const chunk of chunks) assert.match(chunk, /[.!?]$/);
});

test("sentenceChunks keeps oversize sentences and phrase fragments whole", () => {
  const long = Array.from({ length: 50 }, (_, i) => `w${i}`).join(" ");
  assert.deepEqual(sentenceChunks(long), [long]);
  assert.deepEqual(
    sentenceChunks(
      "Fit three upgrades to establish identity. · 18 hold · 9.0 knots",
      5,
    ),
    ["Fit three upgrades to establish identity.", "· 18 hold · 9.0 knots"],
  );
  assert.deepEqual(sentenceChunks("  "), []);
  assert.deepEqual(sentenceChunks(null), []);
  assert.deepEqual(sentenceChunks("One! Two? Three…"), ["One! Two? Three…"]);
});

test("distinctBlocks removes sentences already quoted elsewhere", () => {
  const note =
    "Controls the navy, customs houses, and appointment of senior magistrates.";
  const backstory = `The Crown grew from the port. ${note} Its identity endures.`;
  const node = { nodeType: 1 };
  assert.deepEqual(distinctBlocks(["Law", note, backstory, node, "", null]), [
    "Law",
    backstory,
    node,
  ]);
});

test("distinctBlocks keeps short figures even when they recur", () => {
  assert.ok(MIN_DEDUPLICATED_LENGTH > 10);
  assert.deepEqual(distinctBlocks(["18", "Hold 18 · 9.0 knots"]), [
    "18",
    "Hold 18 · 9.0 knots",
  ]);
  const same = "An identical sentence that repeats in full.";
  assert.deepEqual(distinctBlocks([same, same]), [same]);
});
