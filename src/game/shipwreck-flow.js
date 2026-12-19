import { HOME_PORT, goods, ports } from "../world-data.js";
import { LEADERBOARD_KEY } from "../storage-keys.js";
import {
  addLeaderboardEntry,
  createLeaderboardEntry,
  parseLeaderboard,
  serializeLeaderboard,
  voyageWorthRecording,
} from "../core/leaderboard.js";
import { completeLegacyCapstone } from "../core/legacies.js";
import { isFoundering, resolveShipwreck } from "../core/shipwreck.js";
import { recoverNavigablePosition } from "../core/startup.js";
import { syncCargoCounts } from "../core/cargo.js";

export function createShipwreckFlow(ctx) {
  const {
    addNews,
    applyShipUpgrades,
    automationConfig,
    camera,
    combatReportOpen,
    game,
    hideMessage,
    onLand,
    saveGameState,
    session,
    ship,
    showMessage,
    showShipwreck,
    storage,
    updateHud,
    wrapX,
  } = ctx;
  function settlePendingShipwreck() {
    // A sinking ship's after-action report is read first; closing it settles
    // the loss.
    if (combatReportOpen()) return;
    const cause = session.pendingShipwreckCause;
    session.pendingShipwreckCause = null;
    if (cause) checkFlagshipFoundering(cause);
  }

  // A flagship whose hull is gone founders. The captain takes command of the
  // soundest fleet vessel, or, with none left, the voyage ends.
  function checkFlagshipFoundering(cause) {
    if (game.shipwreck || !isFoundering(game.operations)) return false;
    const result = resolveShipwreck(game, { day: game.day, cause });
    syncCargoCounts(game, goods);
    ship.speed = 0;
    ship.trail = [];
    if (result.ended) {
      addNews(`${result.lost} foundered`, cause);
      recordVoyageOnLeaderboard("foundered");
      hideMessage();
      showShipwreck();
      saveGameState();
      return true;
    }
    // A hull taken from the yard with no harbor on record is boarded at home.
    const portName =
      result.replacement.port ??
      (result.replacement.id ? null : HOME_PORT.name);
    const port = portName
      ? ports.find((entry) => entry.name === portName)
      : null;
    // Only the home port carries a spawn point; any other harbor is found
    // by searching out from the town for open water beside it.
    const target = port
      ? { x: port.spawnX ?? port.x, y: port.spawnY ?? port.y }
      : { x: result.replacement.x, y: result.replacement.y };
    const position = recoverNavigablePosition({
      position: target,
      fallback: { x: HOME_PORT.spawnX, y: HOME_PORT.spawnY },
      isBlocked: onLand,
      wrapX,
    });
    ship.x = position.x;
    ship.y = position.y;
    camera.x = ship.x;
    camera.y = ship.y;
    applyShipUpgrades();
    addNews(
      `${result.lost} foundered`,
      result.replacement.id
        ? `${cause} Her cargo went down with her. The crew took to the boats and you hoisted your flag aboard the ${result.replacement.name}.`
        : `${cause} Her cargo and fittings went down with her. The crew took to the boats and made for ${port.name}, where you took the ${result.replacement.name} out of the yard with empty stores.`,
    );
    showMessage(
      `SHIP LOST · ${result.lost} foundered. You now command the ${result.replacement.name}.`,
      7,
    );
    updateHud();
    saveGameState();
    return true;
  }

  function readLeaderboard() {
    return parseLeaderboard(storage.getItem(LEADERBOARD_KEY));
  }

  // Enter (or update) the current voyage on the hall of fame. Automated runs
  // never touch the player's board.
  function recordVoyageOnLeaderboard(outcome) {
    if (automationConfig || !voyageWorthRecording(game)) return null;
    const entry = createLeaderboardEntry(game, {
      outcome,
      endedAt: new Date().toISOString().slice(0, 10),
    });
    const result = addLeaderboardEntry(readLeaderboard(), entry);
    if (!storage.setItem(LEADERBOARD_KEY, serializeLeaderboard(result.board)))
      console.warn("Unable to save the hall of fame.");
    return result;
  }

  // A legacy fulfilled ends the campaign proper, so it earns its entry.
  function completeLegacyCapstoneAndRecord(target) {
    const result = completeLegacyCapstone(target);
    if (result.ok) {
      const placed = recordVoyageOnLeaderboard("legacy");
      if (placed?.rank)
        addNews(
          "Entered in the Hall of Fame",
          `Your voyage ranks #${placed.rank} with ${placed.entry.renown.toLocaleString()} renown.`,
        );
    }
    return result;
  }

  return {
    checkFlagshipFoundering,
    completeLegacyCapstoneAndRecord,
    readLeaderboard,
    recordVoyageOnLeaderboard,
    settlePendingShipwreck,
  };
}
