import {
  LIVERY_LABELS,
  LIVERY_OPTIONS,
  LIVERY_PRICES,
  LOG_KINDS,
  SHIP_HONORS,
  SHIP_NAME_MAX_LENGTH,
  formatLogbook,
  liveryCost,
  shipIdentitySummary,
} from "../core/ship-identity.js";

// Livery choices the player is previewing but has not paid for yet.
let draft = {};

const TIMBER_SWATCH = "#8d5934";

export function resetLiveryDraft() {
  draft = {};
}

export function previewLivery(identity) {
  return { ...identity.livery, ...draft };
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function renderShipLivery(
  root,
  { identity, inPort, coins, onRename, onRefit, onPreview },
) {
  if (!root) return;
  root.replaceChildren();
  const preview = previewLivery(identity);

  const nameCard = element("div", "detail-card");
  nameCard.append(element("h3", "", "Name"));
  const form = element("form", "ship-name-form");
  const label = element("label", "ship-name-label", "Ship’s name");
  const input = element("input", "ship-name-input");
  input.type = "text";
  input.id = "shipNameInput";
  input.maxLength = SHIP_NAME_MAX_LENGTH;
  input.value = identity.name;
  input.autocomplete = "off";
  input.spellcheck = false;
  label.htmlFor = input.id;
  const rename = element("button", "parchment", "Rename");
  rename.type = "submit";
  form.append(label, input, rename);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    onRename(input.value);
  });
  nameCard.append(
    form,
    element(
      "p",
      "small",
      "A new name is free and is written into the logbook. Her honors stay with her.",
    ),
  );

  const paintCard = element("div", "detail-card");
  paintCard.append(element("h3", "", "Colors & figurehead"));
  for (const [key, options] of Object.entries(LIVERY_OPTIONS)) {
    const group = element("div", "livery-group");
    group.setAttribute("role", "group");
    const heading = element("div", "livery-heading");
    heading.append(
      element("b", "", LIVERY_LABELS[key]),
      element("span", "small", `${LIVERY_PRICES[key]} crowns to change`),
    );
    group.setAttribute("aria-label", LIVERY_LABELS[key]);
    const chips = element("div", "livery-chips");
    for (const [id, option] of Object.entries(options)) {
      const chip = element("button", "livery-chip");
      chip.type = "button";
      chip.dataset.part = key;
      chip.dataset.option = id;
      chip.setAttribute("aria-pressed", String(preview[key] === id));
      if (identity.livery[key] === id) chip.classList.add("current");
      if ("color" in option) {
        const swatch = element("span", "livery-swatch");
        swatch.style.background = option.color || TIMBER_SWATCH;
        swatch.setAttribute("aria-hidden", "true");
        chip.append(swatch);
      }
      chip.append(element("span", "", option.label));
      chip.addEventListener("click", () => {
        if (identity.livery[key] === id) delete draft[key];
        else draft[key] = id;
        onPreview(previewLivery(identity));
        renderShipLivery(root, {
          identity,
          inPort,
          coins,
          onRename,
          onRefit,
          onPreview,
        });
        root
          .querySelector(
            `.livery-chip[data-part="${key}"][data-option="${id}"]`,
          )
          ?.focus({ preventScroll: true });
      });
      chips.append(chip);
    }
    group.append(heading, chips);
    paintCard.append(group);
  }

  const cost = liveryCost(identity.livery, preview);
  const actions = element("div", "livery-actions");
  const refit = element(
    "button",
    "parchment",
    cost ? `Commission refit · ${cost} crowns` : "Commission refit",
  );
  refit.type = "button";
  refit.disabled = !inPort || !cost || coins < cost;
  refit.addEventListener("click", () => {
    if (onRefit({ ...draft })) resetLiveryDraft();
  });
  const reset = element("button", "parchment", "Discard changes");
  reset.type = "button";
  reset.disabled = !cost;
  reset.addEventListener("click", () => {
    resetLiveryDraft();
    onPreview(previewLivery(identity));
    renderShipLivery(root, {
      identity,
      inPort,
      coins,
      onRename,
      onRefit,
      onPreview,
    });
  });
  actions.append(refit, reset);
  paintCard.append(
    actions,
    element(
      "p",
      "small livery-hint",
      !inPort
        ? "Preview freely at sea. Paint and carving need a shipwright: dock at any port to commission the refit."
        : cost > coins
          ? `The shipwright asks ${cost} crowns; you hold ${coins}.`
          : "Battle honors are painted over any livery and can never be removed.",
    ),
  );
  root.append(nameCard, paintCard);
}

export function renderShipLogbook(
  root,
  { identity, vesselName, onShare = copyText },
) {
  if (!root) return;
  root.replaceChildren();

  const honorCard = element("div", "detail-card");
  honorCard.append(element("h3", "", "Battle honors"));
  const honorList = element("ul", "honor-list");
  for (const honor of SHIP_HONORS) {
    const day = identity.honors[honor.id];
    const item = element("li", day ? "honor earned" : "honor");
    const title = element("b", "", honor.name);
    item.append(
      title,
      element("span", "honor-day", day ? `Day ${day}` : "Not yet earned"),
      element("span", "small", honor.description),
    );
    honorList.append(item);
  }
  honorCard.append(honorList);

  const logCard = element("div", "detail-card");
  const header = element("div", "logbook-header");
  header.append(element("h3", "", "Logbook"));
  const share = element("button", "parchment", "Copy log");
  share.type = "button";
  const status = element("span", "small logbook-status");
  status.setAttribute("aria-live", "polite");
  share.addEventListener("click", async () => {
    const ok = await onShare(formatLogbook(identity, { vesselName }));
    status.textContent = ok
      ? "Copied — paste it wherever you boast."
      : "Copy is unavailable in this browser.";
  });
  header.append(share);
  const summary = element("div", "logbook-summary");
  for (const line of shipIdentitySummary(identity))
    summary.append(element("span", "", line));
  const entries = element("ol", "logbook-entries");
  for (const entry of identity.logbook) {
    const item = element("li", `logbook-entry kind-${entry.kind}`);
    const meta = element("span", "logbook-meta");
    meta.append(
      element("b", "", `Day ${entry.day}`),
      element("span", "", LOG_KINDS[entry.kind]),
    );
    item.append(meta, element("strong", "", entry.title));
    if (entry.detail) item.append(element("span", "small", entry.detail));
    entries.append(item);
  }
  if (!identity.logbook.length)
    entries.append(element("li", "small", "The log is still blank."));
  logCard.append(header, status, summary, entries);
  root.append(honorCard, logCard);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
