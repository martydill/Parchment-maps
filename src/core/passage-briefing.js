import { clamp } from "./math.js";
import {
  PROVISION_CAPACITY,
  PROVISION_PRICE,
  ROUTE_PLANS,
  routePlanEffects,
  routePlanTotals,
} from "./operations.js";

// Smaller changes than this read as "the same as a balanced passage".
const NOTICEABLE_PERCENT = 1;

function percentChange(factor) {
  return Math.round((factor - 1) * 100);
}

function signed(value) {
  return value > 0 ? `+${value}` : `−${Math.abs(value)}`;
}

// What a sailing plan changes from a balanced passage, as short labelled
// effects a captain can weigh at a glance. Every effect is a cost or a
// benefit: fewer days, fewer stores, less wear, fewer raiders and gentler
// morale are all better. Unchanged effects are left out, so a balanced
// passage has none.
export function routePlanTradeoffs(planId) {
  const plan = routePlanEffects(planId);
  const totals = routePlanTotals(plan.id);
  const effects = [];
  const scaled = (key, label, factor) => {
    const change = percentChange(factor);
    if (Math.abs(change) < NOTICEABLE_PERCENT) return;
    effects.push({
      key,
      label,
      change,
      text: `${signed(change)}% ${label}`,
      outcome: change < 0 ? "better" : "worse",
    });
  };
  scaled("days", "days", totals.days);
  scaled("stores", "stores", totals.stores);
  scaled("wear", "wear", totals.wear);
  scaled("raiders", "raider risk", plan.hostileRiskMultiplier);
  scaled("morale", "morale loss", plan.moraleMultiplier);
  if (plan.moraleFlatPenalty)
    effects.push({
      key: "moralePenalty",
      label: "morale",
      change: -plan.moraleFlatPenalty,
      text: `${signed(-plan.moraleFlatPenalty)} morale each passage`,
      outcome: "worse",
    });
  if (plan.defenseBonus > 0)
    effects.push({
      key: "defense",
      label: "defense",
      change: plan.defenseBonus,
      text: "Marines stand to arms",
      outcome: "better",
    });
  return effects;
}

// Every sailing plan with its tradeoffs, in the order they are offered.
export function routePlanChoices(selectedId) {
  const selected = routePlanEffects(selectedId).id;
  return Object.values(ROUTE_PLANS).map((plan) => ({
    id: plan.id,
    label: plan.label,
    description: plan.description,
    selected: plan.id === selected,
    effects: routePlanTradeoffs(plan.id),
  }));
}

// How a passage estimate under one plan compares with another, for the
// destination table's preview while a captain weighs a different plan.
export function estimateChange(current, preview) {
  const change = (key) => {
    const from = Number(current?.[key]) || 0;
    const to = Number(preview?.[key]) || 0;
    return { from, to, changed: from !== to };
  };
  return {
    days: change("days"),
    watches: change("watches"),
    provisionsNeeded: change("provisionsNeeded"),
    conditionRisk: change("conditionRisk"),
  };
}

// The stores gauge: how full the ship is, where the chosen passage's need
// falls on it, and any shortfall to buy before sailing.
export function storesGauge(provisions, needed = 0) {
  const aboard = clamp(Number(provisions) || 0, 0, PROVISION_CAPACITY);
  const need = Math.max(0, Math.ceil(Number(needed) || 0));
  return {
    aboard,
    capacity: PROVISION_CAPACITY,
    needed: need,
    shortfall: Math.max(0, need - aboard),
    surplus: Math.max(0, aboard - need),
    fillPercent: (aboard / PROVISION_CAPACITY) * 100,
    needPercent: Math.min(100, (need / PROVISION_CAPACITY) * 100),
    overCapacity: need > PROVISION_CAPACITY,
  };
}

// One provisioning order: how many stores it would load and what it costs,
// limited by the room aboard and the crowns in the purse.
function provisionOrder(aboard, coins, wanted) {
  const room = PROVISION_CAPACITY - aboard;
  const affordable = Math.floor(
    Math.max(0, Number(coins) || 0) / PROVISION_PRICE,
  );
  const units = Math.max(0, Math.min(wanted, room, affordable));
  return {
    units,
    cost: units * PROVISION_PRICE,
    ok: units > 0,
    reason:
      room <= 0
        ? "Stores are full"
        : affordable <= 0
          ? "Not enough crowns"
          : units < wanted
            ? `Only ${units} affordable`
            : "",
  };
}

// The provisioning choices beside the gauge: a small order, enough for the
// chosen passage, and topping the stores right up.
export function provisionOptions(provisions, coins, needed = 0, step = 5) {
  const gauge = storesGauge(provisions, needed);
  const room = PROVISION_CAPACITY - gauge.aboard;
  return {
    gauge,
    step: provisionOrder(gauge.aboard, coins, step),
    passage: gauge.shortfall
      ? provisionOrder(gauge.aboard, coins, gauge.shortfall)
      : null,
    fill: provisionOrder(gauge.aboard, coins, room),
  };
}

// Warnings every listed passage shares are about the ship and crew, not the
// route: they are shown once, and each destination keeps only its own.
export function sharedPassageWarnings(lists = []) {
  if (!lists.length) return [];
  const [first, ...rest] = lists;
  return first.filter((warning) =>
    rest.every((list) => list.includes(warning)),
  );
}

// A destination's standing for the table: ready, held back only by the ship
// and crew, or with warnings of its own.
export function passageVerdict(warnings = [], shared = []) {
  const own = warnings.filter((warning) => !shared.includes(warning));
  const count = own.length;
  if (count)
    return {
      status: "attention",
      label: `${count} warning${count === 1 ? "" : "s"}`,
      warnings: own,
    };
  return shared.length
    ? { status: "caution", label: "Ship & crew first", warnings: own }
    : { status: "ready", label: "Ready", warnings: own };
}
