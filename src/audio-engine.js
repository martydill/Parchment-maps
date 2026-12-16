import {
  ambientMix,
  channelGain,
  cueRecipe,
  midiToFrequency,
  musicBar,
  musicIntensity,
  normalizeAudioSettings,
  seasonalKey,
} from "./core/soundscape.js";

// Web Audio realization of the soundscape in src/core/soundscape.js. Every
// sound is synthesized from oscillators and one shared noise buffer, so the
// game needs no audio files. Browsers only allow audio after a user gesture,
// so nothing is created until unlock() is called from one.

const LOOKAHEAD = 0.7;
const SMOOTHING = 0.6;

export function createAudioEngine({ settings: initialSettings } = {}) {
  let ctx = null;
  let settings = normalizeAudioSettings(initialSettings);
  let buses = null;
  let noise = null;
  let bed = null;
  let mix = ambientMix();
  let key = seasonalKey(1);
  let intensity = musicIntensity();
  let nextBarTime = 0;
  let bar = 0;
  let nextCreak = 0;
  let nextGull = 0;
  let nextSwell = 0;
  let failed = false;

  function now() {
    return ctx.currentTime;
  }

  function ramp(param, value, time = SMOOTHING) {
    param.cancelScheduledValues(now());
    param.setTargetAtTime(value, now(), time / 3);
  }

  function createNoiseBuffer() {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function loopNoise() {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    // Offset each loop so layered beds do not phase against each other.
    source.start(0, Math.random() * 2);
    return source;
  }

  function filter(type, frequency, q = 0.7) {
    const node = ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    return node;
  }

  function gain(value = 0) {
    const node = ctx.createGain();
    node.gain.value = value;
    return node;
  }

  function chain(...nodes) {
    for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
    return nodes.at(-1);
  }

  // One-shot sources disconnect themselves so long sessions do not leak.
  function release(source, ...nodes) {
    source.onended = () => {
      source.disconnect();
      for (const node of nodes) node.disconnect();
    };
  }

  function buildGraph() {
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.ratio.value = 4;
    compressor.connect(ctx.destination);
    const master = gain(1);
    master.connect(compressor);
    buses = { master };
    for (const channel of ["music", "ambience", "effects"]) {
      buses[channel] = gain(0);
      buses[channel].connect(master);
    }
    noise = createNoiseBuffer();

    // Wind: broadband noise through a wandering band-pass, with a slow gust
    // oscillator swelling the level and a thin whistle in the rigging.
    const windLevel = gain(0);
    const windBand = filter("bandpass", 500, 0.9);
    chain(loopNoise(), windBand, windLevel, buses.ambience);
    const gustLfo = ctx.createOscillator();
    gustLfo.frequency.value = 0.11;
    const gustDepth = gain(0);
    chain(gustLfo, gustDepth, windLevel.gain);
    const bandLfo = ctx.createOscillator();
    bandLfo.frequency.value = 0.07;
    const bandDepth = gain(180);
    chain(bandLfo, bandDepth, windBand.frequency);
    const whistleLevel = gain(0);
    const whistleBand = filter("bandpass", 1400, 14);
    chain(loopNoise(), whistleBand, whistleLevel, buses.ambience);
    gustLfo.start();
    bandLfo.start();

    // Sea: low rumbling noise whose level rides the incoming swells.
    const waveLevel = gain(0);
    const swellEnvelope = gain(0.6);
    chain(
      loopNoise(),
      filter("lowpass", 520, 0.4),
      swellEnvelope,
      waveLevel,
      buses.ambience,
    );
    const hissLevel = gain(0);
    chain(loopNoise(), filter("highpass", 2400, 0.5), hissLevel, waveLevel);

    // Rain on the deck: bright noise that only appears under a squall.
    const rainLevel = gain(0);
    chain(
      loopNoise(),
      filter("highpass", 3800, 0.6),
      rainLevel,
      buses.ambience,
    );

    // Drone under the score, retuned smoothly when the season changes key.
    const drone = ctx.createOscillator();
    drone.type = "triangle";
    const droneFilter = filter("lowpass", 420, 0.8);
    const droneLevel = gain(0);
    chain(drone, droneFilter, droneLevel, buses.music);
    const droneFifth = ctx.createOscillator();
    droneFifth.type = "sine";
    chain(droneFifth, droneLevel);
    drone.start();
    droneFifth.start();

    bed = {
      windLevel,
      windBand,
      gustDepth,
      whistleLevel,
      whistleBand,
      waveLevel,
      swellEnvelope,
      hissLevel,
      rainLevel,
      drone,
      droneFifth,
      droneLevel,
    };
  }

  function applySettings() {
    if (!buses) return;
    for (const channel of ["music", "ambience", "effects"])
      ramp(buses[channel].gain, channelGain(settings, channel), 0.25);
  }

  function applyBed() {
    if (!bed) return;
    ramp(bed.windLevel.gain, mix.windGain * 0.5);
    ramp(bed.gustDepth.gain, mix.windGain * mix.windGust * 0.5);
    ramp(bed.windBand.frequency, mix.windPitch, 2);
    ramp(bed.whistleLevel.gain, Math.max(0, mix.windGain - 0.3) * 0.12, 2);
    ramp(bed.whistleBand.frequency, mix.windPitch * 2.2, 2);
    ramp(bed.waveLevel.gain, mix.waveGain * 0.9);
    ramp(bed.hissLevel.gain, mix.waveGain * 0.08);
    ramp(bed.rainLevel.gain, mix.rain * 0.16, 2);
    const root = key.root - 24;
    ramp(bed.drone.frequency, midiToFrequency(root), 4);
    ramp(bed.droneFifth.frequency, midiToFrequency(root + 7), 4);
    ramp(bed.droneLevel.gain, intensity.droneGain * 0.12, 3);
  }

  function scheduleSwell(time) {
    const peak = Math.max(0.2, mix.swellPeriod * 0.4);
    const param = bed.swellEnvelope.gain;
    param.setTargetAtTime(1, time, peak / 3);
    param.setTargetAtTime(0.45, time + peak, (mix.swellPeriod - peak) / 3);
  }

  function scheduleCreak(time) {
    // Timber groans: a slow, wobbling sawtooth through a resonant band.
    const length = 0.35 + Math.random() * 0.7;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    const base = 55 + Math.random() * 70;
    osc.frequency.setValueAtTime(base, time);
    osc.frequency.linearRampToValueAtTime(
      base * (0.82 + Math.random() * 0.4),
      time + length,
    );
    const band = filter("bandpass", 500 + Math.random() * 500, 7);
    const level = gain(0);
    level.gain.setValueAtTime(0, time);
    level.gain.linearRampToValueAtTime(mix.creakGain * 0.22, time + 0.08);
    level.gain.setTargetAtTime(0, time + length * 0.6, length * 0.2);
    chain(osc, band, level, buses.ambience);
    osc.start(time);
    osc.stop(time + length + 0.4);
    release(osc, band, level);
  }

  function scheduleGull(time) {
    // A gull's call: a few falling, warbling cries.
    const cries = 2 + Math.floor(Math.random() * 3);
    const pitch = 1500 + Math.random() * 700;
    for (let i = 0; i < cries; i++) {
      const start = time + i * (0.2 + Math.random() * 0.12);
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(pitch * 1.15, start);
      osc.frequency.exponentialRampToValueAtTime(pitch * 0.72, start + 0.18);
      const vibrato = ctx.createOscillator();
      vibrato.frequency.value = 28;
      const vibratoDepth = gain(pitch * 0.04);
      chain(vibrato, vibratoDepth, osc.frequency);
      const band = filter("bandpass", pitch, 2);
      const level = gain(0);
      level.gain.setValueAtTime(0, start);
      level.gain.linearRampToValueAtTime(mix.gullGain * 0.09, start + 0.02);
      level.gain.exponentialRampToValueAtTime(0.0001, start + 0.2);
      chain(osc, band, level, buses.ambience);
      osc.start(start);
      vibrato.start(start);
      osc.stop(start + 0.24);
      vibrato.stop(start + 0.24);
      release(osc, band, level);
      release(vibrato, vibratoDepth);
    }
  }

  function tone(
    bus,
    { frequency, type = "triangle", time, length, level, attack = 0.01 },
    cutoff = 3000,
  ) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = frequency;
    const lowpass = filter("lowpass", cutoff, 0.6);
    const amp = gain(0);
    amp.gain.setValueAtTime(0, time);
    amp.gain.linearRampToValueAtTime(level, time + attack);
    amp.gain.setTargetAtTime(0, time + attack, length / 3);
    chain(osc, lowpass, amp, bus);
    osc.start(time);
    osc.stop(time + length * 1.6 + attack);
    release(osc, lowpass, amp);
  }

  function noiseBurst(bus, { time, length, level, cutoff, sweep = 0.4 }) {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const lowpass = filter("lowpass", cutoff, 0.7);
    lowpass.frequency.setValueAtTime(cutoff, time);
    lowpass.frequency.exponentialRampToValueAtTime(
      Math.max(40, cutoff * sweep),
      time + length,
    );
    const amp = gain(0);
    amp.gain.setValueAtTime(0, time);
    amp.gain.linearRampToValueAtTime(level, time + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, time + length);
    chain(source, lowpass, amp, bus);
    source.start(time, Math.random());
    source.stop(time + length + 0.05);
    release(source, lowpass, amp);
  }

  function drum(time, level) {
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(120, time);
    osc.frequency.exponentialRampToValueAtTime(40, time + 0.2);
    const amp = gain(0);
    amp.gain.setValueAtTime(0, time);
    amp.gain.linearRampToValueAtTime(level, time + 0.006);
    amp.gain.exponentialRampToValueAtTime(0.0001, time + 0.45);
    chain(osc, amp, buses.music);
    osc.start(time);
    osc.stop(time + 0.5);
    release(osc, amp);
  }

  function scheduleBar(time) {
    const phrase = musicBar(key, bar, intensity);
    const beat = intensity.beat;
    const barLength = beat * 4;
    const level = intensity.gain * 0.16;
    // Pad chord, slow to bloom, brighter as the storm grows.
    for (const note of phrase.chord) {
      tone(
        buses.music,
        {
          frequency: midiToFrequency(note),
          type: "sawtooth",
          time,
          length: barLength,
          level: level * 0.28,
          attack: barLength * 0.35,
        },
        intensity.padCutoff * 0.5,
      );
    }
    tone(buses.music, {
      frequency: midiToFrequency(phrase.bass),
      type: "sine",
      time,
      length: barLength * 0.8,
      level: level * 0.9,
      attack: 0.03,
    });
    for (const note of phrase.melody) {
      tone(
        buses.music,
        {
          frequency: midiToFrequency(note.note),
          type: "triangle",
          time: time + note.time * beat,
          length: note.length * beat,
          level: level * 0.7,
          attack: 0.008,
        },
        intensity.padCutoff,
      );
    }
    for (const offset of phrase.drums)
      drum(time + offset * beat, level * (0.8 + intensity.swell));
    bar += 1;
    return barLength;
  }

  function voice(bus, recipe, start) {
    const time = start + recipe.time;
    switch (recipe.type) {
      case "coin":
        tone(bus, {
          frequency: recipe.frequency * 2,
          type: "sine",
          time,
          length: recipe.length,
          level: recipe.gain * 0.3,
          attack: 0.003,
        });
        tone(
          bus,
          {
            frequency: recipe.frequency * 5.4,
            type: "sine",
            time,
            length: recipe.length * 0.6,
            level: recipe.gain * 0.12,
            attack: 0.002,
          },
          12000,
        );
        break;
      case "horn":
        tone(
          bus,
          {
            frequency: recipe.frequency,
            type: "sawtooth",
            time,
            length: recipe.length,
            level: recipe.gain * 0.2,
            attack: 0.05,
          },
          1600,
        );
        break;
      case "bell":
        for (const [ratio, share] of [
          [1, 1],
          [2.01, 0.45],
          [3.02, 0.22],
        ])
          tone(
            bus,
            {
              frequency: recipe.frequency * ratio,
              type: "sine",
              time,
              length: recipe.length / ratio,
              level: recipe.gain * 0.25 * share,
              attack: 0.004,
            },
            8000,
          );
        break;
      case "boom": {
        noiseBurst(bus, {
          time,
          length: recipe.length,
          level: recipe.gain * 0.9,
          cutoff: 900,
          sweep: 0.12,
        });
        const osc = ctx.createOscillator();
        osc.frequency.setValueAtTime(90, time);
        osc.frequency.exponentialRampToValueAtTime(28, time + 0.5);
        const amp = gain(0);
        amp.gain.setValueAtTime(0, time);
        amp.gain.linearRampToValueAtTime(recipe.gain * 0.8, time + 0.01);
        amp.gain.exponentialRampToValueAtTime(0.0001, time + 0.7);
        chain(osc, amp, bus);
        osc.start(time);
        osc.stop(time + 0.75);
        release(osc, amp);
        break;
      }
      case "thunder":
        noiseBurst(bus, {
          time,
          length: recipe.length,
          level: recipe.gain * 0.6,
          cutoff: 420,
          sweep: 0.25,
        });
        noiseBurst(bus, {
          time: time + 0.35,
          length: recipe.length * 0.8,
          level: recipe.gain * 0.4,
          cutoff: 260,
          sweep: 0.3,
        });
        break;
    }
  }

  function running() {
    return Boolean(ctx && buses && ctx.state === "running");
  }

  return {
    get context() {
      return ctx;
    },
    get running() {
      return running();
    },
    // A channel's input node, for sounds composed outside the engine.
    bus(name) {
      return buses?.[name] ?? null;
    },
    // Call from a trusted user gesture.
    unlock() {
      if (failed || !settings.enabled) return ctx;
      try {
        if (!ctx) {
          const Audio =
            globalThis.AudioContext || globalThis.webkitAudioContext;
          if (!Audio) {
            failed = true;
            return null;
          }
          ctx = new Audio();
          buildGraph();
          applySettings();
          applyBed();
        }
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
      } catch {
        // The game is fully playable silently when Web Audio is unavailable.
        failed = true;
        ctx = null;
        buses = null;
      }
      return ctx;
    },
    setSettings(next) {
      settings = normalizeAudioSettings(next);
      applySettings();
      if (!settings.enabled) this.suspend();
      else this.resume();
      return settings;
    },
    // Called a few times a second with the latest sea state.
    update({ ambience, season, storm } = {}) {
      if (ambience) mix = ambience;
      if (season) key = season;
      if (storm) intensity = storm;
      applyBed();
    },
    // Called every frame; schedules anything due within the lookahead window.
    tick() {
      if (!running()) return;
      const t = now();
      const horizon = t + LOOKAHEAD;
      if (nextBarTime < t) nextBarTime = t + 0.1;
      while (nextBarTime < horizon) nextBarTime += scheduleBar(nextBarTime);
      if (nextSwell < t) nextSwell = t + Math.random() * 2;
      while (nextSwell < horizon) {
        scheduleSwell(nextSwell);
        nextSwell += mix.swellPeriod * (0.8 + Math.random() * 0.4);
      }
      if (nextCreak < t) nextCreak = t + Math.random() * mix.creakInterval;
      while (nextCreak < horizon) {
        scheduleCreak(nextCreak);
        nextCreak += mix.creakInterval * (0.5 + Math.random());
      }
      if (nextGull < t) nextGull = t + Math.random() * mix.gullInterval;
      while (nextGull < horizon) {
        if (mix.gullGain > 0.01) scheduleGull(nextGull);
        nextGull += mix.gullInterval * (0.6 + Math.random() * 0.8);
      }
    },
    play(name, { severity, thunder } = {}) {
      if (!running()) return false;
      const recipe = cueRecipe(name, key, severity, { thunder });
      if (!recipe) return false;
      const start = now() + 0.02;
      for (const part of recipe.voices)
        voice(buses[recipe.channel], part, start);
      return true;
    },
    suspend() {
      if (ctx?.state === "running") ctx.suspend().catch(() => {});
    },
    resume() {
      if (settings.enabled && ctx?.state === "suspended")
        ctx.resume().catch(() => {});
    },
  };
}
