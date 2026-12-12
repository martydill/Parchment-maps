import { renderVesselInspection } from "./vessel-inspection.js";
import { productionPreview } from "../core/production-preview.js";
import { SCENARIO_LAW_COST, scenarioOf } from "../core/merchant-scenario.js";
import {
  CARGO_COMPARTMENTS,
  cargoLotDescription,
  bestCargoCompartment,
  syncCargoCounts,
  normalizeCargoCompartments,
  moveCargoLot,
} from "../core/cargo.js";
import {
  warehouseAt,
  warehouseLeaseCost,
  leaseWarehouse,
  depositCargo,
  withdrawCargo,
} from "../core/warehouses.js";
import { CUSTOMS_SERVICES, cultivateOfficial } from "../core/jurisdictions.js";
import { recordMilestone } from "../core/ship-identity.js";
import {
  factionPrivilege,
  routePlanEffects,
  ROUTE_PLANS,
  PROVISION_PRICE,
  buyProvisions,
  repairOperations,
  repairShipComponent,
  SHIP_COMPONENTS,
  adjustedIntelCost,
} from "../core/operations.js";
import {
  crewWeeklyWage,
  portRecruitmentPool,
  recruitCrew,
  CREW_ROLES,
} from "../core/crew.js";
import {
  calculateShipIdentity,
  calculateShipStats,
  createShipUpgradeState,
  SHIP_CLASSES,
  SHIP_UPGRADES,
  UPGRADE_SLOTS,
  SHIP_IDENTITIES,
  buyOrSelectShipClass,
  buyOrEquipUpgrade,
} from "../core/upgrades.js";
import {
  ESTABLISHED_INDUSTRY,
  regionalSummary,
  investmentCost,
  investInIndustry,
} from "../core/regional.js";
import {
  commissionFleetShip,
  FLEET_COMMISSION_FITTING_FEE,
  fleetHullCost,
} from "../core/fleet.js";
import { shipSpeedKnots } from "../core/sailing.js";
import { compareShipStats, formatStatChange } from "../core/ship-comparison.js";
import {
  portProjectOptions,
  portProjectsAt,
  repairCostScale,
  shipyardAt,
  undertakePortProject,
} from "../core/port-projects.js";
import {
  GARRISON_DAILY_COST,
  HARBOR_WORK_UPKEEP,
  harborUpkeep,
  portAtWar,
  restoreTradingPost,
  setTradingPostGarrison,
  TRADING_POST_RESTORE_COST,
} from "../core/fortune.js";
import { shipClassBuildable } from "../core/upgrades.js";
import { harborHasBeacon } from "../core/harbors.js";
import {
  crisisAtPort,
  interveneInCrisis,
  interveneInCrisisWithCargo,
  cargoInterventionStatus,
} from "../core/crises.js";
import { intelEffectText } from "../core/intelligence.js";
import { voyageWarnings } from "../core/guidance.js";
import { CONTRACT_ESTIMATE_SHARE } from "../core/contracts.js";
import { WATCHES_PER_DAY } from "../core/voyage-time.js";
import { crewReadiness, previewShoreLeave } from "../core/crew-readiness.js";
import { clearCourse, plotCourse } from "../core/navigation.js";
import {
  passageVerdict,
  provisionOptions,
  routePlanChoices,
  sharedPassageWarnings,
} from "../core/passage-briefing.js";
import {
  refocusPassageControl,
  renderPassageBriefing,
} from "./passage-briefing.js";
import { recordVoyageEntry } from "../core/voyage-ledger.js";
import { RUMOR_COST } from "../core/rumors.js";
import { goods, productionChains } from "../world-data.js";
import { activateSectionTabs } from "./tabs.js";
import { eventTemplates } from "../data/world-events.js";
import { formatCrowns } from "../core/economy.js";
import { detailFactsMarkup } from "./detail-facts.js";

let panelContext;
let game, currentPort, worldEvents, showMessage, addNews, saveGameState;
let resolveCrisisIntervention, describeCargoRequirements, activeEventsAt;
let currentLawText, canPassConvoyLaw, passConvoyLaw;
let ensureContractOffers, bestTradeOpportunity, buyRumorLead;
let renderPortSystems, updateHud;
let cargoCapacities, cargoCount;
let routesFrom, portVoyageEstimate, getPortByName, applyShipUpgrades;
let ensureIntelOffers, buyIntel, showIntelReport, openHarborService;

export function configurePortPanels(context) {
  panelContext = context;
  syncPortPanelContext();
}

function syncPortPanelContext() {
  ({
    game,
    currentPort,
    worldEvents,
    showMessage,
    addNews,
    saveGameState,
    resolveCrisisIntervention,
    describeCargoRequirements,
    activeEventsAt,
    currentLawText,
    canPassConvoyLaw,
    passConvoyLaw,
    ensureContractOffers,
    bestTradeOpportunity,
    buyRumorLead,
    renderPortSystems,
    updateHud,
    cargoCapacities,
    cargoCount,
    routesFrom,
    portVoyageEstimate,
    getPortByName,
    applyShipUpgrades,
    ensureIntelOffers,
    buyIntel,
    showIntelReport,
    openHarborService,
  } = panelContext);
}

export function upgradeEffects(item) {
  return Object.entries(item.modifiers)
    .map(([key, value]) => formatStatChange(key, value))
    .join(" · ");
}
// A stat-by-stat table of the current vessel against a candidate, each new
// value colored by whether the change helps or hurts.
function shipComparison(rows) {
  const table = document.createElement("div");
  table.className = "ship-comparison";
  table.setAttribute("role", "table");
  table.setAttribute("aria-label", "Compared with your current vessel");
  const row = (className, cells, roles) => {
    const line = document.createElement("div");
    line.className = className;
    line.setAttribute("role", "row");
    cells.forEach((text, i) => {
      const cell = document.createElement("span");
      cell.setAttribute("role", roles[i]);
      cell.textContent = text;
      line.append(cell);
    });
    return line;
  };
  table.append(
    row(
      "ship-comparison-head",
      ["", "Current", "New"],
      ["columnheader", "columnheader", "columnheader"],
    ),
  );
  for (const stat of rows) {
    const line = row(
      `ship-comparison-row ${stat.outcome}`,
      [stat.label, stat.current, stat.next],
      ["rowheader", "cell", "cell"],
    );
    if (stat.outcome !== "same")
      line.lastChild.setAttribute(
        "aria-label",
        `${stat.next}, ${stat.outcome}`,
      );
    table.append(line);
  }
  return table;
}
function upgradeAffinities(item) {
  return item.affinities.map((id) => SHIP_IDENTITIES[id].name).join(", ");
}
function findFitting(slotId, id) {
  return SHIP_UPGRADES[slotId].find((item) => item.id === id);
}

// Repairs at a shipyard the captain founded cost half: the yard's own
// carpenters refund the difference on the full-price bill.
function shipyardRepairCharge(fullPrice) {
  return Math.ceil(
    fullPrice * repairCostScale(game.portProjects, currentPort.name),
  );
}

function localWarehouseStanding() {
  return Math.max(
    0,
    ...currentPort.factions.map(
      (faction) => game.factionStanding[faction.name] || 0,
    ),
  );
}

export function renderIntelOffice() {
  syncPortPanelContext();
  const root = document.getElementById("intelOffice");
  root.innerHTML = "";
  const offers = ensureIntelOffers(currentPort);
  for (const offer of offers) {
    const cost = adjustedIntelCost(offer.cost, localWarehouseStanding());
    const card = document.createElement("div");
    card.className = "intel-card";
    card.innerHTML =
      "<h4>" +
      offer.title +
      '</h4><div class="intel-meta row-only">' +
      formatCrowns(cost) +
      " · " +
      offer.confidence +
      "% confidence · until Day " +
      offer.expiresDay +
      "</div>" +
      detailFactsMarkup([
        ["Source confidence", `${offer.confidence}%`],
        ["Useful until", `Day ${offer.expiresDay}`],
      ]) +
      '<div class="confidence"><span style="width:' +
      offer.confidence +
      '%"></span></div>';
    const b = document.createElement("button");
    b.className = "parchment";
    b.textContent = `Buy report · ${formatCrowns(cost)}`;
    b.disabled = game.coins < cost;
    b.onclick = () => buyIntel(offer.id);
    card.append(b);
    root.append(card);
  }
  const purchased = game.intelligence.filter(
    (report) =>
      report.origin === currentPort.name && game.day <= report.expiresDay,
  );
  if (purchased.length) {
    purchased.forEach((report) => {
      const card = document.createElement("div");
      card.className = "intel-card intel-known";
      card.innerHTML =
        "<h4>" +
        report.title +
        '</h4><div class="intel-meta row-only">Bought · until Day ' +
        report.expiresDay +
        '</div><p class="small">' +
        report.body +
        "</p>" +
        detailFactsMarkup([
          ["Effect", intelEffectText(report)],
          ["Useful until", `Day ${report.expiresDay}`],
        ]);
      const b = document.createElement("button");
      b.className = "parchment";
      b.textContent = "View report";
      b.onclick = () => showIntelReport(report);
      card.append(b);
      root.append(card);
    });
  }
}

export function renderPortEvent() {
  syncPortPanelContext();
  const root = document.getElementById("portEvent");
  root.innerHTML = "";
  const e = worldEvents.shortage;
  const plan = scenarioOf(game);
  if (currentPort)
    for (const arc of crisisAtPort(
      game.regionalCrises,
      currentPort.name,
    ).reverse()) {
      const box = document.createElement("div");
      box.className =
        "event-banner " + (arc.phase === "active" ? "event-live" : "");
      const heading =
        arc.phase === "warning"
          ? "WARNING"
          : arc.phase === "active"
            ? `CRISIS · through Day ${arc.endDay}`
            : arc.outcome === "resolved"
              ? "RECOVERY"
              : "LASTING AFTERMATH";
      const body =
        arc.phase === "warning"
          ? arc.template.warning
          : arc.phase === "active"
            ? arc.template.active
            : arc.outcome === "resolved"
              ? arc.template.intervention.result
              : arc.template.ignored;
      box.innerHTML = `<b>${arc.template.title} · ${heading}</b>${body}`;
      if (arc.phase === "active") {
        const moneyAction = document.createElement("button");
        moneyAction.className = "parchment crisis-action";
        moneyAction.textContent = arc.template.intervention.label;
        moneyAction.disabled = game.coins < arc.template.intervention.cost;
        moneyAction.onclick = () => {
          const result = interveneInCrisis(
            game.regionalCrises,
            arc.id,
            game.coins,
            game.day,
          );
          if (!result.ok) return showMessage(result.reason);
          resolveCrisisIntervention(
            result,
            result.template.intervention.result,
            6,
          );
        };
        box.append(moneyAction);
        if (arc.template.cargoIntervention) {
          const status = cargoInterventionStatus(arc.template, game.cargoLots);
          const cargoAction = document.createElement("button");
          cargoAction.className = "parchment crisis-action";
          cargoAction.textContent = `${arc.template.cargoIntervention.label} · ${describeCargoRequirements(arc.template.cargoIntervention.requirements)}`;
          cargoAction.disabled = !status.ready;
          if (!status.ready)
            cargoAction.title = `Missing ${describeCargoRequirements(status.missing)}`;
          cargoAction.onclick = () => {
            const result = interveneInCrisisWithCargo(
              game.regionalCrises,
              arc.id,
              game.cargoLots,
              game.day,
            );
            if (!result.ok) return showMessage(result.reason);
            game.cargoLots = result.cargoLots;
            syncCargoCounts(game, goods);
            resolveCrisisIntervention(
              result,
              result.template.cargoIntervention.result,
              8,
            );
          };
          box.append(cargoAction);
        }
      }
      root.append(box);
    }
  if (currentPort)
    for (const event of activeEventsAt(currentPort.name)) {
      const t = eventTemplates[event.templateId],
        box = document.createElement("div");
      box.className = "event-banner event-live";
      box.innerHTML =
        "<b>" +
        t.title +
        " · through Day " +
        event.endDay +
        "</b>" +
        t.description;
      root.append(box);
    }
  if (e.active && currentPort && currentPort.name === plan.port) {
    const box = document.createElement("div");
    box.className = "event-banner";
    box.innerHTML = "<b>" + plan.title + "</b>" + plan.description;
    root.append(box);
  } else if (
    game.laws.charter &&
    currentPort &&
    (currentPort.name === plan.port || currentPort.name === plan.supplier)
  ) {
    const box = document.createElement("div");
    box.className = "event-banner";
    box.innerHTML = `<b>${plan.law.title}</b>${plan.goodName} now moves from ${plan.supplier} to ${plan.port} each day. ${plan.port} prices have fallen.`;
    root.append(box);
  }
}

export function renderPolitics() {
  syncPortPanelContext();
  const standings = document.getElementById("portStanding");
  standings.innerHTML = "";
  currentPort.factions.forEach((f) => {
    const row = document.createElement("div");
    row.className = "standing-row";
    row.innerHTML =
      "<span>" +
      f.name +
      '<span class="small">' +
      factionPrivilege(game.factionStanding[f.name] || 0).label +
      " · " +
      factionPrivilege(game.factionStanding[f.name] || 0).privilege +
      "</span></span><b>" +
      (game.factionStanding[f.name] || 0) +
      "</b>";
    standings.append(row);
  });
  const law = document.getElementById("localLaw");
  law.innerHTML =
    '<div class="law-head"><b>Current law</b><span class="contract-tag">' +
    (currentPort.name === scenarioOf(game).port
      ? game.laws.charter
        ? "Reformed"
        : "Petitionable"
      : "Local") +
    '</span></div><div class="law-effect">' +
    currentLawText(currentPort) +
    "</div>";
  const button = document.getElementById("politicsAction");
  if (currentPort.name === scenarioOf(game).port && !game.laws.charter) {
    button.style.display = "block";
    button.textContent = `Pass the ${scenarioOf(game).law.title} · ${SCENARIO_LAW_COST} influence`;
    button.disabled = !canPassConvoyLaw();
    button.onclick = passConvoyLaw;
  } else {
    button.style.display = "none";
    button.onclick = null;
  }
}

export function renderPortOpportunities() {
  syncPortPanelContext();
  const root = document.getElementById("portOpportunities");
  const offers = ensureContractOffers(currentPort);
  const opportunity = bestTradeOpportunity();
  const damaged = Math.round(game.operations.condition) < 100;
  const rows = [
    {
      title: `${offers.length} contract${offers.length === 1 ? "" : "s"} available`,
      detail: "Pay, deadlines and sponsors at the guildhall.",
      tab: "trade",
      target: "contractBoard",
    },
    {
      title:
        opportunity.buy === currentPort.name
          ? `Buy ${goods[opportunity.key].name} for a known trade`
          : opportunity.sell === currentPort.name
            ? `${goods[opportunity.key].name} is in demand here`
            : "Review today’s market",
      detail:
        opportunity.buy === currentPort.name
          ? `Sell in ${opportunity.sell} · ~${opportunity.margin} crowns/unit`
          : opportunity.sell === currentPort.name
            ? `Bought in ${opportunity.buy} · ~${opportunity.margin} crowns/unit`
            : "Buy local surpluses to sell elsewhere.",
      tab: "market",
      target: "market",
    },
    (() => {
      // Confirm a lead bought here today in the row itself, and say where it
      // is kept, rather than leaving the offer looking untouched.
      const bought = (game.discoveries?.rumorLeads || []).find(
        (lead) =>
          lead.origin === currentPort.name && lead.boughtDay === game.day,
      );
      return {
        title: "Buy a rumor lead",
        detail: bought
          ? `✓ Lead bought: ${bought.clue} Marked on your chart and in Ledger → Reports → Discoveries.`
          : "Rumor lead: marks a hidden site on your chart.",
        action: buyRumorLead,
        actionLabel: `${bought ? "Buy another lead" : "Buy lead"} · ${formatCrowns(RUMOR_COST)}`,
      };
    })(),
    {
      title: damaged
        ? "Your vessel needs attention"
        : "Prepare the next voyage",
      detail: damaged
        ? `${Math.round(game.operations.condition)}% condition · repair at the dock`
        : `${game.operations.provisions}/30 provisions aboard`,
      tab: "harbor",
      target: damaged ? "vesselInspection" : "voyageReadiness",
    },
  ];
  if (damaged) rows.unshift(rows.pop());
  root.innerHTML = "";
  for (const row of rows) {
    const item = document.createElement("div");
    item.className = "port-opportunity";
    item.innerHTML = `<div><b>${row.title}</b><span class="small">${row.detail}</span></div>`;
    const button = document.createElement("button");
    button.className = "parchment";
    button.type = "button";
    button.textContent = row.action
      ? row.actionLabel
      : row.tab === "trade"
        ? "Review"
        : row.tab === "market"
          ? "Trade"
          : "Prepare";
    button.onclick = row.action
      ? row.action
      : () => {
          // Always land on the sub-tab the row describes, not the last one
          // the player happened to leave open.
          if (openHarborService) openHarborService(row.tab, row.target);
          else
            activateSectionTabs(document.getElementById("portPanel"), row.tab);
        };
    item.append(button);
    root.append(item);
  }
}

export function renderCustomsOffice() {
  syncPortPanelContext();
  const root = document.getElementById("customsOffice");
  root.innerHTML = "";
  const inspection = game.legal.lastInspection;
  const offenses = game.legal.offenses[currentPort.name] || 0;
  // One line above the services: whose law applies, the record here, and
  // whether there is anything aboard to declare.
  const summary = document.createElement("div");
  summary.className = "customs-summary";
  summary.textContent = [
    `${currentPort.realm} jurisdiction`,
    `${offenses} ${offenses === 1 ? "offense" : "offenses"}`,
    inspection?.portName === currentPort.name
      ? `Last arrival ${inspection.inspected ? "inspected" : "cleared"}${inspection.fine ? ` · ${formatCrowns(inspection.fine)} fined` : ""}`
      : "",
    game.cargoLots.length
      ? "Services matter only for goods customs would seize"
      : "Hold empty: nothing to declare",
  ]
    .filter(Boolean)
    .join(" · ");
  root.append(summary);
  const percent = (value) => `${Math.round(Math.abs(value) * 100)}%`;
  const { forgedManifest, remoteAnchorage, cultivatedOfficial } =
    CUSTOMS_SERVICES;
  const service = ({ label, done, doneLabel, cost, term, effect, run }) => {
    const card = document.createElement("article");
    card.className = "customs-action";
    card.dataset.artKind = "customs";
    card.innerHTML =
      `<b>${label}</b><span class="small row-only">${done ? doneLabel : `${term} · ${formatCrowns(cost)}`}</span><p>${effect}</p>` +
      detailFactsMarkup([
        ["Lasts", term],
        ["Status", done ? doneLabel : ""],
      ]);
    if (!done) {
      const button = document.createElement("button");
      button.className = "parchment";
      button.type = "button";
      button.dataset.customsService = label;
      button.textContent = `${label} · ${formatCrowns(cost)}`;
      button.disabled = game.coins < cost;
      button.onclick = run;
      card.append(button);
    }
    return card;
  };
  const forgery = service({
    label: "Forge next manifest",
    done: game.legal.forgedManifest,
    doneLabel: "Forged manifest prepared",
    cost: forgedManifest.cost,
    term: "Next arrival",
    effect: `Declares only your lawful open cargo, so contraband isn’t counted. Adds ${percent(forgedManifest.scrutiny)} scrutiny; an inspection may expose the forgery.`,
    run: () => {
      game.coins -= forgedManifest.cost;
      game.legal.forgedManifest = true;
      // A service for the next arrival is charged to the coming voyage.
      recordVoyageEntry(game.voyageLedger, "customs", forgedManifest.cost);
      renderPortSystems();
      updateHud();
      saveGameState();
    },
  });
  const remote = service({
    label: "Arrange remote landing",
    done: game.legal.remoteAnchorage,
    doneLabel: "Remote landing arranged",
    cost: remoteAnchorage.cost,
    term: "Next arrival",
    effect: `Land at a quiet anchorage: ${percent(remoteAnchorage.scrutiny)} less chance of inspection.`,
    run: () => {
      game.coins -= remoteAnchorage.cost;
      game.legal.remoteAnchorage = true;
      // A service for the next arrival is charged to the coming voyage.
      recordVoyageEntry(game.voyageLedger, "customs", remoteAnchorage.cost);
      renderPortSystems();
      updateHud();
      saveGameState();
    },
  });
  const cultivate = service({
    label: "Cultivate an official",
    done: game.legal.cultivatedOfficials[currentPort.name],
    doneLabel: "Customs contact cultivated",
    cost: cultivatedOfficial.cost,
    term: "Permanent",
    effect: `${percent(cultivatedOfficial.scrutiny)} less chance of inspection on every arrival at ${currentPort.name}.`,
    run: () => {
      const result = cultivateOfficial(
        game.legal,
        currentPort.name,
        game.coins,
      );
      if (!result.ok) return showMessage(result.reason);
      game.coins = result.coins;
      renderPortSystems();
      updateHud();
      saveGameState();
    },
  });
  root.append(forgery, remote, cultivate);
}

export function renderCargoPlan() {
  syncPortPanelContext();
  const root = document.getElementById("cargoPlan");
  root.innerHTML = "";
  const capacities = cargoCapacities();
  normalizeCargoCompartments(game.cargoLots, capacities);
  for (const [key, compartment] of Object.entries(CARGO_COMPARTMENTS)) {
    const lots = game.cargoLots.filter((lot) => lot.compartment === key);
    const section = document.createElement("section");
    section.className = "cargo-compartment";
    section.innerHTML =
      `<div class="cargo-compartment-head"><b>${compartment.label}</b><span>${lots.length}/${capacities[key]}</span></div>` +
      `<p class="small">${compartment.description}</p>`;
    if (!capacities[key]) section.classList.add("locked");
    if (!lots.length) {
      const empty = document.createElement("div");
      empty.className = "empty-note";
      empty.textContent = capacities[key]
        ? "Empty"
        : key === "concealed"
          ? "Fit smuggler’s lockers to unlock."
          : "No space available.";
      section.append(empty);
    }
    for (const lot of lots) {
      const row = document.createElement("div");
      row.className = "cargo-lot-row";
      row.dataset.entry = lot.id;
      row.dataset.artKind = "goods";
      row.dataset.artKey = lot.key;
      const details = document.createElement("span");
      details.innerHTML = `<b>${goods[lot.key].name}</b><span class="small">${cargoLotDescription(lot)}</span>`;
      const select = document.createElement("select");
      select.dataset.lotId = lot.id;
      select.setAttribute("aria-label", `Move ${goods[lot.key].name}`);
      for (const [destination, data] of Object.entries(CARGO_COMPARTMENTS)) {
        const option = document.createElement("option");
        option.value = destination;
        option.textContent = data.label;
        option.selected = destination === key;
        option.disabled =
          destination !== key &&
          game.cargoLots.filter((item) => item.compartment === destination)
            .length >= capacities[destination];
        select.append(option);
      }
      select.onchange = () => {
        const result = moveCargoLot(
          game.cargoLots,
          lot.id,
          select.value,
          capacities,
        );
        if (!result.ok) showMessage(result.reason);
        renderPortSystems();
        saveGameState();
        [...root.querySelectorAll("select")]
          .find((control) => control.dataset.lotId === lot.id)
          ?.focus({ preventScroll: true });
      };
      row.append(details, select);
      section.append(row);
    }
    root.append(section);
  }
}

export function renderWarehouse() {
  syncPortPanelContext();
  const root = document.getElementById("warehouse");
  root.innerHTML = "";
  const warehouse = warehouseAt(game.warehouses, currentPort.name);
  if (!warehouse?.leased) {
    const standing = localWarehouseStanding();
    const cost = warehouseLeaseCost(standing);
    const note = document.createElement("p");
    note.className = "empty-note";
    note.textContent =
      standing >= 10
        ? "Trusted local factors offer you a reduced permanent lease."
        : "A permanent lease stores up to 24 cargo lots at this port.";
    const lease = document.createElement("button");
    lease.className = "parchment";
    lease.textContent = `Lease warehouse · ${cost} crowns`;
    lease.disabled = game.coins < cost;
    lease.onclick = () => {
      const result = leaseWarehouse(
        game.warehouses,
        currentPort.name,
        game.coins,
        localWarehouseStanding(),
      );
      if (!result.ok) return showMessage(result.reason);
      game.coins = result.coins;
      addNews(
        `Warehouse leased at ${currentPort.name}`,
        `${result.cost} crowns secured permanent storage for 24 cargo lots.`,
      );
      renderPortSystems();
      updateHud();
      saveGameState();
    };
    root.append(note, lease);
    return;
  }

  const summary = document.createElement("div");
  summary.className = "warehouse-summary";
  summary.innerHTML = `<b>${warehouse.lots.length}/${warehouse.capacity} lots stored</b><span>Permanent local inventory · sheltered aging</span>`;
  root.append(summary);

  const grid = document.createElement("div");
  grid.className = "warehouse-grid";
  const aboard = document.createElement("section");
  const stored = document.createElement("section");
  aboard.className = "warehouse-column";
  stored.className = "warehouse-column";
  aboard.innerHTML = "<h4></h4>";
  aboard.querySelector("h4").textContent = `Aboard ${game.flagship.name}`;
  stored.innerHTML = `<h4>${currentPort.name} warehouse</h4>`;

  // One cargo lot with the button that moves it between hold and warehouse.
  const lotRow = (lot, label, disabled, move) => {
    const row = document.createElement("div");
    row.className = "warehouse-lot-row";
    row.dataset.entry = lot.id;
    row.dataset.artKind = "goods";
    row.dataset.artKey = lot.key;
    const details = document.createElement("span");
    details.innerHTML = `<b>${goods[lot.key].name}</b><small>${cargoLotDescription(lot)}</small>`;
    const button = document.createElement("button");
    button.textContent = label;
    button.disabled = disabled;
    button.onclick = move;
    row.append(details, button);
    return row;
  };

  if (!game.cargoLots.length)
    aboard.insertAdjacentHTML(
      "beforeend",
      '<p class="empty-note">No trade cargo aboard.</p>',
    );
  for (const lot of game.cargoLots) {
    const store = () => {
      const result = depositCargo(
        game.warehouses,
        currentPort.name,
        game.cargoLots,
        lot.id,
      );
      if (!result.ok) return showMessage(result.reason);
      syncCargoCounts(game, goods);
      renderPortSystems();
      updateHud();
      saveGameState();
    };
    const full = warehouse.lots.length >= warehouse.capacity;
    aboard.append(lotRow(lot, "Store", full, store));
  }

  if (!warehouse.lots.length)
    stored.insertAdjacentHTML(
      "beforeend",
      '<p class="empty-note">The warehouse is empty.</p>',
    );
  for (const lot of warehouse.lots) {
    const load = () => {
      const result = withdrawCargo(
        game.warehouses,
        currentPort.name,
        game.cargoLots,
        lot.id,
        game.holdMax - cargoCount(),
      );
      if (!result.ok) return showMessage(result.reason);
      result.lot.compartment = bestCargoCompartment(
        result.lot,
        cargoCapacities(),
        game.cargoLots.filter((item) => item.id !== result.lot.id),
      );
      syncCargoCounts(game, goods);
      renderPortSystems();
      updateHud();
      saveGameState();
    };
    stored.append(lotRow(lot, "Load", cargoCount() >= game.holdMax, load));
  }
  grid.append(aboard, stored);
  root.append(grid);
}

// The ports the Passage panel lists from this harbor: the plotted passage and
// every port an active commission is bound for, then nearby routes. The Next
// passage selector offers each of them too.
export function passageDestinations() {
  syncPortPanelContext();
  if (!currentPort) return [];
  const nearbyDestinations = routesFrom(currentPort.name).map((route) =>
    route.a === currentPort.name ? route.b : route.a,
  );
  const plotted = getPortByName(game.navigation?.destination);
  const committed = [
    ...(plotted && plotted !== currentPort ? [plotted.name] : []),
    ...game.activeContracts
      .map((contract) => contract.destination)
      .filter(
        (name) => name && name !== currentPort.name && getPortByName(name),
      ),
  ];
  return [...committed, ...nearbyDestinations]
    .filter((name, index, names) => names.indexOf(name) === index)
    .slice(0, Math.max(3, new Set(committed).size));
}

// Days a passage takes at the brisker pace commission deadlines are set for,
// rather than the cautious half-speed estimate.
export function briskPassageDays(estimate) {
  return (
    (Math.max(1, Number(estimate?.watches) || 0) * CONTRACT_ESTIMATE_SHARE) /
    WATCHES_PER_DAY
  );
}

// Today's estimate of a passage under one sailing plan, with its arrival
// window and what needs attention before sailing.
function passageEstimate(destination, plan) {
  const estimate = portVoyageEstimate(
    currentPort,
    getPortByName(destination),
    plan,
  );
  const arrivalDay = game.day + estimate.days;
  const full = {
    destination,
    ...estimate,
    arrivalDay,
    // A brisk, direct passage often arrives sooner than the cautious
    // estimate, so the panel gives the range.
    earliestArrivalDay: Math.min(
      arrivalDay,
      game.day + Math.max(1, Math.round(briskPassageDays(estimate))),
    ),
  };
  return {
    ...full,
    warnings: voyageWarnings(game.operations, full, game.activeContracts),
  };
}

// Apply a Passage action, then redraw and return focus to its control.
function passageAction(key, apply) {
  return () => {
    if (apply() === false) return;
    renderPortSystems();
    updateHud();
    saveGameState();
    refocusPassageControl(document.getElementById("passageWorkspace"), key);
  };
}

function renderPassage(preview) {
  const ops = game.operations;
  const selectedPlan = routePlanEffects(ops.routePlan).id;
  const plans = routePlanChoices(selectedPlan);
  const names = passageDestinations();
  const committed = new Set(
    game.activeContracts.map((contract) => contract.destination),
  );
  const destinations = names.map((name) => ({
    name,
    plotted: game.navigation?.destination === name,
    contract: committed.has(name),
    estimates: Object.fromEntries(
      plans.map((plan) => [plan.id, passageEstimate(name, plan.id)]),
    ),
  }));
  // Ship-wide warnings are drawn once per plan; each row keeps its own.
  const sharedWarnings = Object.fromEntries(
    plans.map((plan) => {
      const shared = sharedPassageWarnings(
        destinations.map((entry) => entry.estimates[plan.id].warnings),
      );
      for (const entry of destinations)
        entry.estimates[plan.id].verdict = passageVerdict(
          entry.estimates[plan.id].warnings,
          shared,
        );
      return [plan.id, shared];
    }),
  );
  const plotted = getPortByName(game.navigation?.destination);
  const bound =
    plotted && plotted !== currentPort
      ? (destinations.find((entry) => entry.plotted)?.estimates[selectedPlan] ??
        passageEstimate(plotted.name, selectedPlan))
      : null;
  const repairPreview = repairOperations(ops, game.coins);
  const repairCost = shipyardRepairCharge(game.coins - repairPreview.coins);
  const wages = crewWeeklyWage(ops.crew);
  renderPassageBriefing(document.getElementById("passageWorkspace"), {
    day: game.day,
    selectedPlan,
    plans,
    destinations,
    sharedWarnings,
    provisions: ops.provisions,
    bound: bound?.destination ?? null,
    provisioning: provisionOptions(
      ops.provisions,
      game.coins,
      bound?.provisionsNeeded ?? 0,
    ),
    condition: Math.round(ops.condition),
    morale: Math.round(ops.morale),
    fatigue: Math.round(crewReadiness(ops).fatigue),
    mutiny: Math.round(ops.crew.mutinyPressure),
    wages: {
      amount: wages,
      day: ops.wagesDueDay,
      dueSoon:
        ops.wagesDueDay <= (bound?.arrivalDay ?? game.day + 2) ||
        game.coins < wages,
    },
    // Condition shows as a whole percent, so wear that still reads 100% needs
    // no repair button, and a repair always shows at least a point gained
    // rather than "100% → 100%".
    repair: {
      sound: Math.round(ops.condition) >= 100,
      ok: repairPreview.repaired > 0,
      cost: repairCost,
      conditionBefore: Math.round(ops.condition),
      conditionAfter: Math.max(
        Math.round(ops.condition) + 1,
        Math.round(repairPreview.operations.condition),
      ),
      reason:
        Math.round(ops.condition) >= 100
          ? "Ship in full repair"
          : "Not enough crowns to repair",
    },
    leave: {
      ...preview,
      moraleAfter: Math.round(preview.moraleAfter),
      fatigueAfter: Math.round(preview.fatigueAfter),
      contractDays: game.activeContracts.length > 0,
    },
    onPlan: (id) =>
      passageAction(`plan:${id}`, () => {
        if (id === selectedPlan) return false;
        game.operations.routePlan = id;
        showMessage(`${ROUTE_PLANS[id].label} set for the next passage.`);
      })(),
    onDestination: (name) =>
      passageAction(`destination:${name}`, () => {
        if (game.navigation.destination === name) clearCourse(game.navigation);
        else plotCourse(game.navigation, name, names);
      })(),
    onBuy: (units, key) =>
      passageAction(key, () => {
        const result = buyProvisions(game.operations, game.coins, units);
        game.operations = result.operations;
        game.coins = result.coins;
        recordVoyageEntry(
          game.voyageLedger,
          "supplies",
          result.purchased * PROVISION_PRICE,
          currentPort.name,
        );
        showMessage(
          `Loaded ${result.purchased} provision${result.purchased === 1 ? "" : "s"}.`,
        );
      })(),
    onRepair: passageAction("repair", () => {
      const result = repairOperations(game.operations, game.coins);
      game.operations = result.operations;
      const spent = shipyardRepairCharge(game.coins - result.coins);
      game.coins -= spent;
      recordVoyageEntry(game.voyageLedger, "repairs", spent, currentPort.name);
      if (result.repaired > 0) game.operations.patchedDay = game.day;
      applyShipUpgrades();
      showMessage(
        `Repaired ${result.repaired} component point${result.repaired === 1 ? "" : "s"}.`,
      );
    }),
    onLeave: grantLeave,
  });
}

// Shore leave is granted from the Passage and Crew workspaces alike; the
// harbor handler redraws the panels itself.
function grantLeave() {
  const result = panelContext.grantShoreLeave();
  if (!result.ok) showMessage(result.reason);
}

export function renderReadiness() {
  syncPortPanelContext();
  const root = document.getElementById("voyageReadiness");
  const ops = game.operations;
  const routePlan = routePlanEffects(ops.routePlan);
  root.innerHTML =
    `<div class="ship-stats">Plan: ${routePlan.label} · ${ops.provisions}/30 provisions · ${Math.round(ops.condition)}% overall condition · ${Math.round(ops.morale)} morale · ${Math.round(ops.crew.mutinyPressure)}% mutiny pressure · wages ${crewWeeklyWage(ops.crew)} crowns every 7 days</div>` +
    `<div class="crew-grid">${Object.entries(ops.crew.groups)
      .map(
        ([role, group]) =>
          `<article class="crew-card" data-art-kind="crew" data-art-key="${role}"><header><b>${CREW_ROLES[role].label}</b><strong class="row-only" data-count="${group.count}">${group.count} aboard</strong></header><span class="row-only">${Math.round(group.experience)} XP · ${Math.round(group.fatigue)} fatigue</span>${detailFactsMarkup(
            [
              ["Aboard", group.count],
              ["Experience", Math.round(group.experience)],
              ["Fatigue", Math.round(group.fatigue)],
              ["Loyalty", Math.round(group.loyalty)],
              ["Injured", group.injuries || ""],
            ],
          )}</article>`,
      )
      .join("")}</div>`;
  renderVesselInspection(document.getElementById("vesselInspection"), {
    game,
    portName: currentPort.name,
    vessel: SHIP_CLASSES[game.shipUpgrades.activeClass],
    onRepair(key) {
      const result = repairShipComponent(game.operations, game.coins, key);
      if (!result.ok || !result.repaired) return;
      game.operations = result.operations;
      const spent = shipyardRepairCharge(game.coins - result.coins);
      game.coins -= spent;
      recordVoyageEntry(game.voyageLedger, "repairs", spent, currentPort.name);
      // Fresh canvas patches show on the hull at sea after a yard repair.
      game.operations.patchedDay = game.day;
      applyShipUpgrades();
      showMessage(
        `Repaired ${SHIP_COMPONENTS[key].label.toLowerCase()} by ${Number(result.repaired.toFixed(2))} points.`,
      );
      renderPortSystems();
      updateHud();
      saveGameState();
      document
        .querySelector(`#vesselInspection [data-component="${key}"]`)
        .focus();
    },
    onRefit: () => panelContext.openHarborService("vessel", "shipyard"),
    wages: { amount: crewWeeklyWage(ops.crew), day: ops.wagesDueDay },
  });
  const preview = previewShoreLeave(
    ops,
    game.coins,
    game.day,
    game.activeContracts,
  );
  // The Crew workspace offers shore leave on each crew card, with this preview.
  const leavePreview = document.createElement("p");
  leavePreview.id = "shoreLeavePreview";
  leavePreview.className = "shore-leave-preview";
  leavePreview.textContent = `With a day of shore leave: ${Math.round(preview.moraleAfter)} morale · ${Math.round(preview.fatigueAfter)} fatigue. ${preview.wages ? `${preview.wages} crowns in wages also fall due. ` : ""}${preview.unpaidWages ? `${preview.unpaidWages} crowns of wages would go unpaid. ` : ""}${game.activeContracts.length ? "Uses 1 day of contract time. " : ""}${preview.urgentContracts.length ? `Deadline warning: ${preview.urgentContracts.join(", ")}. ` : ""}${!preview.ok ? "Not enough crowns for shore leave." : ""}`;
  const leave = document.createElement("button");
  leave.className = "parchment shore-leave-action";
  // Wages that fall due during the leave are part of what it costs today.
  leave.textContent = `Grant shore leave · ${preview.cost} crowns${preview.wages ? ` + ${preview.wages} wages due` : ""} · 1 day`;
  leave.disabled = !preview.ok;
  leave.onclick = grantLeave;
  root.append(leavePreview, leave);
  renderPassage(preview);
  const recruiting = document.createElement("div");
  recruiting.className = "crew-recruiting";
  for (const offer of portRecruitmentPool(
    currentPort.name,
    currentPort.population,
  )) {
    const button = document.createElement("button");
    button.className = "parchment";
    button.textContent = `Recruit 1 ${CREW_ROLES[offer.role].label.toLowerCase()} · ${offer.cost} crowns`;
    button.title = `${offer.available} available · ${offer.experience} experience`;
    button.disabled = game.coins < offer.cost || offer.available <= 0;
    button.onclick = () => {
      const result = recruitCrew(game.operations.crew, offer, game.coins);
      if (!result.ok) return showMessage(result.reason);
      game.operations.crew = result.crew;
      game.coins = result.coins;
      offer.available -= 1;
      showMessage(
        `Recruited one ${CREW_ROLES[offer.role].label.toLowerCase()}.`,
      );
      renderPortSystems();
      updateHud();
      saveGameState();
    };
    recruiting.append(button);
  }
  root.append(recruiting);
}

export function renderProductionChains() {
  syncPortPanelContext();
  const root = document.getElementById("productionChains");
  root.innerHTML = "";
  const regional = game.regionalEconomy[currentPort.name];
  const summary = regionalSummary(regional);
  const overview = document.createElement("div");
  overview.className = "ship-stats";
  overview.textContent = `Town economy: ${summary.laborPercent}% labor · ${summary.resourcePercent}% resources · ${summary.unrest}% unrest · ${summary.infrastructure} infrastructure · docking fee ${formatCrowns(summary.dockingFee)}`;
  root.append(overview);
  const reports = Object.fromEntries(
    (game.productionReports[currentPort.name] || []).map((report) => [
      report.id,
      report,
    ]),
  );
  for (const chain of productionChains) {
    const efficiency = currentPort.industries[chain.id];
    const report = reports[chain.id];
    const industry = regional.industries[chain.id];
    const card = document.createElement("div");
    card.className = "production-chain";
    const status = industry.collapsed
      ? "COLLAPSED"
      : report
        ? report.utilization < 0.5
          ? "Input-starved"
          : "Operating"
        : "Awaiting daily cycle";
    const preview = productionPreview(chain, game.economy[currentPort.name]);
    const listed =
      !industry.collapsed &&
      (industry.investment > 0 || efficiency >= ESTABLISHED_INDUSTRY);
    const listing = industry.collapsed
      ? "Restore this workshop to resume production."
      : industry.investment > 0
        ? "Its goods are on sale in the exchange."
        : listed
          ? "Its goods are on sale in the exchange. Investing raises output."
          : "Too small to sell in the exchange. Invest to list its goods.";
    const recipeNote =
      preview.recipeId === "standard"
        ? preview.recipeLabel
        : `${preview.recipeLabel}, while the standard inputs run short`;
    const capacity = `${Math.round(efficiency * 100)}% capacity`;
    card.dataset.meta = [
      status === "Awaiting daily cycle" ? "" : status,
      capacity,
      listed ? "goods on sale" : "goods not listed",
    ]
      .filter(Boolean)
      .join(" · ");
    const cycleMetrics = [];
    if (Number.isFinite(report?.utilization))
      cycleMetrics.push(`${Math.round(report.utilization * 100)}% utilization`);
    if (Number.isFinite(report?.batches))
      cycleMetrics.push(`${report.batches.toFixed(2)} batches`);
    if (Number.isFinite(report?.quality))
      cycleMetrics.push(`${Math.round(report.quality * 100)}% quality`);
    if (report?.fuelLimited) cycleMetrics.push("fuel limited");
    card.classList.add("production-diagram-card");
    card.dataset.artKind = "workshops";
    card.dataset.artKey = chain.id;
    card.innerHTML =
      `<h4>${chain.name}</h4><div class="production-flow"><div class="production-flow-inputs"><span class="production-flow-label">Inputs per batch</span></div><span class="production-flow-arrow" aria-hidden="true">→</span><div class="production-flow-outputs"><span class="production-flow-label">Output per batch</span></div></div>` +
      detailFactsMarkup([
        ["Status", status],
        ["Base capacity", `${Math.round(efficiency * 100)}%`],
        ["Next batch", recipeNote],
        ["Investment", `${industry.investment}/3`],
        ["Last cycle", cycleMetrics.join(" · ")],
        [
          "Local power",
          industry.magnate
            ? `${industry.magnate}, ${industry.investment >= 2 ? "rival magnate" : "rising proprietor"}`
            : "",
        ],
      ]) +
      `<p class="production-explanation">${preview.limited ? "Inputs fall short of one batch; partial production may still run. " : ""}${listing}</p>`;
    const formatUnits = (units) => Number(units.toFixed(2)).toString();
    for (const input of preview.inputs) {
      const button = document.createElement("button");
      button.type = "button";
      button.className =
        "production-good" + (input.shortfall ? " input-limited" : "");
      button.innerHTML = `<span class="resource-icon-frame"><svg class="resource-icon" aria-hidden="true"><use href="#resource-${input.key}"/></svg></span><span><b>${goods[input.key].name}</b><small>${formatUnits(input.required)} needed${input.fuel ? " · includes fuel" : ""}</small><small>${Math.floor(input.stock)} in market${input.shortfall ? ` · ${formatUnits(input.shortfall)} short` : " · supplied"}</small></span>`;
      button.setAttribute(
        "aria-label",
        `Inspect ${goods[input.key].name} in the market${input.shortfall ? "; stock below one batch" : ""}`,
      );
      button.onclick = () => panelContext.openMarketGood(input.key);
      card.querySelector(".production-flow-inputs").append(button);
    }
    for (const output of preview.outputs) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "production-good production-output";
      button.innerHTML = `<span class="resource-icon-frame"><svg class="resource-icon" aria-hidden="true"><use href="#resource-${output.key}"/></svg></span><span><b>${goods[output.key].name}</b><small>${formatUnits(output.units)} base ${output.units === 1 ? "unit" : "units"}</small></span>`;
      button.setAttribute(
        "aria-label",
        `Inspect ${goods[output.key].name} in the market`,
      );
      button.onclick = () => panelContext.openMarketGood(output.key);
      card.querySelector(".production-flow-outputs").append(button);
    }
    const invest = document.createElement("button");
    const cost = investmentCost(industry);
    invest.className = "parchment";
    invest.textContent = industry.collapsed
      ? `Restore · ${formatCrowns(cost)}`
      : `Invest · ${formatCrowns(cost)}`;
    invest.disabled = game.coins < cost;
    invest.onclick = () => {
      const result = investInIndustry(
        regional,
        chain.id,
        game.coins,
        currentPort.name,
      );
      if (!result.ok) return showMessage(result.reason);
      game.coins = result.coins;
      addNews(
        `Investment in ${chain.name}`,
        result.restored
          ? `Your capital reopened ${currentPort.name}'s ruined ${chain.name.toLowerCase()} under ${result.magnate}.`
          : `Your capital raised ${currentPort.name}'s ${chain.name.toLowerCase()} industry to level ${result.level}, creating a new local power in ${result.magnate}.`,
      );
      showMessage(
        `${chain.name} expanded to investment level ${result.level}.`,
      );
      renderPortSystems();
      updateHud();
      saveGameState();
    };
    if (industry.collapsed || industry.investment < 3) {
      noteShortfall(card, cost);
      card.append(invest);
    }
    root.append(card);
  }
}

// A purchase the purse cannot cover says why its button is idle.
function noteShortfall(card, cost, button = null) {
  const shortfall = Math.max(0, cost - game.coins);
  if (!shortfall) return;
  const reason = `Need ${formatCrowns(shortfall)} more.`;
  if (button) {
    button.title = reason;
    button.setAttribute("aria-description", reason);
  }
  const note = document.createElement("p");
  note.className = "purchase-shortfall";
  note.textContent = reason;
  card.append(note);
}

const PROJECT_NEWS = {
  lighthouse: (port, option) =>
    option.title.startsWith("Raise")
      ? `A new light now burns over ${port}. Its pilots guide ships clear of the nearby shoals.`
      : `${port}'s lighthouse burns again at your expense. Its pilots guide ships clear of the nearby shoals.`,
  dredge: (port) =>
    `Dredgers have deepened ${port}'s berths. More shipping calls, and its markets hold deeper stock.`,
  infrastructure: (port) =>
    `New quays and cranes raise ${port}'s infrastructure; its workshops can produce more.`,
  tradingPost: (port) =>
    `Your factor opens a trading post in ${port}: a daily share of its trade, a free warehouse, and daily price letters.`,
  shipyard: (port) =>
    `Your slipways in ${port} are working. Merchant galleons can be laid down here.`,
};

export function renderPortProjects() {
  syncPortPanelContext();
  const root = document.getElementById("portProjects");
  if (!root) return;
  root.innerHTML = "";
  const regional = game.regionalEconomy[currentPort.name];
  const { lighthouse } = panelContext.harborBeacon(currentPort);
  const options = portProjectOptions({
    state: game.portProjects,
    portName: currentPort.name,
    regional,
    hasBeacon: harborHasBeacon(currentPort.name),
    beaconCondition: lighthouse,
    coins: game.coins,
  });
  // Totals and arrears apply to every work, so they sit above the list.
  const totalUpkeep = harborUpkeep(game.portProjects, game.factionWars).total;
  const arrears = game.fortune?.arrears || 0;
  const heading = document.createElement("div");
  heading.className = "port-projects-heading";
  heading.textContent = [
    totalUpkeep
      ? `Upkeep for your harbor works: ${formatCrowns(totalUpkeep)} a day`
      : "",
    arrears
      ? `${formatCrowns(arrears)} in arrears: funded lights and shipyards stand idle until paid`
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
  if (arrears) heading.classList.add("port-project-blocked");
  root.append(heading);
  const grid = document.createElement("div");
  grid.className = "port-project-grid";
  for (const option of options) {
    const card = document.createElement("div");
    card.className = "port-project" + (option.done ? " complete" : "");
    card.dataset.project = option.id;
    card.dataset.artKind = "works";
    const upkeep = projectUpkeepNote(option);
    const sacked =
      option.id === "tradingPost" &&
      portProjectsAt(game.portProjects, currentPort.name).tradingPost
        ?.sackedDay > 0;
    card.dataset.meta = option.done
      ? `Built${upkeep ? ` · ${upkeep}` : ""}`
      : `${formatCrowns(option.cost)}${upkeep ? ` · ${upkeep}` : ""}`;
    card.innerHTML =
      `<b>${option.title}</b><p>${option.effect}</p>` +
      detailFactsMarkup([
        ["Upkeep", upkeep],
        ["Status", option.status, sacked ? "blocked" : ""],
      ]) +
      (option.blocked
        ? `<p class="port-project-blocked">${option.blocked}</p>`
        : "");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "parchment";
    button.textContent = `Fund · ${formatCrowns(option.cost)}`;
    button.setAttribute(
      "aria-label",
      `${option.title} for ${formatCrowns(option.cost)}`,
    );
    button.disabled = !option.available;
    button.onclick = () => {
      const result = undertakePortProject({
        state: game.portProjects,
        portName: currentPort.name,
        projectId: option.id,
        coins: game.coins,
        regional,
        hasBeacon: harborHasBeacon(currentPort.name),
        beaconCondition: lighthouse,
        market: game.economy[currentPort.name],
        warehouses: game.warehouses,
        day: game.day,
      });
      if (!result.ok) return showMessage(result.reason);
      game.coins = result.coins;
      addNews(option.title, PROJECT_NEWS[option.id](currentPort.name, option));
      recordMilestone(game.flagship, {
        day: game.day,
        title: `${option.title} at ${currentPort.name}`,
        detail: `Funded with ${result.cost.toLocaleString()} crowns.`,
      });
      showMessage(`${option.title}: funded.`, 4);
      renderPortSystems();
      updateHud();
      saveGameState();
    };
    if (!option.done) {
      if (!option.blocked) noteShortfall(card, option.cost, button);
      card.append(button);
    }
    if (option.id === "tradingPost") appendTradingPostDefense(card);
    grid.append(card);
  }
  root.append(grid);
  const works = portProjectsAt(game.portProjects, currentPort.name);
  if (works.dredged || works.shipyard || works.tradingPost || works.lighthouse)
    root.dataset.funded = "true";
  else delete root.dataset.funded;
}

// The daily upkeep a work costs here, once built or before funding.
function projectUpkeepNote(option) {
  const works = portProjectsAt(game.portProjects, currentPort.name);
  const daily =
    option.id === "lighthouse"
      ? HARBOR_WORK_UPKEEP.lighthouse
      : option.id === "dredge"
        ? HARBOR_WORK_UPKEEP.dredged
        : option.id === "infrastructure"
          ? HARBOR_WORK_UPKEEP.raised
          : option.id === "tradingPost"
            ? HARBOR_WORK_UPKEEP.tradingPost
            : HARBOR_WORK_UPKEEP.shipyard;
  if (option.id === "infrastructure")
    return works.raised
      ? `${works.raised * daily} crowns a day · ${daily} more per level`
      : option.done
        ? ""
        : `${daily} crowns a day per level`;
  return `${daily} crowns a day`;
}

// A trading post in a harbor at war can be garrisoned, and a sacked one
// rebuilt.
function appendTradingPostDefense(card) {
  const post = portProjectsAt(game.portProjects, currentPort.name).tradingPost;
  if (!post) return;
  const refresh = () => {
    renderPortSystems();
    updateHud();
    saveGameState();
  };
  if (post.sackedDay) {
    const rebuild = document.createElement("button");
    rebuild.type = "button";
    rebuild.className = "parchment";
    rebuild.dataset.action = "restore-post";
    rebuild.textContent = `Rebuild · ${formatCrowns(TRADING_POST_RESTORE_COST)}`;
    rebuild.setAttribute(
      "aria-label",
      `Rebuild the trading post for ${TRADING_POST_RESTORE_COST.toLocaleString()} crowns`,
    );
    rebuild.disabled = game.coins < TRADING_POST_RESTORE_COST;
    rebuild.onclick = () => {
      const result = restoreTradingPost(
        game.portProjects,
        currentPort.name,
        game.coins,
      );
      if (!result.ok) return showMessage(result.reason);
      game.coins = result.coins;
      addNews(
        `Trading post rebuilt at ${currentPort.name}`,
        `Your factor reopens the house at ${currentPort.name}. Its daily share resumes.`,
      );
      showMessage("Trading post rebuilt.", 4);
      refresh();
    };
    card.append(rebuild);
    return;
  }
  const atWar = portAtWar(game.factionWars, currentPort.name);
  if (!atWar && !post.garrison) return;
  const note = document.createElement("span");
  note.className = "small port-project-war";
  note.textContent = atWar
    ? post.garrison
      ? `War rages here. Your garrison holds the post for ${GARRISON_DAILY_COST} crowns a day.`
      : "War rages here. Without a garrison, war bands may sack the post and plunder its warehouse."
    : "Your garrison is idle while the harbor is at peace and costs nothing.";
  card.append(note);
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "parchment";
  toggle.dataset.action = "garrison";
  toggle.textContent = post.garrison
    ? "Dismiss garrison"
    : `Hire garrison · ${formatCrowns(GARRISON_DAILY_COST)} a day`;
  toggle.onclick = () => {
    const result = setTradingPostGarrison(
      game.portProjects,
      currentPort.name,
      !post.garrison,
    );
    if (!result.ok) return showMessage(result.reason);
    showMessage(result.garrison ? "Garrison hired." : "Garrison dismissed.", 3);
    refresh();
  };
  card.append(toggle);
}

export function renderShipyard() {
  syncPortPanelContext();
  const root = document.getElementById("shipyard");
  root.innerHTML = "";
  const stats = applyShipUpgrades();
  const identity = calculateShipIdentity(game.shipUpgrades);
  const activeClass = SHIP_CLASSES[game.shipUpgrades.activeClass];
  const shipStats = document.getElementById("shipStats");
  shipStats.innerHTML =
    "<strong>" +
    escapeText(game.flagship.name) +
    " · " +
    activeClass.name +
    "</strong><span>" +
    activeClass.description +
    "</span><span>Fitting identity: <b>" +
    identity.name +
    "</b> · " +
    identity.description +
    "</span><span>" +
    stats.holdMax +
    " hold · " +
    shipSpeedKnots(stats.maxSpeed).toFixed(1) +
    " knots · " +
    stats.turnRate.toFixed(2) +
    " turning · " +
    Math.round(stats.visibilityHeightM) +
    " m lookout · defense " +
    stats.defense +
    "</span>";
  const classSection = document.createElement("div");
  classSection.className = "ship-class-section";
  classSection.innerHTML =
    '<h4>Vessels</h4><p class="small">Purchase ships once, then change vessels freely while docked. Fittings transfer between your owned ships.</p>';
  const classGrid = document.createElement("div");
  classGrid.className = "ship-class-grid";
  const site = { shipyard: shipyardAt(game.portProjects, currentPort.name) };
  const currentStats = calculateShipStats(game.shipUpgrades);
  const currentClass = SHIP_CLASSES[game.shipUpgrades.activeClass];
  for (const item of Object.values(SHIP_CLASSES)) {
    const active = game.shipUpgrades.activeClass === item.id;
    const owned = game.shipUpgrades.ownedClasses.includes(item.id);
    const row = document.createElement("div");
    row.className = "ship-class-option" + (active ? " active" : "");
    row.dataset.artKind = "vessel";
    row.dataset.artKey = item.id;
    const preview = calculateShipStats({
      ...game.shipUpgrades,
      activeClass: item.id,
    });
    row.dataset.hold = preview.holdMax;
    row.dataset.speed = shipSpeedKnots(preview.maxSpeed).toFixed(1);
    row.dataset.availability = active
      ? "Sailing"
      : owned
        ? "Owned"
        : shipClassBuildable(item, site)
          ? formatCrowns(item.cost)
          : `${formatCrowns(item.cost)} · built only at your shipyard`;
    const details = document.createElement("div");
    details.innerHTML =
      `<b>${item.name}</b><span class="ship-name">${active ? "" : "Would sail as "}${game.flagship?.name || item.vesselName}</span>` +
      `<span class="small">${item.description}</span>`;
    if (!active)
      details.append(
        shipComparison(
          compareShipStats(currentStats, preview, [
            ...Object.keys(currentClass?.modifiers || {}),
            ...Object.keys(item.modifiers),
          ]),
        ),
      );
    const buildable = shipClassBuildable(item, site);
    const button = document.createElement("button");
    button.textContent = owned
      ? "Sail this vessel"
      : `Buy · ${formatCrowns(item.cost)}`;
    button.disabled = !owned && game.coins < item.cost;
    if (!owned && buildable) noteShortfall(details, item.cost, button);
    button.onclick = () => {
      const result = buyOrSelectShipClass(game, item.id, cargoCount(), site);
      if (!result.ok) return showMessage(result.reason);
      applyShipUpgrades();
      normalizeCargoCompartments(game.cargoLots, cargoCapacities());
      // The flagship's name, livery, log, and honors move with the captain.
      if (result.purchased)
        recordMilestone(game.flagship, {
          day: game.day,
          title: `Colors shifted to a new ${item.name.toLowerCase()}`,
          detail: `${game.flagship.name} keeps her name and honors in a new hull.`,
        });
      showMessage(
        result.purchased
          ? `Purchased a ${item.name.toLowerCase()}; ${game.flagship.name} carries her colors aboard.`
          : `${game.flagship.name} now sails as your ${item.name.toLowerCase()}.`,
      );
      renderPortSystems();
      updateHud();
      saveGameState();
    };
    // The sailing vessel needs no button, and one only your shipyard can
    // build says so on its card instead.
    row.append(details);
    if (!active && (owned || buildable)) row.append(button);
    classGrid.append(row);
  }
  classSection.append(classGrid);
  root.append(classSection);
  const fleetSection = document.createElement("div");
  fleetSection.className = "ship-class-section";
  fleetSection.innerHTML =
    '<h4>Commission fleet vessel</h4><p class="small">Build an autonomous trader for your fleet. Commissioned vessels are assigned routes and officers from the captain\'s ledger.</p>';
  const fleetGrid = document.createElement("div");
  fleetGrid.className = "ship-class-grid";
  for (const item of Object.values(SHIP_CLASSES)) {
    const cost = fleetHullCost(item) + FLEET_COMMISSION_FITTING_FEE;
    const row = document.createElement("div");
    row.className = "ship-class-option";
    row.dataset.artKind = "vessel";
    row.dataset.artKey = item.id;
    const preview = calculateShipStats({
      ...createShipUpgradeState(),
      activeClass: item.id,
    });
    row.dataset.hold = preview.holdMax;
    row.dataset.speed = shipSpeedKnots(preview.maxSpeed).toFixed(1);
    const buildable = shipClassBuildable(item, site);
    row.dataset.availability = buildable
      ? formatCrowns(cost)
      : `${formatCrowns(cost)} · built only at your shipyard`;
    const details = document.createElement("div");
    details.innerHTML = `<b>${item.name}</b><span class="small">${item.description}</span>`;
    const button = document.createElement("button");
    button.textContent = `Buy for fleet · ${formatCrowns(cost)}`;
    button.disabled = game.coins < cost;
    if (buildable) noteShortfall(details, cost, button);
    button.onclick = () => {
      const result = commissionFleetShip(game, item.id, undefined, {
        ...site,
        homePort: currentPort.name,
      });
      if (!result.ok) return showMessage(result.reason);
      addNews(
        "Fleet vessel commissioned",
        `${result.ship.name} joins your fleet in ${currentPort.name} and awaits a route.`,
      );
      showMessage(
        `${result.ship.name} commissioned for ${formatCrowns(result.cost)}. Assign her a route from the ledger.`,
      );
      renderPortSystems();
      updateHud();
      saveGameState();
    };
    row.append(details);
    if (buildable) row.append(button);
    fleetGrid.append(row);
  }
  fleetSection.append(fleetGrid);
  root.append(fleetSection);
  for (const slot of UPGRADE_SLOTS) {
    const section = document.createElement("div");
    section.className = "upgrade-slot";
    section.innerHTML = "<h4>" + slot.name + "</h4>";
    for (const item of SHIP_UPGRADES[slot.id]) {
      const equipped = game.shipUpgrades.equipped[slot.id] === item.id;
      const owned = game.shipUpgrades.owned.includes(item.id);
      const row = document.createElement("div");
      row.className = "upgrade-option" + (equipped ? " equipped" : "");
      row.dataset.availability = equipped
        ? "Fitted"
        : owned
          ? "Owned"
          : formatCrowns(item.cost);
      row.dataset.artKind = {
        hull: "systems",
        sails: "systems",
        rudder: "fittings",
        cargo: "cargo",
        quarters: "crew",
        navigation: "passage",
        armament: "council",
      }[slot.id];
      const details = document.createElement("div");
      details.innerHTML =
        "<b>" +
        item.name +
        '</b><span class="small">' +
        item.description +
        "</span>" +
        (item.affinities.length
          ? detailFactsMarkup([["Builds toward", upgradeAffinities(item)]])
          : "");
      // What fitting it would change, laid out like the vessel comparison.
      if (!equipped) {
        const fitted = findFitting(
          slot.id,
          game.shipUpgrades.equipped[slot.id],
        );
        details.append(
          shipComparison(
            compareShipStats(
              currentStats,
              calculateShipStats({
                ...game.shipUpgrades,
                equipped: {
                  ...game.shipUpgrades.equipped,
                  [slot.id]: item.id,
                },
              }),
              [
                ...Object.keys(fitted?.modifiers || {}),
                ...Object.keys(item.modifiers),
              ],
            ),
          ),
        );
      }
      const button = document.createElement("button");
      button.textContent = owned ? "Fit" : `Buy · ${formatCrowns(item.cost)}`;
      button.disabled = !owned && game.coins < item.cost;
      if (!owned) noteShortfall(details, item.cost, button);
      button.onclick = () => {
        const result = buyOrEquipUpgrade(game, slot.id, item.id, cargoCount());
        if (!result.ok) return showMessage(result.reason);
        applyShipUpgrades();
        normalizeCargoCompartments(game.cargoLots, cargoCapacities());
        showMessage(
          (result.purchased ? "Purchased and fitted " : "Fitted ") +
            item.name +
            ".",
        );
        renderPortSystems();
        updateHud();
        saveGameState();
      };
      row.append(details);
      if (!equipped) row.append(button);
      section.append(row);
    }
    root.append(section);
  }
}

function escapeText(value) {
  return String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character],
  );
}
