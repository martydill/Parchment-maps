import { renderVesselInspection } from "./vessel-inspection.js?v=6";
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

let panelContext;
let game, currentPort, worldEvents, showMessage, addNews, saveGameState;
let resolveCrisisIntervention, describeCargoRequirements, activeEventsAt;
let currentLawText, canPassConvoyLaw, passConvoyLaw;
let ensureContractOffers, bestTradeOpportunity, buyRumorLead;
let renderPortSystems, updateHud;
let cargoCapacities, cargoCount;
let routesFrom,
  portVoyageEstimate,
  getPortByName,
  applyShipUpgrades,
  currentVisibilityKm;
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
    currentVisibilityKm,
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
  return item.affinities.map((id) => SHIP_IDENTITIES[id].name).join(" · ");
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
  if (!offers.length)
    root.innerHTML =
      '<p class="empty-note">Your informants have nothing new until their network refreshes.</p>';
  for (const offer of offers) {
    const localStanding = Math.max(
      0,
      ...currentPort.factions.map(
        (faction) => game.factionStanding[faction.name] || 0,
      ),
    );
    const cost = adjustedIntelCost(offer.cost, localStanding);
    const card = document.createElement("div");
    card.className = "intel-card";
    card.innerHTML =
      '<div class="intel-head"><h4>' +
      offer.title +
      '</h4><span class="contract-tag">' +
      cost +
      ' crowns</span></div><div class="intel-meta">Source confidence: ' +
      offer.confidence +
      "% · useful through Day " +
      offer.expiresDay +
      '</div><p class="small">The source will disclose the full report after payment.</p><div class="confidence"><span style="width:' +
      offer.confidence +
      '%"></span></div>';
    const b = document.createElement("button");
    b.className = "parchment";
    b.textContent = "Buy & Reveal Report";
    b.onclick = () => buyIntel(offer.id);
    card.append(b);
    root.append(card);
  }
  const purchased = game.intelligence.filter(
    (report) =>
      report.origin === currentPort.name && game.day <= report.expiresDay,
  );
  if (purchased.length) {
    const heading = document.createElement("h4");
    heading.className = "intel-purchased-heading";
    heading.textContent = "Purchased reports";
    root.append(heading);
    purchased.forEach((report) => {
      const card = document.createElement("div");
      card.className = "intel-card intel-known";
      card.innerHTML =
        '<div class="intel-head"><h4>' +
        report.title +
        '</h4><span class="contract-tag">Valid to Day ' +
        report.expiresDay +
        '</span></div><p class="small">' +
        report.body +
        '</p><div class="intel-result"><b>Active effect:</b> ' +
        intelEffectText(report) +
        "</div>";
      const b = document.createElement("button");
      b.className = "parchment";
      b.textContent = "View Full Report";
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
          ? `✓ Lead bought: ${bought.clue} Marked on your chart and logged in Ledger → Reports → Discoveries. Another costs ${RUMOR_COST} crowns.`
          : `${RUMOR_COST} crowns · marks a hidden site on your chart`,
        action: buyRumorLead,
        actionLabel: bought ? "Buy another lead" : "Buy lead",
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
  const summary = document.createElement("div");
  summary.className = "politics-box";
  summary.innerHTML =
    `<div class="law-head"><b>${currentPort.realm} jurisdiction</b><span class="contract-tag">${game.legal.offenses[currentPort.name] || 0} offenses</span></div>` +
    `<div class="law-effect">${inspection?.portName === currentPort.name ? `Last arrival: ${inspection.inspected ? "inspected" : "cleared"} at ${Math.round(inspection.scrutiny * 100)}% scrutiny${inspection.fine ? ` · ${inspection.fine} crowns assessed` : ""}.` : "No recent customs record at this port."}</div>`;
  root.append(summary);
  const percent = (value) => `${Math.round(Math.abs(value) * 100)}%`;
  const { forgedManifest, remoteAnchorage, cultivatedOfficial } =
    CUSTOMS_SERVICES;
  const guide = document.createElement("p");
  guide.className = "small customs-guide";
  guide.textContent = game.cargoLots.length
    ? "These services only matter if your hold carries goods customs would seize at your next port: prohibited, unlicensed, over-ration, or hidden in smuggler’s lockers."
    : "Your hold is empty, so customs has nothing to seize. These services only matter when you carry prohibited, unlicensed, over-ration, or hidden goods.";
  root.append(guide);
  const actions = document.createElement("div");
  actions.className = "customs-actions";
  const service = ({ label, done, doneLabel, cost, effect, run }) => {
    const row = document.createElement("div");
    row.className = "customs-action";
    const button = document.createElement("button");
    button.className = "parchment";
    button.type = "button";
    button.dataset.service = label;
    button.textContent = done ? doneLabel : `${label} · ${cost} crowns`;
    button.disabled = done || game.coins < cost;
    button.onclick = run;
    const note = document.createElement("span");
    note.className = "small";
    note.textContent = effect;
    row.append(button, note);
    return row;
  };
  const forgery = service({
    label: "Forge next manifest",
    done: game.legal.forgedManifest,
    doneLabel: "Forged manifest prepared",
    cost: forgedManifest.cost,
    effect: `Next arrival only: declares just your lawful open cargo, so contraband isn’t counted against you. Adds ${percent(forgedManifest.scrutiny)} scrutiny, and an inspection may expose the forgery as an offense.`,
    run: () => {
      game.coins -= forgedManifest.cost;
      game.legal.forgedManifest = true;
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
    effect: `Next arrival only: land at a quiet anchorage, cutting the chance of inspection by ${percent(remoteAnchorage.scrutiny)}.`,
    run: () => {
      game.coins -= remoteAnchorage.cost;
      game.legal.remoteAnchorage = true;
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
    effect: `Permanent: cuts the chance of inspection at ${currentPort.name} by ${percent(cultivatedOfficial.scrutiny)} on every arrival.`,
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
  actions.append(forgery, remote, cultivate);
  root.append(actions);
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

  if (!game.cargoLots.length)
    aboard.insertAdjacentHTML(
      "beforeend",
      '<p class="empty-note">No trade cargo aboard.</p>',
    );
  for (const lot of game.cargoLots) {
    const row = document.createElement("div");
    row.className = "warehouse-lot-row";
    row.dataset.entry = lot.id;
    row.dataset.artKind = "goods";
    row.dataset.artKey = lot.key;
    const details = document.createElement("span");
    details.innerHTML = `<b>${goods[lot.key].name}</b><small>${cargoLotDescription(lot)}</small>`;
    const button = document.createElement("button");
    button.textContent = "Store";
    button.disabled = warehouse.lots.length >= warehouse.capacity;
    button.onclick = () => {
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
    row.append(details, button);
    aboard.append(row);
  }

  if (!warehouse.lots.length)
    stored.insertAdjacentHTML(
      "beforeend",
      '<p class="empty-note">The warehouse is empty.</p>',
    );
  for (const lot of warehouse.lots) {
    const row = document.createElement("div");
    row.className = "warehouse-lot-row";
    row.dataset.entry = lot.id;
    row.dataset.artKind = "goods";
    row.dataset.artKey = lot.key;
    const details = document.createElement("span");
    details.innerHTML = `<b>${goods[lot.key].name}</b><small>${cargoLotDescription(lot)}</small>`;
    const button = document.createElement("button");
    button.textContent = "Load";
    button.disabled = cargoCount() >= game.holdMax;
    button.onclick = () => {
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
    row.append(details, button);
    stored.append(row);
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
    repair: {
      ok: repairPreview.repaired > 0,
      cost: repairCost,
      conditionBefore: Math.round(ops.condition),
      conditionAfter: Math.round(repairPreview.operations.condition),
      reason:
        ops.condition >= 100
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
        showMessage(`Loaded ${result.purchased} provisions.`);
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
          `<article class="crew-card" data-art-kind="crew" data-art-key="${role}"><header><b>${CREW_ROLES[role].label}</b><strong data-count="${group.count}">${group.count} aboard</strong></header><span>${Math.round(group.experience)} exp · ${Math.round(group.fatigue)} fatigue</span><span>${group.injuries} injured · ${Math.round(group.loyalty)} loyalty</span></article>`,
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
  leavePreview.textContent = `With a day of shore leave: ${Math.round(preview.moraleAfter)} morale · ${Math.round(preview.fatigueAfter)} fatigue. ${preview.wages ? `${preview.wages} crowns in wages also fall due. ` : ""}${preview.unpaidWages ? `${preview.unpaidWages} crowns of wages would go unpaid. ` : ""}${game.activeContracts.length ? "Uses 1 day of commission time. " : ""}${preview.urgentContracts.length ? `Deadline warning: ${preview.urgentContracts.join(", ")}. ` : ""}${!preview.ok ? "Not enough crowns for shore leave." : ""}`;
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
  overview.textContent = `${summary.infrastructure} infrastructure · ${summary.population.toLocaleString()} people · ${summary.laborPercent}% labor · ${summary.resourcePercent}% resources · ${summary.unrest}% unrest · ${summary.dockingFee} crown docking fee`;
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
        ? "Manufactured goods are listed in the exchange."
        : listed
          ? "Established local works: their goods are on sale in the exchange. Investment raises output."
          : "Small local works: invest to list their manufactured goods in the exchange.";
    const recipeNote =
      preview.recipeId === "standard"
        ? preview.recipeLabel
        : `${preview.recipeLabel}, while the standard inputs run short`;
    card.dataset.meta = `${status} · ${listed ? "goods on sale" : "goods not listed"}`;
    const cycleMetrics = [];
    if (Number.isFinite(report?.utilization))
      cycleMetrics.push(`${Math.round(report.utilization * 100)}% utilization`);
    if (Number.isFinite(report?.batches))
      cycleMetrics.push(`${report.batches.toFixed(2)} batches`);
    if (Number.isFinite(report?.quality))
      cycleMetrics.push(`${Math.round(report.quality * 100)}% quality`);
    if (report?.fuelLimited) cycleMetrics.push("fuel limited");
    const lastCycle = cycleMetrics.length
      ? `Last cycle: ${cycleMetrics.join(" · ")}`
      : "No completed daily cycle recorded yet.";
    card.classList.add("production-diagram-card");
    card.dataset.artKind = "workshops";
    card.dataset.artKey = chain.id;
    card.innerHTML = `<div class="production-diagram-heading"><div><div class="town-kicker">Local production</div><h4>${chain.name}</h4></div><span class="contract-tag">${status} · ${Math.round(efficiency * 100)}% base capacity</span></div><div class="production-flow"><div class="production-flow-inputs"><span class="production-flow-label">Inputs per batch</span></div><span class="production-flow-arrow" aria-hidden="true">→</span><div class="production-workshop"><svg aria-hidden="true" viewBox="0 0 64 64"><path d="M8 54V28l16 8V24l16 10V12h9v42Z M49 28h7v26H8 M15 45h5m7 0h5m8 0h5 M40 8h9"/></svg><b>${chain.name}</b><small>Next batch: ${recipeNote}</small><span>${industry.investment}/3 investment</span></div><span class="production-flow-arrow" aria-hidden="true">→</span><div class="production-flow-outputs"><span class="production-flow-label">Base output per batch</span></div></div><div class="production-explanation"><span>${preview.limited ? "Inputs below one full batch; partial production may still run." : "Inputs cover one full batch."} ${listing}</span><small>Actual daily output also depends on labor, infrastructure, quality, and fuel.</small></div><div class="production-cycle-report">${lastCycle}</div>${industry.magnate ? `<span class="small magnate">Local power: ${industry.magnate}, ${industry.investment >= 2 ? "rival magnate" : "rising proprietor"}</span>` : ""}`;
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
      button.innerHTML = `<span class="resource-icon-frame"><svg class="resource-icon" aria-hidden="true"><use href="#resource-${output.key}"/></svg></span><span><b>${goods[output.key].name}</b><small>${formatUnits(output.units)} base units</small></span>`;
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
      ? `Restore industry · ${cost}`
      : industry.investment >= 3
        ? "Fully developed"
        : `Invest ${cost} · level ${industry.investment}/3`;
    invest.disabled =
      (industry.investment >= 3 && !industry.collapsed) || game.coins < cost;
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
    card.append(invest);
    root.append(card);
  }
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
  const heading = document.createElement("div");
  heading.className = "port-projects-heading";
  const totalUpkeep = harborUpkeep(game.portProjects, game.factionWars).total;
  heading.innerHTML = `<div class="town-kicker">Harbor works</div><h4>Projects for ${currentPort.name}</h4><p class="small">Upkeep for all your harbor works: ${totalUpkeep.toLocaleString()} crowns a day.</p>`;
  root.append(heading);
  const arrears = game.fortune?.arrears || 0;
  if (arrears) {
    const warning = document.createElement("p");
    warning.className = "port-project-blocked";
    warning.textContent = `${arrears.toLocaleString()} crowns of upkeep in arrears. Funded lights and shipyards stand idle until they are paid.`;
    root.append(warning);
  }
  const grid = document.createElement("div");
  grid.className = "port-project-grid";
  for (const option of options) {
    const card = document.createElement("div");
    card.className = "port-project" + (option.done ? " complete" : "");
    card.dataset.project = option.id;
    const upkeep = projectUpkeepNote(option);
    const sacked =
      option.id === "tradingPost" &&
      portProjectsAt(game.portProjects, currentPort.name).tradingPost
        ?.sackedDay > 0;
    card.innerHTML = `<b>${option.title}</b><span class="port-project-effect small"><b>Effect:</b> ${option.effect}</span>${option.status ? `<span class="${sacked ? "port-project-blocked" : "port-project-status"}">${option.status}</span>` : ""}${option.blocked ? `<span class="port-project-blocked">${option.blocked}</span>` : ""}${upkeep ? `<span class="port-project-upkeep small"><b>Upkeep:</b> ${upkeep}</span>` : ""}`;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "parchment";
    button.textContent = option.done
      ? "Complete"
      : `${option.cost.toLocaleString()} crowns`;
    if (!option.done)
      button.setAttribute(
        "aria-label",
        `${option.title} for ${option.cost.toLocaleString()} crowns`,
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
    card.append(button);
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
    rebuild.textContent = `${TRADING_POST_RESTORE_COST.toLocaleString()} crowns`;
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
    : `Hire garrison · ${GARRISON_DAILY_COST} crowns a day`;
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
    currentVisibilityKm().toFixed(1) +
    " km sight · defense " +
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
      ? "Active vessel"
      : owned
        ? "Owned"
        : shipClassBuildable(item, site)
          ? `${item.cost} crowns`
          : `${item.cost} crowns · built only at your shipyard`;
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
    button.textContent = active
      ? "Active"
      : owned
        ? "Select"
        : buildable
          ? `Buy ${item.cost}`
          : "Needs your shipyard";
    button.disabled =
      active || (!owned && (!buildable || game.coins < item.cost));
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
    row.append(details, button);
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
      ? `${cost} crowns`
      : `${cost} crowns · built only at your shipyard`;
    const details = document.createElement("div");
    details.innerHTML = `<b>${item.name}</b><span class="small">Fleet trader · ${item.description}</span>`;
    const button = document.createElement("button");
    button.textContent = buildable
      ? `Commission · ${cost}`
      : "Needs your shipyard";
    button.disabled = !buildable || game.coins < cost;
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
        `${result.ship.name} commissioned for ${result.cost} crowns. Assign her a route from the ledger.`,
      );
      renderPortSystems();
      updateHud();
      saveGameState();
    };
    row.append(details, button);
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
          : `${item.cost} crowns`;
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
        (upgradeEffects(item)
          ? '<span class="upgrade-effects">' + upgradeEffects(item) + "</span>"
          : "") +
        (item.affinities.length
          ? '<span class="upgrade-affinities">Identity: ' +
            upgradeAffinities(item) +
            "</span>"
          : "");
      const button = document.createElement("button");
      button.textContent = equipped
        ? "Fitted"
        : owned
          ? "Equip"
          : "Buy " + item.cost;
      const shortfall = owned ? 0 : Math.max(0, item.cost - game.coins);
      button.disabled = equipped || shortfall > 0;
      // A fitting the purse cannot pay for says why its button is idle.
      if (shortfall > 0) {
        const reason = `Need ${shortfall} more crown${shortfall === 1 ? "" : "s"}.`;
        button.title = reason;
        button.setAttribute("aria-description", reason);
        const note = document.createElement("span");
        note.className = "upgrade-shortfall small";
        note.textContent = reason;
        details.append(note);
      }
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
      row.append(details, button);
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
