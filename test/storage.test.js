import assert from "node:assert/strict";
import test from "node:test";

import { createSafeStorage } from "../src/core/storage.js";

function memoryStore() {
  const values = new Map();
  return {
    values,
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

const denied = () => {
  throw new Error("Access is denied for this document.");
};

test("safe storage passes reads and writes through to an available store", () => {
  const store = memoryStore();
  const storage = createSafeStorage(() => store);

  assert.equal(storage.persistent, true);
  assert.equal(storage.getItem("seed"), null);
  assert.equal(storage.setItem("seed", "abc"), true);
  assert.equal(store.values.get("seed"), "abc");
  assert.equal(storage.getItem("seed"), "abc");
  storage.removeItem("seed");
  assert.equal(store.values.has("seed"), false);
});

test("safe storage keeps values in memory when the store getter throws", () => {
  const storage = createSafeStorage(denied);

  assert.equal(storage.persistent, false);
  assert.equal(storage.getItem("seed"), null);
  assert.equal(storage.setItem("seed", 42), true);
  assert.equal(storage.getItem("seed"), "42");
  storage.removeItem("seed");
  assert.equal(storage.getItem("seed"), null);
});

test("safe storage falls back when the store exists but denies its first read", () => {
  const storage = createSafeStorage(() => ({
    ...memoryStore(),
    getItem: denied,
  }));

  assert.equal(storage.persistent, false);
  assert.equal(storage.setItem("graphics", "low"), true);
  assert.equal(storage.getItem("graphics"), "low");
});

test("safe storage treats a missing store as unavailable", () => {
  const storage = createSafeStorage(() => undefined);

  assert.equal(storage.persistent, false);
  assert.equal(storage.setItem("audio", "{}"), true);
  assert.equal(storage.getItem("audio"), "{}");
});

test("safe storage reports refused writes and survives later access errors", () => {
  let healthy = true;
  const store = memoryStore();
  const storage = createSafeStorage(() => ({
    getItem: (key) => (healthy ? store.getItem(key) : denied()),
    setItem: (key, value) => {
      if (value.length > 8) throw new Error("QuotaExceededError");
      if (!healthy) denied();
      store.setItem(key, value);
    },
    removeItem: (key) => (healthy ? store.removeItem(key) : denied()),
  }));

  assert.equal(storage.persistent, true);
  assert.equal(storage.setItem("save", "a long save body"), false);
  assert.equal(store.values.has("save"), false);
  assert.equal(storage.setItem("save", "short"), true);
  healthy = false;
  assert.equal(storage.getItem("save"), null);
  assert.equal(storage.setItem("save", "next"), false);
  assert.doesNotThrow(() => storage.removeItem("save"));
});
