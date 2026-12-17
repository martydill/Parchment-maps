import { PORT_NAMES, FACTION_NAMES } from "../src/names.js";
import assert from "node:assert/strict";
import test from "node:test";

import {
  contractCargoCount,
  CONTRACT_ESTIMATE_SHARE,
  contractDeadline,
  contractDeadlineSlack,
  contractsByUrgency,
  contractOffersForPort,
  CONTRACT_REFRESH_DAYS,
  isContractLapsed,
  nextContractDestination,
  LATE_DELIVERY_GRACE_DAYS,
  PERISHABLE_DEADLINE_SLACK,
  PERISHABLE_REWARD_PREMIUM,
  commissionReward,
  lateDeliveryGraceDays,
  contractTimeLeftLabel,
  STANDARD_DEADLINE_SLACK,
  URGENT_DEADLINE_SLACK,
  createContractOffer,
  createSurveyContractOffer,
  surveyContractProgress,
  surveyContractBrief,
  surveyContractThemeCount,
  deliveryScheduleConflict,
  surveyMatchingSites,
} from "../src/core/contracts.js";

const ports = {
  Near: { name: "Near", x: 100, y: 0 },
  Far: { name: "Far", x: 1000, y: 0 },
};

test("survey briefs explain discovery dispositions and recorded progress", () => {
  const contract = {
    kind: "survey",
    title: "Catalogue rare ecosystems",
    survey: {
      description: "Catalogue rare ecosystems for naturalists.",
      target: "discovery",
      disposition: "share",
      required: 2,
      completed: ["ecosystem-a"],
    },
  };
  const before = structuredClone(contract);
  assert.deepEqual(surveyContractBrief(contract), {
    description: "Catalogue rare ecosystems for naturalists.",
    instruction: "Find matching discoveries and choose “Share with faction”.",
    progress: "1/2 sites recorded",
  });
  for (const [disposition, label] of [
    ["secret", "Keep secret"],
    ["sell", "Sell the chart"],
  ])
    assert.match(
      surveyContractBrief({
        ...contract,
        survey: { ...contract.survey, disposition },
      }).instruction,
      new RegExp(label),
    );
  assert.deepEqual(contract, before);
});

test("survey briefs distinguish expeditions and tolerate missing legacy metadata", () => {
  assert.equal(surveyContractBrief({ destination: "Harbor" }), null);
  assert.deepEqual(
    surveyContractBrief({ kind: "survey", title: "Survey the coast" }),
    {
      description: "Survey the coast",
      instruction: "Find and resolve matching discoveries.",
      progress: "0/1 sites recorded",
    },
  );
  assert.equal(
    surveyContractBrief({
      kind: "survey",
      survey: { target: "exploration", required: 3, completed: [] },
    }).instruction,
    "Complete shore expeditions at matching sites.",
  );
});

function offer(overrides = {}) {
  return createContractOffer({
    origin: {
      name: "Harbor",
      x: 0,
      y: 0,
      factions: [{ name: "First" }, { name: "Second" }],
    },
    index: 0,
    day: 2,
    serial: 7,
    destinations: ["Near", "Far"],
    cargoNames: ["tea", "silk"],
    getPort: (name) => ports[name],
    distanceBetween: (destination, origin) =>
      Math.hypot(destination.x - origin.x, destination.y - origin.y),
    ...overrides,
  });
}

test("createContractOffer builds cargo commissions and advances the serial", () => {
  assert.deepEqual(offer(), {
    offer: {
      id: "C7",
      origin: "Harbor",
      destination: "Near",
      title: "Cargo contract to Near",
      cargoName: "tea",
      cargoUnits: 4,
      urgent: false,
      perishable: false,
      reward: 31,
      influence: 5,
      faction: "First",
      estimatedDays: 1,
      estimatedWatches: 1,
      acceptedDay: null,
      deadline: null,
    },
    nextSerial: 8,
  });
});

test("createContractOffer builds courier work and selects local or guild sponsors", () => {
  const courier = offer({ index: 1, day: 0 }).offer;
  assert.equal(courier.title, "Urgent dispatch to Far");
  assert.equal(courier.cargoName, "sealed diplomatic pouch");
  assert.equal(courier.cargoUnits, 1);
  assert.equal(courier.reward, 58);
  assert.equal(courier.urgent, true);
  assert.equal(courier.faction, "Second");

  const guild = offer({
    origin: {
      name: PORT_NAMES.orvessaQuay,
      x: 0,
      y: 0,
      factions: [{ name: "Crown" }],
    },
    destinations: ["Far"],
  }).offer;
  assert.equal(guild.faction, FACTION_NAMES.syrrelwakeOarwrightPact);
  assert.equal(guild.influence, 8);
  assert.equal(guild.estimatedDays, 1);
});

test("contractOffersForPort reuses fresh caches and refreshes expired ones", () => {
  const cache = { refreshedDay: 5, offers: [{ id: "old" }] };
  // Boards refresh every CONTRACT_REFRESH_DAYS (one day of six watches, as
  // long as two of the old two-watch days).
  assert.equal(CONTRACT_REFRESH_DAYS, 1);
  assert.equal(
    contractOffersForPort({ cache, day: 5, createOffer: () => null }),
    cache,
  );
  assert.deepEqual(
    contractOffersForPort({
      cache,
      day: 6,
      offerCount: 1,
      createOffer: (index) => ({ id: index }),
    }),
    { refreshedDay: 6, offers: [{ id: 0 }] },
  );

  assert.deepEqual(
    contractOffersForPort({
      cache,
      day: 9,
      offerCount: 2,
      refreshDays: 4,
      createOffer: (index) => ({ id: index }),
    }),
    { refreshedDay: 9, offers: [{ id: 0 }, { id: 1 }] },
  );
  assert.deepEqual(
    contractOffersForPort({
      cache: null,
      day: 1,
      offerCount: 0,
      createOffer: () => null,
    }),
    { refreshedDay: 1, offers: [] },
  );
});

test("contractCargoCount sums cargo across active contracts", () => {
  assert.equal(contractCargoCount([]), 0);
  assert.equal(contractCargoCount([{ cargoUnits: 2 }, { cargoUnits: 3 }]), 5);
});

test("createContractOffer supports custom voyage estimates and single-faction ports", () => {
  const custom = offer({
    index: 1,
    day: 0,
    origin: {
      name: "Harbor",
      x: 0,
      y: 0,
      factions: [{ name: "Only Guild" }],
    },
    estimateDays: (distance, { origin, destination }) => {
      assert.equal(distance, 1000);
      assert.equal(origin.name, "Harbor");
      assert.equal(destination.name, "Far");
      return 9;
    },
  }).offer;

  assert.equal(custom.faction, "Only Guild");
  assert.equal(custom.estimatedDays, 9);
});

test("contract offer caches use default refresh and offer counts", () => {
  assert.deepEqual(
    contractOffersForPort({
      day: 12,
      createOffer: (index) => ({ id: `new-${index}` }),
    }),
    {
      refreshedDay: 12,
      offers: [{ id: "new-0" }, { id: "new-1" }, { id: "new-2" }],
    },
  );
});

test("survey contract catalogue has broad commission variety", () => {
  assert.ok(surveyContractThemeCount() >= 18);

  const titles = new Set(
    Array.from(
      { length: surveyContractThemeCount() },
      (_, day) =>
        createSurveyContractOffer({
          origin: { name: "Harbor", factions: [] },
          index: 2,
          day: day + 10,
          serial: 100 + day,
        }).offer.title,
    ),
  );
  assert.equal(titles.size, surveyContractThemeCount());
});

test("createSurveyContractOffer builds zero-hold exploration commissions", () => {
  const result = createSurveyContractOffer({
    origin: {
      name: PORT_NAMES.orvessaQuay,
      factions: [{ name: "Royal Navy" }, { name: "Free Keel Brotherhood" }],
    },
    index: 0,
    day: 1,
    serial: 12,
  });

  assert.equal(result.nextSerial, 13);
  assert.equal(result.offer.id, "S12");
  assert.equal(result.offer.kind, "survey");
  assert.equal(result.offer.cargoUnits, 0);
  assert.equal(result.offer.destination, null);
  assert.ok(result.offer.survey.required >= 1);
  assert.deepEqual(result.offer.survey.completed, []);
});

test("survey boards skip themes with no site left to count", () => {
  const origin = { name: "Harbor", factions: [] };
  const rotation = createSurveyContractOffer({
    origin,
    index: 2,
    day: 13,
    serial: 20,
  }).offer;
  const asked = [];
  const skipped = createSurveyContractOffer({
    origin,
    index: 2,
    day: 13,
    serial: 20,
    hasSites: (theme) => {
      asked.push(theme);
      return theme.key !== rotation.survey.key;
    },
  }).offer;
  assert.notEqual(skipped.survey.key, rotation.survey.key);
  assert.equal(asked[0].key, rotation.survey.key);
  assert.ok(asked.every((theme) => theme.required >= 1 && theme.target));
  // With every theme spent the board still posts the rotation's theme.
  const spent = createSurveyContractOffer({
    origin,
    index: 2,
    day: 13,
    serial: 20,
    hasSites: () => false,
  }).offer;
  assert.equal(spent.survey.key, rotation.survey.key);
});

test("surveyMatchingSites leaves out sites that can no longer count", () => {
  const contract = createSurveyContractOffer({
    origin: { name: "Harbor", factions: [] },
    index: 2,
    day: 13,
    serial: 20,
  }).offer;
  const sites = [
    { id: "a", faction: "Free Keel Brotherhood" },
    { id: "b", faction: "Free Keel Brotherhood" },
  ];
  assert.equal(surveyMatchingSites(contract, { discovery: sites }).length, 2);
  const handled = [];
  assert.deepEqual(
    surveyMatchingSites(
      contract,
      { discovery: sites },
      {
        handled: (site, target) => {
          handled.push(target);
          return site.id === "a";
        },
      },
    ).map((site) => site.id),
    ["b"],
  );
  assert.deepEqual(handled, ["discovery", "discovery"]);
});

test("surveyContractProgress completes matching discovery commissions once", () => {
  const contract = createSurveyContractOffer({
    origin: { name: "Harbor", factions: [] },
    index: 2,
    day: 13,
    serial: 20,
  }).offer;
  assert.equal(contract.survey.key, "free-keel-secret");

  const site = { id: "starfall", faction: "Free Keel Brotherhood" };
  assert.equal(
    surveyContractProgress(contract, {
      type: "discovery",
      site,
      disposition: "sell",
    }),
    null,
  );
  assert.deepEqual(
    surveyContractProgress(contract, {
      type: "discovery",
      site,
      disposition: "secret",
    }),
    { complete: true, completed: 1, required: 1 },
  );
  assert.equal(
    surveyContractProgress(contract, {
      type: "discovery",
      site,
      disposition: "secret",
    }),
    null,
  );
});

test("surveyContractProgress tracks multi-site exploration commissions", () => {
  const contract = createSurveyContractOffer({
    origin: { name: "Harbor", factions: [{ name: "Navy" }] },
    index: 2,
    day: 10,
    serial: 30,
  }).offer;
  assert.equal(contract.survey.key, "northern-chain");

  assert.equal(
    surveyContractProgress(contract, {
      type: "exploration",
      site: { id: "south", y: 900 },
    }),
    null,
  );
  assert.deepEqual(
    surveyContractProgress(contract, {
      type: "exploration",
      site: { id: "north-1", y: 700 },
    }),
    { complete: false, completed: 1, required: 3 },
  );
  assert.deepEqual(
    surveyContractProgress(contract, {
      type: "exploration",
      site: { id: "north-2", y: 650 },
    }),
    { complete: false, completed: 2, required: 3 },
  );
  assert.deepEqual(
    surveyContractProgress(contract, {
      type: "exploration",
      site: { id: "north-3", y: 500 },
    }),
    { complete: true, completed: 3, required: 3 },
  );
});

test("surveyContractProgress matches named passage, reef, and mineral objectives", () => {
  const glasswater = createSurveyContractOffer({
    origin: { name: "Harbor", factions: [] },
    index: 2,
    day: 11,
    serial: 40,
  }).offer;
  assert.equal(glasswater.survey.key, "glasswater-passage");
  assert.equal(glasswater.faction, "Chartmakers’ Hall");
  assert.deepEqual(
    surveyContractProgress(glasswater, {
      type: "discovery",
      disposition: "share",
      site: {
        id: "glass",
        route: {
          origin: PORT_NAMES.velquorin,
          destination: PORT_NAMES.mirravel,
        },
      },
    }),
    { complete: true, completed: 1, required: 1 },
  );

  const reef = createSurveyContractOffer({
    origin: { name: "Harbor", factions: [] },
    index: 2,
    day: 12,
    serial: 41,
  }).offer;
  assert.equal(reef.survey.key, "navy-reefs");
  assert.deepEqual(
    surveyContractProgress(reef, {
      type: "exploration",
      site: { id: "reef-1", hazards: "Hidden reefs, sudden squalls" },
    }),
    { complete: false, completed: 1, required: 2 },
  );

  const minerals = createSurveyContractOffer({
    origin: { name: "Harbor", factions: [] },
    index: 2,
    day: 14,
    serial: 42,
  }).offer;
  assert.equal(minerals.survey.key, "deep-delvers-minerals");
  assert.deepEqual(
    surveyContractProgress(minerals, {
      type: "discovery",
      disposition: "share",
      site: { id: "ore", route: { good: "ore" } },
    }),
    { complete: true, completed: 1, required: 1 },
  );
});

test("surveyContractProgress ignores malformed contracts and unknown themes", () => {
  assert.equal(surveyContractProgress(null, { site: { id: "x" } }), null);
  assert.equal(
    surveyContractProgress({ kind: "cargo" }, { site: { id: "x" } }),
    null,
  );
  assert.equal(
    surveyContractProgress({ kind: "survey", survey: {} }, null),
    null,
  );
  assert.equal(
    surveyContractProgress(
      {
        kind: "survey",
        survey: { key: "missing", target: "exploration", completed: [] },
      },
      { type: "exploration", site: { id: "x" } },
    ),
    null,
  );
});

test("survey objective matchers cover fallback route and description branches", () => {
  const glassByOrigin = createSurveyContractOffer({
    origin: { name: "Harbor", factions: [] },
    index: 2,
    day: 11,
    serial: 50,
  }).offer;
  assert.deepEqual(
    surveyContractProgress(glassByOrigin, {
      type: "discovery",
      disposition: "share",
      site: {
        id: "glass-origin",
        route: { origin: PORT_NAMES.mirravel, destination: "Pearlstrand" },
      },
    }),
    { complete: true, completed: 1, required: 1 },
  );

  const glassByBenefit = createSurveyContractOffer({
    origin: { name: "Harbor", factions: [] },
    index: 2,
    day: 11,
    serial: 51,
  }).offer;
  assert.deepEqual(
    surveyContractProgress(glassByBenefit, {
      type: "discovery",
      disposition: "share",
      site: {
        id: "glass-benefit",
        benefit: `Safer ${PORT_NAMES.mirravel} passage.`,
      },
    }),
    { complete: true, completed: 1, required: 1 },
  );

  const mineralsByFaction = createSurveyContractOffer({
    origin: { name: "Harbor", factions: [] },
    index: 2,
    day: 14,
    serial: 52,
  }).offer;
  assert.deepEqual(
    surveyContractProgress(mineralsByFaction, {
      type: "discovery",
      disposition: "share",
      site: { id: "delver", faction: "Deep Delvers’ Union" },
    }),
    { complete: true, completed: 1, required: 1 },
  );

  const mineralsByType = createSurveyContractOffer({
    origin: { name: "Harbor", factions: [] },
    index: 2,
    day: 14,
    serial: 53,
  }).offer;
  assert.deepEqual(
    surveyContractProgress(mineralsByType, {
      type: "discovery",
      disposition: "share",
      site: { id: "deposit", type: "Hidden resource deposit" },
    }),
    { complete: true, completed: 1, required: 1 },
  );
});

test("survey contracts cover sponsor and nonmatching progress branches", () => {
  const freeKeel = createSurveyContractOffer({
    origin: { name: "Harbor" },
    index: 2,
    day: 13,
    serial: 60,
  }).offer;
  assert.equal(freeKeel.faction, "Free Keel Brotherhood");

  const northern = createSurveyContractOffer({
    origin: { name: "Harbor", factions: [{ name: "Surveyors" }] },
    index: 2,
    day: 10,
    serial: 61,
  }).offer;
  assert.equal(
    surveyContractProgress(northern, {
      type: "discovery",
      site: { id: "wrong-type", y: 500 },
    }),
    null,
  );

  assert.equal(
    surveyContractProgress(
      {
        kind: "survey",
        survey: {
          key: "northern-chain",
          target: "exploration",
          completed: ["north"],
        },
      },
      { type: "exploration", site: { id: "north", y: 500 } },
    ),
    null,
  );
});

test("urgent dispatches trade a premium for a tighter deadline", () => {
  const urgent = offer({ index: 1, day: 0 }).offer;
  const cargo = offer({ index: 0, day: 1 }).offer;
  assert.equal(cargo.urgent, false);
  assert.equal(cargo.perishable, false);
  assert.equal(contractDeadlineSlack(urgent), URGENT_DEADLINE_SLACK);
  assert.equal(contractDeadlineSlack(cargo), STANDARD_DEADLINE_SLACK);
  assert.ok(URGENT_DEADLINE_SLACK < STANDARD_DEADLINE_SLACK);
  // Deadlines count watches (the brisk share of the estimate plus slack)
  // and round up to a six-watch day: 7 watches → 5, plus 1 or 2 slack.
  assert.equal(contractDeadline({ estimatedWatches: 7, urgent: true }, 10), 11);
  assert.equal(contractDeadline({ estimatedWatches: 7 }, 10), 12);
  // 5 → 4 watches, plus 2 slack → 1 day; 14 → 10, plus 2 → 2 days.
  assert.equal(contractDeadline({ estimatedWatches: 5 }, 10), 11);
  assert.equal(contractDeadline({ estimatedWatches: 14 }, 10), 12);
  assert.equal(
    contractDeadline({ estimatedWatches: 7, estimatedDays: 9 }, 10),
    12,
    "watch estimates take precedence",
  );
  assert.equal(contractDeadline({ estimatedWatches: -2 }, 10), 11);
  const watched = offer({ index: 0, day: 0, estimateWatches: () => 6 }).offer;
  assert.equal(watched.estimatedWatches, 6);
});

test("contract deadlines tolerate legacy and malformed offers", () => {
  // Saved offers from before the urgent flag take the standard slack.
  // Two days are twelve watches: 9 brisk watches plus 2 slack → 2 days.
  assert.equal(contractDeadline({ estimatedDays: 2 }, 1), 3);
  assert.equal(contractDeadline({ estimatedDays: "x" }, 1), 2);
  assert.equal(contractDeadline({ estimatedDays: -3 }, 1), 2);
  assert.equal(contractDeadlineSlack(null), STANDARD_DEADLINE_SLACK);
});

test("contracts lapse only after the late-delivery grace period", () => {
  const contract = { destination: "Far", deadline: 6 };
  assert.equal(isContractLapsed(contract, 6 + LATE_DELIVERY_GRACE_DAYS), false);
  assert.equal(isContractLapsed(contract, 7 + LATE_DELIVERY_GRACE_DAYS), true);
  // An urgent dispatch has no grace: a day late is too late.
  const urgent = { ...contract, urgent: true };
  assert.equal(lateDeliveryGraceDays(urgent), 0);
  assert.equal(isContractLapsed(urgent, 6), false);
  assert.equal(isContractLapsed(urgent, 7), true);
  assert.equal(isContractLapsed({ destination: "Far" }, 99), false);
  assert.equal(isContractLapsed(null, 99), false);
});

test("docking at a contract's destination never lapses it", () => {
  const contract = { destination: "Far", deadline: 6 };
  assert.equal(isContractLapsed(contract, 20, "Far"), false);
  assert.equal(isContractLapsed(contract, 20, "Near"), true);
  const survey = { kind: "survey", destination: "Far", deadline: 6 };
  assert.equal(isContractLapsed(survey, 20, "Far"), true);
});

test("perishable consignments pay a premium for no slack and no grace", () => {
  // Day 0 at a six-letter port: (0 * 2 + 0 + 6) % 3 === 0 marks it perishable.
  const fresh = offer({ index: 0, day: 0 }).offer;
  assert.equal(fresh.perishable, true);
  assert.equal(fresh.urgent, false);
  assert.equal(fresh.title, "Perishable consignment to Near");
  assert.equal(fresh.cargoName, "fresh tea");
  // Given goods that really spoil, a perishable carries one of those
  // instead, while ordinary cargo keeps the ordinary names.
  const spoiling = { perishableCargoNames: ["oysters", "plums"] };
  assert.equal(
    offer({ index: 0, day: 0, ...spoiling }).offer.cargoName,
    "oysters",
  );
  assert.equal(offer({ index: 2, day: 0, ...spoiling }).offer.cargoName, "tea");
  assert.equal(
    fresh.reward,
    commissionReward({
      distance: 100,
      cargoUnits: fresh.cargoUnits,
      perishable: true,
    }),
  );
  assert.ok(
    fresh.reward >
      commissionReward({ distance: 100, cargoUnits: fresh.cargoUnits }),
  );
  assert.equal(contractDeadlineSlack(fresh), PERISHABLE_DEADLINE_SLACK);
  assert.equal(lateDeliveryGraceDays(fresh), 0);
  // The window is 40% of the cruising estimate with no slack, rounded up to
  // the end of a day: 20 watches → 8 → day 12; 5 → 2 → day 11.
  assert.equal(
    contractDeadline({ estimatedWatches: 20, perishable: true }, 10),
    12,
  );
  assert.equal(
    contractDeadline({ estimatedWatches: 5, perishable: true }, 10),
    11,
  );
  assert.equal(contractDeadline({ estimatedWatches: 20 }, 10), 13);
  // A day late is already too late.
  const accepted = { ...fresh, deadline: 6 };
  assert.equal(isContractLapsed(accepted, 6), false);
  assert.equal(isContractLapsed(accepted, 7), true);
  // Couriers are never perishable, and about a third of cargo work is.
  assert.equal(offer({ index: 1, day: 0 }).offer.perishable, false);
  const cargo = Array.from(
    { length: 30 },
    (_, day) => offer({ index: 0, day }).offer,
  );
  const perishable = cargo.filter((item) => item.perishable).length;
  assert.equal(perishable, 10);
});

test("commission pay scales with distance and cargo and ignores bad input", () => {
  assert.equal(commissionReward({}), 16);
  assert.equal(commissionReward({ distance: 1000, cargoUnits: 2 }), 47);
  assert.equal(
    commissionReward({ distance: 1000, cargoUnits: 1, courier: true }),
    58,
  );
  assert.equal(
    commissionReward({ distance: 1000, cargoUnits: 2, perishable: true }),
    Math.round((16 + 25 + 6) * PERISHABLE_REWARD_PREMIUM),
  );
  assert.equal(commissionReward({ distance: -50, cargoUnits: "x" }), 16);
  assert.equal(lateDeliveryGraceDays(null), LATE_DELIVERY_GRACE_DAYS);
});

test("the next delivery is the soonest deadline bound elsewhere", () => {
  const contracts = [
    { destination: "Mirelune", deadline: 6 },
    { destination: "Drazh Ovek", deadline: 4 },
    { destination: "Orvessa Quay", deadline: 2 },
    { destination: null, deadline: 1, kind: "survey" },
    { destination: "Thrymmor" },
    { destination: "Kavren Quay", deadline: 4 },
  ];
  assert.equal(
    nextContractDestination(contracts, "Orvessa Quay"),
    "Drazh Ovek",
  );
  assert.equal(nextContractDestination(contracts), "Orvessa Quay");
  assert.equal(
    nextContractDestination([{ destination: "Thrymmor" }], "Mirelune"),
    "Thrymmor",
  );
  assert.equal(nextContractDestination([], "Mirelune"), null);
  assert.equal(nextContractDestination(), null);
  assert.equal(nextContractDestination([null], "Mirelune"), null);
});

test("delivery deadlines assume a brisker pace than the shown estimate; surveys do not", () => {
  assert.ok(Math.abs(CONTRACT_ESTIMATE_SHARE - 0.5 / 0.7) < 1e-12);
  // A 13-watch passage: deliveries get ceil(9.29) = 10 watches plus 2 slack
  // (day 12); survey work keeps all 13 plus 2 (day 13).
  assert.equal(contractDeadline({ estimatedWatches: 13 }, 10), 12);
  assert.equal(
    contractDeadline({ estimatedWatches: 13, kind: "survey" }, 10),
    13,
  );
  // Never shorter than a perishable window, never longer than before.
  for (const watches of [1, 2, 3, 6, 9, 20]) {
    const standard = contractDeadline({ estimatedWatches: watches }, 0);
    assert.ok(
      standard >=
        contractDeadline({ estimatedWatches: watches, perishable: true }, 0),
    );
    assert.ok(standard <= Math.ceil((watches + 2) / 6));
  }
});

test("a new captain's commissions carry two extra watches", () => {
  // 3 brisk watches plus 2 slack fit in a day; two more watches spill over.
  const offer = { estimatedWatches: 4, kind: "delivery" };
  const ordinary = contractDeadline(offer, 3);
  assert.equal(contractDeadline(offer, 3, { newCaptain: true }), ordinary + 1);
  assert.equal(contractDeadline(offer, 3, { newCaptain: false }), ordinary);
});

test("guild boards list urgent dispatches first and keep the posted order otherwise", () => {
  const board = [
    { id: "a" },
    { id: "b", urgent: true },
    { id: "c", perishable: true },
    { id: "d", urgent: true },
    { id: "e", urgent: false },
  ];
  assert.deepEqual(
    contractsByUrgency(board).map((contract) => contract.id),
    ["b", "d", "a", "c", "e"],
  );
  assert.deepEqual(
    board.map((contract) => contract.id),
    ["a", "b", "c", "d", "e"],
    "the board itself is not reordered",
  );
  assert.deepEqual(contractsByUrgency([]), []);
  assert.deepEqual(contractsByUrgency(), []);
  assert.deepEqual(contractsByUrgency([null, { id: "u", urgent: true }]), [
    { id: "u", urgent: true },
    null,
  ]);
});

test("ledger time-left label never shows negative days", () => {
  const cargo = { deadline: 4 };
  assert.equal(contractTimeLeftLabel(cargo, 1), "3 days remain");
  assert.equal(contractTimeLeftLabel(cargo, 3), "1 day remains");
  assert.equal(contractTimeLeftLabel(cargo, 4), "Due today");
  assert.equal(
    contractTimeLeftLabel(cargo, 5),
    "1 day overdue · late pay through Day 5",
  );
  assert.equal(contractTimeLeftLabel(cargo, 7), "3 days overdue · lapsed");
  assert.equal(
    contractTimeLeftLabel({ deadline: 4, urgent: true }, 5),
    "1 day overdue · lapsed",
  );
  assert.equal(contractTimeLeftLabel({}, 5), "");
  assert.equal(contractTimeLeftLabel(null, 5), "");
});

test("delivery schedules flag commissions no order of passages can make", () => {
  const legs = { "A:B": 2, "A:C": 1, "B:C": 2, "C:B": 2 };
  const travelDays = (from, to) => legs[`${from}:${to}`] ?? 9;
  const kavren = { title: "Kavren", destination: "B", deadline: 5 };
  const orvessa = { title: "Orvessa", destination: "C", deadline: 5 };
  const clash = deliveryScheduleConflict({
    origin: "A",
    day: 3,
    contracts: [kavren, orvessa],
    travelDays,
  });
  assert.equal(clash.late.length, 1);
  assert.equal(clash.order.length, 2);
  // A later deadline leaves room for both in the right order.
  assert.equal(
    deliveryScheduleConflict({
      origin: "A",
      day: 3,
      contracts: [kavren, { ...orvessa, deadline: 7 }],
      travelDays,
    }),
    null,
  );
  // Commissions to the port in hand, or without deadlines, cost no passage.
  assert.equal(
    deliveryScheduleConflict({
      origin: "B",
      day: 3,
      contracts: [kavren, { ...kavren, title: "Again" }, { destination: "C" }],
      travelDays,
    }),
    null,
  );
  assert.equal(
    deliveryScheduleConflict({ origin: "A", day: 1, travelDays }),
    null,
  );
  assert.equal(
    deliveryScheduleConflict({
      origin: "A",
      day: "x",
      contracts: [kavren, orvessa],
      travelDays: () => "bad",
    }),
    null,
  );
});

test("survey commissions list the sites that would still count", () => {
  const survey = (key, target, completed = []) => ({
    kind: "survey",
    survey: { key, target, completed },
  });
  const exploration = [{ id: "north", y: 200 }, { id: "south", y: 1200 }, null];
  const discovery = [
    { id: "lane", route: { destination: PORT_NAMES.mirravel } },
    { id: "other", benefit: "nothing" },
  ];
  assert.deepEqual(
    surveyMatchingSites(survey("northern-chain", "exploration"), {
      exploration,
      discovery,
    }).map((site) => site.id),
    ["north"],
  );
  assert.deepEqual(
    surveyMatchingSites(survey("northern-chain", "exploration", ["north"]), {
      exploration,
    }),
    [],
  );
  assert.deepEqual(
    surveyMatchingSites(survey("glasswater-passage", "discovery"), {
      exploration,
      discovery,
    }).map((site) => site.id),
    ["lane"],
  );
  assert.deepEqual(surveyMatchingSites(survey("unknown", "discovery")), []);
  assert.deepEqual(surveyMatchingSites({ kind: "delivery" }), []);
  assert.deepEqual(
    surveyMatchingSites({
      kind: "survey",
      survey: { key: "northern-chain", target: "exploration" },
    }),
    [],
  );
});
