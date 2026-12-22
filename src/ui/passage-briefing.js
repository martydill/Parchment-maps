import { formatCrowns } from "../core/economy.js";
import { estimateChange } from "../core/passage-briefing.js";
import { dayCount, passageLength } from "../core/voyage-time.js";
import { element } from "./dom.js";

// Dock → Passage: where the ship is bound, how she will sail there, and what
// the stores, repairs and crew need before she casts off. Every figure is laid
// out where it can be compared, and every action says what it will do.

function actionButton(key, label, onClick, { disabled = false, title } = {}) {
  const node = element("button", "parchment", label);
  node.type = "button";
  node.dataset.passageKey = key;
  node.disabled = disabled;
  if (title) node.title = title;
  node.onclick = onClick;
  return node;
}

function sectionHeader(title, note) {
  const header = element("header", "passage-section-head");
  header.append(element("h3", "", title));
  if (note) header.append(element("span", "passage-section-note", note));
  return header;
}

const arrivalText = (estimate) =>
  estimate.earliestArrivalDay < estimate.arrivalDay
    ? `Day ${estimate.earliestArrivalDay}–${estimate.arrivalDay}`
    : `Day ${estimate.arrivalDay}`;

// One figure in the destination table. While another plan is previewed, the
// figure shows what it would become, struck through from what it is now.
function figure(change, format, label) {
  const cell = element("span", "passage-figure");
  cell.dataset.label = label;
  if (!change.changed) {
    cell.textContent = format(change.to);
    return cell;
  }
  cell.classList.add(change.to < change.from ? "better" : "worse");
  cell.append(
    element("s", "", format(change.from)),
    element("span", "passage-figure-arrow", " → "),
    element("b", "", format(change.to)),
  );
  return cell;
}

function renderDestinations(view, previewPlan) {
  const section = element("section", "passage-section passage-destinations");
  const planLabel = view.plans.find((plan) => plan.id === previewPlan)?.label;
  section.append(
    sectionHeader(
      "Where bound",
      previewPlan === view.selectedPlan
        ? `Day ${view.day} · estimates for ${planLabel.toLowerCase()}`
        : `Previewing ${planLabel.toLowerCase()}`,
    ),
  );
  if (!view.destinations.length) {
    section.append(
      element(
        "p",
        "passage-empty",
        "No charted passages from this harbor yet. Choose a destination below.",
      ),
    );
    return section;
  }
  const shared = view.sharedWarnings[previewPlan];
  if (shared.length) {
    const banner = element("div", "passage-shared");
    banner.append(element("b", "", "Before any passage"));
    const list = element("ul", "passage-warnings");
    for (const warning of shared) list.append(element("li", "", warning));
    banner.append(list);
    section.append(banner);
  }
  const table = element("div", "passage-table");
  const head = element("div", "passage-row passage-head");
  head.setAttribute("aria-hidden", "true");
  for (const label of [
    "Destination",
    "Sailing",
    "Arrive",
    "Stores",
    "Wear",
    "",
  ])
    head.append(element("span", "", label));
  table.append(head);
  for (const destination of view.destinations) {
    const current = destination.estimates[view.selectedPlan];
    const shown = destination.estimates[previewPlan];
    const change = estimateChange(current, shown);
    const row = element("button", "passage-row passage-destination");
    row.type = "button";
    row.dataset.passageKey = `destination:${destination.name}`;
    row.setAttribute("aria-pressed", String(destination.plotted));
    row.setAttribute(
      "aria-label",
      `${destination.name}: about ${passageLength(shown.watches)}, arrive ${arrivalText(shown)}, ${shown.provisionsNeeded} stores, about ${shown.conditionRisk}% wear. ${shown.verdict.label}.${destination.plotted ? " Plotted course." : ""}`,
    );
    const name = element("span", "passage-destination-name");
    name.append(element("b", "", destination.name));
    if (destination.plotted)
      name.append(element("small", "passage-plotted", "Plotted course"));
    else if (destination.contract)
      name.append(element("small", "", "Contract port"));
    const stores = figure(
      change.provisionsNeeded,
      (value) => `${value}`,
      "Stores",
    );
    const arrival = element("span", "passage-figure", arrivalText(shown));
    arrival.dataset.label = "Arrive";
    if (shown.provisionsNeeded > view.provisions) stores.classList.add("short");
    row.append(
      name,
      figure(change.watches, (value) => passageLength(value), "Sailing"),
      arrival,
      stores,
      figure(change.conditionRisk, (value) => `~${value}%`, "Wear"),
      element(
        "span",
        `passage-verdict ${shown.verdict.status}`,
        `${shown.verdict.status === "ready" ? "✓" : "⚠"} ${shown.verdict.label}`,
      ),
    );
    row.onclick = () => view.onDestination(destination.name);
    table.append(row);
    if (shown.verdict.warnings.length) {
      const warnings = element("ul", "passage-warnings");
      warnings.setAttribute("aria-label", `${destination.name} warnings`);
      for (const warning of shown.verdict.warnings)
        warnings.append(element("li", "", warning));
      table.append(warnings);
    }
  }
  section.append(table);
  return section;
}

function renderPlans(view, preview) {
  const section = element("section", "passage-section passage-orders");
  section.append(
    sectionHeader("Sailing orders", "Compared with a balanced passage"),
  );
  const group = element("div", "passage-plans");
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", "Sailing orders for the next passage");
  for (const plan of view.plans) {
    const card = element("button", "passage-plan");
    card.type = "button";
    card.dataset.passageKey = `plan:${plan.id}`;
    card.setAttribute("role", "radio");
    card.setAttribute("aria-checked", String(plan.selected));
    card.append(element("b", "", plan.label));
    const effects = element("ul", "passage-effects");
    if (!plan.effects.length)
      effects.append(
        element("li", "neutral", "Standard pace, rations and wear"),
      );
    for (const effect of plan.effects) {
      const item = element("li", effect.outcome, effect.text);
      item.setAttribute(
        "aria-label",
        `${effect.text}, ${effect.outcome === "better" ? "a benefit" : "a cost"}`,
      );
      effects.append(item);
    }
    card.append(
      effects,
      element("span", "passage-plan-note", plan.description),
    );
    card.onclick = () => view.onPlan(plan.id);
    card.onmouseenter = card.onfocus = () => preview(plan.id);
    card.onmouseleave = card.onblur = () => preview(null);
    group.append(card);
  }
  section.append(group);
  return section;
}

function renderStores(view) {
  const { gauge, step, passage, fill } = view.provisioning;
  const block = element("section", "passage-block passage-provisions");
  const head = element("div", "passage-block-head");
  head.append(
    element("b", "", "Provisions"),
    element("span", "", `${gauge.aboard} / ${gauge.capacity}`),
  );
  const bar = element("div", "passage-gauge");
  bar.setAttribute("role", "meter");
  bar.setAttribute("aria-label", "Provisions aboard");
  bar.setAttribute("aria-valuemin", "0");
  bar.setAttribute("aria-valuemax", String(gauge.capacity));
  bar.setAttribute("aria-valuenow", String(gauge.aboard));
  const fillBar = element("span", "passage-gauge-fill");
  fillBar.style.width = `${gauge.fillPercent}%`;
  bar.append(fillBar);
  if (gauge.needed) {
    bar.classList.toggle("short", gauge.shortfall > 0);
    const marker = element("span", "passage-gauge-need");
    marker.style.left = `${gauge.needPercent}%`;
    bar.append(marker);
  }
  const note = element(
    "p",
    `passage-block-note${gauge.shortfall ? " attention" : ""}`,
    !view.bound
      ? "Choose a destination to see the stores it needs."
      : gauge.overCapacity
        ? `${view.bound} needs ${gauge.needed}, more than the ship can carry. Ration hard or sail by way of another port.`
        : gauge.shortfall
          ? `${view.bound} needs ${gauge.needed}: ${gauge.shortfall} short.`
          : `${view.bound} needs ${gauge.needed}: ${gauge.surplus} to spare.`,
  );
  const actions = element("div", "passage-buy");
  const order = (key, label, plan) =>
    actionButton(
      key,
      plan.ok ? `${label} +${plan.units} · ${formatCrowns(plan.cost)}` : label,
      () => view.onBuy(plan.units, key),
      { disabled: !plan.ok, title: plan.reason || undefined },
    );
  // Two buttons that would load the same amount are one choice. "Enough"
  // says the most, so it wins over an identical "Buy", then "Buy" over
  // "Fill"; the rest keep their order.
  const plans = [
    ["buy-step", "Buy", step],
    ["buy-passage", "Enough", passage],
    ["buy-fill", "Fill", fill],
  ].filter(([, , plan]) => plan);
  const kept = new Set();
  const units = new Set();
  for (const key of ["buy-passage", "buy-step", "buy-fill"]) {
    const plan = plans.find(([candidate]) => candidate === key)?.[2];
    if (!plan || (plan.ok && units.has(plan.units))) continue;
    if (plan.ok) units.add(plan.units);
    kept.add(key);
  }
  for (const [key, label, plan] of plans)
    if (kept.has(key)) actions.append(order(key, label, plan));
  block.append(head, bar, note, actions);
  return block;
}

function tile(label, value, attention, detail) {
  const node = element("div", `passage-tile${attention ? " attention" : ""}`);
  node.append(element("span", "", label), element("b", "", value));
  if (detail) node.append(element("small", "", detail));
  return node;
}

function renderShip(view) {
  const block = element("section", "passage-block passage-ship");
  const tiles = element("div", "passage-tiles");
  tiles.append(
    tile("Condition", `${view.condition}%`, view.condition < 55),
    tile("Morale", `${view.morale}`, view.morale < 35),
    tile("Mutiny", `${view.mutiny}%`, view.mutiny >= 25),
    tile(
      "Wages",
      formatCrowns(view.wages.amount),
      view.wages.dueSoon,
      `due Day ${view.wages.day}`,
    ),
  );
  const repair = view.repair;
  block.append(tiles);
  // A ship in full repair needs no repair button at all.
  if (!repair.sound)
    block.append(
      actionButton(
        "repair",
        repair.ok
          ? `Repair weakest systems · ${repair.conditionBefore}% → ${repair.conditionAfter}% · ${formatCrowns(repair.cost)}`
          : repair.reason,
        view.onRepair,
        { disabled: !repair.ok },
      ),
    );
  return block;
}

function renderLeave(view) {
  const leave = view.leave;
  const block = element("section", "passage-block passage-leave");
  const head = element("div", "passage-block-head");
  head.append(
    element("b", "", "Shore leave"),
    element(
      "span",
      "",
      `${dayCount(leave.days)} · ${formatCrowns(leave.cost)}${leave.wages ? ` + ${leave.wages} wages` : ""}`,
    ),
  );
  const changes = element("dl", "passage-changes");
  const change = (label, from, to, higherIsBetter) => {
    changes.append(element("dt", "", label));
    const value = element(
      "dd",
      from === to ? "" : to > from === higherIsBetter ? "better" : "worse",
    );
    value.append(
      element("span", "", `${from}`),
      element("span", "passage-figure-arrow", " → "),
      element("b", "", `${to}`),
    );
    changes.append(value);
  };
  change("Morale", view.morale, leave.moraleAfter, true);
  change("Fatigue", view.fatigue, leave.fatigueAfter, false);
  block.append(head, changes);
  const notes = [
    leave.unpaidWages
      ? `${leave.unpaidWages} crowns of wages would go unpaid.`
      : "",
    leave.contractDays ? "Uses 1 day of contract time." : "",
    leave.urgentContracts.length
      ? `Deadline warning: ${leave.urgentContracts.join(", ")}.`
      : "",
    leave.ok ? "" : "Not enough crowns for shore leave.",
  ].filter(Boolean);
  if (notes.length) {
    const list = element("ul", "passage-warnings");
    for (const note of notes) list.append(element("li", "", note));
    block.append(list);
  }
  const grant = actionButton("leave", "Grant shore leave", view.onLeave, {
    disabled: !leave.ok,
  });
  grant.id = "grantShoreLeave";
  block.append(grant);
  return block;
}

export function renderPassageBriefing(root, view) {
  root.className = "passage-briefing";
  const main = element("div", "passage-main");
  let destinations = renderDestinations(view, view.selectedPlan);
  let shownPlan = view.selectedPlan;
  // Previewing a plan redraws only the table, so the plan cards keep focus.
  const preview = (planId) => {
    const next = planId || view.selectedPlan;
    if (next === shownPlan) return;
    shownPlan = next;
    const updated = renderDestinations(view, next);
    destinations.replaceWith(updated);
    destinations = updated;
  };
  main.append(destinations, renderPlans(view, preview));
  const side = element("aside", "passage-side collection-detail");
  side.append(
    element("h3", "", "Stores & ship"),
    renderStores(view),
    renderShip(view),
    renderLeave(view),
  );
  root.replaceChildren(main, side);
}

// Return focus to the control a captain just used, once the panel is redrawn.
export function refocusPassageControl(root, key) {
  const control = [...root.querySelectorAll("[data-passage-key]")].find(
    (node) => node.dataset.passageKey === key,
  );
  if (control && !control.disabled) control.focus();
}
