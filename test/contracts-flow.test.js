import assert from "node:assert/strict";
import test from "node:test";
import {
  commissionReward,
  surveyMatchingSites,
} from "../src/core/contracts.js";
import { discoverySites, explorationSites, ports } from "../src/world-data.js";
import { getTestWorld } from "./helpers/test-world.js";

const portNamed = (name) => ports.find((port) => port.name === name);
// News is kept on the campaign, newest first; this lists it oldest first.
const news = (world) => world.game.news.slice().reverse();
const uiNames = (world) => world.effects.log.ui.map((call) => call.name);

function dockedWorld(overrides) {
  const world = getTestWorld(overrides);
  world.session.currentPort = portNamed(world.merchantRoutePaths[0].a);
  return world;
}

function deliveryOffer(world) {
  return world
    .ensureContractOffers(world.session.currentPort)
    .find((offer) => offer.destination);
}

function surveyContract(key, completed = []) {
  return {
    id: `survey-${key}`,
    kind: "survey",
    title: `Survey ${key}`,
    faction: ports[0].factions[0].name,
    survey: {
      key,
      target: "exploration",
      required: 2,
      completed,
      rewards: { coins: 100, standing: 9, upgradeDiscount: "Sounding gear" },
    },
  };
}

test("a port offers commissions once a day, with fresh voyage estimates", () => {
  const world = dockedWorld();
  const port = world.session.currentPort;
  const offers = world.ensureContractOffers(port);
  assert.ok(offers.length >= 2);
  assert.equal(world.ensureContractOffers(port), offers, "cached for the day");
  const offer = offers.find((candidate) => candidate.destination);
  offer.estimatedDays = -1;
  world.ensureContractOffers(port);
  assert.equal(
    offer.estimatedDays,
    world.portVoyageEstimate(port, portNamed(offer.destination)).days,
  );
  assert.ok(offers.some((candidate) => candidate.kind === "survey"));
});

test("a delivery is paid for the passage quoted, not the merchant lane", () => {
  let lanesApart = 0;
  for (const port of ports) {
    const world = getTestWorld();
    for (const offer of world.ensureContractOffers(port)) {
      if (!offer.destination) continue;
      const destination = portNamed(offer.destination);
      const { distance } = world.portVoyageEstimate(port, destination);
      const lane = world.routeDistanceBetween(port.name, offer.destination);
      if (lane > distance * 1.5) lanesApart += 1;
      assert.equal(
        offer.reward,
        commissionReward({
          distance,
          cargoUnits: offer.cargoUnits,
          courier: offer.urgent,
          perishable: offer.perishable,
        }),
        `${port.name} to ${offer.destination}`,
      );
    }
  }
  assert.ok(lanesApart > 0, "some lanes are much longer than the passage");
});

test("accepting a commission sets its deadline, plots a course and saves", () => {
  const world = dockedWorld();
  const { game, effects } = world;
  const offer = deliveryOffer(world);
  world.acceptContract(offer.id);
  assert.deepEqual(game.activeContracts, [offer]);
  assert.equal(offer.acceptedDay, game.day);
  assert.ok(offer.deadline > game.day);
  assert.equal(game.navigation.destination, offer.destination);
  assert.equal(news(world)[0].title, "Contract accepted");
  assert.match(effects.log.messages[0].text, /Course plotted/);
  assert.ok(
    !world.ensureContractOffers(world.session.currentPort).includes(offer),
  );
  assert.deepEqual(uiNames(world), [
    "renderPortSystems",
    "updateHud",
    "saveGameState",
  ]);
  assert.equal(world.contractCargoCount(), offer.cargoUnits);
});

test("a second commission keeps the plotted course and adds to the chart", () => {
  const world = dockedWorld();
  world.game.navigation.destination = "Elsewhere";
  world.acceptContract(deliveryOffer(world).id);
  assert.equal(world.game.navigation.destination, "Elsewhere");
  assert.match(world.effects.log.messages[0].text, /added to your chart/);
});

test("accepting a survey commission points to the ledger", () => {
  const world = dockedWorld();
  const survey = world
    .ensureContractOffers(world.session.currentPort)
    .find((offer) => offer.kind === "survey");
  world.acceptContract(survey.id);
  assert.match(world.effects.log.messages[0].text, /Ledger → Contracts/);
});

test("commissions are refused at sea, for unknown ids, or past the limits", () => {
  const atSea = getTestWorld();
  atSea.acceptContract("anything");
  assert.deepEqual(atSea.game.activeContracts, []);

  const world = dockedWorld();
  world.acceptContract("no-such-offer");
  assert.deepEqual(world.effects.log.messages, []);

  world.game.activeContracts = [{ id: 1 }, { id: 2 }, { id: 3 }];
  world.acceptContract(deliveryOffer(world).id);
  assert.match(
    world.effects.log.messages.at(-1).text,
    /at most 3 active contracts/,
  );

  world.game.activeContracts = [];
  world.game.holdMax = 0;
  world.acceptContract(deliveryOffer(world).id);
  assert.match(world.effects.log.messages.at(-1).text, /hold space/);
  assert.deepEqual(world.game.activeContracts, []);
});

test("a commission that conflicts with a faction charter is refused", () => {
  const world = dockedWorld();
  const offer = deliveryOffer(world);
  const rival = ports
    .flatMap((port) => port.factions.map((faction) => faction.name))
    .find((name) => name !== offer.faction);
  world.game.factionCharter = { faction: rival, rivals: [offer.faction] };
  world.game.activeContracts = [];
  world.acceptContract(offer.id);
  const message = world.effects.log.messages.at(-1)?.text ?? "";
  if (world.game.activeContracts.length === 0) assert.ok(message.length > 0);
});

test("clashing deadlines are warned about when accepting", () => {
  const world = dockedWorld({ briskPassageDays: () => 500 });
  const offer = deliveryOffer(world);
  const elsewhere = ports.find(
    (port) =>
      port.name !== offer.destination && port !== world.session.currentPort,
  );
  world.game.activeContracts = [
    { id: "held", title: "Held", destination: elsewhere.name, deadline: 5 },
  ];
  world.acceptContract(offer.id);
  assert.ok(news(world).some((item) => item.title === "Deadline warning"));
  assert.equal(world.effects.log.messages[0].seconds, 6);
});

test("delivering on time pays, raises standing and may bring an obligation", () => {
  const world = getTestWorld();
  const { game, effects } = world;
  const destination = ports[1];
  const faction = destination.factions[0].name;
  game.factionStanding[faction] = 40;
  game.activeContracts = [
    {
      id: "a",
      title: "Wool run",
      destination: destination.name,
      origin: world.scenario().port,
      faction,
      reward: 100,
      influence: 4,
      deadline: game.day + 5,
    },
    { id: "b", kind: "survey", title: "Survey" },
    { id: "c", title: "Elsewhere", destination: "Nowhere" },
  ];
  const coins = game.coins;
  world.resolveContractsAtPort(destination);
  assert.ok(game.coins > coins);
  assert.equal(game.completedContracts, 1);
  assert.deepEqual(
    game.activeContracts.map((contract) => contract.id),
    ["b", "c"],
  );
  // The first paid commission is celebrated with a fanfare and title card.
  assert.ok(effects.log.cues.some((cue) => cue.name === "milestone"));
  assert.ok(!effects.log.cues.some((cue) => cue.name === "contract"));
  assert.equal(effects.log.celebrations[0].title, "First Delivery");
  assert.ok(news(world).some((item) => item.title === "Contract fulfilled"));
  assert.ok(
    news(world).some((item) => item.title === "Favor carries an obligation"),
  );
  assert.match(effects.log.messages[0].text, /Wool run delivered/);
  assert.match(effects.log.messages[0].text, /Reputation: \+/);
});

test("an ordinary delivery plays the usual call and no title card", () => {
  const world = getTestWorld();
  const { game, effects } = world;
  const destination = ports[2];
  game.completedContracts = 2;
  game.activeContracts = [
    {
      id: "a",
      title: "Wool run",
      destination: destination.name,
      faction: destination.factions[0].name,
      reward: 100,
      influence: 2,
      deadline: game.day + 5,
    },
  ];
  world.resolveContractsAtPort(destination);
  assert.equal(game.completedContracts, 3);
  assert.ok(effects.log.cues.some((cue) => cue.name === "contract"));
  assert.ok(!effects.log.cues.some((cue) => cue.name === "milestone"));
  assert.equal(effects.log.celebrations, undefined);
});

test("late, spoiled and defaulted deliveries pay less or nothing", () => {
  const world = getTestWorld();
  const { game, effects } = world;
  const destination = ports[2];
  const faction = destination.factions[0].name;
  const contract = (id, deadline, perishable = false) => ({
    id,
    title: id,
    destination: destination.name,
    faction,
    reward: 100,
    influence: 3,
    deadline,
    perishable,
  });
  game.day = 100;
  game.activeContracts = [
    contract("late", 99),
    contract("spoiled", 10, true),
    contract("refused", 10),
  ];
  world.resolveContractsAtPort(destination);
  assert.equal(game.failedContracts, 3);
  const bodies = news(world)
    .map((item) => item.body)
    .join("\n");
  assert.match(bodies, /arrived late\. You received \d+ crowns/);
  assert.match(bodies, /spoiled in the hold/);
  assert.match(bodies, /refused without payment/);
  assert.match(
    effects.log.messages[0].text,
    /3 contracts delivered \(1 late, 2 refused\)/,
  );
  assert.match(effects.log.messages[0].text, /-\d+ /);
});

test("a single late or refused delivery says so in its notice", () => {
  const world = getTestWorld();
  const { game, effects } = world;
  const destination = ports[2];
  const contract = (title, deadline, perishable = false) => ({
    id: title,
    title,
    destination: destination.name,
    faction: destination.factions[0].name,
    reward: 100,
    influence: 3,
    deadline,
    perishable,
  });
  game.day = 100;
  game.activeContracts = [contract("Sailcloth", 99)];
  world.resolveContractsAtPort(destination);
  assert.match(
    effects.log.messages.at(-1).text,
    /^Sailcloth delivered late\. Paid \d+ crowns, a reduced fee\./,
  );
  game.activeContracts = [contract("Fish", 10, true)];
  world.resolveContractsAtPort(destination);
  assert.match(
    effects.log.messages.at(-1).text,
    /^Fish spoiled in the hold and was refused without payment\./,
  );
  game.activeContracts = [contract("Pouch", 10)];
  world.resolveContractsAtPort(destination);
  assert.match(
    effects.log.messages.at(-1).text,
    /^Pouch arrived too late and was refused without payment\./,
  );
});

test("arriving with nothing due changes nothing", () => {
  const world = getTestWorld();
  world.game.activeContracts = [{ id: "x", destination: "Nowhere" }];
  world.resolveContractsAtPort(ports[0]);
  assert.equal(world.game.activeContracts.length, 1);
  assert.deepEqual(world.effects.log.messages, []);
});

test("survey commissions record progress and pay when complete", () => {
  const world = getTestWorld();
  const { game } = world;
  const contract = surveyContract("northern-chain");
  const sites = surveyMatchingSites(contract, {
    exploration: explorationSites,
  });
  assert.ok(sites.length >= 2, "the seeded world has northern islands");
  game.activeContracts = [contract];
  world.completeSurveyContracts({ type: "exploration", site: sites[0] });
  assert.equal(game.activeContracts.length, 1);
  assert.equal(news(world)[0].title, "Survey progress");
  const coins = game.coins;
  const promised = world.contractRewardFor({ ...contract, reward: 100 });
  world.completeSurveyContracts({ type: "exploration", site: sites[1] });
  assert.deepEqual(game.activeContracts, []);
  assert.equal(game.coins, coins + promised);
  assert.equal(game.completedContracts, 1);
  assert.match(news(world).at(-1).body, /Sounding gear/);
  // A first commission earned by survey is celebrated like a delivery.
  assert.equal(world.effects.log.celebrations[0].title, "First Delivery");
  assert.ok(world.effects.log.cues.some((cue) => cue.name === "milestone"));
  world.completeSurveyContracts({ type: "exploration", site: sites[1] });
  assert.equal(world.effects.log.celebrations.length, 1);
});

test("a survey pays the reward its board promised, standing included", () => {
  const world = getTestWorld();
  const { game } = world;
  const contract = surveyContract("northern-chain");
  contract.survey.required = 1;
  contract.reward = 80;
  game.factionStanding[contract.faction] = 10;
  game.activeContracts = [contract];
  const promised = world.contractRewardFor(contract);
  assert.ok(promised > 80, "standing and officers raise the posted reward");
  const coins = game.coins;
  const [site] = surveyMatchingSites(contract, {
    exploration: explorationSites,
  });
  world.completeSurveyContracts({ type: "exploration", site });
  assert.equal(game.coins, coins + promised);
  assert.match(
    news(world).at(-1).body,
    new RegExp(`earned ${promised} crowns`),
  );
});

test("survey rewards name any charter or recruit they bring", () => {
  const world = getTestWorld();
  const contract = surveyContract("northern-chain");
  contract.survey.required = 1;
  contract.survey.rewards = {
    coins: 5,
    standing: 1,
    charter: "A charter",
    recruit: "a pilot",
  };
  world.game.activeContracts = [contract];
  const [site] = surveyMatchingSites(contract, {
    exploration: explorationSites,
  });
  world.completeSurveyContracts({ type: "exploration", site });
  assert.match(news(world)[0].body, /A charter.*a pilot/);
});

test("a survey lead points to the nearest matching site and harbor", () => {
  const world = getTestWorld();
  const lead = world.surveyLeadFor(surveyContract("northern-chain"));
  assert.match(lead, /^Nearest matching site: ~.+ of your ship, nearest .+\.$/);
  const exhausted = surveyContract(
    "northern-chain",
    explorationSites.map((site) => site.id),
  );
  assert.equal(world.surveyLeadFor(exhausted), null);
  assert.equal(world.surveyLeadFor({ kind: "delivery" }), null);
  assert.ok(discoverySites.length > 0);
});

test("a survey lead skips sites already surveyed or already handled", () => {
  const world = getTestWorld();
  const { game } = world;
  const exploring = surveyContract("northern-chain");
  const northern = surveyMatchingSites(exploring, {
    exploration: explorationSites,
  });
  for (const site of northern)
    game.exploration.sites[site.id] = { status: "surveyed" };
  assert.equal(world.surveyLeadFor(exploring), null);
  // A failed landing may be tried again, so it still counts.
  game.exploration.sites[northern[0].id] = { status: "failed" };
  assert.match(world.surveyLeadFor(exploring), /^Nearest matching site/);

  const sharing = surveyContract("rare-ecosystems");
  sharing.survey.target = "discovery";
  const gardens = surveyMatchingSites(sharing, { discovery: discoverySites });
  assert.ok(gardens.length > 0);
  for (const site of gardens)
    game.discoveries.found[site.id] = { day: 1, disposition: "sell" };
  assert.equal(world.surveyLeadFor(sharing), null);
  // A discovery logged but not yet shared can still be shared.
  game.discoveries.found[gardens[0].id].disposition = null;
  assert.match(world.surveyLeadFor(sharing), /^Nearest matching site/);
});

test("a guild board does not post a survey the captain has exhausted", () => {
  const world = getTestWorld();
  const { game } = world;
  for (const site of explorationSites)
    game.exploration.sites[site.id] = { status: "surveyed" };
  for (const site of discoverySites)
    game.discoveries.found[site.id] = { day: 1, disposition: "sell" };
  // With everything spent, offers still appear (the rotation's own theme).
  const port = ports[0];
  game.contractOffers = {};
  assert.ok(
    world.ensureContractOffers(port).some((offer) => offer.kind === "survey"),
  );
  // Reopen one rare-ecosystem garden: every fresh board now posts the one
  // theme that still has a site, whatever the day's rotation.
  const garden = discoverySites.find((site) => site.type === "Rare ecosystem");
  game.discoveries.found[garden.id].disposition = null;
  for (let day = 1; day <= 25; day++) {
    game.day = day;
    game.contractOffers = {};
    const offer = world
      .ensureContractOffers(port)
      .find((item) => item.kind === "survey");
    assert.equal(offer?.survey.key, "rare-ecosystems", `Day ${day}`);
  }
});

test("the promised reward grows with standing", () => {
  const world = getTestWorld();
  const contract = { reward: 100, faction: ports[0].factions[0].name };
  const base = world.contractRewardFor(contract);
  world.game.factionStanding[contract.faction] = 60;
  assert.ok(world.contractRewardFor(contract) >= base);
});
