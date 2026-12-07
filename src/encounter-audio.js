// The war drums that sound under an encounter's title card. They share the
// soundscape's audio context and play through its effects bus, so the menu's
// volume settings govern them; browsers without Web Audio stay silent.

// Seconds after the cue at which each beat lands.
export const ENCOUNTER_DRUM_BEATS = Object.freeze([0, 0.24, 0.52, 1.03]);

export function createEncounterAudio({ soundscape, automationConfig }) {
  let context = null;
  let output = null;
  let drums = [];
  let enabled = true;

  function unlock(event) {
    if (!event.isTrusted || automationConfig) return;
    const shared = soundscape.unlock();
    if (!shared || context) return;
    try {
      context = shared;
      output = shared.createGain();
      output.gain.value = 0.6;
      output.connect(soundscape.bus("effects") ?? shared.destination);
    } catch {
      // The visual entrance also works in browsers without Web Audio.
      context = null;
    }
  }

  function stop() {
    for (const drum of drums) drum.stop();
    drums = [];
  }

  function play() {
    stop();
    if (!enabled || context?.state !== "running") return;
    for (const [index, offset] of ENCOUNTER_DRUM_BEATS.entries()) {
      const start = context.currentTime + offset;
      const drum = context.createOscillator();
      const gain = context.createGain();
      drum.type = "sine";
      drum.frequency.setValueAtTime(145 - index * 12, start);
      drum.frequency.exponentialRampToValueAtTime(38, start + 0.22);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.85, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.5);
      drum.connect(gain);
      gain.connect(output);
      drum.onended = () => {
        drum.disconnect();
        gain.disconnect();
        drums = drums.filter((source) => source !== drum);
      };
      drum.start(start);
      drum.stop(start + 0.55);
      drums.push(drum);
    }
  }

  /** Turns the drums on or off; turning them off silences any playing. */
  function setEnabled(value) {
    enabled = Boolean(value);
    if (!enabled) stop();
    return enabled;
  }

  return {
    unlock,
    play,
    stop,
    setEnabled,
    enabled: () => enabled,
    playing: () => drums.length,
  };
}
