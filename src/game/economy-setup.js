import { PORT_NAMES } from "../names.js";
import { createEconomyState } from "../core/economy.js";
import { clamp } from "../core/math.js";
import { createRegionalState } from "../core/regional.js";
import { goods, ports, productionChains } from "../world-data.js";

// The starting economy: each port's demand bias and industries (read from its
// resources and imports), the regional production model, and the seeded
// scenario. Runs once for a new voyage; saves restore their own economy.
export function createEconomySetup(ctx) {
  const { game, generateScenario, mapSeed } = ctx;
  function initializeEconomy() {
    configurePortIndustries();
    game.economy = createEconomyState(ports, goods);
    game.regionalEconomy = createRegionalState(
      regionalPortSpecifications(),
      productionChains,
    );
    // Deliberately strong regional identities make trade intelligence useful.
    game.economy[PORT_NAMES.narthkel].iron.stock = 48;
    game.economy[PORT_NAMES.drazhOvek].iron.stock = 52;
    game.economy[PORT_NAMES.velquorin].silk.stock = 49;
    game.economy[PORT_NAMES.mirravel].spice.stock = 47;
    game.economy[PORT_NAMES.orvessaQuay].iron.stock = 15;
    game.economy[PORT_NAMES.kavrenQuay].silk.stock = 9;
    game.scenario = generateScenario(mapSeed);
  }

  function prosperityInfrastructure(port) {
    if (port.prosperity.includes("Very high") || port.prosperity === "Booming")
      return 2;
    if (port.prosperity === "High") return 1;
    if (port.prosperity.includes("Poor")) return 0;
    return 1;
  }

  function regionalPortSpecifications() {
    return ports.map((port) => {
      const resourceText = port.resources.join(" ").toLowerCase();
      return {
        name: port.name,
        infrastructure: prosperityInfrastructure(port),
        labor: clamp(0.65 + port.population / 120000, 0.7, 1.35),
        population: port.population,
        extractiveGoods: Object.entries(goods)
          .filter(([, good]) =>
            good.terms.some((term) => resourceText.includes(term)),
          )
          .map(([key]) => key)
          .filter((key) => !goods[key].processed),
      };
    });
  }

  function portTradeText(port) {
    return [...port.resources, ...port.exports, ...port.imports]
      .join(" ")
      .toLowerCase();
  }

  function configurePortIndustries() {
    for (const port of ports) {
      const text = portTradeText(port);
      for (const [key, good] of Object.entries(goods)) {
        if (port.bias[key]) continue;
        const locallyNamed = good.terms.some((term) => text.includes(term));
        const imported = port.imports.some((item) =>
          good.terms.some((term) => item.toLowerCase().includes(term)),
        );
        port.bias[key] = imported ? 1.28 : locallyNamed ? 0.78 : 1.04;
      }
      port.industries = Object.fromEntries(
        productionChains.map((chain) => {
          const outputTerms = Object.keys(chain.outputs).flatMap(
            (key) => goods[key].terms,
          );
          const inputTerms = Object.keys(chain.inputs).flatMap(
            (key) => goods[key].terms,
          );
          const outputMatch = outputTerms.some((term) => text.includes(term));
          const inputMatch = inputTerms.some((term) => text.includes(term));
          return [chain.id, outputMatch ? 1.25 : inputMatch ? 0.7 : 0.18];
        }),
      );
    }
  }

  function initializeCargoState() {
    for (const key of Object.keys(goods)) {
      game.cargo[key] = 0;
      game.cargoCost[key] = [];
    }
    game.cargoLots = [];
  }

  return {
    initializeCargoState,
    initializeEconomy,
    regionalPortSpecifications,
  };
}
