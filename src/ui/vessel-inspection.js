import { SHIP_COMPONENTS, repairShipComponent } from "../core/operations.js";
import { purseReserveWarning } from "../core/market-order.js";
import { vesselInspectionArtwork } from "./vessel-art.js";
import { escapeText } from "./dom.js";
import { formatCrowns } from "../core/economy.js";
import { detailFactsMarkup } from "./detail-facts.js";

const formatValue = (value) => Number(value.toFixed(2)).toString();

let selectedPort = null;
let selectedComponent = "hull";

export function renderVesselInspection(
  root,
  { game, portName, vessel, onRepair, onRefit, wages = null },
) {
  if (selectedPort !== portName) {
    selectedPort = portName;
    selectedComponent = Object.keys(SHIP_COMPONENTS).sort(
      (a, b) => game.operations.components[a] - game.operations.components[b],
    )[0];
  }
  root.innerHTML = `<div class="inspection-workspace"><div class="inspection-blueprint"><div class="inspection-heading"><h4>${escapeText(game.flagship?.name || vessel.vesselName)}</h4><span>${vessel.name}</span></div>${vesselInspectionArtwork(vessel.id)}<div class="inspection-selectors" role="group" aria-label="Inspect ship systems"></div></div><section class="inspection-detail" aria-label="Selected ship system"></section></div>`;
  const doc = root.ownerDocument;
  const selectors = root.querySelector(".inspection-selectors");
  for (const [index, [key, definition]] of Object.entries(
    SHIP_COMPONENTS,
  ).entries()) {
    const button = doc.createElement("button");
    button.type = "button";
    button.dataset.component = key;
    const condition = Math.round(game.operations.components[key]);
    button.className = `inspection-system ${condition < 40 ? "damaged" : condition < 80 ? "worn" : "sound"}`;
    button.innerHTML = `<span class="inspection-system-label"><span class="inspection-system-index" aria-hidden="true">${index + 1}</span>${definition.label}</span><b>${condition}%</b><span class="inspection-condition-track" aria-hidden="true"><span style="width:${condition}%"></span></span>`;
    button.onclick = () => select(key);
    selectors.append(button);
  }
  root.querySelectorAll("[data-part]").forEach((part) => {
    part.onclick = () => {
      select(part.dataset.part);
      root.querySelector(`[data-component="${part.dataset.part}"]`).focus();
    };
  });
  function select(key) {
    selectedComponent = key;
    const definition = SHIP_COMPONENTS[key];
    const condition = game.operations.components[key];
    const preview = repairShipComponent(game.operations, game.coins, key);
    const cost = game.coins - preview.coins;
    root
      .querySelectorAll("[data-component]")
      .forEach((button) =>
        button.setAttribute(
          "aria-pressed",
          String(button.dataset.component === key),
        ),
      );
    root.querySelectorAll("[data-part]").forEach((part) => {
      const partCondition = game.operations.components[part.dataset.part];
      part.classList.toggle("selected", part.dataset.part === key);
      part.classList.toggle("worn", partCondition >= 40 && partCondition < 80);
      part.classList.toggle("damaged", partCondition < 40);
    });
    const detail = root.querySelector(".inspection-detail");
    const repairNote =
      condition < 100 && !preview.repaired
        ? `Need at least ${definition.repairCost} crowns to begin repairs.`
        : preview.repaired
          ? (purseReserveWarning(
              "buy",
              game.coins,
              preview.coins,
              undefined,
              wages,
            ) ?? "")
          : "";
    const sound = condition >= 100;
    detail.innerHTML = `<h4>${definition.label}</h4><strong class="inspection-percent">${formatValue(condition)}%<small>condition</small></strong>${
      sound
        ? '<p class="inspection-repair-note">No repairs needed.</p>'
        : `<div class="inspection-repair-preview" aria-live="polite">${detailFactsMarkup(
            [
              [
                "After repair",
                `${formatValue(preview.operations.components[key])}%`,
              ],
              ["Repair cost", formatCrowns(cost)],
            ],
          )}</div><button type="button" class="parchment" id="repairSelectedComponent">${preview.repaired ? `Repair ${formatValue(preview.repaired)} point${preview.repaired === 1 ? "" : "s"} · ${formatCrowns(cost)}` : "Repairs unavailable"}</button>`
    }${repairNote ? `<span class="inspection-repair-note">${repairNote}</span>` : ""}<button type="button" class="inspection-refit">Browse vessels & fittings →</button>`;
    const repair = detail.querySelector("#repairSelectedComponent");
    if (repair) {
      repair.disabled = !preview.repaired;
      repair.onclick = () => onRepair(key);
    }
    detail.querySelector(".inspection-refit").onclick = onRefit;
  }
  select(selectedComponent);
}
