// Paints the world chart's seasonal sheets on a worker thread (see
// season-sheet-worker.js), so a season change, or the rest of the world after
// a startup that painted only the ship's surroundings, costs the page one copy
// of the finished sheet instead of thousands of drawing calls over its frames.
//
// `createWorker()` returns a Worker (or anything with its postMessage,
// terminate, and message and error handlers). `init()` resolves to
// `{ message, transfer }`: what the worker needs to rebuild the seeded world
// and its chart, posted once, before the first bake. The worker starts on the
// first bake, not before, so it never competes with startup.
//
// `bake(day, regionalEconomy)` resolves to an ImageBitmap of the sheet for
// that day. Once anything goes wrong (no worker, an error in it, a message it
// cannot read), every bake waiting and every later one rejects, and the
// caller paints its sheets itself; `onFailure(error)` hears of it once.
export function createSeasonSheetBaker({ createWorker, init, onFailure }) {
  let worker = null;
  let failure = null;
  let ready = null;
  let nextId = 1;
  const waiting = new Map();

  function fail(error) {
    if (!failure) {
      failure =
        error instanceof Error ? error : new Error("The season worker failed");
      onFailure?.(failure);
    }
    for (const { reject } of waiting.values()) reject(failure);
    waiting.clear();
    worker?.terminate();
    worker = null;
  }

  function start() {
    worker = createWorker();
    worker.onmessage = ({ data }) => {
      const request = waiting.get(data?.id);
      if (!request) return;
      // Failing rejects every bake still waiting, this one among them.
      if (!data.sheet)
        return fail(new Error(data.error || "The season worker sent no sheet"));
      waiting.delete(data.id);
      request.resolve(data.sheet);
    };
    worker.onerror = (event) => {
      event?.preventDefault?.();
      fail(new Error(event?.message || "The season worker failed to run"));
    };
    worker.onmessageerror = () =>
      fail(new Error("The season worker sent an unreadable message"));
    ready = Promise.resolve()
      .then(init)
      .then(({ message, transfer = [] }) => {
        if (failure) return;
        worker.postMessage({ type: "init", ...message }, transfer);
      });
    ready.catch(fail);
  }

  return {
    bake(day, regionalEconomy) {
      if (failure) return Promise.reject(failure);
      try {
        if (!worker) start();
      } catch (error) {
        fail(error);
        return Promise.reject(failure);
      }
      const id = nextId++;
      const result = new Promise((resolve, reject) =>
        waiting.set(id, { resolve, reject }),
      );
      ready
        .then(() => {
          if (failure) return;
          worker.postMessage({ type: "bake", id, day, regionalEconomy });
        })
        .catch(fail);
      return result;
    },
  };
}
