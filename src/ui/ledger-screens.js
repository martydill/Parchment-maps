import { activateLedgerReport, activateSectionTabs } from "./tabs.js?v=2";
import { officerRequestNeedingAction } from "../core/specialists.js";
import { renderLeaderboard } from "./leaderboard-panel.js";
import { renderLedger, renderShipPanel } from "./panels.js?v=30";

export function createLedgerScreens(ctx) {
  const { game, readLeaderboard, session } = ctx;
  function openLeaderboard() {
    renderLeaderboard(
      document.getElementById("leaderboardList"),
      readLeaderboard(),
      {
        highlightId: game.voyageId,
      },
    );
    document.getElementById("leaderboardPanel").style.display = "grid";
    document.getElementById("closeLeaderboard").focus({ preventScroll: true });
  }

  function closeLeaderboard() {
    document.getElementById("leaderboardPanel").style.display = "none";
    document
      .getElementById("leaderboardButton")
      ?.focus({ preventScroll: true });
  }

  // Opens the Captain's Ledger at a section, and for Reports at a sub-report.
  function openLedger(tab = "goals", report = "intel") {
    const panel = document.getElementById("ledgerPanel");
    renderLedger();
    activateSectionTabs(panel, tab);
    activateLedgerReport(panel, report);
    panel.style.display = "grid";
  }

  // Opens the Captain's Ledger straight to the Fleet tab — used when a fleet
  // vessel is clicked on the world map or minimap.
  function openFleetLedger() {
    openLedger("fleet");
  }

  function openShipRegister(tab = null) {
    const shipPanel = document.getElementById("shipPanel");
    renderShipPanel();
    const pendingRequest = officerRequestNeedingAction(
      game.specialists,
      session.currentPort?.name ?? null,
    );
    activateSectionTabs(
      shipPanel,
      tab || (pendingRequest ? "officers" : "vessel"),
    );
    shipPanel.style.display = "grid";
    document.querySelector("#shipPanel .port-tab.active").focus();
  }

  return {
    closeLeaderboard,
    openFleetLedger,
    openLeaderboard,
    openLedger,
    openShipRegister,
  };
}
