import {
  aidRival,
  rivalArcSummary,
  rivalDuelOdds,
  rivalForMerchant,
  rivalMergerCost,
  rivalRelationshipLabel,
  tradeRivalIntelligence,
} from "../core/rivals.js";
import { formatCrowns } from "../core/economy.js";
import { goods } from "../world-data.js";
import { updateHud } from "./panels.js?v=30";
import { watchesToDays } from "../core/voyage-time.js";

export function createVesselDetails(ctx) {
  const {
    addNews,
    applyRivalEvents,
    buyPriceFor,
    challengeRival,
    dominantFaction,
    game,
    getPortByName,
    merchantActivityLine,
    merchantEta,
    mergeWithRival,
    noteRivalSighting,
    recordMerchantSighting,
    rivalDuelStrength,
    sellPriceFor,
    session,
    showMessage,
  } = ctx;
  function openVesselDetails(merchant) {
    if (!merchant) return;
    session.selectedMerchant = merchant;
    recordMerchantSighting(merchant);
    noteRivalSighting(merchant);
    const rival = rivalForMerchant(merchant);
    const rivalState = rival ? game.rivals.captains[rival.id] : null;
    document.getElementById("vesselFlag").textContent = rival
      ? `${rival.house} · ${rival.faction}`
      : "Registered merchant · " +
        dominantFaction(getPortByName(merchant.origin)).name;
    document.getElementById("vesselName").textContent = merchant.name;
    document.getElementById("vesselDescription").textContent = rival
      ? `${rival.captain} commands this vessel for ${rival.house}. ${rival.description}`
      : "A working trader sailing the regional economy in real time. Its arrival will alter market stock at " +
        merchant.destination +
        ".";
    document.getElementById("vesselRoute").textContent =
      merchant.origin + " → " + merchant.destination;
    document.getElementById("vesselEta").textContent =
      "About " +
      merchantEta(merchant) +
      " watch" +
      (merchantEta(merchant) === 1 ? "" : "es");
    document.getElementById("vesselCargo").textContent =
      merchant.cargoUnits + " units of " + goods[merchant.cargoKey].name;
    document.getElementById("vesselEffect").textContent =
      "Adds stock in " +
      merchant.destination +
      ", usually easing prices there.";
    document.getElementById("vesselRival").textContent = rivalState
      ? `${rivalRelationshipLabel(rivalState.relationship)} · ${rivalState.relationship >= 0 ? "+" : ""}${rivalState.relationship}`
      : "Independent trader";
    document.getElementById("vesselHouse").textContent = rivalState
      ? `${rival.style} · reputation ${rivalState.reputation} · ${rivalState.deliveries} deliveries`
      : "No major house affiliation";
    const arcSummary = rival ? rivalArcSummary(game.rivals, rival.id) : null;
    document.getElementById("vesselArc").textContent = arcSummary
      ? `${arcSummary.stageLabel} · ${merchantActivityLine(merchant)} ${arcSummary.line}`
      : "No personal stake in your affairs.";
    const src = buyPriceFor(getPortByName(merchant.origin), merchant.cargoKey),
      dst = sellPriceFor(
        getPortByName(merchant.destination),
        merchant.cargoKey,
      ),
      margin = dst - src;
    document.getElementById("vesselAssessment").innerHTML =
      "<p><b>Observed executable spread:</b> buy for " +
      src +
      " crowns in " +
      merchant.origin +
      " and sell for " +
      dst +
      " in " +
      merchant.destination +
      " (" +
      (margin >= 0 ? "+" : "") +
      margin +
      ' per unit).</p><p class="small">Quotes include broker spreads and port duties. Merchant traffic is not decorative: cargo is removed when a vessel departs and added when it arrives.</p>';
    const actions = document.getElementById("vesselRivalActions");
    actions.innerHTML = "";
    if (rival) {
      const intelligence = document.createElement("button");
      intelligence.className = "parchment";
      intelligence.textContent = "Exchange sailing intelligence · 8 crowns";
      intelligence.disabled = game.coins < 8;
      intelligence.onclick = () => {
        const result = tradeRivalIntelligence(
          game.rivals,
          rival.id,
          game.day,
          game.coins,
        );
        if (!result.ok) return showMessage(result.reason);
        game.rivals = result.state;
        game.coins = result.coins;
        merchant.trackedUntil = Math.max(
          merchant.trackedUntil,
          game.day + watchesToDays(5),
        );
        applyRivalEvents(result.events);
        addNews(
          `Terms exchanged with ${rival.captain}`,
          `${rival.house} shared its current route and will remain marked on your chart through Day ${game.day + watchesToDays(5)}.`,
        );
        showMessage("RIVAL INTELLIGENCE · Route tracking extended.", 4);
        openVesselDetails(merchant);
        updateHud();
      };
      const aid = document.createElement("button");
      aid.className = "parchment";
      aid.textContent = "Send spare provisions · 9 crowns";
      aid.disabled =
        game.coins < 9 ||
        (rivalState.lastAidDay > 0 &&
          game.day - rivalState.lastAidDay < watchesToDays(7));
      aid.onclick = () => {
        const result = aidRival(game.rivals, rival.id, game.day, game.coins);
        if (!result.ok) return showMessage(result.reason);
        game.rivals = result.state;
        game.coins = result.coins;
        addNews(
          `${rival.house} accepts your aid`,
          `${rival.captain} received provisions at sea and now regards you more warmly.`,
        );
        applyRivalEvents(result.events);
        showMessage("RIVAL AID · Relationship improved.", 4);
        openVesselDetails(merchant);
        updateHud();
      };
      actions.append(intelligence, aid);
      const arc = rivalArcSummary(game.rivals, rival.id);
      if (arc.path === "duel" && !arc.outcome) {
        const odds = Math.round(
          rivalDuelOdds(game.rivals, rival.id, rivalDuelStrength()) * 100,
        );
        const duel = document.createElement("button");
        duel.className = "parchment";
        duel.textContent = `Answer the challenge · ~${odds}% odds`;
        duel.onclick = () => {
          challengeRival(rival.id);
          openVesselDetails(merchant);
        };
        actions.append(duel);
      }
      if (arc.path === "merger" && !arc.outcome) {
        const cost = rivalMergerCost(game.rivals, rival.id);
        const merge = document.createElement("button");
        merge.className = "parchment";
        merge.textContent = `Accept the merger · ${formatCrowns(cost)}`;
        merge.disabled = game.coins < cost;
        merge.onclick = () => {
          mergeWithRival(rival.id);
          openVesselDetails(merchant);
        };
        actions.append(merge);
      }
    }
    document.getElementById("vesselPanel").style.display = "grid";
  }

  function closeVesselDetails() {
    document.getElementById("vesselPanel").style.display = "none";
    session.selectedMerchant = null;
  }

  return { closeVesselDetails, openVesselDetails };
}
