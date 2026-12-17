import { intelActionLabel, intelEffectText } from "../core/intelligence.js";
import { readingPages } from "./port-workspace.js";
import { renderDiscoveryPanel } from "./panels.js";

export function createReportPanels(ctx) {
  const {
    getPortByName,
    merchantShips,
    openLedger,
    openTownDetails,
    openVesselDetails,
    session,
  } = ctx;
  function performIntelAction(report) {
    document.getElementById("reportPanel").style.display = "none";
    if (report.type === "forecast") {
      openTownDetails(getPortByName(report.affectedPort));
      return;
    }
    if (report.type === "market") {
      openTownDetails(getPortByName(report.sellPort));
      return;
    }
    if (report.type === "shipping") {
      const merchant = merchantShips.find((m) => m.id === report.merchantId);
      if (merchant) {
        openVesselDetails(merchant);
        return;
      }
    }
    openLedger("reports", "intel");
  }

  function showIntelReport(report) {
    document.getElementById("reportTitle").textContent = report.title;
    document.getElementById("reportValidity").textContent =
      "Purchased Day " +
      report.boughtDay +
      " in " +
      report.origin +
      " · " +
      report.confidence +
      "% confidence · valid through Day " +
      report.expiresDay;
    readingPages(document.getElementById("reportBody"), [
      report.body,
      `Immediate effect: ${intelEffectText(report)}`,
    ]);
    const action = document.getElementById("reportAction");
    action.textContent = intelActionLabel(report);
    action.onclick = () => performIntelAction(report);
    document.getElementById("reportPanel").style.display = "grid";
    document.getElementById("closeReport").focus();
  }

  function openDiscoveryDetails(site) {
    if (!site) return;
    renderDiscoveryPanel(site.id);
    document.getElementById("discoveryPanel").style.display = "grid";
    // Bring keyboard focus into the find, as the intel report does, so it
    // is not left on a control hidden behind the panel.
    document.getElementById("closeDiscovery").focus({ preventScroll: true });
  }

  function closeDiscoveryDetails() {
    document.getElementById("discoveryPanel").style.display = "none";
  }

  function closeIntelReport() {
    document.getElementById("reportPanel").style.display = "none";
    const tab = document.querySelector(
      '#portPanel .port-panel.active .activity-tab[aria-selected="true"]',
    );
    if (session.currentPort && tab) tab.focus({ preventScroll: true });
    else document.getElementById("ledgerButton").focus();
  }

  // The report's close, backdrop and ledger buttons.
  function wireReportPanel() {
    const panel = document.getElementById("reportPanel");
    document
      .getElementById("closeReport")
      .addEventListener("click", closeIntelReport);
    panel.addEventListener("click", (event) => {
      if (event.target === panel) closeIntelReport();
    });
    document.getElementById("reportLedger").addEventListener("click", () => {
      panel.style.display = "none";
      openLedger("reports", "intel");
    });
  }

  return {
    wireReportPanel,
    closeDiscoveryDetails,
    closeIntelReport,
    openDiscoveryDetails,
    showIntelReport,
  };
}
