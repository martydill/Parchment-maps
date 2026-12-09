import assert from "node:assert/strict";
import test from "node:test";
import { createSeasonSheetBaker } from "../src/season-sheet-baker.js";

// Lets queued promise callbacks (the baker posts after `init` resolves) run.
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function fakeWorker() {
  return {
    posted: [],
    terminated: false,
    postMessage(message, transfer) {
      this.posted.push({ message, transfer });
    },
    terminate() {
      this.terminated = true;
    },
    reply(data) {
      this.onmessage({ data });
    },
  };
}

function baker({ init, createWorker } = {}) {
  const workers = [];
  const failures = [];
  const texture = { kind: "bitmap" };
  const instance = createSeasonSheetBaker({
    createWorker:
      createWorker ??
      (() => {
        const worker = fakeWorker();
        workers.push(worker);
        return worker;
      }),
    init:
      init ??
      (async () => ({
        message: { seed: "baseline", parchmentTexture: texture },
        transfer: [texture],
      })),
    onFailure: (error) => failures.push(error),
  });
  return { instance, workers, failures, texture };
}

test("the season worker starts on the first bake, set up before it paints", async () => {
  const { instance, workers, texture } = baker();
  assert.equal(workers.length, 0, "no worker until a season is asked for");
  const autumn = instance.bake(25, { Orvessa: { prosperity: 2 } });
  assert.equal(workers.length, 1);
  await settle();
  const [worker] = workers;
  assert.deepEqual(worker.posted, [
    {
      message: { type: "init", seed: "baseline", parchmentTexture: texture },
      transfer: [texture],
    },
    {
      message: {
        type: "bake",
        id: 1,
        day: 25,
        regionalEconomy: { Orvessa: { prosperity: 2 } },
      },
      transfer: undefined,
    },
  ]);
  const sheet = { width: 4800 };
  worker.reply({ id: 1, sheet });
  assert.equal(await autumn, sheet);

  // Later bakes reuse the worker, which is set up only once, and each reply
  // settles the bake it answers.
  const winter = instance.bake(37, {});
  const spring = instance.bake(1, {});
  await settle();
  assert.equal(workers.length, 1);
  assert.deepEqual(
    worker.posted.slice(2).map(({ message }) => [message.type, message.id]),
    [
      ["bake", 2],
      ["bake", 3],
    ],
  );
  worker.reply({ id: 99, sheet: {} });
  worker.reply({ id: 3, sheet: "spring" });
  worker.reply({ id: 2, sheet: "winter" });
  assert.equal(await winter, "winter");
  assert.equal(await spring, "spring");
});

test("an error in the season worker fails every bake, once and for good", async () => {
  const { instance, workers, failures } = baker();
  const first = instance.bake(25, {});
  const second = instance.bake(37, {});
  await settle();
  let prevented = false;
  workers[0].onerror({
    message: "SyntaxError in season-sheet-worker.js",
    preventDefault: () => (prevented = true),
  });
  assert.ok(prevented, "the page's error handlers do not report it again");
  await assert.rejects(first, /SyntaxError in season-sheet-worker/);
  await assert.rejects(second, /SyntaxError in season-sheet-worker/);
  assert.ok(workers[0].terminated);
  await assert.rejects(instance.bake(1, {}), /SyntaxError/);
  assert.equal(workers.length, 1, "no second worker is started");
  assert.equal(failures.length, 1);
});

test("a bake the worker cannot paint, or cannot send, fails the baker", async () => {
  {
    const { instance, workers, failures } = baker();
    const bake = instance.bake(25, {});
    await settle();
    workers[0].reply({ id: 1, error: "OffscreenCanvas has no 2d context" });
    await assert.rejects(bake, /no 2d context/);
    assert.equal(failures.length, 1);
    assert.ok(workers[0].terminated);
  }
  {
    const { instance, workers } = baker();
    const bake = instance.bake(25, {});
    await settle();
    workers[0].reply({ id: 1 });
    await assert.rejects(bake, /sent no sheet/);
  }
  {
    const { instance, workers } = baker();
    const bake = instance.bake(25, {});
    await settle();
    workers[0].onmessageerror();
    await assert.rejects(bake, /unreadable message/);
  }
  {
    const { instance, workers } = baker();
    const bake = instance.bake(25, {});
    await settle();
    workers[0].onerror();
    await assert.rejects(bake, /failed to run/);
  }
});

test("a worker that cannot start, be set up, or be sent a bake fails the baker", async () => {
  {
    const { instance, failures } = baker({
      createWorker: () => {
        throw new Error("Failed to construct 'Worker'");
      },
    });
    await assert.rejects(instance.bake(25, {}), /construct 'Worker'/);
    await assert.rejects(instance.bake(37, {}), /construct 'Worker'/);
    assert.equal(failures.length, 1);
  }
  {
    const { instance, workers } = baker({
      init: async () => {
        throw new Error("The photograph could not be decoded");
      },
    });
    await assert.rejects(instance.bake(25, {}), /could not be decoded/);
    assert.ok(workers[0].terminated);
    assert.equal(workers[0].posted.length, 0);
  }
  {
    const { instance, workers } = baker({
      init: () => ({ message: { seed: "baseline" } }),
    });
    const bake = instance.bake(25, {});
    workers[0].postMessage = (message) => {
      if (message.type === "bake") throw new Error("DataCloneError");
    };
    await assert.rejects(bake, /DataCloneError/);
  }
  {
    // A failure while the set-up is still being prepared posts nothing.
    let resolveInit;
    const { instance, workers } = baker({
      init: () => new Promise((resolve) => (resolveInit = resolve)),
    });
    const bake = instance.bake(25, {});
    await settle();
    workers[0].onerror({ message: "Worker script failed to load" });
    resolveInit({ message: { seed: "baseline" } });
    await assert.rejects(bake, /failed to load/);
    await settle();
    assert.equal(workers[0].posted.length, 0);
  }
});
