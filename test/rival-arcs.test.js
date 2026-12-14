import assert from "node:assert/strict";
import test from "node:test";

import {
  acceptRivalMerger,
  activeRivalRumors,
  advanceRivalDay,
  aidRival,
  answerRivalRumor,
  collectRivalDividends,
  createRivalState,
  describeRivalActivity,
  fillRivalLine,
  normalizeRivalState,
  playerReliance,
  recordPlayerCompetition,
  recordPlayerTrade,
  recordPlayerVoyage,
  recordRivalDelivery,
  recordRivalSighting,
  resolveRivalDuel,
  RIVAL_CAPTAINS,
  RIVAL_PERSONAS,
  rivalArcSummary,
  rivalDuelOdds,
  rivalMergerCost,
  rivalPriceMultiplier,
  rivalShadowTarget,
  rivalSightings,
  tradeRivalIntelligence,
  UNDERCUT_MULTIPLIER,
} from "../src/core/rivals.js";

const goodName = (key) => `${key}-goods`;

function withHistory(state = createRivalState(), day = 10) {
  let next = recordPlayerTrade(state, {
    port: "Alder",
    goodKey: "iron",
    units: 4,
    day,
  });
  next = recordPlayerTrade(next, {
    port: "Briar",
    goodKey: "silk",
    units: 2,
    day,
  });
  next = recordPlayerVoyage(next, { from: "Alder", to: "Briar", day });
  next = recordPlayerVoyage(next, { from: "Briar", to: "Alder", day });
  next = recordPlayerVoyage(next, { from: "Alder", to: "Cove", day });
  next = recordPlayerVoyage(next, { from: "Cove", to: "Alder", day });
  return next;
}

function hostileState(relationship = -100) {
  const state = createRivalState();
  for (const captain of Object.values(state.captains))
    captain.relationship = relationship;
  return state;
}

function firstSchemeDay(state, from = 2) {
  for (let day = from; day < from + 60; day++) {
    const result = advanceRivalDay(state, { day, goodName });
    const event = result.events.find((entry) => entry.type === "scheme");
    if (event) return { day, result, event };
  }
  return null;
}

test("every captain has a persona with a complete arc script", () => {
  for (const rival of RIVAL_CAPTAINS) {
    const persona = RIVAL_PERSONAS[rival.id];
    assert.ok(persona, rival.id);
    assert.ok(["undercut", "shadow", "rumor"].includes(persona.scheme));
    for (const key of ["notice", "entangled", "duel", "merger"])
      assert.ok(persona[key].length > 20, `${rival.id}.${key}`);
    if (persona.treacherous) {
      assert.ok(persona.betrayal.length > 20);
      assert.ok(persona.hint.length > 20);
    }
    assert.doesNotMatch(fillRivalLine(rival, persona.merger), /\{/);
  }
  assert.equal(fillRivalLine(null, "x"), "");
  assert.equal(fillRivalLine(RIVAL_CAPTAINS[0], ""), "");
});

test("normalization keeps valid arcs, schemes and sightings and drops junk", () => {
  const state = normalizeRivalState({
    captains: {
      vale: {
        dividends: 7.8,
        arc: {
          beats: 6,
          stage: 9,
          path: "duel",
          outcome: "merged",
          outcomeDay: 4,
        },
        scheme: {
          kind: "undercut",
          port: "Alder",
          goodKey: "iron",
          day: 2,
          untilDay: 6,
        },
        sighting: { x: 4, y: 5, day: 3, line: "Seen", place: "Alder" },
      },
      voss: {
        arc: { path: "elope", outcome: "lost" },
        scheme: { kind: "shadow", from: "Alder", to: "Briar" },
        sighting: { x: "nope", y: 1 },
      },
      cassian: {
        arc: "bad",
        scheme: { kind: "shadow", from: "Alder" },
        sighting: { x: 1, y: 2 },
      },
      reed: { scheme: { kind: "rumor", port: "Cove" } },
      brass: { scheme: { kind: "rumor" } },
      serein: { scheme: { kind: "undercut", port: "Cove" } },
      nacre: { scheme: { kind: "piracy", port: "Cove" } },
      flint: { scheme: "plot", sighting: "here" },
      morrow: { relationship: 3 },
    },
    playerTrades: [
      { port: "Alder", goodKey: "iron", units: 0, day: 3 },
      { port: "Alder" },
      null,
    ],
    playerVoyages: [
      { from: "Alder", to: "Briar", day: 2 },
      { from: "Alder", to: "Alder" },
      { from: 3, to: "Briar" },
    ],
    lastSchemeDay: 5,
  });
  const vale = state.captains.vale;
  assert.equal(vale.dividends, 7);
  assert.deepEqual(vale.arc, {
    beats: 6,
    stage: 3,
    path: "duel",
    outcome: "merged",
    outcomeDay: 4,
  });
  assert.equal(vale.scheme.goodKey, "iron");
  assert.equal(vale.sighting.place, "Alder");
  assert.equal(state.captains.voss.arc.path, null);
  assert.equal(state.captains.voss.arc.outcome, null);
  assert.equal(state.captains.voss.arc.outcomeDay, 0);
  assert.deepEqual(state.captains.voss.scheme, {
    kind: "shadow",
    day: 0,
    untilDay: 0,
    from: "Alder",
    to: "Briar",
  });
  assert.equal(state.captains.voss.sighting, null);
  assert.equal(state.captains.cassian.arc.stage, 0);
  assert.equal(state.captains.cassian.scheme, null);
  assert.deepEqual(state.captains.cassian.sighting, {
    x: 1,
    y: 2,
    day: 0,
    line: "",
    place: "",
  });
  assert.equal(state.captains.reed.scheme.port, "Cove");
  for (const id of ["brass", "serein", "nacre", "flint"])
    assert.equal(state.captains[id].scheme, null, id);
  assert.equal(state.captains.flint.sighting, null);
  assert.deepEqual(state.playerTrades, [
    { port: "Alder", goodKey: "iron", units: 1, day: 3 },
  ]);
  assert.deepEqual(state.playerVoyages, [
    { from: "Alder", to: "Briar", day: 2 },
  ]);
  assert.equal(state.lastSchemeDay, 5);
  const odd = normalizeRivalState({ captains: { vale: { dividends: "x" } } });
  assert.equal(odd.captains.vale.dividends, 0);
});

test("player reliance finds the market, lane and harbor the player leans on", () => {
  const state = withHistory();
  assert.deepEqual(playerReliance(state, 12), {
    market: { port: "Alder", goodKey: "iron", units: 4 },
    route: { from: "Alder", to: "Briar", count: 2 },
    haunt: { port: "Alder", count: 2 },
  });
  assert.deepEqual(playerReliance(state, 200), {
    market: null,
    route: null,
    haunt: null,
  });
  assert.equal(playerReliance(state, 5).market, null);
  assert.equal(playerReliance(null, 5).market, null);
  assert.deepEqual(
    playerReliance({ playerTrades: [], playerVoyages: [] }, 1).route,
    null,
  );
  assert.equal(
    recordPlayerTrade(state, { port: 3, goodKey: "iron" }).playerTrades.length,
    2,
  );
  assert.equal(
    recordPlayerVoyage(state, { from: "Alder", to: "Alder", day: 1 })
      .playerVoyages.length,
    4,
  );
  assert.equal(
    recordPlayerVoyage(state, { from: null, to: "Alder" }).playerVoyages.length,
    4,
  );
});

test("hostile captains scheme against the player's routes, markets and harbors", () => {
  const quiet = advanceRivalDay(hostileState(), { day: 9 });
  assert.equal(quiet.events.length, 0, "no history means nothing to target");
  const found = firstSchemeDay(withHistory(hostileState()));
  assert.ok(found);
  const { result, event, day } = found;
  const captain = result.state.captains[event.rivalId];
  assert.equal(captain.scheme.kind, event.kind);
  assert.equal(result.state.lastSchemeDay, day);
  assert.equal(captain.arc.beats, 1);
  assert.equal(
    result.events.filter((entry) => entry.type === "scheme").length,
    1,
  );
  const preferred = RIVAL_PERSONAS[event.rivalId].scheme;
  assert.equal(event.kind, preferred);
  if (event.kind === "undercut") {
    assert.match(event.body, /iron-goods/);
    assert.equal(event.port, "Alder");
  }
  // At most one scheme a day (the old two-day gap in play time).
  const tooSoon = advanceRivalDay(result.state, { day });
  assert.equal(
    tooSoon.events.filter((entry) => entry.type === "scheme").length,
    0,
  );
  const expired = advanceRivalDay(result.state, { day: day + 30 });
  assert.equal(
    expired.state.captains[event.rivalId].scheme?.day === day,
    false,
  );
  const friendly = advanceRivalDay(withHistory(hostileState(40)), { day: 9 });
  assert.equal(friendly.events.length, 0);
});

test("schemes fall back to whatever the player's history allows", () => {
  for (const [history, kind] of [
    [
      (state) =>
        recordPlayerTrade(state, {
          port: "Alder",
          goodKey: "iron",
          units: 5,
          day: 9,
        }),
      "undercut",
    ],
  ]) {
    const found = firstSchemeDay(history(hostileState()), 10);
    assert.equal(found.event.kind, kind);
  }
  // Only Voss, who favors shadowing, is hostile here.
  const onlyVoss = hostileState(50);
  onlyVoss.captains.voss.relationship = -100;
  const shadow = firstSchemeDay(
    recordPlayerVoyage(onlyVoss, { from: "Alder", to: "Briar", day: 9 }),
    10,
  );
  assert.equal(shadow.event.kind, "shadow");
  assert.equal(shadow.event.rivalId, "voss");
  // A rumor-monger with only voyages to go on targets the player's harbor.
  const onlyMorrow = hostileState(50);
  onlyMorrow.captains.morrow.relationship = -100;
  const rumor = firstSchemeDay(
    recordPlayerVoyage(onlyMorrow, { from: "Alder", to: "Briar", day: 9 }),
    10,
  );
  assert.equal(rumor.event.kind, "rumor");
  assert.equal(rumor.event.port, "Briar");
  assert.equal(rumor.event.standingPenalty, 3);
  const id = shadow.event.rivalId;
  assert.match(shadow.event.body, /Alder–Briar/);
  const day = shadow.day;
  assert.equal(
    rivalShadowTarget(shadow.result.state, id, "Alder", day),
    "Briar",
  );
  assert.equal(
    rivalShadowTarget(shadow.result.state, id, "Briar", day),
    "Alder",
  );
  assert.equal(rivalShadowTarget(shadow.result.state, id, "Cove", day), null);
  assert.equal(
    rivalShadowTarget(shadow.result.state, id, "Alder", day + 40),
    null,
  );
  assert.equal(rivalShadowTarget(null, id, "Alder", day), null);
});

test("undercuts depress prices and rumors can be answered in port", () => {
  const state = createRivalState();
  state.captains.vale.scheme = {
    kind: "undercut",
    port: "Alder",
    goodKey: "iron",
    day: 4,
    untilDay: 8,
  };
  state.captains.brass.scheme = { ...state.captains.vale.scheme };
  state.captains.flint.scheme = { ...state.captains.vale.scheme };
  assert.equal(rivalPriceMultiplier(state, "Alder", "iron", 3), 1);
  assert.equal(rivalPriceMultiplier(state, "Alder", "silk", 5), 1);
  assert.equal(rivalPriceMultiplier(state, "Alder", "iron", 5), 0.72);
  state.captains.flint.scheme = null;
  assert.equal(
    rivalPriceMultiplier(state, "Alder", "iron", 5),
    UNDERCUT_MULTIPLIER ** 2,
  );
  assert.equal(rivalPriceMultiplier(null, "Alder", "iron", 5), 1);

  state.captains.morrow.scheme = {
    kind: "rumor",
    port: "Cove",
    day: 4,
    untilDay: 9,
  };
  assert.deepEqual(activeRivalRumors(state, "Cove", 5), [
    { rivalId: "morrow", port: "Cove", untilDay: 9 },
  ]);
  assert.deepEqual(activeRivalRumors(state, "Alder", 5), []);
  assert.deepEqual(activeRivalRumors(null, "Cove", 5), []);
  const args = { port: "Cove", day: 5, coins: 20 };
  assert.equal(answerRivalRumor(state, "nobody", args).ok, false);
  assert.equal(answerRivalRumor(state, "vale", args).ok, false);
  assert.equal(
    answerRivalRumor(state, "morrow", { ...args, port: "Alder" }).ok,
    false,
  );
  assert.equal(
    answerRivalRumor(state, "morrow", { ...args, coins: 2 }).reason,
    "Not enough crowns.",
  );
  const answered = answerRivalRumor(state, "morrow", args);
  assert.equal(answered.ok, true);
  assert.equal(answered.coins, 14);
  assert.equal(answered.standingRestored, 3);
  assert.equal(answered.state.captains.morrow.scheme, null);
  assert.equal(answered.state.captains.morrow.relationship, -2);
  assert.equal(answered.state.captains.morrow.arc.beats, 1);
});

test("hostility builds through the arc stages into a duel", () => {
  let state = createRivalState();
  state.captains.voss.relationship = -40;
  const events = [];
  for (let day = 1; day <= 8; day++) {
    const result = tradeRivalIntelligence(state, "voss", day, 100);
    state = result.state;
    state.captains.voss.relationship = -40;
    events.push(...result.events);
  }
  assert.deepEqual(
    events.map((event) => event.stage ?? event.path),
    [1, 2, "duel"],
  );
  assert.match(events[0].body, /Voss/);
  assert.equal(state.captains.voss.arc.stage, 3);
  assert.equal(state.captains.voss.arc.path, "duel");
  // Further beats do not repeat the reckoning.
  assert.equal(tradeRivalIntelligence(state, "voss", 9, 100).events.length, 0);
  assert.match(
    describeRivalActivity(state, "voss", { day: 9 }),
    /called you out/,
  );
  assert.match(rivalArcSummary(state, "voss").line, /challenged you/);
});

test("duels are resolved by odds and end the arc either way", () => {
  const state = createRivalState();
  state.captains.voss.arc = {
    beats: 8,
    stage: 3,
    path: "duel",
    outcome: null,
    outcomeDay: 0,
  };
  state.captains.voss.wealth = 400;
  assert.equal(rivalDuelOdds(state, "nobody", 5), 0);
  assert.equal(rivalDuelOdds(state, "voss", 100), 0.85);
  assert.equal(rivalDuelOdds(state, "voss", -100), 0.2);
  assert.equal(
    resolveRivalDuel(state, "nobody", { day: 1, strength: 5, coins: 9 }).ok,
    false,
  );
  assert.equal(
    resolveRivalDuel(state, "vale", { day: 1, strength: 5, coins: 9 }).ok,
    false,
  );
  let won = null;
  let lost = null;
  for (let day = 1; day < 80 && (!won || !lost); day++) {
    const result = resolveRivalDuel(state, "voss", {
      day,
      strength: 6,
      coins: 50,
    });
    assert.equal(result.ok, true);
    if (result.won) won ||= result;
    else lost ||= result;
  }
  assert.ok(won && lost);
  assert.equal(won.prize, 160);
  assert.equal(won.coins, 210);
  assert.equal(won.state.captains.voss.arc.outcome, "duel-won");
  assert.equal(won.state.captains.voss.wealth, 240);
  assert.equal(lost.loss, 25);
  assert.equal(lost.coins, 25);
  assert.equal(lost.hullDamage, 14);
  assert.equal(lost.state.captains.voss.arc.outcome, "duel-lost");
  assert.equal(
    resolveRivalDuel(won.state, "voss", { day: 99, strength: 5, coins: 1 }).ok,
    false,
  );
  assert.match(rivalArcSummary(won.state, "voss").line, /You beat/);
  assert.match(rivalArcSummary(lost.state, "voss").line, /beat you/);
  assert.match(
    describeRivalActivity(won.state, "voss", { day: 99 }),
    /Humbled/,
  );
  // A humbled house no longer schemes or contests markets.
  const settled = recordRivalDelivery(won.state, "voss", {
    port: "Alder",
    goodKey: "iron",
    units: 3,
    day: 100,
  });
  assert.equal(
    recordPlayerCompetition(settled, {
      port: "Alder",
      goodKey: "iron",
      day: 100,
    }).rivalId,
    null,
  );
});

test("trust leads honest captains to merge and pay dividends", () => {
  let state = createRivalState();
  const events = [];
  for (let day = 1; day <= 8; day++) {
    state.captains.reed.lastAidDay = 0;
    const result = aidRival(state, "reed", day * 10, 100);
    state = result.state;
    events.push(...result.events);
  }
  assert.equal(events.at(-1).path, "merger");
  assert.match(describeRivalActivity(state, "reed", { day: 81 }), /merger/);
  assert.match(rivalArcSummary(state, "reed").line, /proposed a merger/);
  const cost = rivalMergerCost(state, "reed");
  assert.equal(cost, 54);
  assert.equal(rivalMergerCost(state, "nobody"), 0);
  assert.equal(
    acceptRivalMerger(state, "nobody", { day: 90, coins: 500 }).ok,
    false,
  );
  assert.equal(
    acceptRivalMerger(state, "vale", { day: 90, coins: 500 }).ok,
    false,
  );
  assert.equal(
    acceptRivalMerger(state, "reed", { day: 90, coins: 3 }).reason,
    "Not enough crowns.",
  );
  const merged = acceptRivalMerger(state, "reed", { day: 90, coins: 100 });
  assert.equal(merged.ok, true);
  assert.equal(merged.coins, 100 - cost);
  assert.equal(merged.state.captains.reed.arc.outcome, "merged");
  assert.equal(merged.state.captains.reed.relationship, 80);
  const delivered = recordRivalDelivery(merged.state, "reed", {
    port: "Alder",
    goodKey: "iron",
    units: 5,
    day: 91,
    unitValue: 10,
  });
  assert.equal(delivered.captains.reed.dividends, 10);
  const collected = collectRivalDividends(delivered);
  assert.equal(collected.coins, 10);
  assert.equal(collected.state.captains.reed.dividends, 0);
  assert.equal(
    describeRivalActivity(delivered, "reed", {
      destination: "Briar",
      cargoName: "4 iron",
    }),
    "Carrying 4 iron to Briar under your joint flag.",
  );
  assert.equal(
    describeRivalActivity(delivered, "reed", {}),
    "Trading under your joint flag.",
  );
  assert.match(rivalArcSummary(delivered, "reed").line, /under your flag/);
});

test("treacherous friends betray the player at the reckoning", () => {
  let state = withHistory(createRivalState(), 30);
  const events = [];
  for (let day = 1; day <= 8; day++) {
    state.captains.serein.lastAidDay = 0;
    // Three aids a day keep the market history within the reliance window.
    const result = aidRival(state, "serein", 30 + Math.ceil(day / 3), 100);
    state = result.state;
    events.push(...result.events);
  }
  assert.match(events[1].body, /buying debts/, "a warm hint foreshadows it");
  const betrayal = events.at(-1);
  assert.equal(betrayal.type, "betrayal");
  assert.equal(betrayal.port, "Alder");
  assert.equal(betrayal.goodKey, "iron");
  assert.equal(betrayal.rumorPort, "Alder");
  const serein = state.captains.serein;
  assert.equal(serein.arc.outcome, "betrayed");
  assert.equal(serein.relationship, -70);
  assert.equal(serein.scheme.kind, "undercut");
  // A betrayal undercut lasts eight watches: two six-watch days.
  assert.equal(serein.scheme.untilDay, 35);
  assert.match(rivalArcSummary(state, "serein").line, /betrayed/);

  // Without any market history the betrayal still lands, just without an undercut.
  let bare = createRivalState();
  bare.captains.flint.relationship = 50;
  bare.captains.flint.arc.beats = 7;
  bare.captains.flint.arc.stage = 2;
  const result = tradeRivalIntelligence(bare, "flint", 3, 20);
  assert.equal(result.events.at(-1).type, "betrayal");
  assert.equal(result.events.at(-1).port, null);
  assert.equal(result.events.at(-1).rumorPort, null);
  assert.equal(result.state.captains.flint.scheme, null);
});

test("a simmering reckoning waits until the relationship tips", () => {
  const state = createRivalState();
  state.captains.brass.arc = {
    beats: 8,
    stage: 3,
    path: null,
    outcome: null,
    outcomeDay: 0,
  };
  assert.match(rivalArcSummary(state, "brass").line, /come to a head/);
  let result = advanceRivalDay(state, { day: 1 });
  assert.equal(result.state.captains.brass.arc.path, null);
  result.state.captains.brass.relationship = -25;
  result = advanceRivalDay(result.state, { day: 2 });
  assert.equal(result.state.captains.brass.arc.path, "duel");
  assert.equal(result.events[0].title, "Master Orik Brass calls you out");
});

test("sightings record what each captain is up to and age off the chart", () => {
  const state = createRivalState();
  assert.equal(
    recordRivalSighting(state, "nobody", { x: 1, y: 1, day: 1 }),
    state,
  );
  recordRivalSighting(state, "vale", { x: NaN, y: 1, day: 1 });
  assert.equal(state.captains.vale.sighting, null);
  recordRivalSighting(state, "vale", {
    x: 10,
    y: 20,
    day: 5,
    line: "Dumping iron.",
  });
  recordRivalSighting(state, "vale", { x: 1, y: 2, day: 4, line: "Old" });
  assert.equal(state.captains.vale.sighting.line, "Dumping iron.");
  assert.equal(state.captains.vale.sighting.place, "");
  recordRivalSighting(state, "voss", {
    x: 30,
    y: 40,
    day: 7,
    place: "Alder",
  });
  recordRivalSighting(state, "nacre", { x: 3, y: 4, day: 7 });
  recordRivalSighting(state, "brass", { x: 3, y: 4, day: 9 });
  const seen = rivalSightings(state, 8);
  assert.deepEqual(
    seen.map((entry) => [entry.rivalId, entry.age]),
    [
      ["nacre", 1],
      ["voss", 1],
      ["vale", 3],
    ],
  );
  assert.equal(seen[1].rival.captain, RIVAL_CAPTAINS[1].captain);
  assert.equal(seen[1].line, "");
  assert.equal(rivalSightings(state, 30).length, 0);
  assert.deepEqual(rivalSightings(null, 3), []);
});

test("activity lines describe schemes and ordinary trade", () => {
  const state = createRivalState();
  const day = 5;
  const trip = {
    origin: "Alder",
    destination: "Briar",
    cargoName: "6 salt",
    day,
    goodName,
  };
  assert.equal(describeRivalActivity(state, "nobody", trip), "");
  assert.equal(
    describeRivalActivity(state, "vale", trip),
    "Carrying 6 salt to Briar from Alder.",
  );
  assert.equal(
    describeRivalActivity(state, "vale", { ...trip, origin: "" }),
    "Carrying 6 salt to Briar.",
  );
  assert.equal(
    describeRivalActivity(state, "vale"),
    "Working the trade lanes.",
  );
  state.captains.vale.scheme = {
    kind: "shadow",
    from: "Alder",
    to: "Briar",
    day: 4,
    untilDay: 9,
  };
  assert.equal(
    describeRivalActivity(state, "vale", trip),
    "Shadowing your Alder–Briar run.",
  );
  state.captains.vale.scheme = {
    kind: "undercut",
    port: "Briar",
    goodKey: "iron",
    day: 4,
    untilDay: 9,
  };
  assert.equal(
    describeRivalActivity(state, "vale", trip),
    "Dumping iron-goods in Briar to undercut you.",
  );
  assert.equal(
    describeRivalActivity(state, "vale", { ...trip, goodName: undefined }),
    "Dumping iron in Briar to undercut you.",
  );
  state.captains.vale.scheme = {
    kind: "rumor",
    port: "Cove",
    day: 4,
    untilDay: 9,
  };
  assert.equal(
    describeRivalActivity(state, "vale", trip),
    "Spreading tales about you in Cove.",
  );
  assert.equal(
    describeRivalActivity(state, "vale", { ...trip, day: 20 }),
    "Carrying 6 salt to Briar from Alder.",
  );
});

test("arc summaries report stages and missing captains", () => {
  const state = createRivalState();
  assert.equal(rivalArcSummary(state, "nobody"), null);
  assert.deepEqual(rivalArcSummary(state, "vale"), {
    stage: 0,
    stageLabel: "Strangers",
    beats: 0,
    nextBeats: 2,
    path: null,
    outcome: null,
    line: "Barely aware of you. Trade, compete or parley to draw them in.",
  });
  state.captains.vale.arc.stage = 1;
  assert.match(rivalArcSummary(state, "vale").line, /paths keep crossing/);
  state.captains.vale.arc.stage = 3;
  assert.equal(rivalArcSummary(state, "vale").nextBeats, null);
});

test("competition and parleys now push the arc and return its events", () => {
  let state = recordRivalDelivery(createRivalState(), "vale", {
    port: "Alder",
    goodKey: "iron",
    units: 3,
    day: 4,
  });
  state.captains.vale.arc.beats = 1;
  const contested = recordPlayerCompetition(state, {
    port: "Alder",
    goodKey: "iron",
    day: 5,
  });
  assert.equal(contested.events.length, 1);
  assert.equal(
    contested.events[0].title,
    `${RIVAL_CAPTAINS[0].captain} takes notice`,
  );
  assert.deepEqual(
    recordPlayerCompetition(createRivalState(), {
      port: "Alder",
      goodKey: "iron",
      day: 5,
    }).events,
    [],
  );
});

test("a rich captain's fortune makes rival houses scheme more and tolerate less", () => {
  const countSchemes = (relationship, pressure) => {
    let count = 0;
    for (let day = 2; day < 400; day++) {
      // Fresh history each day keeps it inside the reliance window.
      const result = advanceRivalDay(
        withHistory(hostileState(relationship), day),
        {
          day,
          goodName,
          pressure,
        },
      );
      count += result.events.filter((entry) => entry.type === "scheme").length;
    }
    return count;
  };
  const neutralQuiet = countSchemes(0, 0);
  const neutralRich = countSchemes(0, 1);
  assert.ok(neutralRich > neutralQuiet, `${neutralRich} > ${neutralQuiet}`);
  // A warm house leaves a modest captain alone but envies a legendary one.
  assert.equal(countSchemes(20, 0), 0);
  assert.ok(countSchemes(20, 1) > 0);
  // Only a merger or a house well past the envious tolerance stays quiet.
  assert.equal(countSchemes(45, 1), 0);
  // Out-of-range pressure is clamped rather than amplified.
  assert.equal(countSchemes(0, 5), neutralRich);
  assert.equal(countSchemes(0, -3), neutralQuiet);
});
