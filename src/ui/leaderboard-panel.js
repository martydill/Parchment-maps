import { LEADERBOARD_OUTCOMES } from "../core/leaderboard.js";

const COLUMNS = [
  ["#", (entry, rank) => String(rank)],
  ["Vessel", (entry) => entry.shipName],
  ["Outcome", (entry) => entry.legacy || LEADERBOARD_OUTCOMES[entry.outcome]],
  ["Days", (entry) => String(entry.day)],
  ["Crowns", (entry) => entry.coins.toLocaleString()],
  ["Ships", (entry) => String(entry.ships)],
  ["Contracts", (entry) => String(entry.contracts)],
  ["Ports", (entry) => String(entry.ports)],
  ["Finds", (entry) => String(entry.discoveries)],
  ["Pirates", (entry) => String(entry.pirates)],
  ["Renown", (entry) => entry.renown.toLocaleString()],
];

// Draw the hall of fame as a table, marking the given voyage's row.
export function renderLeaderboard(
  root,
  board,
  {
    highlightId = null,
    emptyText = "No voyage has ended yet. Finished voyages are entered here.",
  } = {},
) {
  root.replaceChildren();
  if (!board.length) {
    const empty = document.createElement("p");
    empty.className = "empty-note";
    empty.textContent = emptyText;
    root.append(empty);
    return;
  }
  const wrap = document.createElement("div");
  wrap.className = "leaderboard-wrap";
  const table = document.createElement("table");
  table.className = "leaderboard-table";
  const head = document.createElement("tr");
  for (const [label] of COLUMNS) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = label;
    head.append(th);
  }
  const thead = document.createElement("thead");
  thead.append(head);
  const tbody = document.createElement("tbody");
  board.forEach((entry, index) => {
    const row = document.createElement("tr");
    if (highlightId && entry.voyageId === highlightId) {
      row.className = "current";
      row.setAttribute("aria-current", "true");
    }
    if (entry.cause) row.title = entry.cause;
    for (const [, value] of COLUMNS) {
      const cell = document.createElement("td");
      cell.textContent = value(entry, index + 1);
      row.append(cell);
    }
    tbody.append(row);
  });
  table.append(thead, tbody);
  wrap.append(table);
  root.append(wrap);
}
