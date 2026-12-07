import assert from "node:assert/strict";
import test from "node:test";
import {
  ENCOUNTER_DRUM_BEATS,
  createEncounterAudio,
} from "../src/encounter-audio.js";

function param() {
  return {
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
  };
}

function fakeAudio({ state = "running" } = {}) {
  const started = [];
  const oscillators = [];
  const context = {
    state,
    currentTime: 10,
    destination: { name: "speakers" },
    createGain: () => ({
      gain: param(),
      connect(target) {
        this.target = target;
      },
      disconnect() {},
    }),
    createOscillator: () => {
      const drum = {
        frequency: param(),
        connect() {},
        disconnect() {},
        start: (at) => started.push(at),
        stop(at) {
          drum.stoppedAt = at;
        },
      };
      oscillators.push(drum);
      return drum;
    },
  };
  const soundscape = {
    unlocked: 0,
    unlock() {
      this.unlocked++;
      return context;
    },
    bus: () => null,
  };
  return { context, soundscape, started, oscillators };
}

const trusted = { isTrusted: true };

test("the drums wait for a trusted gesture before they can sound", () => {
  const { soundscape, started } = fakeAudio();
  const audio = createEncounterAudio({ soundscape });
  audio.play();
  assert.deepEqual(started, [], "locked");
  audio.unlock({ isTrusted: false });
  assert.equal(soundscape.unlocked, 0);
  audio.unlock(trusted);
  audio.unlock(trusted);
  audio.play();
  assert.deepEqual(
    started,
    ENCOUNTER_DRUM_BEATS.map((offset) => 10 + offset),
  );
  assert.equal(audio.playing(), ENCOUNTER_DRUM_BEATS.length);
});

test("automated voyages never unlock audio", () => {
  const { soundscape } = fakeAudio();
  createEncounterAudio({ soundscape, automationConfig: {} }).unlock(trusted);
  assert.equal(soundscape.unlocked, 0);
});

test("playing again restarts the drums, and turning them off silences them", () => {
  const { soundscape, started } = fakeAudio();
  const audio = createEncounterAudio({ soundscape });
  audio.unlock(trusted);
  audio.play();
  audio.play();
  assert.equal(audio.playing(), ENCOUNTER_DRUM_BEATS.length);
  assert.equal(started.length, ENCOUNTER_DRUM_BEATS.length * 2);
  assert.equal(audio.setEnabled(false), false);
  assert.equal(audio.playing(), 0);
  audio.play();
  assert.equal(audio.playing(), 0, "off stays off");
  assert.equal(audio.enabled(), false);
  audio.setEnabled(true);
  audio.stop();
});

test("a suspended context or missing Web Audio stays silent", () => {
  const suspended = fakeAudio({ state: "suspended" });
  const audio = createEncounterAudio({ soundscape: suspended.soundscape });
  audio.unlock(trusted);
  audio.play();
  assert.equal(audio.playing(), 0);

  const silent = createEncounterAudio({
    soundscape: { unlock: () => null, bus: () => null },
  });
  silent.unlock(trusted);
  silent.play();

  const broken = createEncounterAudio({
    soundscape: {
      unlock: () => ({
        createGain: () => {
          throw new Error("no audio");
        },
      }),
      bus: () => null,
    },
  });
  broken.unlock(trusted);
  broken.play();
  assert.equal(broken.playing(), 0);
});

test("a finished drum is let go", () => {
  const { soundscape, oscillators } = fakeAudio();
  const audio = createEncounterAudio({ soundscape });
  audio.unlock(trusted);
  audio.play();
  oscillators[0].onended();
  assert.equal(audio.playing(), ENCOUNTER_DRUM_BEATS.length - 1);
});
