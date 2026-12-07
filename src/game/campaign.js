import {
  clamp,
  nearestWrapped,
  wrap,
  wrappedDistance as calculateWrappedDistance,
} from "../core/math.js";
import { LEGACY_SCENARIO } from "../core/merchant-scenario.js";
import {
  addNews as recordNews,
  changeStanding as adjustStanding,
} from "../core/state.js?v=3";
import { ports } from "../world-data.js";

// Campaign-wide lookups and bookkeeping every system shares: ports by name,
// distances on the horizontally wrapping world, the news ledger, faction
// standing and harbor-council influence, and the active merchant scenario.
export function createCampaign(ctx) {
  const { WORLD, game } = ctx;
  function scenario() {
    return game.scenario || LEGACY_SCENARIO;
  }

  function getPortByName(name) {
    return ports.find((p) => p.name === name);
  }

  function wrapX(x) {
    return wrap(x, WORLD.w);
  }

  function nearestWrappedX(x, reference) {
    return nearestWrapped(x, reference, WORLD.w);
  }

  function wrappedDistance(x1, y1, x2, y2) {
    return calculateWrappedDistance(x1, y1, x2, y2, WORLD.w);
  }

  function addNews(title, body) {
    recordNews(game, title, body);
  }

  function changeStanding(faction, amount) {
    return adjustStanding(game, faction, amount);
  }

  function guildStanding() {
    return game.factionStanding[scenario().faction] || 0;
  }

  function dominantFaction(port) {
    return port.factions.slice().sort((a, b) => b.influence - a.influence)[0];
  }

  function shiftFactionInfluence(port, factionName, amount) {
    const target = port.factions.find((f) => f.name === factionName);
    if (!target) return;
    const others = port.factions.filter((f) => f !== target);
    target.influence = clamp(target.influence + amount, 5, 70);
    const each = amount / Math.max(1, others.length);
    others.forEach((f) => (f.influence = clamp(f.influence - each, 5, 70)));
    const total = port.factions.reduce((s, f) => s + f.influence, 0);
    port.factions.forEach(
      (f) => (f.influence = Math.round((f.influence / total) * 100)),
    );
  }

  return {
    addNews,
    changeStanding,
    dominantFaction,
    getPortByName,
    guildStanding,
    nearestWrappedX,
    scenario,
    shiftFactionInfluence,
    wrapX,
    wrappedDistance,
  };
}
