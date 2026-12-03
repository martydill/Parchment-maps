// Browsers deny Web Storage to documents without a real origin: a downloaded
// game opened from Android's Downloads (a content:// URI) or a sandboxed
// frame throws a SecurityError on the first `localStorage` read. Wrap the
// store so the game still starts there, keeping values in memory for the
// session. `persistent` says whether anything will outlive the page.
export function createSafeStorage(resolveStorage) {
  let store = null;
  try {
    store = resolveStorage();
    // Some browsers hand out the object and deny the first call instead.
    store?.getItem("");
  } catch {
    store = null;
  }
  const memory = new Map();
  const persistent = Boolean(store);

  return {
    persistent,
    getItem(key) {
      if (!store) return memory.has(key) ? memory.get(key) : null;
      try {
        return store.getItem(key);
      } catch {
        return null;
      }
    },
    // Returns false when the value could not be stored, e.g. a full quota.
    setItem(key, value) {
      if (!store) {
        memory.set(key, String(value));
        return true;
      }
      try {
        store.setItem(key, value);
        return true;
      } catch {
        return false;
      }
    },
    removeItem(key) {
      if (!store) {
        memory.delete(key);
        return;
      }
      try {
        store.removeItem(key);
      } catch {
        // Nothing to remove when the store refuses access.
      }
    },
  };
}
