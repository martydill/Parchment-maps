// Keyboard and pointer wiring shared by the docked and ledger panels: Tab
// stays inside an open dialog, tab bars answer the arrow, Home and End keys,
// and the ledger and ship register open and close from the HUD.
import { tabKeyIndex } from "../core/gestures.js";
import { activateLedgerReport, activateSectionTabs } from "./tabs.js?v=2";

// Dialogs that keep Tab and Shift+Tab cycling within their own controls.
const FOCUS_TRAP_PANELS = [
  "portPanel",
  "townPanel",
  "reportPanel",
  "combatReport",
];

function trapTabFocus(panel) {
  panel.addEventListener("keydown", (event) => {
    if (event.key !== "Tab") return;
    const controls = [
      ...panel.querySelectorAll(
        "button:not(:disabled), input, select, summary, a[href]",
      ),
    ].filter(
      (control) => control.tabIndex >= 0 && control.getClientRects().length,
    );
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (
      (event.shiftKey && document.activeElement === first) ||
      (!event.shiftKey && document.activeElement === last)
    ) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  });
}

export function wirePanels({ canvas, openLedger, openShipRegister, session }) {
  const byId = (id) => document.getElementById(id);
  for (const id of FOCUS_TRAP_PANELS) trapTabFocus(byId(id));

  document.querySelectorAll(".port-tabs").forEach((bar) => {
    const root = bar.closest(
      "#portPanel, #townPanel, #shipPanel, #ledgerPanel",
    );
    bar.addEventListener("click", (event) => {
      const tab = event.target.closest(".port-tab");
      if (tab) activateSectionTabs(root, tab.dataset.tab);
    });
    bar.addEventListener("keydown", (event) => {
      const tabs = [...bar.querySelectorAll(".port-tab")];
      const next = tabKeyIndex(
        event.key,
        tabs.indexOf(document.activeElement),
        tabs.length,
      );
      if (next < 0) return;
      event.preventDefault();
      activateSectionTabs(root, tabs[next].dataset.tab);
      tabs[next].focus();
    });
  });

  const ledgerPanel = byId("ledgerPanel");
  byId("ledgerButton").addEventListener("click", () => openLedger());
  const reportTabs = [
    ...ledgerPanel.querySelectorAll(".activity-tab[data-report]"),
  ];
  for (const tab of reportTabs) {
    tab.addEventListener("click", () =>
      activateLedgerReport(ledgerPanel, tab.dataset.report),
    );
    tab.addEventListener("keydown", (event) => {
      const next = tabKeyIndex(
        event.key,
        reportTabs.indexOf(tab),
        reportTabs.length,
      );
      if (next < 0) return;
      event.preventDefault();
      activateLedgerReport(ledgerPanel, reportTabs[next].dataset.report);
      reportTabs[next].focus();
    });
  }
  byId("closeLedger").addEventListener(
    "click",
    () => (ledgerPanel.style.display = "none"),
  );
  ledgerPanel.addEventListener("click", (event) => {
    if (event.target === ledgerPanel) ledgerPanel.style.display = "none";
  });

  const shipPanel = byId("shipPanel");
  byId("shipButton").addEventListener("click", () => openShipRegister());
  byId("closeShip").addEventListener("click", () => {
    shipPanel.style.display = "none";
    (
      (session.currentPort &&
        document.querySelector("#portPanel .port-tab.active")) ||
      canvas
    ).focus({ preventScroll: true });
  });
  shipPanel.addEventListener("click", (event) => {
    if (event.target === shipPanel) shipPanel.style.display = "none";
  });
}
