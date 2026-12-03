import { SHIP_COMPONENTS } from "./operations.js";

// Outcomes in which the raiders got the better of the ship. These earn a full
// after-action report, so the captain sees exactly what was lost instead of a
// passing notice.
const DEFEAT_TITLES = Object.freeze({
  caught: "Run down by raiders",
  boarded: "Boarded and plundered",
  surrendered: "Colors struck",
});

const OUTCOME_TITLES = Object.freeze({
  ...DEFEAT_TITLES,
  escaped: "Broke pursuit",
  parleyed: "Paid off the raiders",
  repelled: "Raiders repelled",
});

function signed(value) {
  return `${value > 0 ? "+" : "−"}${Math.abs(value)}`;
}

// Summarizes what an encounter actually did to the ship, purse, cargo and
// crew. Every figure is the applied change (after clamping), not the
// raiders' demand, so the report matches the HUD afterwards.
export function combatAftermath({
  outcome,
  description = "",
  victory = false,
  coinsBefore = 0,
  coinsAfter = coinsBefore,
  componentsBefore = {},
  componentsAfter = componentsBefore,
  moraleBefore = 0,
  moraleAfter = moraleBefore,
  cargoSeized = null,
  prizeValue = 0,
  founders = false,
} = {}) {
  const defeat = Boolean(DEFEAT_TITLES[outcome]) && !victory;
  const losses = [];
  const gains = [];

  const plundered = Math.max(0, coinsBefore - coinsAfter + prizeValue);
  if (plundered > 0)
    losses.push({
      label: "Crowns taken",
      value: `−${plundered}`,
      detail: `purse now ${coinsAfter}`,
    });
  if (prizeValue > 0)
    gains.push({
      label: "Prize salvage",
      value: `+${prizeValue}`,
      detail: `purse now ${coinsAfter}`,
    });

  if (cargoSeized)
    losses.push({
      label: "Cargo seized",
      value: `1 ${cargoSeized.name}`,
      detail: cargoSeized.cost ? `bought for ${cargoSeized.cost} crowns` : "",
    });

  for (const [key, component] of Object.entries(SHIP_COMPONENTS)) {
    const before = Math.round(Number(componentsBefore[key] ?? 100));
    const after = Math.round(Number(componentsAfter[key] ?? before));
    if (after < before)
      losses.push({
        label: component.label,
        value: `−${before - after}%`,
        detail: `now ${after}%`,
      });
  }

  const morale = Math.round(moraleAfter - moraleBefore);
  if (morale < 0)
    losses.push({
      label: "Crew morale",
      value: signed(morale),
      detail: `now ${Math.round(moraleAfter)}`,
    });
  else if (morale > 0)
    gains.push({
      label: "Crew morale",
      value: signed(morale),
      detail: `now ${Math.round(moraleAfter)}`,
    });

  if (founders)
    losses.push({
      label: "Ship",
      value: "Foundering",
      detail: "holed below the waterline",
    });

  const title = victory
    ? OUTCOME_TITLES.repelled
    : OUTCOME_TITLES[outcome] || "Encounter resolved";
  const effects = [...losses, ...gains]
    .map((line) => `${line.label} ${line.value}`)
    .join(" · ");
  return {
    defeat,
    // Defeats get the full report; other outcomes are summarized in a notice.
    report: defeat,
    title,
    description,
    losses,
    gains,
    notice: effects ? `${description} ${effects}.` : description,
  };
}
