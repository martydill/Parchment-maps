import { clamp } from "../core/math.js";
import {
  RIVAL_CAPTAINS,
  acceptRivalMerger,
  activeRivalRumors,
  answerRivalRumor,
  collectRivalDividends,
  recordPlayerCompetition,
  recordPlayerTrade,
  recordPlayerVoyage,
  resolveRivalDuel,
} from "../core/rivals.js";
import { crewVoyageModifiers } from "../core/crew.js";
import { formatCrowns } from "../core/economy.js";
import {
  specialistCombatBonus,
  specialistsAboard,
} from "../core/specialists.js";
import { goods } from "../world-data.js";

export function createRivalActions(ctx) {
  const {
    addNews,
    applyRivalEvents,
    changeStanding,
    checkFlagshipFoundering,
    dominantFaction,
    game,
    merchantShips,
    noteRivalSighting,
    operationalShipStats,
    saveGameState,
    session,
    showMessage,
    updateHud,
    wrappedDistance,
  } = ctx;
  // On docking: log the passage for rivals to study, collect merger dividends,
  // and note which rival ships are lying in the same roads.
  function rivalsAtDocking(port, fromPort) {
    if (fromPort)
      game.rivals = recordPlayerVoyage(game.rivals, {
        from: fromPort,
        to: port.name,
        day: game.day,
      });
    const dividends = collectRivalDividends(game.rivals);
    game.rivals = dividends.state;
    if (dividends.coins > 0) {
      game.coins += dividends.coins;
      addNews(
        "Partnership dividends",
        `Your merged houses paid ${formatCrowns(dividends.coins)} into your account at ${port.name}.`,
      );
    }
    for (const merchant of merchantShips)
      if (
        merchant.rivalId &&
        wrappedDistance(merchant.x, merchant.y, port.x, port.y) < 110
      )
        noteRivalSighting(merchant, `In the roads off ${port.name}`);
    const rumors = activeRivalRumors(game.rivals, port.name, game.day);
    if (rumors.length) {
      const rival = RIVAL_CAPTAINS.find(
        (entry) => entry.id === rumors[0].rivalId,
      );
      showMessage(
        `WHISPERS · ${rival.captain} has been talking about you here. Answer it in Ledger → Relations.`,
        5,
      );
    }
  }

  function rivalDuelStrength() {
    const stats = operationalShipStats();
    return (
      2 +
      stats.defense +
      crewVoyageModifiers(game.operations.crew).defense +
      specialistCombatBonus(specialistsAboard(game))
    );
  }

  function challengeRival(rivalId) {
    const result = resolveRivalDuel(game.rivals, rivalId, {
      day: game.day,
      strength: rivalDuelStrength(),
      coins: game.coins,
    });
    if (!result.ok) return showMessage(result.reason);
    game.rivals = result.state;
    game.coins = result.coins;
    game.operations.components.hull = clamp(
      game.operations.components.hull - result.hullDamage,
      0,
      100,
    );
    addNews(result.title, result.body);
    showMessage(
      `${result.won ? "DUEL WON" : "DUEL LOST"} · ${result.title}`,
      5,
    );
    if (
      !session.currentPort &&
      checkFlagshipFoundering("A rival's broadsides sent her to the bottom.")
    )
      return;
    updateHud();
    saveGameState();
  }

  function mergeWithRival(rivalId) {
    const result = acceptRivalMerger(game.rivals, rivalId, {
      day: game.day,
      coins: game.coins,
    });
    if (!result.ok) return showMessage(result.reason);
    game.rivals = result.state;
    game.coins = result.coins;
    addNews(result.title, result.body);
    showMessage(`MERGER · ${result.title}`, 5);
    updateHud();
    saveGameState();
  }

  function answerRumor(rivalId) {
    if (!session.currentPort)
      return showMessage("Dock at the port to answer the whispers.");
    const result = answerRivalRumor(game.rivals, rivalId, {
      port: session.currentPort.name,
      day: game.day,
      coins: game.coins,
    });
    if (!result.ok) return showMessage(result.reason);
    game.rivals = result.state;
    game.coins = result.coins;
    changeStanding(
      dominantFaction(session.currentPort).name,
      result.standingRestored,
    );
    const rival = RIVAL_CAPTAINS.find((entry) => entry.id === rivalId);
    addNews(
      "Whispers answered",
      `You stood a round in ${session.currentPort.name} and put ${rival.captain}'s tales to rest.`,
    );
    applyRivalEvents(result.events);
    updateHud();
    saveGameState();
  }

  // A sale counts toward the rival houses' view of the market; one that
  // undercuts a rival's recent delivery is news.
  function recordRivalSale(port, key, units) {
    game.rivals = recordPlayerTrade(game.rivals, {
      port: port.name,
      goodKey: key,
      units,
      day: game.day,
    });
    const competition = recordPlayerCompetition(game.rivals, {
      port: port.name,
      goodKey: key,
      day: game.day,
    });
    game.rivals = competition.state;
    if (competition.rivalId) {
      const rival = RIVAL_CAPTAINS.find(
        (entry) => entry.id === competition.rivalId,
      );
      addNews(
        `Market contested with ${rival.house}`,
        `Your ${goods[key].name} sale in ${port.name} undercut a recent delivery by ${rival.captain}.`,
      );
    }
    applyRivalEvents(competition.events);
  }

  return {
    answerRumor,
    recordRivalSale,
    challengeRival,
    mergeWithRival,
    rivalDuelStrength,
    rivalsAtDocking,
  };
}
