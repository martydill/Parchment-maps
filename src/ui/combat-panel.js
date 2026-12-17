import { MAP_TILT_COS } from "../core/projection.js";
import { SHIP_CLASSES } from "../core/upgrades.js";
import { clamp } from "../core/math.js";
import { enemyBroadsideGuns } from "../core/broadside.js";
import { formatCrowns } from "../core/economy.js";
import { sceneLighting } from "../core/lighting.js";
import { shipSpeedKnots } from "../core/sailing.js";

// The hostile-encounter dialog: the two ships and their numbers, each choice
// with its odds, the tooltips that explain them, and the after-action report.
// The rules behind the numbers live in src/game/combat-session.js.
export function createCombatPanel(ctx) {
  const {
    beginCombat,
    broadsidePreviewGuns,
    camera,
    canvas,
    chooseCombatAction,
    describeCombatPreview,
    drawMerchantShip,
    drawShip,
    encounterReturnFocus,
    endCombat,
    game,
    hideMessage,
    keys,
    openShipRegister,
    playerShipLook,
    previewCombatAction,
    renderPortSystems,
    restingZoom,
    saveGameState,
    session,
    settlePendingShipwreck,
    ship,
    shipDamageState,
    showMessage,
    updateHud,
  } = ctx;
  let combatFocus = null;

  let combatInertElements = [];

  let combatTooltipOption = null;

  let combatTooltipPinned = false;

  function openCombatEncounter(encounter, shipStats) {
    const { stats, profile } = beginCombat(encounter, shipStats);
    // Advice to steer clear no longer applies once the raider has closed.
    hideMessage();
    const strengthLabels = [
      "",
      "Light raider",
      "Armed corsair",
      "Heavy boarding ship",
    ];
    const playerClass = SHIP_CLASSES[game.shipUpgrades.activeClass];
    document.getElementById("combatDescription").textContent =
      profile.description;
    document.getElementById("combatPlayerName").textContent =
      game.flagship.name;
    document.getElementById("combatPlayerClass").textContent = playerClass.name;
    document.getElementById("combatEnemyName").textContent = profile.label;
    document.getElementById("combatEnemyClass").textContent =
      strengthLabels[encounter.attackStrength];
    renderCombatStats("combatPlayer", [
      ["Speed", `${shipSpeedKnots(stats.maxSpeed).toFixed(1)} kn`],
      // Fitted armament, crew and passage plan on top of the ship's standard
      // guns, as the Ship's Register reckons it.
      ["Defense", stats.defense.toFixed(1)],
      ["Morale", `${Math.round(game.operations.morale)}%`],
    ]);
    renderCombatStats("combatEnemy", [
      ["Strength", `${encounter.attackStrength} / 3`],
      ["Range", "Boarding"],
    ]);
    document
      .getElementById("combatPlayerShip")
      .setAttribute("aria-label", `${game.flagship.name}, ${playerClass.name}`);
    document
      .getElementById("combatEnemyShip")
      .setAttribute(
        "aria-label",
        `${profile.label}, ${strengthLabels[encounter.attackStrength]}`,
      );
    const panel = document.getElementById("combatPanel");
    combatFocus = encounterReturnFocus() || document.activeElement;
    combatInertElements = [...document.body.children].filter(
      (element) => element !== panel && !element.inert,
    );
    for (const element of combatInertElements) element.inert = true;
    keys.clear();
    hideCombatTooltip();
    panel.style.display = "grid";
    document.body.classList.add("combat-active");
    panel.querySelector(".combat-dialog").scrollTop = 0;
    renderCombatActions();
    renderCombatShips();
    // Focus the heading, not the first choice, so a stray Enter or Space
    // carried over from sailing cannot choose to flee before the captain has
    // read the encounter.
    document.getElementById("combatTitle").focus({ preventScroll: true });
  }

  function renderCombatStats(id, stats) {
    document.getElementById(id).replaceChildren(
      ...stats.map(([label, value]) => {
        const item = document.createElement("div");
        const term = document.createElement("dt");
        const description = document.createElement("dd");
        term.textContent = label;
        description.textContent = value;
        item.append(term, description);
        return item;
      }),
    );
  }

  function renderCombatShips() {
    if (!session.pendingCombat) return;
    // Reuse the map's vessel renderers, including the player's current damage.
    // Stable, daylight portraits keep both silhouettes readable at any sea time.
    for (const side of ["Player", "Enemy"]) {
      const portrait = document.getElementById(`combat${side}Ship`);
      const { width, height } = portrait.getBoundingClientRect();
      if (!width || !height) continue;
      const pixelRatio = Math.min(devicePixelRatio || 1, 2);
      portrait.width = Math.round(width * pixelRatio);
      portrait.height = Math.round(height * pixelRatio);
      const context = portrait.getContext("2d");
      const scale = Math.min(width / 130, height / 110);
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      context.translate(width / 2, height * 0.6);
      context.scale(scale, scale * MAP_TILT_COS);
      const environment = {
        time: 0,
        reducedMotion: true,
        windAngle: -Math.PI / 2,
        windStrength: game.windStrength,
        lighting: sceneLighting(0.43),
      };
      if (side === "Player") {
        drawShip(
          context,
          0,
          0,
          -1.05,
          environment.windAngle,
          game.windStrength,
          game.shipUpgrades.activeClass,
          scale,
          {
            ...environment,
            damage: shipDamageState(),
            sailKey: portrait,
            ...playerShipLook(),
          },
        );
      } else {
        const raider = game.seaRaid.raider;
        context.scale(1.82, 1.82);
        drawMerchantShip(
          context,
          {
            ...raider,
            x: 0,
            y: 0,
            angle: 2.1,
            speed: 0,
            vesselClass:
              session.pendingCombat.encounter.attackStrength > 1
                ? "brig"
                : "cutter",
          },
          scale * 1.82,
          0,
          { ...environment, sailKey: portrait },
        );
      }
    }
  }

  function renderCombatActions() {
    // Engaging is a choice like any other, not the default. Say plainly when
    // the raider carries more guns than the ship can answer with.
    const guns = broadsidePreviewGuns();
    const enemyGuns = enemyBroadsideGuns(
      session.pendingCombat.encounter.attackStrength,
    );
    const outgunned = guns < enemyGuns;
    document.getElementById("combatHint-fight").textContent = outgunned
      ? `Outgunned · ${guns} guns to their ${enemyGuns}`
      : "Take the helm in a broadside duel";
    document
      .querySelector('[data-combat-action="fight"]')
      .classList.toggle("outgunned", outgunned);
    const parley = previewCombatAction("parley");
    document.getElementById("combatHint-parley").textContent = !parley.coinsLost
      ? "No coin · they take it from the ship"
      : parley.componentDamage.fittings
        ? `Pay ${formatCrowns(parley.coinsLost)} · short, they strip the ship`
        : `Pay ${formatCrowns(parley.coinsLost)}`;
    document.querySelectorAll("[data-combat-action]").forEach((button) => {
      const action = button.dataset.combatAction;
      const tooltip = document.getElementById(`combatTooltip-${action}`);
      const duel = action === "fight" && !session.automation;
      const preview = duel ? null : describeCombatPreview(action);
      tooltip.querySelector(".combat-tooltip-description").textContent = duel
        ? `Take the helm against ${session.pendingCombat.encounter.attackStrength > 2 ? "a heavy boarding ship" : "the raider"}. Steer to bring a battery to bear, fire on the roll, and choose round, chain, or grape shot.`
        : preview.description;
      tooltip.querySelector(".combat-tooltip-consequence").textContent = duel
        ? `${broadsidePreviewGuns()} guns a side  ·  Q / E fire  ·  1–3 shot  ·  Win to take prize salvage; lose and be boarded`
        : preview.consequence;
    });
  }

  function hideCombatTooltip() {
    if (combatTooltipOption) {
      combatTooltipOption.querySelector("[role='tooltip']").hidden = true;
      combatTooltipOption
        .querySelector(".combat-info")
        .setAttribute("aria-expanded", "false");
    }
    combatTooltipOption = null;
    combatTooltipPinned = false;
  }

  function showCombatTooltip(option, pinned = false) {
    if (!session.pendingCombat) return;
    if (combatTooltipOption !== option) hideCombatTooltip();
    combatTooltipOption = option;
    combatTooltipPinned = pinned || combatTooltipPinned;
    const tooltip = option.querySelector("[role='tooltip']");
    tooltip.hidden = false;
    option.querySelector(".combat-info").setAttribute("aria-expanded", "true");
    const bounds = option.getBoundingClientRect();
    const tip = tooltip.getBoundingClientRect();
    tooltip.style.left = `${clamp(bounds.left + (bounds.width - tip.width) / 2, 12, innerWidth - tip.width - 12)}px`;
    const above = bounds.top - tip.height - 10;
    const top = above >= 12 ? above : bounds.bottom + 10;
    tooltip.style.top = `${clamp(top, 12, innerHeight - tip.height - 12)}px`;
  }

  // A defeat stops the voyage on a report of exactly what was lost; anything
  // else is told in a notice. Foundering hands over to the shipwreck screen,
  // and automation keeps sailing on notices alone.
  function announceCombatAftermath(prefix, aftermath, accuracyNote = "") {
    // The HUD behind the report shows the ship as the fight left her.
    updateHud();
    if (aftermath.report && !session.automation) {
      openCombatReport(aftermath, accuracyNote);
      return;
    }
    showMessage(`${prefix} · ${aftermath.notice}${accuracyNote}`, 6);
  }

  const combatReport = document.getElementById("combatReport");

  function combatReportOpen() {
    return !combatReport.hidden;
  }

  function openCombatReport(aftermath, accuracyNote = "") {
    hideMessage();
    document.getElementById("combatReportKicker").textContent =
      aftermath.kicker ?? "After the encounter";
    document.getElementById("combatReportLinesTitle").textContent =
      aftermath.linesTitle ??
      (aftermath.gains?.length
        ? aftermath.losses?.length
          ? "What it cost and earned"
          : "What you gained"
        : "What you lost");
    document.getElementById("combatReportTitle").textContent = aftermath.title;
    document.getElementById("combatReportDescription").textContent =
      `${aftermath.description}${accuracyNote}`;
    const list = document.getElementById("combatReportLosses");
    list.replaceChildren();
    const lines = [
      ...aftermath.losses.map((line) => ({ ...line, gain: false })),
      ...aftermath.gains.map((line) => ({ ...line, gain: true })),
    ];
    if (!lines.length)
      lines.push({
        label: "Nothing of value",
        value: "—",
        detail: "",
        gain: true,
      });
    for (const line of lines) {
      const term = document.createElement("dt");
      term.textContent = line.label;
      const value = document.createElement("dd");
      value.textContent = line.value;
      if (line.gain) value.classList.add("gain");
      if (line.detail) {
        const detail = document.createElement("small");
        detail.textContent = line.detail;
        value.append(detail);
      }
      list.append(term, value);
    }
    // A foundering ship does not sail on: her crew takes to the boats.
    document.getElementById("closeCombatReport").textContent =
      session.pendingShipwreckCause ? "Abandon ship" : "Continue voyage";
    combatReport.hidden = false;
    combatReportOpenedAt = performance.now();
    // Focus the heading, not a button: a captain still hammering Space or a
    // fire key from the duel must not dismiss the report unread.
    document.getElementById("combatReportTitle").focus({ preventScroll: true });
  }

  // Clicks and key presses this soon after the report opens are carry-over from
  // the fight, not a decision to move on.
  const COMBAT_REPORT_INPUT_GUARD_MS = 700;

  let combatReportOpenedAt = -Infinity;

  function combatReportGuarded() {
    return (
      performance.now() - combatReportOpenedAt < COMBAT_REPORT_INPUT_GUARD_MS
    );
  }

  function closeCombatReport() {
    if (combatReport.hidden) return;
    combatReport.hidden = true;
    if (session.pendingShipwreckCause) {
      settlePendingShipwreck();
      if (game.shipwreck) return;
    }
    // Return focus to the chart itself. A HUD button would turn the next Space
    // or Enter into an unintended action, such as opening the chart.
    canvas.focus({ preventScroll: true });
  }

  // The combat panel's listeners: ship portraits redrawn as the panel
  // resizes, the report's buttons, the choices, and their tooltips.
  function wireCombatPanel() {
    new ResizeObserver(renderCombatShips).observe(
      document.getElementById("combatPlayerShip"),
    );
    document
      .getElementById("closeCombatReport")
      .addEventListener("click", () => {
        if (!combatReportGuarded()) closeCombatReport();
      });
    document
      .getElementById("combatReportLedger")
      .addEventListener("click", () => {
        if (combatReportGuarded()) return;
        closeCombatReport();
        if (!game.shipwreck) openShipRegister("logbook");
      });
    document
      .getElementById("combatPanel")
      .addEventListener("click", (event) => {
        const info = event.target.closest(".combat-info");
        if (info) {
          const option = info.closest(".combat-option");
          if (combatTooltipOption === option && combatTooltipPinned)
            hideCombatTooltip();
          else showCombatTooltip(option, event.pointerType === "touch");
          return;
        }
        const button = event.target.closest("[data-combat-action]");
        if (button) chooseCombatAction(button.dataset.combatAction);
      });
    for (const type of ["focusin", "pointerover"]) {
      document.getElementById("combatPanel").addEventListener(type, (event) => {
        if (event.pointerType === "touch") return;
        const info = event.target.closest(".combat-info");
        if (info && (type === "focusin" || !info.contains(event.relatedTarget)))
          showCombatTooltip(info.closest(".combat-option"));
      });
    }
    for (const type of ["focusout", "pointerout"]) {
      document.getElementById("combatPanel").addEventListener(type, (event) => {
        const trigger = event.target.closest(".combat-info, .combat-tooltip");
        const option = trigger?.closest(".combat-option");
        if (
          !option ||
          option !== combatTooltipOption ||
          option.querySelector(".combat-info").contains(event.relatedTarget) ||
          option.querySelector(".combat-tooltip").contains(event.relatedTarget)
        )
          return;
        if (
          type === "pointerout" &&
          (combatTooltipPinned ||
            option.querySelector(".combat-info").matches(":focus-visible"))
        )
          return;
        hideCombatTooltip();
      });
    }
    document.addEventListener("pointerdown", (event) => {
      if (combatTooltipOption && !combatTooltipOption.contains(event.target))
        hideCombatTooltip();
    });
    document
      .querySelector(".combat-dialog")
      .addEventListener("scroll", hideCombatTooltip);
  }

  // The duel takes over from the choices: the panel closes and the page is
  // interactive again.
  function releaseCombatPanel() {
    document.getElementById("combatPanel").style.display = "none";
    document.body.classList.remove("combat-active");
    for (const element of combatInertElements) element.inert = false;
    combatInertElements = [];
  }

  function closeCombatEncounter() {
    hideCombatTooltip();
    endCombat();
    document.getElementById("combatPanel").style.display = "none";
    document.body.classList.remove("combat-active");
    camera.x = ship.x;
    camera.y = ship.y;
    camera.zoom = restingZoom();
    for (const element of combatInertElements) element.inert = false;
    combatInertElements = [];
    renderPortSystems();
    updateHud();
    saveGameState();
    if (
      combatFocus?.isConnected &&
      combatFocus !== document.body &&
      combatFocus.getClientRects().length
    )
      combatFocus.focus({ preventScroll: true });
    else document.getElementById("mapButton").focus({ preventScroll: true });
    combatFocus = null;
  }

  return {
    announceCombatAftermath,
    wireCombatPanel,
    closeCombatEncounter,
    closeCombatReport,
    combatReportOpen,
    hideCombatTooltip,
    openCombatEncounter,
    openCombatReport,
    releaseCombatPanel,
  };
}
