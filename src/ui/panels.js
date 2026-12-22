import { seasonAtDay, SEASON_LENGTH } from "../core/seasons.js";
import { unreadNewsBadge } from "../core/state.js";
import {
  SCENARIO_LAW_COST,
  possessive,
  scenarioOf,
  theFaction,
} from "../core/merchant-scenario.js";
import { goodsIllustration } from "./port-art.js";
import { bestKnownSale } from "../core/market-memory.js";
import { paginateMarket } from "./port-workspace.js";
import {
  MAX_ORDER_UNITS,
  planMarketOrder,
  purseReserveWarning,
  sellQuoteLabel,
} from "../core/market-order.js";
import { marketOrderLimit } from "../core/market-order.js";
import { leaguesText } from "../core/sailing.js";
import { passageLength } from "../core/voyage-time.js";
import { goodPronoun } from "../core/guidance.js";
import { weatherReading } from "../core/weather.js";
import { sceneLighting } from "../core/lighting.js";
import {
  contractDeadline,
  contractsByUrgency,
  contractTimeLeftLabel,
  surveyContractBrief,
} from "../core/contracts.js";
import { inEarlyVoyageGrace } from "../core/early-voyage.js";
import { formatCrowns } from "../core/economy.js";
import { detailFacts, detailFactsMarkup } from "./detail-facts.js";
import { crewReadiness } from "../core/crew-readiness.js";
import { recordVoyageEntry } from "../core/voyage-ledger.js";
import { compassBearingDegrees } from "../core/navigation.js";
import { helmAdvice } from "../core/helm.js";
import { renderVoyageLedger, renderMarketNotes } from "./voyage-receipt.js";
import { updateElementProperty } from "./dom.js";
import { openExpeditionPanel } from "./expedition-panel.js";
import {
  renderCargoPlan,
  renderCustomsOffice,
  renderIntelOffice,
  renderPolitics,
  renderPortEvent,
  renderPortOpportunities,
  renderPortProjects,
  renderProductionChains,
  renderReadiness,
  renderShipyard,
  renderWarehouse,
  upgradeEffects,
} from "./port-panels.js";
import {
  assignCaptain,
  decommissionFleetShip,
  fleetDecommissionRefund,
} from "../core/fleet.js";
import { drawShip } from "../rendering.js";
import { renderOfficerCards } from "./officer-ambitions.js";
import { officerRequestNeedingAction } from "../core/specialists.js";
import { renderQuestJournal } from "./quest-journal.js";
import { recordQuestTrade } from "../core/quests.js";
import { fortuneStanding } from "../core/fortune.js";
import {
  previewLivery,
  renderShipLivery,
  renderShipLogbook,
} from "./ship-identity-panel.js";
import {
  clearCourse,
  courseBearing,
  compassDirection,
} from "../core/navigation.js";
import {
  bestCargoCompartment,
  syncCargoCounts,
  CARGO_COMPARTMENTS,
  createCargoLot,
  cargoLotDescription,
} from "../core/cargo.js";
import { RIVAL_CAPTAINS, rivalRelationshipLabel } from "../core/rivals.js";
import { crewVoyageModifiers, CREW_ROLES } from "../core/crew.js";
import {
  UPGRADE_SLOTS,
  calculateShipIdentity,
  calculateShipStats,
  SHIP_CLASSES,
  SHIP_UPGRADES,
} from "../core/upgrades.js";
import { EXPLORATION_APPROACHES } from "../core/exploration.js";
import {
  chooseFactionCharter,
  factionRivals,
  contractAcceptBlocker,
} from "../core/factions.js";
import { SPECIALIST_ROSTER } from "../core/specialists.js";
import {
  availableMarketGoods,
  portEvolution,
  regionalSummary,
} from "../core/regional.js";
import {
  buyPermit,
  canTrade,
  lawDetails,
  tradeQuote,
} from "../core/jurisdictions.js";
import {
  continueLegacySandbox,
  LEGACY_PATHS,
  legacyChecklist,
  legacyReadyForCapstone,
} from "../core/legacies.js";
import {
  DISCOVERY_DISPOSITIONS,
  seasonalSiteActive,
} from "../core/discoveries.js";
import {
  discoverySites,
  goods,
  HOME_PORT,
  productionChains,
} from "../world-data.js";
import {
  factionPrivilege,
  intelligenceFreshness,
  SHIP_COMPONENTS,
} from "../core/operations.js";
import { shipSpeedKnots } from "../core/sailing.js";

let panelContext;
let acceptContract,
  updateMilestoneCompletion,
  contractCargoCount,
  handleDiscoveryDisposition,
  undertakeExpedition,
  addNews,
  buyPriceFor,
  pricingOptions,
  cargoCapacities,
  cargoCount,
  closeDiscoveryDetails,
  completeLegacyCapstone,
  currentObjective,
  currentVisibilityKm,
  document,
  economyCondition,
  economyState,
  ensureContractOffers,
  game,
  getPortByName,
  guildStanding,
  legalStatusAt,
  localCurrent,
  hullConditionReadout,
  projectedPassageOperations,
  operationalShipStats,
  saveGameState,
  sellPriceFor,
  showMessage,
  contractRewardFor,
  stormArcPhrase,
  ui,
  worldEvents,
  WORLD,
  wrapX,
  ship,
  currentPort,
  nearExplorationSite,
  nearPort,
  startFleetRoute,
  fleetRouteSuggestions,
  fleetLayUpPreview,
  layUpFleetShip,
  knownFleetPorts,
  routeGuidanceTo;

export function configureUiPanels(context) {
  panelContext = context;
  syncPanelContext();
}

function syncPanelContext() {
  ({
    acceptContract,
    routeGuidanceTo,
    updateMilestoneCompletion,
    contractCargoCount,
    handleDiscoveryDisposition,
    undertakeExpedition,
    addNews,
    buyPriceFor,
    pricingOptions,
    cargoCapacities,
    cargoCount,
    closeDiscoveryDetails,
    completeLegacyCapstone,
    currentObjective,
    currentVisibilityKm,
    document,
    economyCondition,
    economyState,
    ensureContractOffers,
    game,
    getPortByName,
    guildStanding,
    legalStatusAt,
    localCurrent,
    hullConditionReadout,
    projectedPassageOperations,
    operationalShipStats,
    saveGameState,
    sellPriceFor,
    showMessage,
    contractRewardFor,
    stormArcPhrase,
    ui,
    worldEvents,
    WORLD,
    wrapX,
    startFleetRoute,
    fleetRouteSuggestions,
    fleetLayUpPreview,
    layUpFleetShip,
    knownFleetPorts,
  } = panelContext);
  ship = panelContext.inventory.ship;
  currentPort = panelContext.currentPort;
  nearExplorationSite = panelContext.nearExplorationSite;
  nearPort = panelContext.nearPort;
}

// On phones the objective's explanation folds away a few seconds after it
// appears (styles.css). Swapping between two identical folds restarts the
// timer whenever the objective itself changes.
let shownObjective = null;
let objectiveFold = "fold-b";

export function updateHud() {
  syncPanelContext();
  const readiness = crewReadiness(game.operations);
  const crewButton = document.getElementById("crewReadiness");
  updateElementProperty(crewButton, "hidden", !readiness.needsRest);
  updateElementProperty(
    crewButton,
    "textContent",
    `Crew: ${Math.round(readiness.morale)} morale · ${Math.round(readiness.fatigue)} fatigue · Shore leave →`,
  );
  const actionable = officerRequestNeedingAction(
    game.specialists,
    currentPort?.name ?? null,
  );
  const requestBadge = document.getElementById("officerRequestBadge");
  updateElementProperty(requestBadge, "hidden", !actionable);
  // Routine news goes to the ledger, not a notice: count what is new there.
  const newsBadge = document.getElementById("newsBadge");
  const unread = unreadNewsBadge(game.unreadNews);
  updateElementProperty(newsBadge, "hidden", !unread);
  updateElementProperty(newsBadge, "textContent", unread);
  updateElementProperty(
    document.getElementById("ledgerButton"),
    "ariaLabel",
    unread
      ? `Open captain’s ledger: ${game.unreadNews} new news ${game.unreadNews === 1 ? "entry" : "entries"}`
      : "Open captain’s ledger",
  );
  const shipButton = document.getElementById("shipButton");
  updateElementProperty(
    shipButton,
    "ariaLabel",
    actionable
      ? `Open officers: personal request due Day ${actionable.ambition.deadline}`
      : "Open ship’s register",
  );
  updateElementProperty(
    shipButton,
    "title",
    actionable
      ? `Officer request · Day ${actionable.ambition.deadline}`
      : "Ship’s register",
  );

  updateElementProperty(
    ui.speed,
    "textContent",
    shipSpeedKnots(ship.speed).toFixed(1) + " knots",
  );
  const dirs = ["E", "SE", "S", "SW", "W", "NW", "N", "NE"];
  const idx =
    Math.round(
      ((((game.windAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) /
        (Math.PI * 2)) *
        8,
    ) % 8;
  const currentInfo = localCurrent();
  updateElementProperty(
    ui.wind,
    "textContent",
    "Wind " +
      dirs[idx] +
      " · " +
      Math.round(game.windStrength * 100) +
      " knots" +
      (currentInfo.label ? " · " + currentInfo.label : ""),
  );
  const km = currentVisibilityKm();
  // One line: in heavy weather the storm phrase comes last and is clipped
  // first, with the whole reading kept in the tooltip.
  const visibilityReading =
    weatherReading(game.weatherName, {
      night: sceneLighting(panelContext.sceneTimeOfDay?.() ?? game.timeOfDay)
        .night,
      visibilityKm: km,
    }) +
    " · " +
    (km < 10 ? km.toFixed(1) : Math.round(km)) +
    " km sight · " +
    Math.round((wrapX(ship.x) / WORLD.w) * 360) +
    "° longitude" +
    (stormArcPhrase ? stormArcPhrase() : "");
  updateElementProperty(ui.visibility, "textContent", visibilityReading);
  updateElementProperty(ui.visibility, "title", visibilityReading);
  // The hull condition modeled in the dockyard, surfaced while under way.
  // A debug damage preset overrides the readout without touching the save.
  const hullCondition = hullConditionReadout
    ? hullConditionReadout()
    : Math.round(
        Math.max(
          0,
          Math.min(100, Number(game.operations.components?.hull) || 0),
        ),
      );
  updateElementProperty(ui.hull, "textContent", "Hull " + hullCondition + "%");
  updateElementProperty(
    ui.hull,
    "className",
    hullCondition < 25 ? "critical" : hullCondition < 60 ? "worn" : "",
  );
  updateElementProperty(ui.coins, "textContent", formatCrowns(game.coins));
  // The port header shows the purse too: keep it in step with actions taken
  // from the ledger or the HUD while docked.
  const portCoins = document.getElementById("portCoins");
  if (portCoins)
    updateElementProperty(portCoins, "textContent", formatCrowns(game.coins));
  // Fleet vessels trade while she lies in harbor; reprice an open market
  // order against the purse as it stands now.
  if (
    currentPort &&
    orderPreviewCoins !== game.coins &&
    document.getElementById("orderSummary")?.isConnected
  )
    updateOrderPreview();
  const calendar = seasonAtDay(game.day);
  updateElementProperty(
    ui.day,
    "textContent",
    `${calendar.label} · Day ${game.day}`,
  );
  updateElementProperty(
    ui.day,
    "title",
    `Year ${calendar.year} · ${calendar.label}, day ${calendar.dayOfSeason} of ${SEASON_LENGTH}. Seasons change as voyage days pass.`,
  );
  updateElementProperty(
    ui.hold,
    "textContent",
    cargoCount() + "/" + game.holdMax,
  );
  const objective = currentObjective({
    game,
    currentPortName: currentPort?.name || null,
    nearPortName: nearPort?.name || null,
    homePortName: HOME_PORT.name,
    rewardFor: contractRewardFor,
  });
  const objectiveKey = `${objective.id}|${objective.title}`;
  if (objectiveKey !== shownObjective) {
    shownObjective = objectiveKey;
    objectiveFold = objectiveFold === "fold-a" ? "fold-b" : "fold-a";
  }
  updateElementProperty(
    ui.course,
    "className",
    `${objective.urgency} ${objectiveFold}`,
  );
  updateElementProperty(ui.courseTitle, "textContent", objective.title);
  updateElementProperty(ui.courseDetail, "textContent", objective.detail);
  const objectiveAction =
    objective.action === "dock"
      ? "Dock now →"
      : objective.action === "trade"
        ? "Open contract board →"
        : objective.action === "vessel"
          ? "Prepare at dock →"
          : objective.action === "politics"
            ? "Open council →"
            : objective.action === "contracts"
              ? "Review survey →"
              : objective.action === "quests"
                ? "Open quests & goals →"
                : objective.action === "ledger"
                  ? "Open ledger →"
                  : "Open chart →";
  updateElementProperty(ui.courseAction, "textContent", objectiveAction);
  let destination = getPortByName(game.navigation.destination);
  // Keep the course until the ship ties up: a ship that merely brushes the
  // docking radius can carry on past it and still needs the way back.
  if (destination && currentPort?.name === destination.name) {
    clearCourse(game.navigation);
    saveGameState();
    destination = null;
  }
  // Lying off the course's own harbor, the objective card already says to
  // dock there; a second card repeating "drop sail and dock" only stacks.
  const dockingAtDestination =
    Boolean(destination) &&
    objective.action === "dock" &&
    objective.destination === destination.name &&
    nearPort?.name === destination.name;
  updateElementProperty(
    ui.plottedCourse,
    "hidden",
    !destination || dockingAtDestination,
  );
  // A course plotted for the objective's own harbor says everything the
  // objective card would, so the two become one card (headed by the
  // objective) instead of stacking over the sea.
  const merged =
    Boolean(destination) &&
    objective.action === "map" &&
    objective.destination === destination.name;
  updateElementProperty(ui.course, "hidden", merged);
  updateElementProperty(
    ui.plottedCourseKicker,
    "textContent",
    merged
      ? objective.title +
          (Number.isFinite(objective.deadline)
            ? ` · due Day ${objective.deadline}`
            : "")
      : "Plotted course",
  );
  updateElementProperty(
    ui.plottedCourse,
    "className",
    merged && objective.urgency === "danger" ? "danger" : "",
  );
  // The objective card above already opens the chart; one button is enough.
  updateElementProperty(
    ui.plottedCourseOpen,
    "hidden",
    !merged && objectiveAction === "Open chart →",
  );
  if (destination) {
    // Steer for the next waypoint of the drawn route; the straight line to
    // the harbor can run across headlands.
    const bearing =
      routeGuidanceTo(destination) || courseBearing(ship, destination, WORLD.w);
    const direction = compassDirection(bearing.angle);
    updateElementProperty(
      ui.plottedCourseTitle,
      "textContent",
      `${direction} · ${destination.name}`,
    );
    // Say when the leg being steered runs over charted shallows or squall
    // water, so a captain following the bearing can slow or bear away.
    const hazard =
      nearPort?.name === destination.name
        ? null
        : panelContext.courseLegHazardOn?.(bearing);
    updateElementProperty(
      ui.plottedCourseDetail,
      "textContent",
      nearPort?.name === destination.name
        ? "In docking range · drop sail and dock"
        : `${leaguesText(bearing.distance)} by route · ` +
            // Plain words for the turn, with the bearing for reference.
            `${sentenceCase(helmAdvice(ship.angle, bearing.angle).text || "steer")} ` +
            `(${compassBearingDegrees(bearing.angle)}°)` +
            (hazard
              ? ` · ⚠ ${hazard.type === "shoal" ? `${hazard.name} on this leg, slow down or bear away` : "squall water on this leg"}`
              : ""),
    );
  }
}

function renderMilestone(root) {
  syncPanelContext();

  root.innerHTML = "";
  const plan = scenarioOf(game);
  const steps = [
    {
      done: game.completedContracts >= 3,
      title: "Complete three contracts",
      detail: `${Math.min(game.completedContracts, 3)}/3 fulfilled on time`,
    },
    {
      done: game.milestone.shortageExploited,
      title:
        worldEvents.shortage.active || game.milestone.shortageExploited
          ? `Exploit ${plan.port}’s ${plan.goodName} shortage`
          : "Exploit a regional shortage",
      detail: game.milestone.shortageExploited
        ? `${formatCrowns(Math.round(game.milestone.shortageProfit))} of shortage profit`
        : worldEvents.shortage.active
          ? `Buy cheap ${plan.goodName} in ${plan.suppliers.join(" or ")}, then sell ${goodPronoun(plan.goodName)} in ${plan.port} · ` +
            `${Math.round(game.milestone.shortageProfit)}/${plan.profitTarget} profit`
          : "Complete two contracts to trigger a regional market event",
    },
    {
      done: guildStanding() >= SCENARIO_LAW_COST || game.laws.charter,
      title: `Build influence with ${theFaction(plan.faction)}`,
      detail: game.laws.charter
        ? "Influence spent to pass the law"
        : `${Math.min(guildStanding(), SCENARIO_LAW_COST)}/${SCENARIO_LAW_COST} with ${theFaction(plan.faction)}`,
    },
    {
      done: game.milestone.lawChanged,
      title: "Change regional trade law",
      detail: game.milestone.lawChanged
        ? `The ${plan.law.title} is in force`
        : `Petition for the ${plan.law.title} in ${plan.port} when prior steps are complete`,
    },
  ];
  steps.forEach((step, i) => {
    const d = document.createElement("div");
    const unlocked = i === 0 || steps.slice(0, i).every((x) => x.done);
    d.className =
      "milestone-step " +
      (step.done ? "done" : unlocked ? "pending" : "locked");
    d.innerHTML =
      "<b>" +
      (step.done ? "✓ " : "") +
      step.title +
      '</b><div class="small">' +
      step.detail +
      "</div>";
    root.append(d);
  });
  if (game.milestone.complete) {
    const done = document.createElement("div");
    done.className = "event-banner";
    done.innerHTML =
      "<b>Merchant Prince recognized</b>Your chartered seat grants a 250-crown completion bonus.";
    root.append(done);
  }
}

function renderLegacies(root) {
  syncPanelContext();

  if (!root) return;
  root.innerHTML = "";
  if (!game.milestone.complete) {
    root.innerHTML =
      '<p class="empty-note">Reach Merchant Prince to choose a lasting legacy.</p>';
    return;
  }
  if (!game.legacy.selected) {
    const intro = document.createElement("p");
    intro.className = "small";
    intro.textContent = "Choose one lasting legacy. The choice is permanent.";
    root.append(intro);
    const grid = document.createElement("div");
    grid.className = "legacy-grid";
    for (const path of Object.values(LEGACY_PATHS)) {
      const card = document.createElement("div");
      card.className = "legacy-card";
      card.innerHTML = `<b>${path.name}</b><span>${path.description}</span><span class="small">Final crisis: ${path.crisisTitle}</span>`;
      const button = document.createElement("button");
      button.className = "parchment";
      button.textContent = `Pursue ${path.name}`;
      button.onclick = () => {
        game.legacy.selected = path.id;
        addNews("Legacy chosen", `You will pursue the ${path.name} legacy.`);
        renderLegacies(root);
        saveGameState();
      };
      card.append(button);
      grid.append(card);
    }
    root.append(grid);
    return;
  }
  const path = LEGACY_PATHS[game.legacy.selected];
  const heading = document.createElement("div");
  heading.className = "event-banner";
  heading.innerHTML = `<b>${path.name}</b>${path.description}`;
  root.append(heading);
  for (const item of legacyChecklist(game)) {
    const row = document.createElement("div");
    row.className = "milestone-step " + (item.done ? "done" : "pending");
    row.innerHTML = `<b>${item.done ? "✓ " : ""}${item.title}</b><div class="small">${item.detail}</div>`;
    root.append(row);
  }
  const crisis = document.createElement("div");
  crisis.className = "legacy-crisis";
  crisis.innerHTML = `<b>${path.crisisTitle}</b><span>${path.crisis}</span>`;
  const ready = legacyReadyForCapstone(game);
  if (!game.legacy.capstoneComplete && !ready) {
    const note = document.createElement("span");
    note.className = "small";
    note.textContent = "Finish the checklist to sail the capstone voyage.";
    crisis.append(note);
  } else if (!game.legacy.capstoneComplete) {
    const button = document.createElement("button");
    button.className = "parchment";
    button.textContent = "Complete capstone voyage";
    button.onclick = () => {
      const result = completeLegacyCapstone(game);
      if (!result.ok) return showMessage(result.reason);
      addNews(`${result.path.name} legacy fulfilled`, result.path.ending);
      showMessage(`${result.path.name.toUpperCase()} · Legacy fulfilled`, 6);
      renderLegacies(root);
      saveGameState();
    };
    crisis.append(button);
  }
  root.append(crisis);
  if (game.legacy.capstoneComplete) {
    const ending = document.createElement("div");
    ending.className = "event-banner legacy-ending";
    ending.innerHTML = `<b>Ending: ${path.name}</b>${path.ending}`;
    if (game.legacy.sandbox) {
      const note = document.createElement("span");
      note.className = "small";
      note.textContent = "Sandbox mode: trade on freely.";
      ending.append(note);
    } else {
      const sandbox = document.createElement("button");
      sandbox.className = "parchment";
      sandbox.textContent = "Continue in sandbox mode";
      sandbox.onclick = () => {
        continueLegacySandbox(game);
        showMessage("Sandbox mode · trade on freely.", 5);
        renderLegacies(root);
        saveGameState();
      };
      ending.append(sandbox);
    }
    root.append(ending);
  }
}

function renderContractList(root, contracts, active = false) {
  syncPanelContext();

  root.innerHTML = "";
  if (!contracts.length) {
    root.innerHTML =
      '<p class="empty-note">' +
      (active
        ? "No active contracts. Visit a port contract board."
        : "No contracts on this board until it refreshes.") +
      "</p>";
    return;
  }
  contracts.forEach((contract) => {
    const survey = surveyContractBrief(contract);
    const card = document.createElement("div");
    card.className = "contract-card" + (active ? " active" : "");
    card.dataset.contractKind = survey ? "survey" : "delivery";
    if (contract.urgent) card.dataset.urgent = "true";
    const head = document.createElement("div");
    head.className = "contract-head";
    head.innerHTML = "<b>" + contract.title + "</b>";
    const cargo = survey
      ? "Survey"
      : `${contract.cargoUnits} hold · ${contract.cargoName}`;
    const meta = document.createElement("div");
    meta.className = "contract-meta";
    // An accepted contract reads with the same labelled facts as the board,
    // with the time left beside its due day.
    const timeLeft = active ? contractTimeLeftLabel(contract, game.day) : "";
    if (active)
      meta.innerHTML = detailFactsMarkup([
        [
          "Cargo",
          cargo.charAt(0).toUpperCase() +
            cargo.slice(1) +
            (contract.perishable ? " · perishable" : ""),
        ],
        ["Destination", contract.destination],
        ["Sponsor", contract.faction],
        [
          "Due",
          `Day ${contract.deadline} · ${timeLeft.charAt(0).toLowerCase()}${timeLeft.slice(1)}`,
        ],
        ["Pay", formatCrowns(contractRewardFor(contract))],
        ["Influence", `+${contract.influence}`],
      ]);
    else {
      const days = Number(contract.estimatedDays);
      const watches = Number(contract.estimatedWatches);
      meta.innerHTML = detailFactsMarkup([
        ["Cargo", cargo.charAt(0).toUpperCase() + cargo.slice(1)],
        ["Destination", contract.destination],
        ["Sponsor", contract.faction],
        [
          survey ? "Survey work" : "Passage",
          // Survey work is reckoned in days; a passage in watches when it
          // is shorter than a day (offers saved before watches use days).
          !survey && Number.isFinite(watches) && watches > 0
            ? `~${passageLength(watches)}`
            : `~${contract.estimatedDays} ${days === 1 ? "day" : "days"}`,
        ],
        [
          "Due",
          `Day ${contractDeadline(contract, game.day, {
            newCaptain: inEarlyVoyageGrace(game),
          })}${contract.urgent || contract.perishable ? " · no late delivery" : ""}`,
        ],
        ["Pay", formatCrowns(contractRewardFor(contract))],
        ["Influence", `+${contract.influence}`],
      ]);
    }
    // A one-line comparison for the board's list rows: pay first, then the
    // deadline it would carry and the space it takes.
    if (!active)
      card.dataset.summary = [
        `${contractRewardFor(contract)} crowns`,
        `due Day ${contractDeadline(contract, game.day, {
          newCaptain: inEarlyVoyageGrace(game),
        })}`,
        survey ? "survey" : `${contract.cargoUnits} hold`,
        contract.destination &&
          !contract.title.includes(contract.destination) &&
          `to ${contract.destination}`,
        contract.perishable && "perishable",
      ]
        .filter(Boolean)
        .join(" · ");
    card.append(head);
    if (survey) {
      // Where a matching site lies, so the instruction can be acted on.
      const lead = panelContext.surveyLeadFor?.(contract);
      for (const text of [
        survey.description,
        survey.instruction,
        survey.progress,
        lead,
      ].filter(Boolean)) {
        const line = document.createElement("p");
        line.textContent = text;
        card.append(line);
      }
    }
    card.append(meta);
    if (!active) {
      const blocker = contractAcceptBlocker(contract, {
        activeContracts: game.activeContracts,
        charter: game.factionCharter,
        holdUsed: cargoCount(),
        holdMax: game.holdMax,
      });
      const button = document.createElement("button");
      button.className = "parchment";
      button.textContent = blocker ? blocker.label : "Accept contract";
      button.disabled = Boolean(blocker);
      if (blocker) button.title = blocker.reason;
      button.onclick = () => acceptContract(contract.id);
      card.append(button);
    }
    root.append(card);
  });
}

export function renderPortSystems() {
  syncPanelContext();

  if (!currentPort) return;
  const regional = game.regionalEconomy[currentPort.name];
  const summary = regionalSummary(regional);
  const evolution = portEvolution(regional);
  const features = [
    evolution.cranes && "towering cargo cranes",
    evolution.foundries && "smoking foundries",
    evolution.warehouses && "new warehouses",
    evolution.fortifications && "harbor fortifications",
  ].filter(Boolean);
  const collapsed = Object.entries(regional.industries)
    .filter(([, industry]) => industry.collapsed)
    .map(([id]) => productionChains.find((chain) => chain.id === id)?.name)
    .filter(Boolean);
  document.getElementById("portEvolution").innerHTML =
    `<b>${features.length ? features.join(", ") : "A modest working harbor"}</b>` +
    `<span>${summary.pirateAttention >= 50 ? "Pirates are watching this wealthy harbor. " : ""}${summary.politicalAttention >= 50 ? "Courts and factions contest its growing influence. " : ""}${summary.unrest >= 45 ? "Protests and outward migration trouble the streets. " : ""}${collapsed.length ? `Collapsed: ${collapsed.join(", ")}. Restoration capital is required.` : ""}</span>`;
  renderPortOpportunities();
  renderMarket();
  renderCustomsOffice();
  renderCargoPlan();
  renderWarehouse();
  renderPortProjects();
  renderProductionChains();
  renderPortEvent();
  renderIntelOffice();
  renderContractList(
    document.getElementById("contractBoard"),
    contractsByUrgency(ensureContractOffers(currentPort)),
    false,
  );
  renderPolitics();
  renderShipyard();
  renderReadiness();
  renderOfficers(document.getElementById("harborOfficers"));
  panelContext.renderHarborPresentation();
  panelContext.refreshPortWorkspace();
}

// Officer cards appear in the Ship's Register and, while docked, in the
// harbor's Officers workspace, where promises bound for this port are kept.
function renderOfficers(root) {
  if (!root) return;
  renderOfficerCards(root, {
    specialists: game.specialists,
    day: game.day,
    coins: game.coins,
    portName:
      currentPort && (game.legal.portBans[currentPort.name] || 0) < game.day
        ? currentPort.name
        : null,
    contracts: game.activeContracts,
    rewardFor: contractRewardFor,
    onChoose: panelContext.chooseOfficerAmbition,
    onPlotCourse: panelContext.plotOfficerCourse,
  });
}

let marketSelection = {
  port: null,
  key: null,
  direction: "buy",
  quantity: 1,
  filter: "all",
};

// Forget the exchange's filter and selection so the next visit starts fresh.
export function resetMarketSelection() {
  marketSelection.port = null;
}

function renderMarket() {
  syncPanelContext();
  if (marketSelection.port !== currentPort.name) {
    marketSelection = {
      port: currentPort.name,
      key: null,
      direction: "buy",
      quantity: 1,
      filter: "all",
    };
    document.getElementById("marketReceipt").textContent = "";
  }
  document.getElementById("portCoins").textContent = formatCrowns(game.coins);
  document.getElementById("portHold").textContent =
    cargoCount() + "/" + game.holdMax;
  const market = document.getElementById("market");
  market.replaceChildren();
  const available = availableMarketGoods(
    game.regionalEconomy[currentPort.name],
    productionChains,
    Object.keys(goods),
    currentPort.industries,
  );
  // Goods already aboard remain sellable even when local production collapses.
  const keys = Object.keys(goods).filter(
    (key) => available.has(key) || game.cargo[key] > 0,
  );
  if (!keys.includes(marketSelection.key)) marketSelection.key = keys[0];
  document.querySelectorAll(".market-filters button").forEach((button) => {
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.filter === marketSelection.filter),
    );
    button.onclick = () => {
      marketSelection.filter = button.dataset.filter;
      // The Aboard filter lists only cargo already carried, so selling is the
      // likely next step there.
      if (marketSelection.filter === "aboard") {
        marketSelection.direction = "sell";
        marketSelection.quantity = 1;
      }
      renderMarket();
      document
        .querySelector(
          `.market-filters [data-filter="${marketSelection.filter}"]`,
        )
        .focus();
    };
  });
  const visibleKeys = keys.filter((key) => {
    if (marketSelection.filter === "aboard") return game.cargo[key] > 0;
    if (marketSelection.filter === "demand")
      return ["Shortage", "Tight"].includes(economyCondition(currentPort, key));
    if (marketSelection.filter === "restricted")
      return legalStatusAt(currentPort, key) !== "legal";
    return true;
  });
  // The transaction preview always follows a listed good, so a filter that
  // hides the selection cannot leave an off-list purchase ready to confirm.
  if (!visibleKeys.includes(marketSelection.key))
    marketSelection.key = visibleKeys[0] ?? null;
  const visible = visibleKeys.length;
  for (const key of visibleKeys) {
    const state = economyState(currentPort, key);
    const status = legalStatusAt(currentPort, key);
    const condition = economyCondition(currentPort, key);
    const premium = Boolean(
      goods[key].premiumPorts?.includes(currentPort.name),
    );
    const row = document.createElement("div");
    row.dataset.good = key;
    row.className =
      "exchange-row" + (marketSelection.key === key ? " selected" : "");
    const label = document.createElement("button");
    label.type = "button";
    label.className = "exchange-good";
    label.setAttribute("aria-pressed", String(marketSelection.key === key));
    // Where this good last fetched the most, from prices seen on earlier
    // visits and bought circulars, so a buyer knows where it might sell.
    const bestSale = bestKnownSale(game.marketNotes, game.intelligence, key, {
      exclude: currentPort.name,
      day: game.day,
    });
    const saleHint = bestSale
      ? `<small class="exchange-best-sale">Best sale seen: ${bestSale.price} at ${bestSale.port}${bestSale.day === game.day ? " today" : ` · Day ${bestSale.day}`}</small>`
      : "";
    label.innerHTML = `<span class="exchange-illustration">${goodsIllustration(key)}</span><span><b>${goods[key].name}</b><small>${Math.floor(state.stock)} local${game.cargo[key] ? ` · ${game.cargo[key]} aboard` : ""} · ${condition}${status === "legal" ? "" : " · " + lawDetails(status).label}${premium ? " · Premium market" : ""}</small>${saleHint}</span>`;
    label.onclick = () => {
      marketSelection.key = key;
      marketSelection.quantity = 1;
      renderMarket();
      focusOrderControl();
    };
    row.append(label);
    const prices = {};
    for (const direction of ["buy", "sell"]) {
      // Lots differ in quality, provenance and freshness, so the sell column
      // quotes the average a unit of the cargo aboard would fetch, matching
      // what selling it all returns rather than the first lot alone.
      const aboard = Math.min(game.cargo[key] || 0, MAX_ORDER_UNITS);
      const units = direction === "sell" && aboard > 0 ? aboard : 1;
      const plan = marketOrder(key, direction, units);
      const price =
        (Number.isFinite(plan.total) ? Math.round(plan.total / units) : null) ??
        tradeQuote(
          direction === "buy"
            ? buyPriceFor(currentPort, key)
            : sellPriceFor(currentPort, key),
          status,
          direction,
        );
      prices[direction] = price;
      const heading =
        direction === "buy"
          ? { label: "Buy", title: "What one unit of fresh stock costs here." }
          : sellQuoteLabel({
              aboard,
              sellPrice: price,
              buyPrice: prices.buy,
              premium,
            });
      const button = document.createElement("button");
      button.type = "button";
      button.className = "exchange-price";
      button.title = heading.title;
      button.innerHTML = `<small>${heading.label}</small><b>${price}</b>`;
      button.setAttribute(
        "aria-label",
        `Preview ${direction} ${goods[key].name}`,
      );
      button.onclick = () => {
        marketSelection.key = key;
        marketSelection.direction = direction;
        marketSelection.quantity = 1;
        renderMarket();
        focusOrderControl();
      };
      row.append(button);
    }
    market.append(row);
  }
  if (!visible)
    market.innerHTML =
      '<p class="empty-note">No goods match this filter. Choose All goods to view the exchange.</p>';
  renderMarketOrder();
  paginateMarket(
    market,
    marketSelection.key,
    `${currentPort.name}:${marketSelection.filter}`,
  );
}

export function openMarketGood(key) {
  syncPanelContext();
  panelContext.openHarborService("market", "market");
  marketSelection.key = key;
  marketSelection.direction = "buy";
  marketSelection.quantity = 1;
  marketSelection.filter = "all";
  renderMarket();
  if (marketSelection.key !== key) {
    const root = document.getElementById("marketOrder");
    root.innerHTML = `<h3>${goods[key].name}</h3><p class="small">This manufactured good is not listed here yet. Invest in its workshop to unlock exchange listings.</p><button class="parchment" type="button">View local workshops →</button>`;
    const workshop = root.querySelector("button");
    workshop.onclick = () =>
      panelContext.openHarborService("market", "productionChains");
    workshop.focus();
    return;
  }
  focusOrderControl();
}

// Return focus to the order's quantity field, or, when a trade emptied the
// filtered list and the order panel is gone, to the active market filter.
function focusOrderControl() {
  const target =
    document.getElementById("orderQuantity") ??
    document.querySelector(
      `.market-filters [data-filter="${marketSelection.filter}"]`,
    );
  target?.focus();
}

function marketOrderInput(key, direction, quantity) {
  return {
    direction,
    quantity,
    pricing: pricingOptions(currentPort, key),
    legal: game.legal,
    status: legalStatusAt(currentPort, key),
    lots: game.cargoLots,
    coins: game.coins,
    holdUsed: cargoCount(),
    holdMax: game.holdMax,
  };
}

function marketOrder(key, direction, quantity) {
  return planMarketOrder(marketOrderInput(key, direction, quantity));
}

// After an order goes through, its button stays disabled for a moment, so a
// double click places one order, not two.
const ORDER_SETTLE_MS = 600;
let marketOrderSettlingUntil = 0;

function renderMarketOrder() {
  const root = document.getElementById("marketOrder");
  const { key, direction, quantity } = marketSelection;
  if (!key) {
    root.innerHTML =
      marketSelection.filter === "all"
        ? '<p class="empty-note">No goods are available at this exchange.</p>'
        : '<p class="empty-note">Nothing is listed under this filter. Choose All goods to trade.</p>';
    return;
  }
  const status = legalStatusAt(currentPort, key);
  // Nothing aboard leaves nothing to sell, so the order falls back to buying;
  // a market with none in stock leaves nothing to buy, so with the good
  // aboard it opens on selling.
  const stocked = Math.floor(pricingOptions(currentPort, key).state.stock) >= 1;
  if (direction === "sell" && !(game.cargo[key] > 0)) {
    marketSelection.direction = "buy";
    return renderMarketOrder();
  }
  if (direction === "buy" && !stocked && game.cargo[key] > 0) {
    marketSelection.direction = "sell";
    marketSelection.quantity = Math.max(
      1,
      Math.min(marketSelection.quantity || 1, game.cargo[key]),
    );
    return renderMarketOrder();
  }
  const limit = marketOrderLimit(marketOrderInput(key, direction, 1));
  root.innerHTML = `<div class="order-good"><span class="exchange-illustration">${goodsIllustration(key)}</span><h3>${goods[key].name}</h3></div><div class="order-directions" role="group" aria-label="Transaction direction"><button type="button" data-direction="buy" aria-pressed="${direction === "buy"}"${stocked || !(game.cargo[key] > 0) ? "" : ' disabled title="None in stock at this market."'}>Buy</button><button type="button" data-direction="sell" aria-pressed="${direction === "sell"}"${game.cargo[key] > 0 ? "" : ' disabled title="None of this good is aboard."'}>Sell</button></div><label class="quantity-label" for="orderQuantity">Quantity</label><div class="order-quantity"><button type="button" id="orderLess" aria-label="Decrease quantity">−</button><input id="orderQuantity" type="number" min="1" max="${Math.max(1, limit)}" step="1" value="${quantity}" inputmode="numeric"><button type="button" id="orderMore" aria-label="Increase quantity">+</button><button type="button" id="orderMax">Max</button></div><div id="orderSummary" class="order-summary" aria-live="polite"></div><button class="parchment order-confirm" type="button" id="confirmOrder"></button><div id="orderReason" class="order-reason" role="status"></div><div class="order-manifest"></div>`;
  root.querySelectorAll("[data-direction]").forEach((button) => {
    button.onclick = () => {
      marketSelection.direction = button.dataset.direction;
      // A buy quantity carried over to Sell can exceed what is aboard; cap it
      // at the units held so the preview starts from a sale that can be made.
      if (marketSelection.direction === "sell") {
        const aboard = Math.max(0, Math.floor(Number(game.cargo[key]) || 0));
        const current = Number.isInteger(marketSelection.quantity)
          ? marketSelection.quantity
          : 1;
        marketSelection.quantity = Math.max(1, Math.min(current, aboard));
      }
      renderMarketOrder();
      root
        .querySelector(`[data-direction="${marketSelection.direction}"]`)
        .focus();
    };
  });
  const input = root.querySelector("input");
  const change = (value) => {
    marketSelection.quantity = value;
    input.value = value;
    updateOrderPreview();
  };
  input.oninput = () => {
    marketSelection.quantity = input.valueAsNumber;
    updateOrderPreview();
  };
  root.querySelector("#orderLess").onclick = () =>
    change(Math.max(1, (input.valueAsNumber || 1) - 1));
  root.querySelector("#orderMore").onclick = () =>
    change(Math.min(Math.max(1, limit), (input.valueAsNumber || 0) + 1));
  root.querySelector("#orderMax").onclick = () => change(Math.max(1, limit));
  root.querySelector("#confirmOrder").onclick = executeMarketOrder;
  const access = canTrade({
    state: game.legal,
    portName: currentPort.name,
    good: key,
    status,
    day: game.day,
    units: game.cargo[key],
  });
  if (
    status === "licensed" &&
    !access.ok &&
    !game.legal.portBans[currentPort.name]
  ) {
    const permit = document.createElement("button");
    permit.type = "button";
    permit.className = "parchment";
    permit.textContent = "Obtain permit · 35 crowns";
    permit.disabled = game.coins < 35;
    permit.onclick = () => {
      const result = buyPermit(
        game.legal,
        currentPort.name,
        key,
        game.day,
        game.coins,
      );
      if (!result.ok) return showMessage(result.reason);
      // A permit is a customs fee for the cargo this voyage carries.
      recordVoyageEntry(
        game.voyageLedger,
        "customs",
        game.coins - result.coins,
      );
      game.coins = result.coins;
      document.getElementById("marketReceipt").textContent =
        `Permit issued for ${goods[key].name} through Day ${result.expiresDay}.`;
      renderPortSystems();
      updateHud();
      saveGameState();
    };
    root.querySelector("#confirmOrder").hidden = true;
    root.querySelector("#confirmOrder").after(permit);
  }
  const manifest = root.querySelector(".order-manifest");
  const lots = game.cargoLots.filter((lot) => lot.key === key);
  if (lots.length) {
    const cargo = document.createElement("button");
    cargo.type = "button";
    cargo.textContent = `Inspect ${lots.length} cargo lots →`;
    cargo.onclick = () => panelContext.openHarborService("harbor", "cargoPlan");
    manifest.append(cargo);
  }
  updateOrderPreview();
}

// The purse the open order was last priced against.
let orderPreviewCoins = null;

function updateOrderPreview() {
  const { key, direction, quantity } = marketSelection;
  const plan = marketOrder(key, direction, quantity);
  orderPreviewCoins = game.coins;
  document.getElementById("orderSummary").innerHTML =
    `<div><span>${direction === "buy" ? "Total cost" : "Sale proceeds"}</span><strong>${plan.total === undefined ? "—" : plan.total} <small>crowns</small></strong></div><div><span>Purse after</span><b>${plan.ok ? formatCrowns(plan.coinsAfter) : "—"}</b></div><div><span>Hold after</span><b>${plan.ok ? plan.holdAfter : "—"} / ${game.holdMax}</b></div>`;
  const confirm = document.getElementById("confirmOrder");
  const settling = marketOrderSettlingUntil - Date.now();
  confirm.disabled = !plan.ok || settling > 0;
  if (settling > 0)
    setTimeout(() => {
      syncPanelContext();
      if (confirm.isConnected && currentPort) updateOrderPreview();
    }, settling + 10);
  const verb = direction === "buy" ? "Buy" : "Sell";
  confirm.textContent =
    Number.isInteger(quantity) && quantity > 0 && plan.total !== undefined
      ? `${verb} ${quantity} · ${plan.total} crowns`
      : verb;
  const caution = plan.ok
    ? purseReserveWarning(
        direction,
        game.coins,
        plan.coinsAfter,
        undefined,
        panelContext.nextWages?.(),
      )
    : null;
  document.getElementById("orderReason").textContent = plan.ok
    ? (caution ?? "")
    : plan.reason;
  document.getElementById("orderReason").classList.toggle("blocked", !plan.ok);
  document
    .getElementById("orderReason")
    .classList.toggle("caution", Boolean(caution));
}

function executeMarketOrder() {
  const { key, direction, quantity } = marketSelection;
  const result = tradeAtPort(key, direction, quantity);
  if (!result.ok) updateOrderPreview();
  return result;
}

// Shared by the market confirmation button and the opt-in automation API.
export function tradeAtPort(key, direction, quantity) {
  syncPanelContext();
  if (!currentPort || !goods[key])
    return { ok: false, reason: "Dock at a market and choose a known good." };
  const listed = availableMarketGoods(
    game.regionalEconomy[currentPort.name],
    productionChains,
    Object.keys(goods),
    currentPort.industries,
  );
  if (!listed.has(key) && !game.cargo[key])
    return { ok: false, reason: "This good is not listed at this exchange." };
  const plan = marketOrder(key, direction, quantity);
  if (!plan.ok) {
    return plan;
  }
  const flagged = [];
  if (direction === "buy") {
    plan.prices.forEach((cost) => {
      const lot = createCargoLot({
        key,
        cost,
        origin: currentPort.name,
        day: game.day,
        sequence: game.cargoLots.length,
        good: goods[key],
      });
      lot.compartment = bestCargoCompartment(
        lot,
        cargoCapacities(),
        game.cargoLots,
      );
      game.cargoLots.push(lot);
      if (lot.legalStatus !== "legal") flagged.push(lot.legalStatus);
    });
  } else {
    recordQuestTrade(
      game,
      plan.total -
        plan.soldLots.reduce(
          (total, lot) => total + (lot.cost ?? goods[key].base),
          0,
        ),
    );
    const sold = new Set(plan.soldLots);
    game.cargoLots = game.cargoLots.filter((lot) => !sold.has(lot));
    panelContext.recordRivalSale(currentPort, key, plan.soldLots.length);
    const campaign = scenarioOf(game);
    if (
      worldEvents.shortage.active &&
      currentPort.name === campaign.port &&
      key === campaign.good
    ) {
      game.milestone.shortageProfit += plan.soldLots.reduce(
        (sum, lot, index) =>
          sum + Math.max(0, plan.prices[index] - (lot.cost ?? goods[key].base)),
        0,
      );
      if (
        game.milestone.shortageProfit >= campaign.profitTarget &&
        !game.milestone.shortageExploited
      ) {
        game.milestone.shortageExploited = true;
        addNews(
          "A timely market coup",
          `Your ${campaign.goodName} sales into ${campaign.port}’s shortage proved the case for the ${campaign.law.title}.`,
        );
        showMessage(
          `SHORTAGE EXPLOITED · Your sales strengthened ${possessive(theFaction(campaign.faction))} petition.`,
          4,
        );
      }
    }
  }
  game.coins = plan.coinsAfter;
  if (direction === "sell") {
    recordVoyageEntry(game.voyageLedger, "sales", plan.total, currentPort.name);
    recordVoyageEntry(
      game.voyageLedger,
      "cargoCost",
      plan.soldLots.reduce(
        (sum, lot) => sum + (lot.cost ?? goods[key].base),
        0,
      ),
      currentPort.name,
    );
  }
  economyState(currentPort, key).stock = plan.stockAfter;
  panelContext.playCue?.(direction === "buy" ? "purchase" : "sale");
  panelContext.rememberLocalMarket();
  syncCargoCounts(game, goods);
  if (direction === "sell") updateMilestoneCompletion();
  // A lot that came aboard counterfeit or embargoed is named at once, with
  // what it means, rather than left as a tag on the cargo card.
  const counterfeit = flagged.filter((status) => status === "counterfeit");
  const embargoed = flagged.filter((status) => status === "embargoed");
  const cargoWarning = [
    counterfeit.length
      ? ` ⚠ ${counterfeit.length} lot${counterfeit.length === 1 ? " proved" : "s proved"} counterfeit: worth 18% less at sale, and inspectors may confiscate ${counterfeit.length === 1 ? "it" : "them"} and mark your reputation. ${cargoCapacities().concealed > 0 ? `A concealed locker (Dock → Cargo) hides ${counterfeit.length === 1 ? "it" : "them"} from most inspections.` : `Selling ${counterfeit.length === 1 ? "it" : "them"} soon limits the risk; Smuggler’s lockers from the shipyard would conceal such cargo.`}`
      : "",
    embargoed.length
      ? ` ⚠ ${embargoed.length} lot${embargoed.length === 1 ? " is" : "s are"} embargoed goods: worth more, but inspectors may confiscate ${embargoed.length === 1 ? "it" : "them"}.`
      : "",
  ].join("");
  document.getElementById("marketReceipt").textContent =
    `${direction === "buy" ? "Purchased" : "Sold"} ${quantity} ${goods[key].name} · ${plan.total} crowns · ${plan.holdAfter}/${game.holdMax} hold.${cargoWarning}`;
  // The chosen quantity stays (within what can still be traded), so a quick
  // second press repeats the order the button named rather than a 1-unit one.
  marketSelection.quantity = Math.max(
    1,
    Math.min(quantity, marketOrderLimit(marketOrderInput(key, direction, 1))),
  );
  marketOrderSettlingUntil = Date.now() + ORDER_SETTLE_MS;
  renderPortSystems();
  updateHud();
  saveGameState();
  focusOrderControl();
  return plan;
}

// What the captain's purse draws onto them, and what their works cost daily.
function renderFortune(root) {
  if (!root) return;
  const { value, tier } = fortuneStanding(game);
  const arrears = game.fortune?.arrears || 0;
  root.className = "port-fortune";
  root.dataset.tier = tier.id;
  root.innerHTML =
    `<span><b>${tier.name}</b> · ${formatCrowns(value)}</span>` +
    `<span class="small">${tier.effect}</span>` +
    (arrears
      ? `<span class="port-project-blocked">${formatCrowns(arrears)} in arrears: funded lights and shipyards stand idle until paid.</span>`
      : "");
}

export function renderLedger() {
  syncPanelContext();
  renderFortune(document.getElementById("fortuneLedger"));
  renderVoyageLedger(
    document.getElementById("voyageLedger"),
    game.voyageLedger,
  );
  renderMarketNotes(
    document.getElementById("marketNotesLedger"),
    game.marketNotes,
    goods,
    game.day,
  );

  renderQuestJournal(document.getElementById("questJournal"), {
    game,
    onChange: () => {
      renderPortSystems();
      renderLedger();
      updateHud();
      saveGameState();
    },
    onMessage: (message) => {
      document.getElementById("questStatus").textContent = message;
      addNews("Quest completed", message);
      showMessage(message);
    },
  });
  renderMilestone(document.getElementById("milestoneLedger"));
  panelContext.renderRivalDossier();
  renderLegacies(document.getElementById("legacyLedger"));
  // Legacies only matter once the milestone is reached; hide the card before.
  const legacyCard = document.getElementById("legacyCard");
  if (legacyCard) legacyCard.hidden = !game.milestone.complete;
  renderContractList(
    document.getElementById("activeContractsLedger"),
    game.activeContracts,
    true,
  );
  renderDiscoveries();
  const factions = document.getElementById("factionLedger");
  factions.innerHTML = "";
  const standings = Object.entries(game.factionStanding)
    .filter(([, v]) => v !== 0)
    .sort((a, b) => b[1] - a[1]);
  if (!standings.length)
    factions.innerHTML =
      '<p class="empty-note">Complete contracts to build political standing.</p>';
  else
    standings.forEach(([name, value]) => {
      const privilege = factionPrivilege(value);
      const row = document.createElement("div");
      row.className = "standing-row";
      row.innerHTML =
        "<span>" +
        name +
        '<span class="small">' +
        privilege.label +
        " · " +
        privilege.privilege +
        (factionRivals(name).length
          ? " · Rivals: " + factionRivals(name).join(", ")
          : "") +
        "</span></span><b>" +
        (value < 0 ? `−${Math.abs(value)}` : value) +
        "</b>";
      factions.append(row);
      if (value >= 45 && !game.factionCharter) {
        const charter = document.createElement("button");
        charter.className = "parchment";
        charter.textContent = `Accept ${name} charter`;
        charter.onclick = () => {
          const result = chooseFactionCharter(game, name);
          if (!result.ok) return showMessage(result.reason);
          addNews(
            "Formal charter sworn",
            `You entered the service of ${name}. Its rivals have closed their doors.`,
          );
          renderLedger();
          updateHud();
        };
        factions.append(charter);
      }
    });
  if (game.factionCharter) {
    const charter = document.createElement("div");
    charter.className = "event-banner";
    charter.innerHTML = `<b>Formal charter</b>${game.factionCharter} · rival contracts unavailable`;
    factions.prepend(charter);
  }
  const obligations = game.operations.obligations.filter(
    (item) => !item.fulfilled && !item.failed,
  );
  const obligationList = document.getElementById("obligationsLedger");
  document.getElementById("obligationsCard").hidden = !obligations.length;
  obligationList.innerHTML = "";
  for (const obligation of obligations) {
    const row = document.createElement("div");
    row.className = "standing-row";
    row.innerHTML = `<span>Call on ${obligation.faction}</span><b>By Day ${obligation.dueDay}</b>`;
    obligationList.append(row);
  }
  const intel = document.getElementById("intelLedger");
  intel.innerHTML = "";
  if (!game.intelligence.length)
    intel.innerHTML =
      '<p class="empty-note">Buy reports at any port: Guildhall → Rumors.</p>';
  else
    game.intelligence.forEach((report) => {
      const freshness = intelligenceFreshness(report, game.day),
        expired = freshness.label === "Expired",
        card = document.createElement("div");
      card.className =
        "intel-card intel-known" + (expired ? " intel-expired" : "");
      card.innerHTML =
        '<div class="intel-head"><h4>' +
        report.title +
        '</h4><span class="contract-tag">' +
        freshness.label +
        '</span></div><p class="small">' +
        report.body +
        '</p><div class="intel-meta">Bought Day ' +
        report.boughtDay +
        " in " +
        report.origin +
        " · " +
        report.confidence +
        "% confidence</div>";
      intel.append(card);
    });
  const traffic = document.getElementById("merchantLedger");
  traffic.innerHTML = "";
  const sightings = Object.values(game.merchantSightings).sort(
    (a, b) => b.day - a.day,
  );
  if (!sightings.length)
    traffic.innerHTML =
      '<p class="empty-note">No merchant vessels sighted yet. Sail close to one, or buy a shipping list.</p>';
  else
    sightings.forEach((s) => {
      const rival = RIVAL_CAPTAINS.find((entry) => entry.id === s.rivalId);
      const standing = rival ? game.rivals.captains[rival.id] : null;
      const row = document.createElement("div");
      row.className = "merchant-sighting";
      row.innerHTML =
        "<span><b>" +
        s.name +
        '</b><br><span class="small">' +
        (rival
          ? `${rival.captain} · ${rival.house} · ${rivalRelationshipLabel(standing.relationship)}<br>`
          : "") +
        s.origin +
        " → " +
        s.destination +
        " · " +
        s.cargoUnits +
        " " +
        goods[s.cargoKey].name +
        '</span></span><span class="contract-tag">Day ' +
        s.day +
        "</span>";
      traffic.append(row);
    });
  const news = document.getElementById("newsLedger");
  news.innerHTML = "";
  if (!game.news.length)
    news.innerHTML = '<p class="empty-note">No major port news yet.</p>';
  else
    game.news.forEach((item, index) => {
      const card = document.createElement("div");
      card.className = "news-card";
      // Entries that arrived since the ledger was last opened.
      if (index < (game.unreadNews || 0)) card.classList.add("news-new");
      card.innerHTML =
        "<h4>Day " +
        item.day +
        " · " +
        item.title +
        "</h4><p>" +
        item.body +
        "</p>";
      news.append(card);
    });
  renderFleet();
}

function renderFleet() {
  const root = document.getElementById("fleetLedger");
  if (!root) return;
  root.innerHTML = "";

  const fleet = game.fleet;
  const ships = Array.isArray(fleet?.ships) ? fleet.ships : [];
  if (!ships.length) {
    root.innerHTML =
      '<p class="empty-note">No fleet vessels yet. Buy one at a port shipyard.</p>';
    return;
  }

  const suggestions = fleetRouteSuggestions();
  const assignments = fleet.captainAssignments || {};
  for (const ship of ships) {
    root.append(renderFleetShipCard(ship, suggestions, assignments));
  }
}

function fleetStatusLabel(ship) {
  if (ship.status === "repairing")
    return `In repair · ${ship.repairDaysLeft} day${ship.repairDaysLeft === 1 ? "" : "s"}`;
  if (ship.status === "awaitingStores")
    return `Waiting in ${ship.origin} for stores`;
  if (ship.status === "sailing" && ship.route) return "Under way";
  return ship.origin ? `Laid up in ${ship.origin}` : "Laid up";
}

function renderFleetShipCard(ship, suggestions, assignments) {
  const card = document.createElement("div");
  card.className = "fleet-ship-card";

  const shipClass = SHIP_CLASSES[ship.classId] || { name: ship.classId };
  const condition = Math.round(ship.operations?.condition ?? 0);
  const morale = Math.round(ship.operations?.morale ?? 0);

  const header = document.createElement("div");
  header.className = "fleet-ship-head";
  header.innerHTML =
    "<b>" +
    ship.name +
    '</b><span class="small">' +
    shipClass.name +
    " · " +
    fleetStatusLabel(ship) +
    "</span>";
  card.append(header);

  const cargo = ship.cargoKey
    ? `${ship.cargoUnits} ${goods[ship.cargoKey]?.name || ship.cargoKey}`
    : "Empty";
  card.append(
    detailFacts([
      ["Condition", `${condition}%`, condition < 40 ? "blocked" : ""],
      ["Morale", morale],
      ["Hold", `${ship.cargoLots.length}/${ship.holdMax} · ${cargo}`],
    ]),
  );

  card.append(renderFleetRouteSection(ship, suggestions));
  card.append(renderFleetCaptainRow(ship, assignments));
  card.append(renderFleetTally(ship));

  const actions = document.createElement("div");
  actions.className = "town-actions";
  const decommission = document.createElement("button");
  decommission.className = "parchment";
  decommission.type = "button";
  decommission.textContent = "Decommission";
  // Selling a vessel cannot be undone: quote the refund, and any cargo lost
  // with her, and ask once more.
  let confirming = false;
  decommission.onclick = () => {
    if (!confirming) {
      confirming = true;
      const lost = ship.cargoUnits > 0 ? " · cargo aboard is lost" : "";
      decommission.textContent = `Sell her for ${formatCrowns(fleetDecommissionRefund(ship))}${lost}`;
      return;
    }
    const refund = decommissionFleetShip(game, ship.id);
    if (!refund.ok) return showMessage(refund.reason);
    addNews(
      "Fleet vessel retired",
      `${ship.name} has been sold off for ${formatCrowns(refund.refund)}.`,
    );
    refreshFleetLedger();
  };
  actions.append(decommission);
  card.append(actions);

  return card;
}

// A fleet change moves crowns and the fleet's worth: redraw the fleet and the
// fortune it counts toward, then save.
function refreshFleetLedger() {
  saveGameState();
  renderFleet();
  renderFortune(document.getElementById("fortuneLedger"));
  updateHud();
}

function renderFleetRouteSection(ship, suggestions) {
  const section = document.createElement("div");
  section.className = "detail-block";

  if (ship.route) {
    const routeLine = ship.route.ports.join(" → ");
    const leg =
      ship.origin && ship.destination
        ? ship.origin + " → " + ship.destination
        : routeLine;
    section.append(
      detailFacts([
        ["Route", routeLine],
        [
          "Leg",
          ship.route.approach
            ? `${leg} · joining the route`
            : `${leg} · ${ship.route.legIndex + 1} of ${ship.route.legs.length}`,
        ],
      ]),
    );

    const layUp = document.createElement("button");
    layUp.className = "parchment";
    layUp.type = "button";
    layUp.textContent = "Lay up";
    // Cargo aboard is sold where she lies: say so, and ask once more,
    // before she is laid up.
    let confirming = false;
    layUp.onclick = () => {
      const sale = fleetLayUpPreview(ship.id);
      if (sale?.units > 0 && !confirming) {
        confirming = true;
        const goodName = goods[sale.key]?.name || sale.key;
        layUp.textContent = `Sell ${sale.units} ${goodName} for ${formatCrowns(sale.proceeds)} and lay up`;
        layUp.title = `Her cargo is sold in ${sale.port}.`;
        return;
      }
      const result = layUpFleetShip(ship.id);
      if (!result.ok) return showMessage(result.reason);
      const sold = result.sale?.units
        ? ` Her ${result.sale.units} ${goods[result.sale.key]?.name || result.sale.key} sold for ${formatCrowns(result.sale.proceeds)}.`
        : "";
      showMessage(`${ship.name} laid up in ${ship.origin}.${sold}`);
      refreshFleetLedger();
    };
    section.append(layUp);
    return section;
  }

  const note = document.createElement("p");
  note.className = "small";
  note.textContent =
    ship.status === "repairing"
      ? "Under repair. Assign her next route meanwhile."
      : suggestions.length
        ? "No route. Choose one, or plot your own."
        : "No route. Chart two harbors joined by a sea lane to plan one.";
  section.append(note);
  // With no charted lane there is nothing to pick: offer only the custom
  // route below rather than an empty list and a dead button.
  if (!suggestions.length) {
    section.append(renderFleetCustomBuilder(ship));
    return section;
  }

  const select = document.createElement("select");
  select.className = "fleet-route-select";
  select.setAttribute("aria-label", `Route for ${ship.name}`);
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Choose a route…";
  select.append(placeholder);
  for (const template of suggestions) {
    const option = document.createElement("option");
    option.value = template.id;
    option.textContent = template.name;
    select.append(option);
  }
  // A lone template is the only choice; offer it ready to assign.
  if (suggestions.length === 1) select.value = suggestions[0].id;
  section.append(select);

  const assign = document.createElement("button");
  assign.className = "parchment";
  assign.type = "button";
  assign.textContent = "Assign route";
  assign.disabled = !select.value;
  select.addEventListener("change", () => {
    assign.disabled = !select.value;
  });
  assign.onclick = () => {
    if (!select.value) return showMessage("Pick a route to assign.");
    const result = startFleetRoute(ship.id, select.value);
    if (!result.ok) return showMessage(result.reason);
    showMessage(fleetRouteNotice(ship, result));
    refreshFleetLedger();
  };
  section.append(assign);

  section.append(renderFleetCustomBuilder(ship));
  return section;
}

// What assigning a route set in motion, including any crowns it spent.
function fleetRouteNotice(ship, result) {
  const joining = result.route?.approach
    ? ` She sails from ${result.route.approach.a} to join it.`
    : "";
  const loaded = result.loaded;
  const cargo =
    loaded?.units > 0
      ? ` Loaded ${loaded.units} ${goods[loaded.cargoKey]?.name || loaded.cargoKey} at ${loaded.port} for ${formatCrowns(loaded.cost)}.`
      : loaded?.reason === "purse"
        ? " She sails empty: the purse cannot spare crowns for cargo."
        : "";
  return `${ship.name} assigned to ${result.route.ports.join(" → ")}.${joining}${cargo}`;
}

function renderFleetCustomBuilder(ship) {
  const builder = document.createElement("div");
  builder.className = "fleet-custom-route";
  const heading = document.createElement("p");
  heading.className = "small";
  heading.textContent = "Custom route";
  builder.append(heading);

  // Only harbors on the captain's chart can be stops.
  const portNames = knownFleetPorts();
  const berth = ship.origin || ship.homePort;
  const stops = [portNames.includes(berth) ? berth : portNames[0] || "", ""];

  const stopWrap = document.createElement("div");
  stopWrap.className = "fleet-stops";

  const renderStops = () => {
    stopWrap.innerHTML = "";
    stops.forEach((value, index) => {
      const select = document.createElement("select");
      select.setAttribute("aria-label", `Stop ${index + 1}`);
      const blank = document.createElement("option");
      blank.value = "";
      blank.textContent = "Port…";
      select.append(blank);
      for (const name of portNames) {
        const option = document.createElement("option");
        option.value = name;
        option.textContent = name;
        if (name === value) option.selected = true;
        select.append(option);
      }
      select.onchange = () => {
        stops[index] = select.value;
      };
      stopWrap.append(select);
      if (stops.length > 2) {
        const remove = document.createElement("button");
        remove.className = "parchment";
        remove.type = "button";
        remove.textContent = "✕";
        remove.title = `Remove stop ${index + 1}`;
        remove.setAttribute("aria-label", `Remove stop ${index + 1}`);
        remove.onclick = () => {
          stops.splice(index, 1);
          renderStops();
        };
        stopWrap.append(remove);
      }
    });
  };
  renderStops();

  const addStop = document.createElement("button");
  addStop.type = "button";
  addStop.className = "parchment";
  addStop.textContent = "Add stop";
  addStop.disabled = stops.length >= 5;
  addStop.onclick = () => {
    if (stops.length < 5) {
      stops.push("");
      renderStops();
      addStop.disabled = stops.length >= 5;
    }
  };

  const plot = document.createElement("button");
  plot.className = "parchment";
  plot.type = "button";
  plot.textContent = "Assign custom route";
  plot.onclick = () => {
    const chosen = stops.filter(Boolean);
    if (chosen.length < 2)
      return showMessage("A route needs at least two ports.");
    if (new Set(chosen).size < 2)
      return showMessage("Choose two different ports.");
    const result = startFleetRoute(ship.id, chosen);
    if (!result.ok) return showMessage(result.reason);
    showMessage(fleetRouteNotice(ship, result));
    refreshFleetLedger();
  };

  builder.append(stopWrap, addStop, plot);
  return builder;
}

function renderFleetCaptainRow(ship, assignments) {
  const row = document.createElement("label");
  row.className = "detail-block fleet-officer";
  const label = document.createElement("span");
  label.className = "small";
  label.textContent = "Officer";
  row.append(label);

  const select = document.createElement("select");
  const none = document.createElement("option");
  none.value = "";
  none.textContent = "No officer";
  select.append(none);
  for (const officer of SPECIALIST_ROSTER) {
    const option = document.createElement("option");
    const assignedTo = assignments[officer.id];
    option.value = officer.id;
    option.textContent =
      officer.name +
      " · " +
      officer.role +
      (assignedTo && assignedTo !== ship.id
        ? " (commands another vessel)"
        : "");
    if (officer.id === ship.captain) option.selected = true;
    select.append(option);
  }
  select.onchange = () => {
    const result = assignCaptain(game, ship.id, select.value || null);
    if (!result.ok) return showMessage(result.reason);
    refreshFleetLedger();
  };
  row.append(select);
  return row;
}

function renderFleetTally(ship) {
  const profit = ship.totalRevenue - ship.totalCosts;
  return detailFacts([
    [
      "Net",
      `${profit < 0 ? "−" : ""}${formatCrowns(Math.abs(profit))}`,
      profit < 0 ? "blocked" : "",
    ],
    [
      "Earned · spent",
      `${formatCrowns(ship.totalRevenue)} · ${formatCrowns(ship.totalCosts)}`,
    ],
    ["Deliveries", ship.deliveries],
    ["Home port", ship.homePort],
  ]);
}

// Portrait of the vessel for the top of the ship's register: the same
// hand-inked drawing the chart uses, floated on the parchment with a pair of
// chart-style wave marks.
function drawShipRegisterArt(vesselClass, look = {}) {
  const canvas = document.getElementById("shipRegisterArt");
  if (!canvas) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const width = 320;
  const height = 110;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const c = canvas.getContext("2d");
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, width, height);

  c.strokeStyle = "rgba(48,58,49,.4)";
  c.lineWidth = 1.3;
  c.lineCap = "round";
  for (const [x, flip] of [
    [width / 2 - 86, 1],
    [width / 2 + 86, -1],
  ]) {
    c.beginPath();
    c.arc(x - 7 * flip, height - 26, 7, Math.PI * 0.08, Math.PI * 0.92);
    c.arc(x + 7 * flip, height - 26, 7, Math.PI * 0.08, Math.PI * 0.92);
    c.stroke();
  }

  c.save();
  c.translate(width / 2, height / 2 + 4);
  c.scale(1.8, 1.8);
  drawShip(c, 0, 0, -Math.PI / 2, -Math.PI / 2 + 0.6, 0.42, vesselClass, 1.8, {
    ...look,
    sailKey: canvas,
  });
  c.restore();
}

function setupCrewRoleTooltip(info) {
  const button = info.querySelector("button");
  const tooltip = info.querySelector('[role="tooltip"]');
  let pinned = false;
  const show = () => {
    tooltip.hidden = false;
    button.setAttribute("aria-expanded", "true");
  };
  const hide = () => {
    pinned = false;
    tooltip.hidden = true;
    button.setAttribute("aria-expanded", "false");
  };
  info.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse") show();
  });
  info.addEventListener("pointerleave", () => {
    if (!pinned) hide();
  });
  button.addEventListener("focus", show);
  button.addEventListener("blur", hide);
  button.addEventListener("click", () => {
    pinned = !pinned;
    if (pinned) show();
    else hide();
  });
  button.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    hide();
  });
}

export function renderShipPanel() {
  syncPanelContext();

  const stats = operationalShipStats();
  const repairedKnots = shipSpeedKnots(
    calculateShipStats(game.shipUpgrades).maxSpeed,
  ).toFixed(1);
  const identity = calculateShipIdentity(game.shipUpgrades);
  const activeClass = SHIP_CLASSES[game.shipUpgrades.activeClass];
  const ops = game.operations;

  const flagship = game.flagship;
  document.getElementById("shipRegisterName").textContent = flagship.name;
  document.getElementById("shipFlag").textContent =
    "Ship’s register · " + activeClass.name;
  const drawRegisterArt = (livery) =>
    drawShipRegisterArt(activeClass.id, panelContext.playerShipLook(livery));
  drawRegisterArt(previewLivery(flagship));
  renderShipLivery(document.getElementById("shipRegisterLivery"), {
    identity: flagship,
    inPort: Boolean(currentPort),
    coins: game.coins,
    onRename: panelContext.renameFlagship,
    onRefit: panelContext.refitFlagship,
    onPreview: drawRegisterArt,
  });
  renderShipLogbook(document.getElementById("shipRegisterLogbook"), {
    identity: flagship,
    vesselName: activeClass.name,
  });

  document.getElementById("shipRegisterStats").innerHTML =
    "<strong>Fitting identity: " +
    identity.name +
    "</strong><span>" +
    identity.description +
    "</span><span>" +
    stats.holdMax +
    " hold · " +
    shipSpeedKnots(stats.maxSpeed).toFixed(1) +
    " knots" +
    // Worn rigging slows her; the shipyard quotes the repaired speed.
    (repairedKnots !== shipSpeedKnots(stats.maxSpeed).toFixed(1)
      ? ` (${repairedKnots} repaired)`
      : "") +
    " · " +
    stats.turnRate.toFixed(2) +
    " turning · " +
    Math.round(stats.visibilityHeightM) +
    " m lookout · defense " +
    (stats.defense + crewVoyageModifiers(ops.crew).defense).toFixed(1) +
    "</span>";

  const fittings = document.getElementById("shipRegisterFittings");
  fittings.innerHTML = "<h4>Fitted gear</h4>";
  const gearList = document.createElement("div");
  gearList.className = "fitted-gear-list";
  for (const slot of UPGRADE_SLOTS) {
    const equippedId = game.shipUpgrades.equipped[slot.id];
    const upgrade =
      SHIP_UPGRADES[slot.id].find((item) => item.id === equippedId) || null;
    const row = document.createElement("div");
    row.className = "fitted-gear-row";
    row.innerHTML =
      '<span class="fitted-gear-slot">' +
      slot.name +
      "</span>" +
      '<span class="fitted-gear-name">' +
      (upgrade ? upgrade.name : "—") +
      "</span>" +
      (!upgrade || upgradeEffects(upgrade)
        ? '<span class="fitted-gear-stats">' +
          (upgrade ? upgradeEffects(upgrade) : "Nothing fitted") +
          "</span>"
        : "");
    gearList.append(row);
  }
  fittings.append(gearList);

  // At sea, condition reads as it will stand at landfall, matching the HUD's
  // hull; the passage's wear is only settled when she docks.
  const landfall = projectedPassageOperations?.() ?? null;
  const condition = landfall ?? ops;
  document.getElementById("shipRegisterCrew").innerHTML =
    ops.provisions +
    "/30 provisions · " +
    Math.round(condition.condition) +
    (landfall ? "% condition at landfall · " : "% overall condition · ") +
    Math.round(ops.morale) +
    " morale · wages Day " +
    ops.wagesDueDay +
    (ops.wageArrears ? " · " + ops.wageArrears + " crowns in arrears" : "");

  document.getElementById("shipRegisterCrewGroups").innerHTML = Object.entries(
    ops.crew.groups,
  )
    .map(
      ([role, group]) =>
        `<article class="crew-card"><header><span class="crew-role-name"><b>${CREW_ROLES[role].label}</b><span class="crew-role-info"><button type="button" class="crew-info-button" aria-label="About ${CREW_ROLES[role].label}" aria-describedby="crew-tooltip-${role}" aria-expanded="false"><span aria-hidden="true">i</span></button><span id="crew-tooltip-${role}" class="crew-role-tooltip" role="tooltip" hidden>${CREW_ROLES[role].description}</span></span></span><strong>${group.count} aboard</strong></header><span>${Math.round(group.experience)} experience · ${Math.round(group.fatigue)} fatigue</span><span>${group.injuries} injured · ${Math.round(group.loyalty)} loyalty</span></article>`,
    )
    .join("");

  document
    .querySelectorAll("#shipRegisterCrewGroups .crew-role-info")
    .forEach(setupCrewRoleTooltip);

  document.getElementById("shipRegisterComponents").innerHTML = Object.entries(
    SHIP_COMPONENTS,
  )
    .map(
      ([key, component]) =>
        '<div class="component-condition ' +
        (condition.components[key] < 40 ? "critical" : "") +
        '"><span>' +
        component.label +
        "</span><b>" +
        Math.round(condition.components[key]) +
        "%</b></div>",
    )
    .join("");

  renderOfficers(document.getElementById("shipRegisterSpecialists"));

  const obligationsRoot = document.getElementById("shipRegisterObligations");
  const obligations = ops.obligations.filter(
    (item) => !item.fulfilled && !item.failed,
  );
  obligationsRoot.innerHTML = "";
  if (obligations.length) {
    const heading = document.createElement("h4");
    heading.textContent = "Outstanding obligations";
    obligationsRoot.append(heading);
    for (const obligation of obligations) {
      const row = document.createElement("div");
      row.className = "standing-row";
      row.innerHTML =
        "<span>Call on " +
        obligation.faction +
        "</span><b>Day " +
        obligation.dueDay +
        "</b>";
      obligationsRoot.append(row);
    }
  }

  const cargoRoot = document.getElementById("shipRegisterCargo");
  cargoRoot.innerHTML = "";
  const capacities = cargoCapacities();
  const aboard = cargoCount();
  const sealed = contractCargoCount();
  const summary = document.createElement("div");
  summary.className = "ship-stats";
  summary.innerHTML =
    "<strong>" +
    aboard +
    "/" +
    game.holdMax +
    " hold</strong>" +
    (sealed
      ? "<span>" +
        sealed +
        " unit" +
        (sealed === 1 ? "" : "s") +
        " sealed as contract cargo.</span>"
      : "");
  cargoRoot.append(summary);

  if (game.cargoLots.length) {
    const used = {};
    for (const lot of game.cargoLots)
      used[lot.compartment] = (used[lot.compartment] || 0) + 1;
    for (const [key, compartment] of Object.entries(CARGO_COMPARTMENTS)) {
      if (!used[key]) continue;
      const section = document.createElement("section");
      section.className = "cargo-compartment";
      section.innerHTML =
        '<div class="cargo-compartment-head"><b>' +
        compartment.label +
        "</b><span>" +
        used[key] +
        "/" +
        capacities[key] +
        "</span></div>";
      for (const lot of game.cargoLots.filter(
        (item) => item.compartment === key,
      )) {
        const row = document.createElement("div");
        row.className = "cargo-lot-row";
        row.innerHTML =
          "<b>" +
          goods[lot.key].name +
          '</b><span class="small">' +
          cargoLotDescription(lot) +
          "</span>";
        section.append(row);
      }
      cargoRoot.append(section);
    }
  } else {
    const empty = document.createElement("p");
    empty.className = "empty-note";
    empty.textContent = "The hold is empty.";
    cargoRoot.append(empty);
  }
}

function renderDiscoveries() {
  syncPanelContext();

  const root = document.getElementById("discoveryLedger");
  root.innerHTML = "";
  const records = Object.values(game.discoveries.found).sort(
    (a, b) => b.foundDay - a.foundDay,
  );
  const visibleLeads = game.discoveries.rumorLeads.some(
    (lead) => !lead.resolvedDay,
  );
  if (!records.length && !visibleLeads) {
    root.innerHTML =
      '<p class="empty-note">No discoveries yet. Sail beyond familiar coasts and investigate sightings.</p>';
    return;
  }
  const leads = game.discoveries.rumorLeads
    .filter((lead) => !lead.resolvedDay)
    .slice(0, 8);
  for (const lead of leads) {
    const card = document.createElement("div");
    card.className = "discovery-card rumor-card";
    const status = lead.expiredDay
      ? `Expired Day ${lead.expiredDay}`
      : `Search by Day ${lead.expiresDay}`;
    card.innerHTML =
      `<div class="intel-head"><h4>🗺 ${lead.title || "Rumor lead"}</h4><span class="contract-tag">${status}</span></div>` +
      `<div class="town-kicker">${lead.source} · ${lead.origin}${lead.interpreted ? " · interpreted" : ""}</div>` +
      `<p class="small">“${lead.clue}”</p><p><b>Search zone:</b> within ${leaguesText(lead.radius)} of the circle on the chart.</p>`;
    root.append(card);
  }
  for (const record of records) {
    const site = discoverySites.find((entry) => entry.id === record.id);
    if (!site) continue;
    const card = document.createElement("div");
    card.className = "discovery-card";
    const season = site.season
      ? '<span class="contract-tag">' +
        (seasonalSiteActive(site, game.day) ? "In season" : "Out of season") +
        "</span>"
      : "";
    card.innerHTML =
      '<div class="intel-head"><h4>' +
      site.icon +
      " " +
      site.name +
      "</h4>" +
      season +
      '</div><div class="town-kicker">' +
      site.type +
      " · found Day " +
      record.foundDay +
      '</div><p class="small">' +
      site.description +
      "</p><p><b>Consequence:</b> " +
      site.benefit +
      "</p>";
    card.append(
      discoveryDispositionControls(site, record, "mini-action", (disposition) =>
        handleDiscoveryDisposition(site.id, disposition),
      ),
    );
    root.append(card);
  }
}

// The resolved disposition of a discovery, or the buttons that choose one.
function discoveryDispositionControls(site, record, buttonClass, onChoose) {
  if (record.disposition) {
    const status = document.createElement("div");
    status.className = "discovery-status";
    status.textContent =
      DISCOVERY_DISPOSITIONS[record.disposition].label +
      " · resolved Day " +
      record.resolvedDay;
    return status;
  }
  const actions = document.createElement("div");
  actions.className = "discovery-actions";
  for (const disposition of ["secret", "sell", "share"]) {
    const button = document.createElement("button");
    button.className = buttonClass;
    button.textContent =
      disposition === "sell"
        ? "Sell · " + formatCrowns(site.saleValue)
        : disposition === "share"
          ? "Share · +" + site.standingValue + " standing"
          : "Keep secret";
    button.addEventListener("click", () => onChoose(disposition));
    actions.append(button);
  }
  return actions;
}

export function renderDiscoveryPanel(id) {
  syncPanelContext();

  const site = discoverySites.find((entry) => entry.id === id);
  const record = game.discoveries.found[id];
  if (!site || !record) {
    closeDiscoveryDetails();
    return;
  }
  document.getElementById("discoveryType").textContent = site.type;
  document.getElementById("discoveryName").textContent =
    site.icon + " " + site.name;
  document.getElementById("discoveryDescription").textContent =
    site.description;
  document.getElementById("discoveryBenefit").textContent = site.benefit;
  const meta = document.getElementById("discoveryMeta");
  meta.innerHTML = "";
  const metaRows = [
    ["Found", "Day " + record.foundDay],
    ["Recorded by", site.faction],
    ["Chart value", site.saleValue + " crowns"],
    ["Standing", "+" + site.standingValue + " if shared"],
  ];
  if (record.recovered) {
    const name = goods[record.recovered.good]?.name || record.recovered.good;
    metaRows.splice(1, 0, [
      "Recovered",
      record.recovered.units > 0
        ? `${record.recovered.units} ${name} in the hold`
        : `Hold full — ${name} left behind`,
    ]);
  }
  if (site.season)
    metaRows.push([
      "Season",
      seasonalSiteActive(site, game.day) ? "In season" : "Out of season",
    ]);
  if (site.route) {
    const perDay = Math.round(site.route.units);
    metaRows.push([
      "Opens route",
      `${goods[site.route.good]?.name || site.route.good}, ~${perDay}/day: ${site.route.origin} → ${site.route.destination}`,
    ]);
  }
  for (const [label, value] of metaRows) {
    const item = document.createElement("div");
    item.className = "summary-item";
    item.innerHTML = "<b>" + label + "</b><span>" + value + "</span>";
    meta.append(item);
  }
  const dispositionRoot = document.getElementById("discoveryDisposition");
  dispositionRoot.innerHTML = "";
  dispositionRoot.append(
    discoveryDispositionControls(site, record, "parchment", (disposition) => {
      handleDiscoveryDisposition(id, disposition);
      renderDiscoveryPanel(id);
      // The chosen button is gone; keep focus in the panel, not on the page
      // behind it, where the arrow keys would steer the ship.
      document.getElementById("closeDiscovery")?.focus({ preventScroll: true });
    }),
  );
}

export function openExploration() {
  syncPanelContext();
  openExpeditionPanel({
    document,
    site: nearExplorationSite,
    game,
    ship,
    approaches: EXPLORATION_APPROACHES,
    onLaunch: undertakeExpedition,
    reserve: panelContext.deliveryReserve?.() ?? null,
    returnFocus: ui.explore,
  });
}

function sentenceCase(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
