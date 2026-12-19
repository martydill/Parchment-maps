import {
  DISCOVERY_DISPOSITIONS,
  discoverySample,
  recordDiscovery,
  resolveDiscovery,
} from "../core/discoveries.js";
import {
  EXPLORATION_APPROACHES,
  expeditionCostSummary,
  resolveExpedition,
} from "../core/exploration.js";
import { RIVAL_CAPTAINS } from "../core/rivals.js";
import {
  SHIP_COMPONENTS,
  applyComponentDamage,
  weatherRoughness,
} from "../core/operations.js";
import { calculateShipIdentity } from "../core/upgrades.js";
import { clamp } from "../core/math.js";
import { discoverySites, goods } from "../world-data.js";
import { grantCargo } from "../core/cargo.js";
import { recordDiscoveryLog } from "../core/ship-identity.js";
import { recordVoyageEntry } from "../core/voyage-ledger.js";
import {
  specialistExplorationBonus,
  specialistPower,
  specialistsAboard,
} from "../core/specialists.js";

export function createExplorationFlow(ctx) {
  const {
    addNews,
    advanceDays,
    announceHonors,
    cargoCapacities,
    changeStanding,
    checkFlagshipFoundering,
    closeExpeditionPanel,
    completeSurveyContracts,
    currentVisibilityKm,
    currentWeather,
    game,
    openCombatReport,
    openDiscoveryDetails,
    operationalShipStats,
    renderLedger,
    revealExplorationSurvey,
    saveGameState,
    session,
    showMessage,
    updateHud,
  } = ctx;
  function handleDiscoveryDisposition(id, disposition) {
    const result = resolveDiscovery(
      game.discoveries,
      discoverySites,
      id,
      disposition,
      game.day,
    );
    if (!result.ok) {
      showMessage(result.reason);
      return;
    }
    game.coins += result.consequence.coins;
    recordVoyageEntry(game.voyageLedger, "finds", result.consequence.coins);
    if (result.consequence.standing)
      changeStanding(
        result.consequence.standing.faction,
        result.consequence.standing.amount,
      );
    completeSurveyContracts({
      type: "discovery",
      site: result.site,
      disposition,
    });
    let outcome;
    if (disposition === "secret") {
      outcome = "The coordinates remain in your private log.";
    } else if (result.consequence.route) {
      const route = result.consequence.route;
      const perDay = Math.round(route.units);
      outcome = `A trade route has opened: about ${perDay} unit${perDay === 1 ? "" : "s"} of ${goods[route.good]?.name || route.good} per day will move from ${route.origin} to ${route.destination}, beginning Day ${route.maturesDay}.`;
    } else {
      outcome = "The information is now public.";
    }
    addNews("Fate of " + result.site.name, outcome);
    showMessage(
      result.site.name +
        " · " +
        DISCOVERY_DISPOSITIONS[disposition].label +
        (result.consequence.coins
          ? " · +" + result.consequence.coins + " crowns"
          : ""),
      3.5,
    );
    updateHud();
    renderLedger();
    saveGameState();
  }

  function claimDiscovery(site) {
    if (!site || game.discoveries.found[site.id]) return;
    const record = recordDiscovery(game.discoveries, site.id, game.day);
    announceHonors(
      recordDiscoveryLog(game.flagship, {
        day: game.day,
        name: site.name,
        detail: site.description,
      }),
    );
    let recovery = "";
    const sample = discoverySample(site);
    if (sample) {
      const grant = grantCargo(
        game,
        sample.good,
        sample.units,
        goods,
        cargoCapacities(),
        { origin: site.name, day: game.day },
      );
      record.recovered = { good: sample.good, units: grant.granted };
      if (grant.granted > 0)
        recovery = `Recovered ${grant.granted} ${goods[sample.good].name}`;
    }
    addNews(
      "Discovery: " + site.name,
      `${site.description}${recovery ? ` ${recovery}.` : ""} Decide in the Captain’s Ledger whether to keep, sell, or share it.`,
    );
    showMessage(
      `DISCOVERY · ${site.name}${recovery ? ` · ${recovery}` : ""}`,
      4.5,
    );
    updateHud();
    saveGameState();
    openDiscoveryDetails(site);
  }

  function explorationHazardContext() {
    const weather = currentWeather();
    const stats = operationalShipStats();
    const equipped = game.shipUpgrades.equipped || {};
    const naturalist =
      specialistPower(specialistsAboard(game), "naturalist") * 10;
    return {
      hasSoundingGear:
        equipped.navigation === "brass-sextant" ||
        equipped.navigation === "tall-mast" ||
        game.shipUpgrades.activeClass === "barque" ||
        calculateShipIdentity(game.shipUpgrades).id === "explorer",
      hullCondition: game.operations.components.hull,
      visibilityKm: currentVisibilityKm(),
      weatherRoughness: weatherRoughness(weather, stats.stormResistance),
      hasClimberOrGuide:
        specialistPower(specialistsAboard(game), "navigator") >= 0.85,
      hasScholar:
        specialistPower(specialistsAboard(game), "naturalist") >= 0.85,
      hazardSpecialistBonus: naturalist,
    };
  }

  function applyExpeditionAftermath(events) {
    const notes = [];
    for (const event of events || []) {
      if (event.type === "crew-treatment") {
        const group =
          game.operations.crew.groups[event.role] ||
          game.operations.crew.groups.deck;
        group.injuries = Math.min(group.count, group.injuries + event.injuries);
        notes.push(`${event.title}: ${event.summary}`);
      } else if (event.type === "crew-trait") {
        const group = game.operations.crew.groups[event.role];
        if (!group) continue;
        group.experience = clamp(group.experience + event.experience, 0, 100);
        group.loyalty = clamp(group.loyalty + event.loyalty, 0, 100);
        group.traits = Array.from(
          new Set([...(group.traits || []), event.trait]),
        );
        notes.push(`${event.title}: ${event.summary}`);
      } else if (event.type === "rival-interest") {
        const rival = RIVAL_CAPTAINS[event.rivalIndex % RIVAL_CAPTAINS.length];
        const standing = game.rivals.captains[rival.id];
        standing.reputation = clamp(
          standing.reputation + event.reputation,
          0,
          100,
        );
        standing.relationship = clamp(
          standing.relationship + event.relationship,
          -100,
          100,
        );
        notes.push(`${rival.captain}: ${event.summary}`);
      } else if (event.type === "exclusive-demand") {
        changeStanding(event.faction, event.standing);
        notes.push(`${event.faction}: ${event.summary}`);
      } else if (event.type === "stranded-party") {
        game.operations.provisions = Math.max(
          0,
          game.operations.provisions - event.provisions,
        );
        advanceDays(event.days);
        notes.push(event.summary);
      } else if (event.type === "artifact-omen") {
        notes.push(
          `${event.summary} Watch for trouble near day ${event.triggerDay}.`,
        );
      } else if (event.type === "named-anchorage") {
        notes.push(event.summary);
      }
    }
    // The expedition's own news entry carries these notes.
    return notes;
  }

  function undertakeExpedition(site, approach) {
    const before = {
      day: game.day,
      provisions: game.operations.provisions,
      morale: game.operations.morale,
      coins: game.coins,
      components: { ...game.operations.components },
    };
    const result = resolveExpedition({
      state: game.exploration,
      site,
      approach,
      day: game.day,
      provisions: game.operations.provisions,
      morale: game.operations.morale,
      specialistBonus: specialistExplorationBonus(specialistsAboard(game)),
      hazardContext: explorationHazardContext(),
    });
    if (!result.ok) {
      showMessage(result.reason);
      return;
    }
    game.operations.provisions = Math.max(
      0,
      game.operations.provisions - result.provisionsUsed,
    );
    const hazardDamage = result.record.hazard?.damage || {};
    const damageResult = applyComponentDamage(game.operations, hazardDamage);
    game.operations = damageResult.operations;
    if (
      !session.currentPort &&
      checkFlagshipFoundering("The expedition's hazards broke her hull.")
    )
      return;
    advanceDays(result.days);
    // Wages and other dues fall due while the party is ashore.
    const paidAshore = Math.max(0, Math.round(before.coins - game.coins));
    game.operations.morale = clamp(
      game.operations.morale + result.moraleChange,
      0,
      100,
    );
    game.coins += result.record.reward;
    recordVoyageEntry(game.voyageLedger, "finds", result.record.reward);
    const discovery = discoverySites.find(
      (entry) => entry.id === result.discoveryId,
    );
    let recovery = "";
    if (discovery && !game.discoveries.found[discovery.id]) {
      const record = recordDiscovery(game.discoveries, discovery.id, game.day);
      announceHonors(
        recordDiscoveryLog(game.flagship, {
          day: game.day,
          name: discovery.name,
          detail: "Charted by an expedition ashore.",
        }),
      );
      if (result.record.success) {
        const sample = discoverySample(discovery);
        if (sample) {
          const grant = grantCargo(
            game,
            sample.good,
            sample.units,
            goods,
            cargoCapacities(),
            { origin: discovery.name, day: game.day },
          );
          record.recovered = { good: sample.good, units: grant.granted };
          if (grant.granted > 0)
            recovery = `, plus ${grant.granted} ${goods[sample.good].name} for the hold`;
        }
      }
    }
    const aftermathNotes = applyExpeditionAftermath(result.record.aftermath);
    revealExplorationSurvey(site, result.record.success);
    if (result.record.success)
      completeSurveyContracts({ type: "exploration", site });
    const hazardSummary = result.record.hazard?.notes?.length
      ? ` ${result.record.hazard.label ?? "Hazard"}: ${result.record.hazard.notes.join(" ")}`
      : "";
    const damageSummary = Object.entries(damageResult.applied)
      .filter(([, amount]) => amount > 0)
      .map(
        ([component, amount]) =>
          `${amount} ${SHIP_COMPONENTS[component].label.toLowerCase()}`,
      )
      .join(", ");
    const damageText = damageSummary ? ` Ship damage: ${damageSummary}.` : "";
    // Each note already reads "Who: what happened", so it follows the report
    // as its own sentence rather than after a second label and colon.
    const aftermathText = aftermathNotes.length
      ? ` In the aftermath — ${aftermathNotes.join(" ")}`
      : "";
    const outcome = result.record.success
      ? `${site.name} was surveyed${result.record.exceptional ? " with exceptional results" : ""}. The landmass is now inked on your chart, and ${result.record.reward} crowns of specimens and salvage were recovered${recovery}.${hazardSummary}${damageText}${aftermathText}`
      : `The expedition returned without completing its objective, but the landing area was added to your chart. ${failureCostText(before, result, paidAshore)}${hazardSummary}${damageText}${aftermathText}`;
    addNews("Shore expedition: " + site.name, outcome);
    closeExpeditionPanel();
    updateHud();
    saveGameState();
    const report = expeditionReport(
      site,
      approach,
      result,
      before,
      outcome,
      paidAshore,
    );
    if (session.automation) showMessage(report.notice, 4.5);
    else openCombatReport(report);
  }

  // What a shore expedition actually cost, against what its card promised,
  // for the report the captain reads on returning to the ship.
  function expeditionReport(
    site,
    approach,
    result,
    before,
    description,
    paidAshore = 0,
  ) {
    const plan = EXPLORATION_APPROACHES[approach];
    const losses = [];
    const gains = [];
    const days = Math.max(0, game.day - before.day);
    losses.push({
      label: "Days ashore",
      value: `${days}`,
      detail:
        days > plan.days
          ? `planned ${plan.days} · hazards and weather kept the party longer`
          : `planned ${plan.days}`,
    });
    const stores = Math.max(0, before.provisions - game.operations.provisions);
    losses.push({
      label: "Provisions",
      value: `−${stores}`,
      detail: `planned ${plan.provisions} · ${game.operations.provisions} left`,
    });
    if (paidAshore > 0)
      losses.push({
        label: "Crowns paid out",
        value: `−${paidAshore}`,
        detail: "wages and dues that fell due ashore",
      });
    if (result.record.injuries > 0)
      losses.push({
        label: "Crew injured",
        value: `${result.record.injuries}`,
        detail: "landing-party injuries need treatment",
      });
    for (const [key, component] of Object.entries(SHIP_COMPONENTS)) {
      const lost = Math.round(
        (before.components[key] ?? 0) - (game.operations.components[key] ?? 0),
      );
      if (lost > 0)
        losses.push({
          label: component.label,
          value: `−${lost}%`,
          detail: `now ${Math.round(game.operations.components[key])}%`,
        });
    }
    const morale = Math.round(game.operations.morale - before.morale);
    if (morale)
      (morale < 0 ? losses : gains).push({
        label: "Crew morale",
        value: `${morale > 0 ? "+" : "−"}${Math.abs(morale)}`,
        detail: `now ${Math.round(game.operations.morale)}`,
      });
    if (result.record.reward > 0)
      gains.push({
        label: "Specimens and salvage",
        value: `+${result.record.reward}`,
        detail: `purse now ${game.coins}`,
      });
    return {
      kicker: "Shore expedition",
      linesTitle: "What it cost and earned",
      title: result.record.success
        ? `${site.name} surveyed`
        : `Expedition failed · ${site.name}`,
      description,
      losses,
      gains,
      notice: result.record.success
        ? `EXPEDITION SUCCESS · ${site.name} charted · +${result.record.reward} crowns`
        : `EXPEDITION FAILED · ${site.name} · ${expeditionCostSummary(
            Math.max(0, game.day - before.day),
            stores,
            paidAshore,
            result.record.injuries,
          )}`,
    };
  }

  // The plain sentence a failed expedition's news entry closes with.
  function failureCostText(before, result, paidAshore) {
    return `It cost ${expeditionCostSummary(
      Math.max(0, game.day - before.day),
      Math.max(0, before.provisions - game.operations.provisions),
      paidAshore,
      result.record.injuries,
    )}.`;
  }

  return { claimDiscovery, handleDiscoveryDisposition, undertakeExpedition };
}
