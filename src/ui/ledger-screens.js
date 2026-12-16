import { activateLedgerReport, activateSectionTabs } from "./tabs.js";
import { officerRequestNeedingAction } from "../core/specialists.js";
import { renderLeaderboard } from "./leaderboard-panel.js";
import { renderLedger, renderShipPanel, updateHud } from "./panels.js";

export function createLedgerScreens(ctx) {
  const { game, readLeaderboard, session } = ctx;
  let returnFocus = null;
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
  // Opened plainly (the HUD button) with news waiting, it shows the news.
  function openLedger(tab, report) {
    const unread = game.unreadNews > 0;
    tab ??= unread ? "reports" : "goals";
    report ??= unread && tab === "reports" ? "news" : "intel";
    const panel = document.getElementById("ledgerPanel");
    // Keep where focus was, to hand it back on close; reopening over an open
    // ledger keeps the first opener.
    if (panel.style.display !== "grid") returnFocus = document.activeElement;
    // A quest notice from an earlier visit is stale once the ledger reopens.
    const status = document.getElementById("questStatus");
    if (status) status.textContent = "";
    renderLedger();
    // The new entries are marked in this rendering; the badge clears now.
    game.unreadNews = 0;
    updateHud();
    activateSectionTabs(panel, tab);
    activateLedgerReport(panel, report);
    panel.style.display = "grid";
    panel
      .querySelector(".port-tabs .port-tab.active")
      ?.focus({ preventScroll: true });
  }

  function closeLedger() {
    const panel = document.getElementById("ledgerPanel");
    if (panel.style.display === "none") return;
    panel.style.display = "none";
    // Back to whatever opened it; failing that, the dock's tab while in
    // harbor, as the ship register does, or the ledger's HUD button.
    const target =
      returnFocus?.isConnected && returnFocus.getClientRects().length
        ? returnFocus
        : (session.currentPort &&
            document.querySelector("#portPanel .port-tab.active")) ||
          document.getElementById("ledgerButton");
    returnFocus = null;
    target?.focus({ preventScroll: true });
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
    closeLedger,
    closeLeaderboard,
    openFleetLedger,
    openLeaderboard,
    openLedger,
    openShipRegister,
  };
}
