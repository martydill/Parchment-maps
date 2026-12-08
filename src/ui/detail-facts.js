// A labelled list of facts for a dock detail panel: each entry reads as a
// label on the left and its value on the right, like the market order panel.
// Entries without a value are left out.
export function detailFacts(pairs, doc = document) {
  const list = doc.createElement("dl");
  list.className = "detail-facts";
  for (const [label, value, tone] of pairs) {
    if (value === undefined || value === null || value === "" || !label)
      continue;
    const row = doc.createElement("div");
    if (tone) row.className = tone;
    const term = doc.createElement("dt");
    term.textContent = label;
    const detail = doc.createElement("dd");
    detail.textContent = String(value);
    row.append(term, detail);
    list.append(row);
  }
  return list;
}

// The same list as markup, for cards built from template strings. Values are
// escaped.
export function detailFactsMarkup(pairs) {
  const escape = (value) =>
    String(value).replace(
      /[&<>"]/g,
      (character) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[character],
    );
  const rows = pairs
    .filter(
      ([label, value]) =>
        label && value !== undefined && value !== null && value !== "",
    )
    .map(
      ([label, value, tone]) =>
        `<div${tone ? ` class="${tone}"` : ""}><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`,
    )
    .join("");
  return `<dl class="detail-facts">${rows}</dl>`;
}
