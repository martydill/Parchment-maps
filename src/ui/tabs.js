export function activateSectionTabs(root, name) {
  if (!root) return;
  root.querySelectorAll(".port-tab").forEach((btn) => {
    const selected = btn.dataset.tab === name;
    btn.classList.toggle("active", selected);
    btn.setAttribute("aria-selected", String(selected));
    btn.tabIndex = selected ? 0 : -1;
    btn.id ||= `${root.id}-tab-${btn.dataset.tab}`;
    btn.setAttribute("aria-controls", `${root.id}-section-${btn.dataset.tab}`);
  });
  root.querySelectorAll(".port-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.dataset.tab === name);
    panel.id ||= `${root.id}-section-${panel.dataset.tab}`;
    panel.setAttribute(
      "aria-labelledby",
      `${root.id}-tab-${panel.dataset.tab}`,
    );
  });
  const body = root.querySelector(".port-body");
  if (body) body.scrollTop = 0;
}

// Switches the Ledger's Reports section between its sub-reports (intel,
// discoveries, traffic, news). An unknown name falls back to the first one.
export function activateLedgerReport(root, name) {
  if (!root) return;
  const tabs = [...root.querySelectorAll(".activity-tab[data-report]")];
  if (!tabs.some((tab) => tab.dataset.report === name))
    name = tabs[0]?.dataset.report;
  tabs.forEach((tab) => {
    const selected = tab.dataset.report === name;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    tab.id ||= `${root.id}-report-tab-${tab.dataset.report}`;
    tab.setAttribute(
      "aria-controls",
      `${root.id}-report-${tab.dataset.report}`,
    );
  });
  root.querySelectorAll(".ledger-report").forEach((pane) => {
    pane.hidden = pane.dataset.report !== name;
    pane.id ||= `${root.id}-report-${pane.dataset.report}`;
    pane.setAttribute(
      "aria-labelledby",
      `${root.id}-report-tab-${pane.dataset.report}`,
    );
  });
}
