import { PORT_NAMES } from "../names.js";

export const contractRoutes = {
  [PORT_NAMES.orvessaQuay]: [
    PORT_NAMES.narthkel,
    PORT_NAMES.mirelune,
    PORT_NAMES.drazhOvek,
  ],
  [PORT_NAMES.narthkel]: [
    PORT_NAMES.orvessaQuay,
    PORT_NAMES.velquorin,
    PORT_NAMES.mirelune,
  ],
  [PORT_NAMES.velquorin]: [
    PORT_NAMES.narthkel,
    PORT_NAMES.mirravel,
    PORT_NAMES.orvessaQuay,
  ],
  [PORT_NAMES.mirravel]: [
    PORT_NAMES.velquorin,
    PORT_NAMES.kavrenQuay,
    PORT_NAMES.drazhOvek,
  ],
  [PORT_NAMES.drazhOvek]: [
    PORT_NAMES.orvessaQuay,
    PORT_NAMES.kavrenQuay,
    PORT_NAMES.thrymmor,
  ],
  [PORT_NAMES.thrymmor]: [
    PORT_NAMES.orvessaQuay,
    PORT_NAMES.mirelune,
    PORT_NAMES.drazhOvek,
  ],
  [PORT_NAMES.mirelune]: [
    PORT_NAMES.orvessaQuay,
    PORT_NAMES.thrymmor,
    PORT_NAMES.narthkel,
  ],
  [PORT_NAMES.kavrenQuay]: [
    PORT_NAMES.mirravel,
    PORT_NAMES.drazhOvek,
    PORT_NAMES.orvessaQuay,
  ],
  [PORT_NAMES.veyrgloam]: [
    PORT_NAMES.orvessaQuay,
    PORT_NAMES.cindervaleStrand,
    PORT_NAMES.orrasanctAnchorage,
  ],
  [PORT_NAMES.cindervaleStrand]: [
    PORT_NAMES.veyrgloam,
    PORT_NAMES.heliovar,
    PORT_NAMES.orrasanctAnchorage,
  ],
  [PORT_NAMES.heliovar]: [
    PORT_NAMES.cindervaleStrand,
    PORT_NAMES.pearlveinBay,
    PORT_NAMES.orrasanctAnchorage,
  ],
  [PORT_NAMES.pearlveinBay]: [
    PORT_NAMES.heliovar,
    PORT_NAMES.starrynFall,
    PORT_NAMES.kavrelHaven,
  ],
  [PORT_NAMES.starrynFall]: [
    PORT_NAMES.pearlveinBay,
    PORT_NAMES.meridQasryn,
    PORT_NAMES.kavrelHaven,
  ],
  [PORT_NAMES.meridQasryn]: [
    PORT_NAMES.starrynFall,
    PORT_NAMES.aetherreach,
    PORT_NAMES.stormholden,
  ],
  [PORT_NAMES.aetherreach]: [
    PORT_NAMES.meridQasryn,
    PORT_NAMES.vesperport,
    PORT_NAMES.veyrgloam,
  ],
  [PORT_NAMES.vesperport]: [
    PORT_NAMES.aetherreach,
    PORT_NAMES.eoswatch,
    PORT_NAMES.ossuwhale,
  ],
  [PORT_NAMES.eoswatch]: [
    PORT_NAMES.vesperport,
    PORT_NAMES.mirelune,
    PORT_NAMES.crimsonharrow,
  ],
  [PORT_NAMES.crimsonharrow]: [
    PORT_NAMES.orrasanctAnchorage,
    PORT_NAMES.pearlspirel,
    PORT_NAMES.eoswatch,
  ],
  [PORT_NAMES.pearlspirel]: [
    PORT_NAMES.crimsonharrow,
    PORT_NAMES.verdigate,
    PORT_NAMES.kavrenQuay,
  ],
  [PORT_NAMES.verdigate]: [
    PORT_NAMES.pearlspirel,
    PORT_NAMES.cloudhollow,
    PORT_NAMES.kavrelHaven,
  ],
  [PORT_NAMES.cloudhollow]: [
    PORT_NAMES.verdigate,
    PORT_NAMES.stormholden,
    PORT_NAMES.kavrelHaven,
  ],
  [PORT_NAMES.stormholden]: [
    PORT_NAMES.cloudhollow,
    PORT_NAMES.ossuwhale,
    PORT_NAMES.meridQasryn,
  ],
  [PORT_NAMES.ossuwhale]: [
    PORT_NAMES.stormholden,
    PORT_NAMES.vesperport,
    PORT_NAMES.cloudhollow,
  ],
  [PORT_NAMES.orrasanctAnchorage]: [
    PORT_NAMES.cindervaleStrand,
    PORT_NAMES.heliovar,
    PORT_NAMES.crimsonharrow,
  ],
  [PORT_NAMES.kavrelHaven]: [
    PORT_NAMES.pearlveinBay,
    PORT_NAMES.starrynFall,
    PORT_NAMES.verdigate,
  ],
};

export const contractCargoNames = [
  "sealed guild ledgers",
  "naval fittings",
  "healing tinctures",
  "court dispatches",
  "survey instruments",
  "temple reliquaries",
  "minted trade bars",
  "weatherproof sailcloth",
];

// What a perishable consignment carries: goods that spoil within days, so the
// cargo itself explains why late delivery is refused.
export const contractPerishableCargoNames = [
  "fresh-cut flowers",
  "live oysters in brine",
  "ripe citrus",
  "ice-packed fish",
  "orchard fruit",
  "soft cheeses",
];
