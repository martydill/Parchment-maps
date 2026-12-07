import { shipSpeedKnots } from "./sailing.js";

// How each ship statistic reads in a side-by-side comparison. `lowerIsBetter`
// marks statistics where a smaller number helps the captain.
const STAT_FORMATS = Object.freeze({
  holdMax: { label: "Hold", format: (value) => `${Math.round(value)}` },
  maxSpeed: {
    label: "Top speed",
    format: (value) => `${shipSpeedKnots(value).toFixed(1)} kn`,
  },
  accel: { label: "Acceleration", format: (value) => `${Math.round(value)}` },
  turnRate: { label: "Turning", format: (value) => value.toFixed(2) },
  waterlineLengthFt: {
    label: "Waterline",
    format: (value) => `${Math.round(value)} ft`,
  },
  visibilityHeightM: {
    label: "Lookout height",
    format: (value) => `${Math.round(value)} m`,
  },
  defense: { label: "Defense", format: (value) => `${Math.round(value)}` },
  stormResistance: { label: "Storm resistance", format: percent },
  crewComfort: { label: "Crew comfort", format: percent },
  windDrift: { label: "Wind drift", format: percent, lowerIsBetter: true },
  inspectionRisk: {
    label: "Inspection risk",
    format: percent,
    lowerIsBetter: true,
  },
});

// Hold and speed always appear, so every comparison opens on the two figures
// a trader weighs first, even when a hull leaves them unchanged.
const ALWAYS_SHOWN = ["holdMax", "maxSpeed"];

function percent(value) {
  return `${Math.round(value * 100)}%`;
}

// Compare the statistics of the current vessel with a candidate. `keys` names
// the statistics worth showing (usually those either hull modifies); rows
// follow STAT_FORMATS order, and unknown keys are ignored. Each row's
// `outcome` is "better", "worse" or "same" from the captain's point of view.
export function compareShipStats(current, candidate, keys = []) {
  const wanted = new Set([...ALWAYS_SHOWN, ...keys]);
  return Object.entries(STAT_FORMATS)
    .filter(([key]) => wanted.has(key))
    .map(([key, { label, format, lowerIsBetter }]) => {
      const before = Number(current?.[key]) || 0;
      const after = Number(candidate?.[key]) || 0;
      // Compare what the captain reads, so rounding never colors a row
      // whose two displayed values are identical.
      const shownBefore = format(before);
      const shownAfter = format(after);
      const change = shownBefore === shownAfter ? 0 : after - before;
      const outcome =
        change === 0
          ? "same"
          : change > 0 !== Boolean(lowerIsBetter)
            ? "better"
            : "worse";
      return { key, label, current: shownBefore, next: shownAfter, outcome };
    });
}

// How a fitting's change to one statistic reads: in the units the captain sees
// elsewhere (knots, percent, feet), signed. Unknown statistics read raw.
const CHANGE_FORMATS = Object.freeze({
  holdMax: (value) => `${signedNumber(Math.round(value))} hold`,
  maxSpeed: (value) =>
    `${signedNumber(Number((Math.sign(value) * shipSpeedKnots(value)).toFixed(1)))} kn top speed`,
  accel: (value) => `${signedNumber(Math.round(value))} acceleration`,
  turnRate: (value) => `${signedNumber(Number(value.toFixed(2)))} turning`,
  waterlineLengthFt: (value) =>
    `${signedNumber(Math.round(value))} ft waterline`,
  visibilityHeightM: (value) =>
    `${signedNumber(Math.round(value))} m lookout height`,
  defense: (value) => `${signedNumber(Math.round(value))} defense`,
  stormResistance: (value) => `${signedPercent(value)} storm resistance`,
  crewComfort: (value) => `${signedPercent(value)} crew comfort`,
  windDrift: (value) => `${signedPercent(value)} wind drift`,
  inspectionRisk: (value) => `${signedPercent(value)} inspection risk`,
});

function signedNumber(value) {
  return value > 0 ? `+${value}` : String(value);
}

function signedPercent(value) {
  return `${signedNumber(Math.round(value * 100))}%`;
}

export function formatStatChange(key, value) {
  const amount = Number(value) || 0;
  const format = CHANGE_FORMATS[key];
  return format ? format(amount) : `${signedNumber(amount)} ${key}`;
}
