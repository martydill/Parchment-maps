import { AMMUNITION, broadsideReadout } from "../core/broadside.js";
import { clamp } from "../core/math.js";

export function createBroadsideHud(ctx) {
  const { broadsideHud, session, updateElementProperty } = ctx;
  function broadsideMeters(id, values) {
    const list = document.getElementById(id);
    const rows = [
      ["Hull", values.hull],
      ["Rigging", values.rigging],
      ["Crew", values.crew],
    ];
    if (list.children.length !== rows.length) {
      list.replaceChildren(
        ...rows.map(([label]) => {
          const item = document.createElement("div");
          const term = document.createElement("dt");
          const value = document.createElement("dd");
          const bar = document.createElement("span");
          const fill = document.createElement("span");
          const text = document.createElement("span");
          bar.className = "broadside-bar";
          bar.setAttribute("aria-hidden", "true");
          text.className = "broadside-value";
          term.textContent = label;
          bar.append(fill);
          value.append(bar, text);
          item.append(term, value);
          return item;
        }),
      );
    }
    rows.forEach(([, share], index) => {
      const item = list.children[index];
      const percent = Math.round(clamp(share, 0, 1) * 100);
      const fill = item.querySelector(".broadside-bar > span");
      const width = `${percent}%`;
      if (fill.style.width !== width) fill.style.width = width;
      fill.dataset.level = percent < 30 ? "low" : percent < 60 ? "mid" : "high";
      updateElementProperty(
        item.querySelector(".broadside-value"),
        "textContent",
        `${percent}%`,
      );
    });
  }

  function updateBroadsideHud(
    readout = session.broadside && broadsideReadout(session.broadside),
  ) {
    if (!readout) return;
    broadsideMeters("broadsidePlayerMeters", readout.player);
    broadsideMeters("broadsideEnemyMeters", readout.enemy);
    const ammo = AMMUNITION[session.broadside.player.ammo];
    const distanceText = `Range ${Math.round(readout.distance)} · ${ammo.short} reaches ${Math.round(ammo.range * (readout.weatherGauge ? 1.15 : 1))}`;
    updateElementProperty(
      document.getElementById("broadsideRange"),
      "textContent",
      distanceText,
    );
    updateElementProperty(
      document.getElementById("broadsideGauge"),
      "textContent",
      readout.weatherGauge
        ? "You hold the weather gauge"
        : readout.enemyGauge
          ? "Raider holds the weather gauge"
          : `Point of sail ${Math.round(readout.sailFactor * 100)}%`,
    );
    const intents = {
      engage: "Raider maneuvers for a broadside",
      board: "Raider closes to board — load grape!",
      flee: "Raider is breaking off",
    };
    updateElementProperty(
      document.getElementById("broadsideIntent"),
      "textContent",
      readout.boarding >= 1
        ? `Hand to hand on deck · your crew ${Math.round(readout.player.crew * 100)}% vs theirs ${Math.round(readout.enemy.crew * 100)}%`
        : readout.boarding > 0
          ? `Grappled · boarders crossing ${Math.round(readout.boarding * 100)}% · sail clear to cut free`
          : intents[readout.enemyIntent],
    );
    for (const side of ["port", "starboard"]) {
      const button = broadsideHud.querySelector(
        `[data-broadside-fire="${side}"]`,
      );
      const ready = readout.player.ready[side];
      button.classList.toggle("ready", ready);
      button.classList.toggle(
        "bears",
        readout.bearingSide === side && readout.inRange,
      );
      const fill = button.querySelector(".broadside-reload > span");
      const width = `${Math.round(clamp(readout.player.reload[side], 0, 1) * 100)}%`;
      if (fill.style.width !== width) fill.style.width = width;
      updateElementProperty(
        button.querySelector(".broadside-fire-label"),
        "textContent",
        ready ? `Fire ${side}` : `Reloading ${side}`,
      );
    }
    broadsideHud.querySelectorAll("[data-broadside-ammo]").forEach((button) => {
      const pressed = String(
        button.dataset.broadsideAmmo === session.broadside.player.ammo,
      );
      if (button.getAttribute("aria-pressed") !== pressed)
        button.setAttribute("aria-pressed", pressed);
    });
  }

  return { updateBroadsideHud };
}
