import { illustrationMarkup, menuGlyph, heraldry } from "./port-art.js";
import { distinctBlocks, sentenceChunks } from "../core/reading-text.js";
import { detailFacts } from "./detail-facts.js";
// Presentation state belongs to the port visit, never to the persisted voyage.
const collections = new Map();
const collectionSelections = new WeakMap();
const activities = new Map();
const readers = new Set();
const readingObserver = new ResizeObserver(() => refreshReaders());
let visit = null;
let cityTopic = "brief";

const byId = (id) => document.getElementById(id);
const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const button = (label, action) => {
  const node = element("button", "", label);
  node.type = "button";
  node.onclick = action;
  return node;
};

export function selectCollectionEntry(root, name) {
  return collectionSelections.get(root)?.(name) || false;
}

function revealCollectionDetail(detail) {
  if (!matchMedia("(max-width: 800px), (max-height: 559px)").matches) return;
  const body = detail.closest(".port-body");
  const actions = detail.querySelector(".workspace-actions");
  const target =
    body && detail.offsetHeight > body.clientHeight && actions?.children.length
      ? actions
      : detail;
  detail.focus({ preventScroll: true });
  target.scrollIntoView({ block: "nearest" });
}

export function activatePortActivity(section, name) {
  if (!section) return;
  const tabs = [...section.querySelectorAll(".activity-tab")];
  if (!tabs.some((tab) => tab.dataset.activity === name))
    name = tabs[0]?.dataset.activity;
  activities.set(section.dataset.tab, name);
  tabs.forEach((tab) => {
    const selected = tab.dataset.activity === name;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    tab.id = `activity-${section.dataset.tab}-${tab.dataset.activity}`;
    tab.setAttribute("aria-controls", `workspace-${tab.dataset.activity}`);
  });
  section.querySelectorAll(".port-activity").forEach((pane) => {
    pane.hidden = pane.dataset.activity !== name;
    pane.id = `workspace-${pane.dataset.activity}`;
    pane.setAttribute(
      "aria-labelledby",
      `activity-${section.dataset.tab}-${pane.dataset.activity}`,
    );
  });
  requestAnimationFrame(refreshReaders);
}

export function openPortWorkspace(tab, target) {
  const names = {
    vesselInspection: "systems",
    cargoPlan: "cargo",
    crewWorkspace: "crew",
    harborOfficers: "officers",
    warehouse: "warehouse",
    voyageReadiness: "passage",
    market: "goods",
    productionChains: "workshops",
    portProjects: "works",
    contractBoard: "contracts",
    intelOffice: "rumors",
    shipyard: "vessels",
    localLaw: "factions",
    portEvent: "events",
  };
  const section = document.querySelector(
    `#portPanel .port-panel[data-tab="${tab}"]`,
  );
  activatePortActivity(section, names[target] || activities.get(tab));
  section
    ?.querySelector('.activity-tab[aria-selected="true"]')
    ?.focus({ preventScroll: true });
}

function refreshReaders() {
  for (const reader of readers) {
    if (!reader.root.isConnected) {
      readingObserver.unobserve(reader.body);
      readers.delete(reader);
    } else if (reader.body.clientHeight > 0) reader.layout();
  }
}

// Read complete text in measured pages. Actions stay outside the reading area.
export function readingPages(root, blocks) {
  root.replaceChildren();
  root.classList.add("reading-pages");
  const body = element("div", "reading-body");
  const pager = element("nav", "reading-pager");
  pager.setAttribute("aria-label", "Reading pages");
  const previous = button("←", () => show(page - 1));
  previous.setAttribute("aria-label", "Previous reading page");
  const next = button("→", () => show(page + 1));
  next.setAttribute("aria-label", "Next reading page");
  const label = element("span");
  pager.append(previous, label, next);
  root.append(body, pager);
  const nodes = distinctBlocks(blocks).flatMap((block) =>
    typeof block === "string"
      ? sentenceChunks(block).map((chunk) => element("p", "", chunk))
      : [block],
  );
  let pages = [nodes];
  let page = 0;
  let dimensions = "";
  function show(index) {
    page = Math.max(0, Math.min(pages.length - 1, index));
    body.replaceChildren(...pages[page]);
    label.textContent = `${page + 1} / ${pages.length}`;
    previous.disabled = page === 0;
    next.disabled = page === pages.length - 1;
    // A single page needs no pager; hiding it also gives the text its room.
    pager.hidden = pages.length <= 1;
  }
  const reader = {
    root,
    body,
    layout() {
      const size = `${body.clientWidth}:${body.clientHeight}`;
      if (size === dimensions || !body.clientHeight) return;
      dimensions = size;
      pages = [];
      let current = [];
      body.replaceChildren();
      for (const node of nodes) {
        body.append(node);
        if (body.scrollHeight > body.clientHeight + 1 && current.length) {
          pages.push(current);
          current = [];
          body.replaceChildren(node);
        }
        if (body.scrollHeight > body.clientHeight + 1 && node.matches?.("p")) {
          const words = node.textContent.split(/\s+/);
          let start = 0;
          while (start < words.length) {
            let low = 1;
            let high = words.length - start;
            const fragment = element("p");
            body.replaceChildren(fragment);
            while (low < high) {
              const count = Math.ceil((low + high) / 2);
              fragment.textContent = words
                .slice(start, start + count)
                .join(" ");
              if (body.scrollHeight <= body.clientHeight + 1) low = count;
              else high = count - 1;
            }
            fragment.textContent = words.slice(start, start + low).join(" ");
            start += low;
            if (start < words.length) pages.push([fragment]);
            else current = [fragment];
          }
        } else current.push(node);
      }
      pages.push(current);
      show(page);
    },
  };
  readers.add(reader);
  readingObserver.observe(body);
  show(0);
  requestAnimationFrame(refreshReaders);
}

function cardText(card, heading) {
  const blocks = [];
  function walk(node) {
    if (
      node === heading ||
      (node.nodeType === 1 &&
        node.matches(
          "button,select,svg,.confidence,.ship-name,.ship-comparison,.production-flow-label,.production-flow-arrow,.row-only",
        ))
    )
      return;
    // Labelled facts and warnings keep their own styling in the detail panel.
    if (
      node.nodeType === 1 &&
      node.matches(".detail-facts,.purchase-shortfall,.port-project-blocked")
    ) {
      if (node.textContent.trim()) blocks.push(node.cloneNode(true));
      return;
    }
    if (node.nodeType === 3) {
      if (node.textContent.trim()) blocks.push(node.textContent.trim());
    } else if (!node.children.length) {
      if (node.textContent.trim()) blocks.push(node.textContent.trim());
    } else {
      [...node.childNodes].forEach(walk);
    }
  }
  [...card.childNodes].forEach(walk);
  return blocks;
}

// A red wax seal stamped with an hourglass marks urgent guild dispatches.
const URGENT_SEAL =
  '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">' +
  '<circle cx="10" cy="10" r="9" fill="#a8352a" stroke="#6e1f18" stroke-width="1.2"/>' +
  '<path d="M6.5 5h7M6.5 15h7M7.5 5c0 3 5 3.5 5 5s-5 2-5 5M12.5 5c0 3-5 3.5-5 5s5 2 5 5" ' +
  'fill="none" stroke="#f6e3c0" stroke-width="1.3" stroke-linecap="round"/></svg>';

function urgentMark() {
  const mark = element("span", "urgent-mark");
  mark.innerHTML = URGENT_SEAL;
  mark.setAttribute("role", "img");
  mark.setAttribute("aria-label", "Urgent");
  mark.title = "Urgent dispatch · no late delivery";
  return mark;
}

function vesselMetrics(art) {
  const metrics = element("div", "vessel-metrics");
  metrics.append(
    element("span", "", `${art.hold} hold`),
    element("span", "", `${art.speed} kn`),
  );
  return metrics;
}

function cardDetail(root, card, name, art, meta = "") {
  root.replaceChildren();
  const heading = card.querySelector("h4,h3,b");
  const title = element("h3", "", name);
  if (card.dataset.urgent) title.prepend(urgentMark());
  root.append(title);
  root.dataset.artKind = art.kind;
  const vesselName =
    art.kind === "vessel" && card.querySelector(".ship-name")?.textContent;
  if (vesselName) root.append(element("div", "vessel-caption", vesselName));
  const visual = element("div", "detail-illustration");
  visual.innerHTML = illustrationMarkup(art.kind, art.key);
  root.append(visual);
  if (art.kind === "vessel") {
    const metrics = vesselMetrics(art);
    metrics.title = root.closest("#fleetCatalog")
      ? "Commissioned with standard fittings"
      : "Capacity and speed with your current fittings";
    root.append(metrics);
  }
  // The selected row already shows its summary line in full; the detail
  // panel adds to it rather than repeating it.
  // Unless that would leave the panel with nothing to say.
  const allBlocks = cardText(card, heading);
  const fresh = allBlocks.filter(
    (block) =>
      typeof block !== "string" || meta.length > 80 || block !== meta.trim(),
  );
  const blocks = fresh.length ? fresh : allBlocks;
  const recipe = [...card.querySelectorAll(".production-good")];
  const comparison = card.querySelector(".ship-comparison");
  const homes = [...recipe, ...(comparison ? [comparison] : [])].map((node) => [
    node,
    node.parentElement,
  ]);
  // Workshops read as a recipe: what one batch consumes, then what it makes.
  const groups = [
    ["Inputs per batch", ".production-flow-inputs .production-good"],
    ["Output per batch", ".production-flow-outputs .production-good"],
  ].flatMap(([label, selector]) => {
    const goods = [...card.querySelectorAll(selector)];
    return goods.length
      ? [element("div", "production-flow-label", label), ...goods]
      : [];
  });
  if (groups.length) blocks.unshift(...groups);
  else if (recipe.length) blocks.unshift(...recipe);
  // A vessel's stat comparison leads, ahead of the shipwright's description.
  if (comparison) blocks.unshift(comparison);
  const text = element("div", "workspace-reading");
  readingPages(text, blocks);
  root.append(text);
  const actions = element("div", "workspace-actions");
  card
    .querySelectorAll("button:not(.production-good),select")
    .forEach((control) => actions.append(control));
  // A state that needs no action (already fitted, already sailing) is shown
  // on the entry itself, not as a disabled button.
  actions.hidden = !actions.children.length;
  root.append(actions);
  // Retain the remaining card so switching selections can rebuild its text.
  const cache = element("div");
  cache.hidden = true;
  cache.append(card);
  root.append(cache);
  // Keep moved controls with their source card when this detail is replaced.
  root._restoreCard = () => {
    for (const [good, home] of homes) home.append(good);
    card.append(...actions.children);
  };
}

export function pagedCollection(
  root,
  cards,
  {
    key = root.id,
    toolbar = null,
    empty = "No entries here yet.",
    names = null,
    metadata = null,
    pageSize = 6,
  } = {},
) {
  const state = collections.get(key) || { page: 0, selected: null };
  collections.set(key, state);
  const records = cards.map((card, i) => ({
    card,
    art: {
      kind:
        card.dataset.artKind ||
        {
          contractBoard: "guild",
          intelOffice: "rumors",
          portEvent: "guild",
        }[root.id] ||
        "cargo",
      key: card.dataset.artKey,
      hold: card.dataset.hold,
      speed: card.dataset.speed,
      availability: card.dataset.availability,
    },
    name:
      names?.[i] ||
      card.querySelector("h4,h3,b")?.textContent ||
      `Entry ${i + 1}`,
    id:
      card.dataset.entry ||
      `${names?.[i] || card.querySelector("h4,h3,b")?.textContent}:${i}`,
    meta:
      metadata?.[i] ||
      card.querySelector(
        ".small,small,.intel-meta,.contract-meta,.upgrade-effects",
      )?.textContent ||
      "",
  }));
  const selectedIndex = records.findIndex(
    (record) => record.id === state.selected,
  );
  if (selectedIndex >= 0) state.page = Math.floor(selectedIndex / pageSize);
  state.page = Math.max(
    0,
    Math.min(Math.ceil(records.length / pageSize) - 1, state.page),
  );
  if (selectedIndex < 0) state.selected = records[state.page * pageSize]?.id;
  root.querySelector(".collection-detail")?._restoreCard?.();
  root.replaceChildren();
  root.classList.add("collection-layout");
  const catalog = element("div", "workspace-catalog");
  if (toolbar) catalog.append(toolbar);
  const list = element("div", "collection-rows");
  const pager = element("nav", "collection-pager");
  pager.setAttribute("aria-label", "Collection pages");
  const detail = element("section", "collection-detail");
  detail.setAttribute("aria-label", "Selected entry details");
  detail.tabIndex = -1;
  const controls = element("div");
  const previous = button("←", () => changePage(-1));
  previous.setAttribute("aria-label", "Previous collection page");
  const next = button("→", () => changePage(1));
  next.setAttribute("aria-label", "Next collection page");
  const label = element("span");
  controls.append(previous, label, next);
  pager.append(controls);
  catalog.append(list, pager);
  root.append(catalog, detail);
  function show() {
    detail._restoreCard?.();
    detail._restoreCard = null;
    list.replaceChildren();
    const slice = records.slice(
      state.page * pageSize,
      (state.page + 1) * pageSize,
    );
    for (const record of slice) {
      const row = button("", () => {
        state.selected = record.id;
        show();
        list
          .querySelector('[aria-pressed="true"]')
          ?.focus({ preventScroll: true });
        revealCollectionDetail(detail);
      });
      row.className = "collection-row";
      row.setAttribute("aria-pressed", String(state.selected === record.id));
      const visual = element("span", "row-illustration");
      visual.innerHTML = illustrationMarkup(record.art.kind, record.art.key);
      row.dataset.artKind = record.art.kind;
      const name = element("b", "", record.name);
      if (record.card.dataset.urgent) name.prepend(urgentMark());
      row.append(visual, name);
      if (record.meta)
        row.append(
          element(
            "small",
            "",
            record.meta.length > 80
              ? record.meta.slice(0, 77).replace(/\s+\S*$/, "") + "…"
              : record.meta,
          ),
        );
      if (record.art.kind === "vessel") {
        row.append(vesselMetrics(record.art));
        row.append(
          element("span", "vessel-availability", record.art.availability),
        );
      } else if (record.card.dataset.availability)
        row.append(
          element(
            "span",
            "vessel-availability",
            record.card.dataset.availability,
          ),
        );
      if (record.card.classList.contains("crew-card")) {
        // The head count, labelled so a lone numeral is not mistaken for a
        // price or a rating.
        const count = element(
          "strong",
          "crew-count",
          record.card.querySelector("header strong").dataset.count ??
            record.card.querySelector("header strong").textContent,
        );
        count.append(element("small", "crew-count-label", "aboard"));
        row.append(count);
      }
      list.append(row);
    }
    const pageCount = Math.max(1, Math.ceil(records.length / pageSize));
    label.textContent = `${state.page + 1} / ${pageCount}`;
    // A single page needs no page controls.
    controls.hidden = pageCount <= 1;
    pager.hidden = pageCount <= 1;
    root.classList.toggle("is-empty", !records.length);
    previous.disabled = state.page === 0;
    next.disabled = (state.page + 1) * pageSize >= records.length;
    const selected = records.find((record) => record.id === state.selected);
    if (selected)
      cardDetail(
        detail,
        selected.card,
        selected.name,
        selected.art,
        selected.meta,
      );
    else {
      list.append(element("p", "empty-note", empty));
      detail.replaceChildren();
    }
  }
  function changePage(delta) {
    state.page += delta;
    state.selected = records[state.page * pageSize]?.id;
    show();
    (delta > 0 ? next : previous).focus({ preventScroll: true });
  }
  collectionSelections.set(root, (name) => {
    const index = records.findIndex((record) => record.name === name);
    if (index < 0) return false;
    state.page = Math.floor(index / pageSize);
    state.selected = records[index].id;
    show();
    detail.focus({ preventScroll: true });
    revealCollectionDetail(detail);
    return true;
  });
  show();
}

// Market rows need about this many pixels to show a good's name and its two
// lines of local and remembered prices without crowding.
const MARKET_ROW_HEIGHT = 64;
const marketResizeWatchers = new WeakMap();

// Goods per market page: as many rows as the desktop list has room for (six
// to twelve), or six where the list grows with its content, as on phones.
export function marketPageSize(root) {
  const view = root.ownerDocument?.defaultView;
  const style = view?.getComputedStyle?.(root);
  if (!style || style.gridTemplateRows === "none" || !root.clientHeight)
    return 6;
  return Math.max(
    6,
    Math.min(12, Math.floor(root.clientHeight / MARKET_ROW_HEIGHT)),
  );
}

export function paginateMarket(root, selected, scope) {
  const rows = [...root.querySelectorAll(".exchange-row")];
  const key = `market:${scope}`;
  const state = collections.get(key) || { page: 0, selected: null };
  collections.set(key, state);
  let pageSize = marketPageSize(root);
  if (state.selected !== selected) {
    const index = rows.findIndex((row) => row.dataset.good === selected);
    if (index >= 0) state.page = Math.floor(index / pageSize);
    state.selected = selected;
  }
  const pager = byId("marketPager");
  pager.className = "collection-pager";
  function show() {
    root.style.setProperty("--market-rows", String(pageSize));
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    state.page = Math.max(0, Math.min(pages - 1, state.page));
    rows.forEach((row, i) => {
      row.hidden = Math.floor(i / pageSize) !== state.page;
    });
    const previous = button("←", () => {
      state.page--;
      show();
      pager.querySelector("button")?.focus();
    });
    previous.setAttribute("aria-label", "Previous goods page");
    const next = button("→", () => {
      state.page++;
      show();
      pager.querySelector("button:last-child")?.focus();
    });
    next.setAttribute("aria-label", "Next goods page");
    previous.disabled = state.page === 0;
    next.disabled = (state.page + 1) * pageSize >= rows.length;
    const controls = element("div");
    controls.append(
      previous,
      element("span", "", `${state.page + 1} / ${pages}`),
      next,
    );
    controls.hidden = pages <= 1;
    pager.hidden = pages <= 1;
    pager.replaceChildren(controls);
  }
  show();
  // The list is measured hidden when the market tab is not open, and the
  // window can be resized; refit the page once the list's real height is
  // known, keeping the selected good in view.
  const Observer = root.ownerDocument?.defaultView?.ResizeObserver;
  if (!Observer) return;
  marketResizeWatchers.get(root)?.disconnect();
  const watcher = new Observer(() => {
    const size = marketPageSize(root);
    if (size === pageSize) return;
    const index = rows.findIndex((row) => row.dataset.good === state.selected);
    pageSize = size;
    if (index >= 0) state.page = Math.floor(index / pageSize);
    show();
  });
  watcher.observe(root);
  marketResizeWatchers.set(root, watcher);
}

export function refreshPortWorkspaces({
  game,
  port,
  factionLore,
  openFleetLedger,
}) {
  if (visit !== port.name) {
    visit = port.name;
    collections.clear();
    activities.clear();
    cityTopic = "brief";
  }
  document.querySelectorAll("#portPanel .port-panel").forEach((section) => {
    section.querySelectorAll(".activity-tab").forEach((tab) => {
      tab.onclick = () => activatePortActivity(section, tab.dataset.activity);
      tab.onkeydown = (event) => {
        const tabs = [...section.querySelectorAll(".activity-tab")];
        let index = tabs.indexOf(tab);
        if (event.key === "ArrowRight") index = (index + 1) % tabs.length;
        else if (event.key === "ArrowLeft")
          index = (index + tabs.length - 1) % tabs.length;
        else if (event.key === "Home") index = 0;
        else if (event.key === "End") index = tabs.length - 1;
        else return;
        event.preventDefault();
        tabs[index].click();
        tabs[index].focus();
      };
    });
    activatePortActivity(section, activities.get(section.dataset.tab));
  });

  const city = byId("portCityDetails");
  [...city.children].forEach((card, i) => {
    card.className = "city-topic";
    card.dataset.topic = ["trade", "factions", "routes"][i];
    // Keep route and service buttons live, while reading the full civic register.
    const title = card.querySelector("h3");
    const heading = title?.textContent;
    const blocks = cardText(card, title);
    if (i === 0) {
      // How the harbor has grown, then any trouble it draws.
      const [features, notes] = [...byId("portEvolution").children].map(
        (node) => node.textContent.trim(),
      );
      if (features)
        blocks.push(
          detailFacts([
            ["Harbor", features.charAt(0).toUpperCase() + features.slice(1)],
          ]),
        );
      if (notes) blocks.push(notes);
    }
    const actions = [...card.querySelectorAll("button")];
    card.replaceChildren(element("h3", "", heading));
    const reading = element("div", "workspace-reading");
    readingPages(reading, [...blocks, ...actions]);
    card.append(reading);
  });
  function showTopic(topic) {
    cityTopic = topic;
    document.querySelectorAll("#portPanel .city-topic").forEach((card) => {
      card.hidden = card.dataset.topic !== topic;
    });
    document
      .querySelectorAll(".city-topics button")
      .forEach((tab) =>
        tab.setAttribute("aria-pressed", String(tab.dataset.topic === topic)),
      );
    requestAnimationFrame(refreshReaders);
  }
  document.querySelectorAll(".city-topics button").forEach((tab) => {
    tab.onclick = () => showTopic(tab.dataset.topic);
  });
  showTopic(cityTopic);

  const priorities = byId("portOpportunities");
  const rumorLead = [...priorities.children].find((card) =>
    card.textContent.includes("Buy a rumor lead"),
  );
  rumorLead?.remove();
  [...priorities.children].forEach((item) => {
    const action = item.querySelector("button");
    const content = item.querySelector("div");
    action.className = "priority-link";
    action.textContent = "";
    action.append(content);
    item.replaceChildren(action);
  });
  const intel = byId("intelOffice");
  // A rumor lead is something to buy, not a report to read: it sits above
  // the list as an action rather than among the reports.
  let leadBar = null;
  if (rumorLead) {
    leadBar = element("div", "workspace-toolbar rumor-lead");
    const action = rumorLead.querySelector("button");
    action.className = "parchment";
    leadBar.append(
      element("span", "", rumorLead.querySelector(".small").textContent),
      action,
    );
  }
  pagedCollection(intel, [...intel.querySelectorAll(".intel-card")], {
    toolbar: leadBar,
    empty: "No reports for sale until the informants’ network refreshes.",
  });
  const contractCards = [
    ...byId("contractBoard").querySelectorAll(".contract-card"),
  ];
  pagedCollection(byId("contractBoard"), contractCards, {
    metadata: contractCards.map((card) => card.dataset.summary),
    empty: "No contracts until the guild refreshes its board.",
  });
  const cargo = byId("cargoPlan");
  const compartments = element("div", "workspace-toolbar");
  compartments.textContent = [
    ...cargo.querySelectorAll(
      ".cargo-compartment:not(.locked) .cargo-compartment-head",
    ),
  ]
    .map((node) => [...node.children].map((part) => part.textContent).join(" "))
    .join(" · ");
  pagedCollection(cargo, [...cargo.querySelectorAll(".cargo-lot-row")], {
    toolbar: compartments,
    empty: "No trade cargo aboard.",
  });

  const warehouse = byId("warehouse");
  const columns = [...warehouse.querySelectorAll(".warehouse-column")];
  if (columns.length) {
    const rows = columns.map((column) => [
      ...column.querySelectorAll(".warehouse-lot-row"),
    ]);
    const toolbar = element("nav", "workspace-toolbar");
    let side = collections.get("warehouse-side") || 0;
    const controls = ["Aboard", "Stored"].map((label, i) =>
      button(label, () => {
        side = i;
        collections.set("warehouse-side", i);
        renderWarehouseSide();
      }),
    );
    // The lease's capacity, which the workspace would otherwise drop.
    const capacity = warehouse.querySelector(".warehouse-summary b");
    toolbar.append(
      ...controls,
      ...(capacity
        ? [element("span", "warehouse-capacity", capacity.textContent)]
        : []),
    );
    // Point to the other side only when it holds something to move.
    const emptyNote = [
      rows[1].length
        ? "No trade cargo aboard. Load goods from the Stored inventory."
        : "No trade cargo aboard. Buy goods at the market to store them here.",
      rows[0].length
        ? "The warehouse is empty. Store cargo from the Aboard inventory."
        : "The warehouse is empty.",
    ];
    function renderWarehouseSide() {
      controls.forEach((control, i) =>
        control.setAttribute("aria-pressed", String(i === side)),
      );
      pagedCollection(warehouse, rows[side], {
        key: `warehouse-${side}`,
        toolbar,
        empty: emptyNote[side],
      });
    }
    renderWarehouseSide();
  } else {
    // No lease yet: one short empty state with its action, not a list of one.
    warehouse.classList.remove("collection-layout", "is-empty");
    const empty = element("div", "workspace-empty");
    empty.append(
      element("h3", "", "No warehouse here"),
      ...warehouse.childNodes,
    );
    warehouse.replaceChildren(empty);
  }

  // Ship-wide readiness and shore leave live under Passage; each crew card
  // keeps to its own group and its recruiting offer.
  const readiness = byId("voyageReadiness");
  const crew = [...readiness.querySelectorAll(".crew-card")];
  const recruits = [...readiness.querySelectorAll(".crew-recruiting button")];
  crew.forEach((card, i) => {
    if (recruits[i]) card.append(recruits[i]);
  });
  pagedCollection(byId("crewWorkspace"), crew, {
    metadata: crew.map((card) => card.querySelector("span")?.textContent),
  });
  // The Passage workspace is drawn in place by renderReadiness.
  const customs = byId("customsOffice");
  const customsWorkspace = byId("customsWorkspace");
  const customsSummary = element(
    "div",
    "workspace-toolbar",
    customs.querySelector(".customs-summary")?.textContent,
  );
  pagedCollection(
    customsWorkspace,
    [...customs.querySelectorAll(".customs-action")],
    { toolbar: customsSummary },
  );

  const officers = byId("harborOfficers");
  const officerCards = [...officers.querySelectorAll(".specialist-card")];
  officerCards.forEach((card) => {
    card.dataset.artKind = "officers";
    // On phones the detail replaces the list, so it repeats the row's
    // role and loyalty; wider screens show both side by side.
    const role = card.querySelector("header .small")?.textContent;
    const loyalty = card.querySelector(".officer-loyalty")?.textContent;
    const facts = detailFacts([
      ["Role", role],
      ["Loyalty", loyalty?.replace(/^Loyalty\s*/, "")],
    ]);
    facts.classList.add("phone-only");
    card.querySelector("header")?.after(facts);
  });
  pagedCollection(officers, officerCards, {
    pageSize: 8,
    metadata: officerCards.map((card) =>
      [
        card.querySelector("header .small")?.textContent,
        card.querySelector(".officer-loyalty")?.textContent,
        card.classList.contains("officer-has-request") && "Request waiting",
      ]
        .filter(Boolean)
        .join(" · "),
    ),
  });

  const works = byId("portProjects");
  const worksNote = works.querySelector(".port-projects-heading");
  const workCards = [...works.querySelectorAll(".port-project")];
  pagedCollection(works, workCards, {
    toolbar: worksNote?.textContent ? worksNote : null,
    metadata: workCards.map((card) => card.dataset.meta || ""),
  });

  const production = byId("productionChains");
  const overview = production.querySelector(".ship-stats");
  const workshops = [...production.querySelectorAll(".production-chain")];
  // The town's economy applies to every workshop: one line above the list.
  pagedCollection(production, workshops, {
    metadata: workshops.map((card) => card.dataset.meta || ""),
    toolbar: element("div", "workspace-toolbar", overview.textContent),
  });
  const yard = byId("shipyard");
  const sections = [...yard.querySelectorAll(".ship-class-section")];
  pagedCollection(
    byId("vesselCatalog"),
    [...sections[0].querySelectorAll(".ship-class-option")],
    { pageSize: 3 },
  );
  pagedCollection(
    byId("fleetCatalog"),
    [...sections[1].querySelectorAll(".ship-class-option")],
    { pageSize: 3 },
  );
  const slots = [...yard.querySelectorAll(".upgrade-slot")];
  const fittingRows = slots.map((slot) => [
    ...slot.querySelectorAll(".upgrade-option"),
  ]);
  let slot = collections.get("fitting-slot") || 0;
  const toolbar = element("label", "workspace-toolbar", "Fitting slot ");
  const select = element("select");
  select.setAttribute("aria-label", "Choose fitting slot");
  slots.forEach((section, i) => {
    const option = element(
      "option",
      "",
      section.querySelector("h4").textContent,
    );
    option.value = i;
    select.append(option);
  });
  select.value = slot;
  toolbar.append(select);
  function showFittings() {
    pagedCollection(byId("fittingCatalog"), fittingRows[slot], {
      key: `fittings-${slot}`,
      toolbar,
    });
  }
  select.onchange = () => {
    slot = Number(select.value);
    collections.set("fitting-slot", slot);
    showFittings();
    select.focus();
  };
  showFittings();
  const standings = byId("portStanding");
  const rows = [...standings.children];
  let factionIndex = collections.get("council-faction") || 0;
  const law = byId("localLaw");
  const lawTag = law.querySelector(".contract-tag").textContent;
  const lawText = `${lawTag === "Local" ? "" : `${lawTag} · `}${law.querySelector(".law-effect").textContent}`;
  const lawPane = law.parentElement;
  lawPane.querySelector(".selected-faction-heading")?.remove();
  const factionHeading = element("h3", "selected-faction-heading");
  law.before(factionHeading);
  const factionButtons = rows.map((row, i) => {
    const control = button("", () => {
      factionIndex = i;
      collections.set("council-faction", i);
      showFaction();
    });
    control.className = "council-faction";
    const faction = port.factions[i];
    const crest = element("span", "faction-crest");
    crest.innerHTML = heraldry(i);
    control.append(
      crest,
      element("b", "", faction.name),
      element(
        "span",
        "",
        `${faction.influence}% influence · standing ${game.factionStanding[faction.name] || 0}`,
      ),
    );
    const meter = element("span", "faction-influence");
    meter.setAttribute("aria-hidden", "true");
    const fill = element("span");
    fill.style.width = `${Math.max(0, Math.min(100, faction.influence))}%`;
    meter.append(fill);
    control.append(meter);
    return control;
  });
  // The port's law applies whichever faction is selected: one line above
  // the list rather than in every faction's history.
  const lawNote = element("p", "council-law-note");
  lawNote.append(element("b", "", "Current law "), lawText);
  standings.replaceChildren(lawNote, ...factionButtons);
  function showFaction() {
    const faction = port.factions[factionIndex];
    const lore = factionLore(faction, port);
    factionHeading.textContent = faction.name;
    lawPane.querySelector(".council-crest")?.remove();
    const crest = element("div", "council-crest");
    crest.innerHTML = heraldry(factionIndex);
    lawPane.prepend(crest);
    factionButtons.forEach((control, i) =>
      control.setAttribute("aria-pressed", String(i === factionIndex)),
    );
    const [rank, privilege] = rows[factionIndex]
      .querySelector(".small")
      .textContent.split(" · ");
    readingPages(law, [
      detailFacts([
        ["Influence", `${faction.influence}%`],
        [
          "Your standing",
          `${game.factionStanding[faction.name] || 0} · ${rank}`,
        ],
        ["Privileges", privilege],
      ]),
      ...(lore.backstory.includes(faction.note) ? [] : [faction.note]),
      // The full history lives in the city's faction notes; the council
      // keeps to who they are and what they want.
      lore.backstory,
      lore.motivations,
    ]);
  }
  showFaction();
  // Fleet ships trade on their own, which is what sets this list apart
  // from the vessels you can sail yourself.
  const fleetBar = element(
    "div",
    "workspace-toolbar",
    "Fleet ships trade on their own routes, with standard fittings.",
  );
  const fleetAction = button("Manage fleet →", openFleetLedger);
  fleetAction.className = "workspace-link";
  fleetBar.append(fleetAction);
  byId("fleetCatalog").querySelector(".workspace-catalog").prepend(fleetBar);

  decoratePortNavigation();
  const events = byId("portEvent");
  pagedCollection(events, [...events.querySelectorAll(".event-banner")], {
    empty: "No public notices or active crises at this harbor.",
  });
  requestAnimationFrame(refreshReaders);
}

addEventListener("resize", () => requestAnimationFrame(refreshReaders));
document.addEventListener("click", (event) => {
  if (event.target.closest("#portPanel .port-tab"))
    requestAnimationFrame(refreshReaders);
});

function decoratePortNavigation() {
  const sections = {
    city: "city",
    harbor: "systems",
    market: "market",
    trade: "guild",
    vessel: "fittings",
    politics: "council",
  };
  document
    .querySelectorAll("#portPanel .port-tab, #portPanel .activity-tab")
    .forEach((tab) => {
      if (tab.dataset.decorated) return;
      const glyph =
        sections[tab.dataset.tab] ||
        {
          goods: "market",
          contracts: "guild",
          vessels: "systems",
          factions: "council",
          events: "guild",
        }[tab.dataset.activity] ||
        tab.dataset.activity;
      tab.querySelector("svg")?.remove();
      tab.insertAdjacentHTML("afterbegin", menuGlyph(glyph));
      tab.dataset.decorated = "true";
    });
  const identity = document.querySelector("#portPanel .port-identity");
  if (!identity.querySelector(".port-crest")) {
    const crest = element("div", "port-crest");
    crest.innerHTML = menuGlyph("passage");
    identity.prepend(crest);
  }
}
