import { PORT_NAMES } from "../names.js";

// Authored sea lanes between ports, in the untransformed authoring coordinates.
// Startup maps every point onto the seeded world and re-routes segments around
// land, so callers receive a fresh copy they may mutate.
const AUTHORED_LANES = [
  {
    a: PORT_NAMES.orvessaQuay,
    b: PORT_NAMES.narthkel,
    points: [
      [650, 485],
      [760, 430],
      [880, 385],
      [1000, 360],
    ],
  },
  {
    a: PORT_NAMES.narthkel,
    b: PORT_NAMES.velquorin,
    points: [
      [1000, 360],
      [1180, 405],
      [1360, 455],
      [1545, 470],
    ],
  },
  {
    a: PORT_NAMES.velquorin,
    b: PORT_NAMES.mirravel,
    points: [
      [1545, 470],
      [1710, 535],
      [1870, 650],
      [2000, 765],
    ],
  },
  {
    a: PORT_NAMES.mirravel,
    b: PORT_NAMES.kavrenQuay,
    points: [
      [2000, 765],
      [2070, 875],
      [2035, 1000],
      [1950, 1105],
    ],
  },
  {
    a: PORT_NAMES.kavrenQuay,
    b: PORT_NAMES.drazhOvek,
    points: [
      [1950, 1105],
      [1800, 1175],
      [1615, 1225],
      [1450, 1185],
    ],
  },
  {
    a: PORT_NAMES.drazhOvek,
    b: PORT_NAMES.orvessaQuay,
    points: [
      [1450, 1185],
      [1230, 1060],
      [1060, 825],
      [835, 620],
      [650, 485],
    ],
  },
  {
    a: PORT_NAMES.orvessaQuay,
    b: PORT_NAMES.mirelune,
    points: [
      [650, 485],
      [545, 650],
      [430, 865],
      [360, 1140],
    ],
  },
  {
    a: PORT_NAMES.mirelune,
    b: PORT_NAMES.thrymmor,
    points: [
      [360, 1140],
      [505, 1220],
      [685, 1210],
      [830, 1135],
    ],
  },
  {
    a: PORT_NAMES.thrymmor,
    b: PORT_NAMES.drazhOvek,
    points: [
      [830, 1135],
      [1015, 1225],
      [1240, 1245],
      [1450, 1185],
    ],
  },
  {
    a: PORT_NAMES.orvessaQuay,
    b: PORT_NAMES.veyrgloam,
    points: [
      [650, 485],
      [1200, 530],
      [1800, 600],
      [2380, 650],
    ],
  },
  {
    a: PORT_NAMES.veyrgloam,
    b: PORT_NAMES.cindervaleStrand,
    points: [
      [2380, 650],
      [2620, 720],
      [2900, 750],
      [3130, 700],
    ],
  },
  {
    a: PORT_NAMES.cindervaleStrand,
    b: PORT_NAMES.orrasanctAnchorage,
    points: [
      [3130, 700],
      [3220, 900],
      [3180, 1080],
      [3050, 1210],
    ],
  },
  {
    a: PORT_NAMES.orrasanctAnchorage,
    b: PORT_NAMES.crimsonharrow,
    points: [
      [3050, 1210],
      [2840, 1380],
      [2630, 1560],
      [2470, 1760],
    ],
  },
  {
    a: PORT_NAMES.orrasanctAnchorage,
    b: PORT_NAMES.heliovar,
    points: [
      [3050, 1210],
      [3260, 1120],
      [3470, 1010],
      [3660, 930],
    ],
  },
  {
    a: PORT_NAMES.heliovar,
    b: PORT_NAMES.pearlveinBay,
    points: [
      [3660, 930],
      [3890, 850],
      [4160, 760],
      [4380, 720],
    ],
  },
  {
    a: PORT_NAMES.pearlveinBay,
    b: PORT_NAMES.starrynFall,
    points: [
      [4380, 720],
      [4500, 690],
      [4660, 690],
      [4800, 700],
    ],
  },
  {
    a: PORT_NAMES.pearlveinBay,
    b: PORT_NAMES.kavrelHaven,
    points: [
      [4380, 720],
      [4480, 900],
      [4590, 1080],
      [4700, 1220],
    ],
  },
  {
    a: PORT_NAMES.kavrelHaven,
    b: PORT_NAMES.starrynFall,
    points: [
      [4700, 1220],
      [4800, 1040],
      [4850, 850],
      [4800, 700],
    ],
  },
  {
    a: PORT_NAMES.kavrelHaven,
    b: PORT_NAMES.verdigate,
    points: [
      [4700, 1220],
      [4470, 1390],
      [4100, 1580],
      [3760, 1780],
    ],
  },
  {
    a: PORT_NAMES.starrynFall,
    b: PORT_NAMES.meridQasryn,
    points: [
      [4800, 700],
      [5050, 650],
      [5300, 650],
      [5530, 700],
    ],
  },
  {
    a: PORT_NAMES.meridQasryn,
    b: PORT_NAMES.aetherreach,
    points: [
      [5530, 700],
      [5790, 650],
      [6040, 680],
      [6240, 760],
    ],
  },
  {
    a: PORT_NAMES.aetherreach,
    b: PORT_NAMES.vesperport,
    points: [
      [6240, 760],
      [6320, 1000],
      [6310, 1320],
      [6280, 1600],
    ],
  },
  {
    a: PORT_NAMES.vesperport,
    b: PORT_NAMES.eoswatch,
    points: [
      [6280, 1600],
      [6360, 1650],
      [40, 1690],
      [80, 1730],
    ],
  },
  {
    a: PORT_NAMES.eoswatch,
    b: PORT_NAMES.mirelune,
    points: [
      [80, 1730],
      [150, 1510],
      [250, 1300],
      [360, 1140],
    ],
  },
  {
    a: PORT_NAMES.crimsonharrow,
    b: PORT_NAMES.pearlspirel,
    points: [
      [2470, 1760],
      [2750, 1680],
      [3090, 1630],
      [3410, 1660],
    ],
  },
  {
    a: PORT_NAMES.pearlspirel,
    b: PORT_NAMES.verdigate,
    points: [
      [3410, 1660],
      [3520, 1700],
      [3650, 1750],
      [3760, 1780],
    ],
  },
  {
    a: PORT_NAMES.verdigate,
    b: PORT_NAMES.cloudhollow,
    points: [
      [3760, 1780],
      [4020, 1680],
      [4360, 1560],
      [4640, 1510],
    ],
  },
  {
    a: PORT_NAMES.cloudhollow,
    b: PORT_NAMES.stormholden,
    points: [
      [4640, 1510],
      [4780, 1530],
      [4910, 1590],
      [5020, 1640],
    ],
  },
  {
    a: PORT_NAMES.stormholden,
    b: PORT_NAMES.ossuwhale,
    points: [
      [5020, 1640],
      [5300, 1740],
      [5610, 1870],
      [5920, 1940],
    ],
  },
  {
    a: PORT_NAMES.ossuwhale,
    b: PORT_NAMES.vesperport,
    points: [
      [5920, 1940],
      [6060, 1850],
      [6180, 1710],
      [6280, 1600],
    ],
  },
  {
    a: PORT_NAMES.meridQasryn,
    b: PORT_NAMES.stormholden,
    points: [
      [5530, 700],
      [5460, 980],
      [5300, 1300],
      [5020, 1640],
    ],
  },
  {
    a: PORT_NAMES.mirravel,
    b: PORT_NAMES.orrasanctAnchorage,
    points: [
      [2000, 765],
      [2350, 900],
      [2720, 1080],
      [3050, 1210],
    ],
  },
  {
    a: PORT_NAMES.kavrenQuay,
    b: PORT_NAMES.pearlspirel,
    points: [
      [1950, 1105],
      [2300, 1300],
      [2850, 1510],
      [3410, 1660],
    ],
  },
  {
    a: PORT_NAMES.kavrelHaven,
    b: PORT_NAMES.cloudhollow,
    points: [
      [4700, 1220],
      [4680, 1330],
      [4660, 1430],
      [4640, 1510],
    ],
  },
];

export const merchantColors = [
  "#b24d34",
  "#496a72",
  "#7f5a8d",
  "#49714f",
  "#8b6a32",
  "#9b4e69",
  "#4f7894",
  "#6a5d52",
  "#8b8542",
];

export const merchantVesselClasses = [
  "cutter",
  "sloop",
  "carrack",
  "barque",
  "brig",
  "dhow",
];

/** A deep copy of the authored lanes: `{ a, b, points: [[x, y], ...] }[]`. */
export function createMerchantRoutePaths() {
  return AUTHORED_LANES.map((lane) => ({
    ...lane,
    points: lane.points.map((point) => [...point]),
  }));
}
