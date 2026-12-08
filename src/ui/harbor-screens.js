import { SHIP_CLASSES } from "../core/upgrades.js";
import { activateSectionTabs } from "./tabs.js?v=2";
import { availableMarketGoods, portEvolution } from "../core/regional.js";
import { bestTradeOpportunity as findBestTradeOpportunity } from "../core/intelligence.js";
import { canTrade, lawDetails, tradeQuote } from "../core/jurisdictions.js";
import { cargoValueMultiplier } from "../core/cargo.js";
import { clearCourse, plotCourse } from "../core/navigation.js";
import { crewReadiness } from "../core/crew-readiness.js";
import { dayCount } from "../core/voyage-time.js";
import { eventTemplates } from "../data/world-events.js";
import { factionLore } from "../core/factions.js";
import { factionPrivilege } from "../core/operations.js";
import { generateCityPlan } from "../core/city-plan.js";
import { goods, ports, productionChains } from "../world-data.js";
import { harborSuggestion } from "../core/harbor-suggestion.js";
import { leaguesText } from "../core/sailing.js";
import { openMarketGood, renderPortSystems, updateHud } from "./panels.js?v=30";
import {
  openPortWorkspace,
  selectCollectionEntry,
} from "./port-workspace.js?v=8";
import { passageDestinations } from "./port-panels.js?v=15";
import { portAftermath } from "../core/crises.js";
import { portProjectsAt } from "../core/port-projects.js";
import { seasonAtDay } from "../core/seasons.js";
import { voyageProfit } from "../core/voyage-ledger.js";
import { warsAtPort } from "../core/faction-wars.js";

export function createHarborScreens(ctx) {
  const {
    HULL_CRITICAL,
    activeEventsAt,
    buyPriceFor,
    cityPlans,
    currentLawText,
    dominantFaction,
    drawMenuPort,
    drawPortCityPlan,
    economyCondition,
    economyState,
    game,
    getPortByName,
    harborBeacon,
    isWorldPointExplored,
    legalStatusAt,
    mapButton,
    marketAssessment,
    minimapWrap,
    objectivePort,
    openChart,
    openLedger,
    portVoyageEstimate,
    rememberLocalMarket,
    renderChart,
    routeRisk,
    routesFrom,
    saveGameState,
    sellPriceFor,
    session,
    ship,
    ui,
    worldEvents,
    wrappedDistance,
  } = ctx;
  function formatPopulation(value) {
    return new Intl.NumberFormat("en").format(value);
  }

  function fillChips(elementId, items) {
    const root = document.getElementById(elementId);
    root.innerHTML = "";
    items.forEach((item) => {
      const chip = document.createElement("span");
      chip.className = "resource-chip";
      chip.textContent = item;
      root.append(chip);
    });
  }

  function openHarborService(tab, target) {
    const panel = document.getElementById("portPanel");
    activateSectionTabs(panel, tab);
    openPortWorkspace(tab, target);
    if (target === "voyageReadiness")
      document
        .getElementById("grantShoreLeave")
        ?.scrollIntoView({ block: "nearest" });
  }

  function renderHarborPresentation() {
    if (!session.currentPort) return;
    rememberLocalMarket();
    document.querySelectorAll("[data-service]").forEach((button) => {
      button.onclick = () =>
        openHarborService(button.dataset.service, button.dataset.target);
    });
    document.getElementById("portStores").textContent =
      `${game.operations.provisions}/30`;
    // The same hull figure the sea HUD shows, so the two never disagree.
    document.getElementById("portCondition").textContent =
      `${Math.round(Math.max(0, Math.min(100, Number(game.operations.components?.hull) || 0)))}%`;
    renderPortCity();
    renderDepartureReadiness();
    renderHarborBrief();
  }

  function openVoyageLedger() {
    openLedger("voyages");
    document
      .querySelector('#ledgerPanel .port-tab[data-tab="voyages"]')
      .focus();
  }

  function renderHarborBrief() {
    const root = document.getElementById("harborBrief");
    root.replaceChildren();
    const suggestion = harborSuggestion(
      game,
      session.currentPort.name,
      worldEvents.shortage.active,
    );
    if (suggestion) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "harbor-suggestion";
      const title = document.createElement("b");
      title.textContent = suggestion.title + " →";
      const detail = document.createElement("span");
      detail.textContent = suggestion.detail;
      button.append(title, detail);
      button.onclick = () => {
        if (suggestion.good) openMarketGood(suggestion.good);
        else if (suggestion.tab === "chart") {
          plotCourse(
            game.navigation,
            suggestion.port,
            ports.map((p) => p.name),
          );
          renderPortSystems();
          updateHud();
          openChart();
          saveGameState();
        } else {
          openHarborService(
            suggestion.tab,
            suggestion.tab === "vessel" ? "shipyard" : "localLaw",
          );
          if (suggestion.vessel)
            selectCollectionEntry(
              document.getElementById("vesselCatalog"),
              SHIP_CLASSES[suggestion.vessel].name,
            );
        }
      };
      root.append(button);
    }
    root.hidden = !root.children.length;
    renderArrivalReceipt();
  }

  // The latest voyage's result sits under the purse it changed, linking to
  // the full receipt in the ledger.
  function renderArrivalReceipt() {
    const button = document.getElementById("arrivalReceipt");
    const receipt = game.voyageLedger.history[0];
    button.hidden = receipt?.destination !== session.currentPort.name;
    if (button.hidden) return;
    const profit = Math.round(voyageProfit(receipt));
    const signed = `${profit >= 0 ? "+" : "−"}${Math.abs(profit)}`;
    button.textContent = `${signed} last voyage ›`;
    button.classList.toggle("loss", profit < 0);
    button.setAttribute(
      "aria-label",
      `Last voyage ${signed} crowns. View receipt`,
    );
    button.onclick = openVoyageLedger;
  }

  function renderPortCity() {
    const port = session.currentPort;
    document.getElementById("portCityName").textContent = port.name;
    const surface = document.getElementById("portCityIllustration");
    surface.setAttribute(
      "aria-label",
      `Town plan of ${port.name}, with numbered destinations`,
    );
    drawPortCityPlan(surface, port, 0);
    const root = document.getElementById("portCityDetails");
    root.innerHTML = `<article class="detail-card"><div class="town-kicker">The local exchange</div><h3>Goods & industry</h3><p><b>Exports:</b> ${port.exports.join(", ")}</p><p><b>Imports:</b> ${port.imports.join(", ")}</p><div class="resource-list"></div><button type="button" class="parchment" data-service="market" data-target="productionChains">Visit the workshops →</button></article><article class="detail-card"><div class="town-kicker">The civic register</div><h3>People & power</h3><p>${formatPopulation(port.population)} people · ${port.government}</p><div class="city-factions"></div><button type="button" class="parchment" data-service="politics" data-target="localLaw">Visit council chambers →</button></article><article class="detail-card"><div class="town-kicker">Beyond this harbor</div><h3>Connected ports</h3><div class="city-connections"></div></article>`;
    for (const resource of port.resources) {
      const chip = document.createElement("span");
      chip.className = "resource-chip";
      chip.textContent = resource;
      root.querySelector(".resource-list").append(chip);
    }
    for (const faction of port.factions) {
      const row = document.createElement("div");
      row.className = "city-faction";
      row.innerHTML = `<div><b>${faction.name}</b><span>${faction.influence}% influence · standing ${game.factionStanding[faction.name] || 0}</span></div><div class="faction-bar"><span style="width:${faction.influence}%"></span></div>`;
      const lore = factionLore(faction, port);
      const details = document.createElement("details");
      details.className = "faction-lore";
      const summary = document.createElement("summary");
      summary.textContent = "History & motivations";
      details.append(summary);
      for (const text of [
        faction.note,
        lore.backstory,
        lore.history,
        lore.motivations,
      ]) {
        const paragraph = document.createElement("p");
        paragraph.textContent = text;
        details.append(paragraph);
      }
      row.append(details);
      root.querySelector(".city-factions").append(row);
    }
    const connections = root.querySelector(".city-connections");
    for (const route of routesFrom(port.name)) {
      const destination = getPortByName(
        route.a === port.name ? route.b : route.a,
      );
      if (!destination || !isWorldPointExplored(destination.x, destination.y))
        continue;
      const estimate = portVoyageEstimate(port, destination);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "atlas-route";
      button.innerHTML = `<span><b>${destination.name}</b><small>~${dayCount(estimate.days)} · ${estimate.provisionsNeeded} stores</small></span><span aria-hidden="true">→</span>`;
      button.onclick = () => openTownDetails(destination);
      connections.append(button);
    }
    if (!connections.children.length)
      connections.innerHTML =
        '<p class="small">Sail farther to reveal connected ports on your chart.</p>';
    root.querySelectorAll("[data-service]").forEach((button) => {
      button.onclick = () =>
        openHarborService(button.dataset.service, button.dataset.target);
    });
  }

  function renderDepartureReadiness() {
    const root = document.getElementById("departureReadiness");
    const destination = getPortByName(game.navigation.destination);
    const estimate =
      destination && destination !== session.currentPort
        ? portVoyageEstimate(session.currentPort, destination)
        : null;
    const ops = game.operations;
    const shortage = estimate
      ? Math.max(0, estimate.provisionsNeeded - ops.provisions)
      : 0;
    root.innerHTML = `<label class="town-kicker" for="departureDestination">Next passage</label><select id="departureDestination" aria-label="Next destination"><option value="">Choose a destination</option></select><div class="departure-metrics"><span>${estimate ? `~${dayCount(estimate.days)} · ${estimate.provisionsNeeded} stores${estimate.direct ? " · direct estimate" : ""}` : ""}</span></div><span class="departure-status ${shortage || ops.condition < 40 || ops.components.hull <= HULL_CRITICAL ? "needs-attention" : ""}">${shortage ? `Need ${shortage} more provisions before this passage` : ops.components.hull <= HULL_CRITICAL ? "Hull critical · she may founder at sea; repair her under Dock → Systems" : ops.condition < 40 ? "Critical vessel damage · repair her under Dock → Systems" : estimate ? "Stores cover the passage · weather may change" : ""}</span>`;
    const crew = crewReadiness(ops);
    const crewButton = document.createElement("button");
    crewButton.type = "button";
    crewButton.dataset.readiness = "crew";
    crewButton.classList.toggle("needs-attention", crew.needsRest);
    crewButton.textContent = `Crew ${Math.round(crew.morale)} morale · ${Math.round(crew.fatigue)} fatigue${crew.needsRest ? " · Rest advised" : ""}`;
    root.querySelector(".departure-metrics").append(crewButton);
    const select = root.querySelector("select");
    // Every port the Passage panel lists is offered here too, alongside the
    // ports already charted.
    const listed = new Set(passageDestinations());
    // A port the tracked goal names can be sailed for even before it is charted.
    const goalPort = objectivePort();
    if (goalPort) listed.add(goalPort.name);
    for (const port of ports
      .filter(
        (port) =>
          port !== session.currentPort &&
          (port.home ||
            port === destination ||
            listed.has(port.name) ||
            isWorldPointExplored(port.x, port.y)),
      )
      .sort((a, b) => a.name.localeCompare(b.name))) {
      const option = document.createElement("option");
      option.value = port.name;
      option.textContent = port.name;
      option.selected = destination === port;
      select.append(option);
    }
    select.onchange = () => {
      if (select.value)
        plotCourse(
          game.navigation,
          select.value,
          ports.map((port) => port.name),
        );
      else clearCourse(game.navigation);
      updateHud();
      renderPortSystems();
      saveGameState();
      document.getElementById("departureDestination").focus();
    };
    root.querySelectorAll("[data-readiness]").forEach((button) => {
      button.onclick = () =>
        openHarborService(
          "harbor",
          button.dataset.readiness === "condition"
            ? "vesselInspection"
            : "voyageReadiness",
        );
    });
  }

  function renderTownOverview(port) {
    const root = document.getElementById("townOverview");
    const knownPorts = ports.filter(
      (candidate) =>
        candidate === port || isWorldPointExplored(candidate.x, candidate.y),
    );
    const accessible = (candidate, key) =>
      canTrade({
        state: game.legal,
        portName: candidate.name,
        good: key,
        status: legalStatusAt(candidate, key),
        day: game.day,
        units: 0,
      }).ok;
    const candidate = findBestTradeOpportunity(
      Object.keys(goods),
      knownPorts,
      (source, key) =>
        accessible(source, key) &&
        economyState(source, key).stock >= 1 &&
        availableMarketGoods(
          game.regionalEconomy[source.name],
          productionChains,
          Object.keys(goods),
          source.industries,
        ).has(key)
          ? tradeQuote(
              buyPriceFor(source, key),
              legalStatusAt(source, key),
              "buy",
            )
          : Infinity,
      (destination, key) =>
        accessible(destination, key)
          ? tradeQuote(
              sellPriceFor(destination, key),
              legalStatusAt(destination, key),
              "sell",
            )
          : -Infinity,
    );
    const opportunity = candidate?.margin > 0 ? candidate : null;
    const selling = game.cargoLots
      .filter(
        (lot) =>
          canTrade({
            state: game.legal,
            portName: port.name,
            good: lot.key,
            status: legalStatusAt(port, lot.key),
            day: game.day,
            units: game.cargo[lot.key],
            direction: "sell",
          }).ok,
      )
      .map((lot) => ({
        key: lot.key,
        value: Math.max(
          1,
          Math.round(
            tradeQuote(
              sellPriceFor(port, lot.key),
              legalStatusAt(port, lot.key),
              "sell",
            ) * cargoValueMultiplier(lot, port.name, goods[lot.key]),
          ),
        ),
      }))
      .sort((a, b) => b.value - a.value)[0];
    const reason = selling
      ? `Sell ${goods[selling.key].name}`
      : opportunity?.buy === port.name
        ? `Source ${goods[opportunity.key].name}`
        : opportunity?.sell === port.name
          ? `Bring ${goods[opportunity.key].name}`
          : "Explore the local exchange";
    const detail = selling
      ? `Your next lot could fetch ${selling.value} crowns here. Prices respond to each delivery.`
      : opportunity?.buy === port.name
        ? `${opportunity.sell} offers an indicative ${opportunity.margin}-crown spread per unit, after duties, before cargo quality and voyage costs.`
        : opportunity?.sell === port.name
          ? `Compare this market with ${opportunity.buy} before loading your hold.`
          : `Known exports: ${port.exports.slice(0, 3).join(", ")}.`;
    const origin = session.currentPort || session.nearPort;
    const atPort = origin === port;
    const estimate =
      origin && !atPort ? portVoyageEstimate(origin, port) : null;
    const standing = Math.max(
      ...port.factions.map((f) => game.factionStanding[f.name] || 0),
    );
    const privilege = factionPrivilege(standing);
    root.innerHTML = `<div class="atlas-overview-grid"><article class="atlas-opportunity"><div class="town-kicker">A reason to call here</div><h3>${reason}</h3><p>${detail}</p><button class="parchment" type="button" data-town-section="market">Inspect prices →</button></article><article class="atlas-passage"><div class="town-kicker">Captain’s passage</div><h3>${atPort ? "You are in this harbor" : estimate ? `~${dayCount(estimate.days)} at sea` : "Chart your approach"}</h3><p>${estimate ? `From ${origin.name} · ${leaguesText(estimate.distance)} · ${estimate.provisionsNeeded} provisions${estimate.direct ? ". Direct estimate; actual sailing may take longer." : ". Estimated along a navigable sea route; weather and steering may change arrival."}` : atPort ? "Dock to trade, commission a vessel, or prepare the next voyage." : `${leaguesText(wrappedDistance(ship.x, ship.y, port.x, port.y))} from your ship. Inspect the chart before departing.`}</p><span class="atlas-note">${estimate ? `${game.operations.provisions >= estimate.provisionsNeeded ? "Stores cover this passage" : `Load ${estimate.provisionsNeeded - game.operations.provisions} more provisions`}` : "Your course is shown on the world chart"}</span></article></div><div class="atlas-section-heading"><div><div class="town-kicker">Local exchange</div><h3>Demand & supply</h3></div><span class="small">Live estimates · Day ${game.day}</span></div><div id="townDemand" class="town-demand"></div><div class="atlas-overview-grid"><article class="atlas-conditions"><div class="town-kicker">Before you arrive</div><h3>Law & local standing</h3><p>${currentLawText(port)}</p><span class="atlas-note">${privilege.label} · ${standing} standing · ${privilege.privilege}</span><button class="parchment" type="button" data-town-section="politics">Inspect factions →</button></article><article class="atlas-connections"><div class="town-kicker">Charted connections</div><h3>Where next?</h3><div id="townConnections"></div></article></div>`;
    const available = availableMarketGoods(
      game.regionalEconomy[port.name],
      productionChains,
      Object.keys(goods),
      port.industries,
    );
    const demand = Object.keys(goods)
      .filter((key) => available.has(key))
      .sort(
        (a, b) =>
          Math.abs(
            1 - economyState(port, b).stock / economyState(port, b).target,
          ) -
          Math.abs(
            1 - economyState(port, a).stock / economyState(port, a).target,
          ),
      )
      .slice(0, 3);
    const demandRoot = document.getElementById("townDemand");
    for (const key of demand) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "demand-card";
      const status = legalStatusAt(port, key);
      const condition = economyCondition(port, key);
      button.innerHTML = `<span class="resource-icon-frame"><svg class="resource-icon" aria-hidden="true"><use href="#resource-${key}"/></svg></span><b>${goods[key].name}</b><span class="market-condition ${["Shortage", "Tight"].includes(condition) ? "condition-shortage" : ["Surplus", "Glut"].includes(condition) ? "condition-surplus" : ""}">${condition}</span><small>Buy ${tradeQuote(buyPriceFor(port, key), status, "buy")} · Sell ${tradeQuote(sellPriceFor(port, key), status, "sell")}</small><small>${lawDetails(status).label}</small>`;
      button.onclick = () =>
        activateSectionTabs(document.getElementById("townPanel"), "market");
      demandRoot.append(button);
    }
    root.querySelectorAll("[data-town-section]").forEach((button) => {
      button.onclick = () =>
        activateSectionTabs(
          document.getElementById("townPanel"),
          button.dataset.townSection,
        );
    });
    const connections = document.getElementById("townConnections");
    for (const route of routesFrom(port.name)) {
      const destination = getPortByName(
        route.a === port.name ? route.b : route.a,
      );
      if (!isWorldPointExplored(destination.x, destination.y)) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "atlas-route";
      const passage = portVoyageEstimate(port, destination);
      button.innerHTML = `<svg viewBox="0 0 52 24" aria-hidden="true"><circle cx="4" cy="18" r="3"/><path d="M7 18Q22 18 25 9T45 5"/><circle cx="48" cy="5" r="3"/></svg><span><b>${destination.name}</b><small>~${dayCount(passage.days)} · ${passage.provisionsNeeded} stores</small></span><span aria-hidden="true">→</span>`;
      button.onclick = () => openTownDetails(destination);
      connections.append(button);
    }
    if (!connections.children.length)
      connections.innerHTML =
        '<p class="small">Sail farther to reveal connected ports on your chart.</p>';
    document.getElementById("townSeal").textContent = port.name
      .split(/\s+/)
      .map((word) => word[0])
      .slice(0, 2)
      .join("");
    document.getElementById("townSceneStatus").textContent =
      `${seasonAtDay(game.day).label} · ${port.prosperity} prosperity · ${port.security}`;
    document
      .getElementById("townIllustration")
      .setAttribute(
        "aria-label",
        `${seasonAtDay(game.day).label} illustration of ${port.name}`,
      );
    drawMenuPort(document.getElementById("townIllustration"), port, 0);
  }

  function cityPlanFor(port) {
    const evolution = portEvolution(game.regionalEconomy[port.name]);
    const key = `${port.population}|${port.prosperity}|${JSON.stringify(evolution)}`;
    const cached = cityPlans.get(port.name);
    if (cached?.key === key) return cached.plan;
    const plan = generateCityPlan(port, { evolution });
    cityPlans.set(port.name, { key, plan });
    return plan;
  }

  function openTownDetails(port) {
    if (!port) return;
    const fromChart =
      minimapWrap.style.display === "grid" ||
      (session.townReturnsToChart &&
        document.getElementById("townPanel").style.display === "grid");
    if (session.currentPort === port) {
      session.townReturnsToChart = false;
      closeTownDetails();
      if (fromChart) minimapWrap.style.display = "none";
      renderPortSystems();
      const panel = document.getElementById("portPanel");
      activateSectionTabs(panel, "city");
      panel.style.display = "grid";
      panel.querySelector(".port-tab.active").focus();
      return;
    }
    session.townReturnsToChart = fromChart;
    if (fromChart) minimapWrap.style.display = "none";
    session.selectedTown = port;
    document.getElementById("townRealm").textContent =
      port.realm + " · " + port.land;
    document.getElementById("townName").textContent =
      port.name + (port.home ? " · Home Port" : "");
    document.getElementById("townFlavor").textContent = port.flavor;
    document.getElementById("townPopulation").textContent = formatPopulation(
      port.population,
    );
    document.getElementById("townGovernment").textContent = port.government;
    document.getElementById("townProsperity").textContent = port.prosperity;
    document.getElementById("townSecurity").textContent = port.security;
    document.getElementById("townDominantFaction").textContent =
      dominantFaction(port).name +
      " (" +
      dominantFaction(port).influence +
      "%)";
    const aftermath = portAftermath(game.regionalCrises, port.name);
    const harborLight = harborBeacon(port);
    document.getElementById("townBeacon").textContent = portProjectsAt(
      game.portProjects,
      port.name,
    ).lighthouse
      ? `${harborLight.beacon.label} · your endowment`
      : harborLight.lit
        ? harborLight.beacon.label
        : "No lighthouse";
    const consequences = [
      ...aftermath.scars.map(
        (scar) =>
          `${scar.label}: ${scar.description} Harbor prices +${Math.round((scar.portPrice - 1) * 100)}%.`,
      ),
      ...warsAtPort(game.factionWars, port.name).map((arc) => {
        const [left, right] = arc.template.ports;
        const enemy = port.name === left ? right : left;
        if (arc.phase === "brewing")
          return `${arc.template.title}: war with ${enemy} is imminent.`;
        if (arc.phase === "active")
          return `${arc.template.title}: at war with ${enemy}; materials of war are dear.`;
        if (!arc.victor)
          return `${arc.template.title}: an armed truce holds with ${enemy}.`;
        return arc.victor === port.name
          ? `${arc.template.title}: won borderlands from ${enemy}.`
          : `${arc.template.title}: ceded borderlands to ${enemy}; imports carry a war indemnity.`;
      }),
    ];
    const consequenceText = document.getElementById("townConsequences");
    consequenceText.textContent = consequences.join(" ");
    consequenceText.hidden = consequences.length === 0;
    const factions = document.getElementById("townFactions");
    factions.innerHTML = "";
    port.factions.forEach((faction) => {
      const row = document.createElement("div");
      row.className = "faction-row";
      const head = document.createElement("div");
      head.className = "faction-head";
      const name = document.createElement("span");
      name.textContent = faction.name;
      const share = document.createElement("span");
      share.textContent =
        faction.influence +
        "% local · your standing " +
        (game.factionStanding[faction.name] || 0);
      head.append(name, share);
      const bar = document.createElement("div");
      bar.className = "faction-bar";
      const fill = document.createElement("span");
      fill.style.width = faction.influence + "%";
      bar.append(fill);
      const note = document.createElement("div");
      note.className = "faction-note";
      note.textContent = faction.note;
      const lore = factionLore(faction, port);
      const details = document.createElement("details");
      details.className = "faction-lore";
      const summary = document.createElement("summary");
      summary.textContent = "Backstory, history & motivations";
      for (const [heading, text] of [
        ["Backstory", lore.backstory],
        ["History", lore.history],
        ["Motivations", lore.motivations],
      ]) {
        const section = document.createElement("p");
        const label = document.createElement("b");
        label.textContent = `${heading}: `;
        section.append(label, document.createTextNode(text));
        details.append(section);
      }
      details.prepend(summary);
      row.append(head, bar, note, details);
      factions.append(row);
    });
    fillChips("townResources", port.resources);
    const commerce = document.getElementById("townCommerce");
    commerce.innerHTML = "";
    const exportsLine = document.createElement("p");
    exportsLine.innerHTML = "<b>Exports:</b> ";
    exportsLine.append(document.createTextNode(port.exports.join(", ") + "."));
    const importsLine = document.createElement("p");
    importsLine.innerHTML = "<b>Imports:</b> ";
    importsLine.append(document.createTextNode(port.imports.join(", ") + "."));
    commerce.append(exportsLine, importsLine);
    const routes = document.getElementById("townRoutes");
    routes.innerHTML = "";
    port.routes.forEach((route) => {
      const row = document.createElement("div");
      row.className = "route-row";
      const title = document.createElement("div");
      title.className = "route-title";
      const name = document.createElement("span");
      name.textContent = route.name + " → " + route.to;
      const risk = document.createElement("span");
      risk.className = "route-risk";
      risk.textContent = routeRisk(route);
      title.append(name, risk);
      const meta = document.createElement("div");
      meta.className = "route-meta";
      meta.textContent = route.days + " · Main cargo: " + route.cargo + ".";
      row.append(title, meta);
      routes.append(row);
    });
    const intel = document.getElementById("townMarketIntel");
    intel.innerHTML = "";
    Object.keys(goods).forEach((key) => {
      const assessment = marketAssessment(port, key);
      const cell = document.createElement("div");
      cell.className = "market-good";
      const good = document.createElement("b");
      good.textContent = goods[key].name;
      const price = document.createElement("span");
      price.textContent =
        "Buy " +
        assessment.buy +
        " · Sell " +
        assessment.sell +
        " · " +
        assessment.label +
        " · " +
        economyCondition(port, key);
      cell.append(good, price);
      intel.append(cell);
    });
    document.getElementById("townPlayerStanding").innerHTML =
      '<p class="small"><b>Your strongest local connection:</b> ' +
      port.factions
        .map((f) => ({
          name: f.name,
          value: game.factionStanding[f.name] || 0,
        }))
        .sort((a, b) => b.value - a.value)[0].name +
      " (" +
      port.factions
        .map((f) => ({
          name: f.name,
          value: game.factionStanding[f.name] || 0,
        }))
        .sort((a, b) => b.value - a.value)[0].value +
      ")</p>";
    document.getElementById("townLaw").textContent = currentLawText(port);
    const activeRoot = document.getElementById("townActiveEvents");
    activeRoot.innerHTML = "";
    const visibleEvents = activeEventsAt(port.name);
    const knownFuture = game.scheduledEvents.filter(
      (e) =>
        e.known &&
        !e.started &&
        eventTemplates[e.templateId].port === port.name,
    );
    visibleEvents.forEach((e) => {
      const t = eventTemplates[e.templateId],
        box = document.createElement("div");
      box.className = "event-banner event-live";
      box.innerHTML =
        "<b>" +
        t.title +
        " · Day " +
        e.startDay +
        "–" +
        e.endDay +
        "</b>" +
        t.description;
      activeRoot.append(box);
    });
    knownFuture.forEach((e) => {
      const t = eventTemplates[e.templateId],
        box = document.createElement("div");
      box.className = "intel-card event-forecast";
      box.innerHTML =
        "<b>CONFIDENTIAL FORECAST · Day " +
        e.startDay +
        '</b><p class="small">' +
        t.forecast +
        "</p>";
      activeRoot.append(box);
    });
    if (!visibleEvents.length && !knownFuture.length)
      activeRoot.innerHTML =
        '<p class="empty-note">No active crisis or verified forecast is recorded here.</p>';
    const dockButton = document.getElementById("townDockButton");
    dockButton.style.display = session.nearPort === port ? "block" : "none";
    const courseButton = document.getElementById("townCourseButton");
    const isCurrentCourse = game.navigation.destination === port.name;
    courseButton.textContent = isCurrentCourse
      ? "Clear Plotted Course"
      : `Set Course for ${port.name}`;
    courseButton.dataset.action = isCurrentCourse ? "clear" : "plot";
    // No point plotting a course to the port you're already docked at.
    courseButton.style.display = session.nearPort === port ? "none" : "block";
    renderTownOverview(port);
    activateSectionTabs(document.getElementById("townPanel"), "overview");
    document.getElementById("townPanel").style.display = "grid";
    document.querySelector("#townPanel .port-tab.active").focus();
  }

  function closeTownDetails() {
    document.getElementById("townPanel").style.display = "none";
    session.selectedTown = null;
    if (session.townReturnsToChart) {
      session.townReturnsToChart = false;
      minimapWrap.style.display = "grid";
      renderChart();
      document.getElementById("closeMap").focus({ preventScroll: true });
      return;
    }
    if (
      session.currentPort &&
      document.getElementById("portPanel").style.display === "grid"
    )
      document.querySelector("#portPanel .port-tab.active").focus();
    else (session.nearPort ? ui.dock : mapButton).focus();
  }

  return {
    cityPlanFor,
    closeTownDetails,
    openHarborService,
    openTownDetails,
    renderHarborPresentation,
  };
}
