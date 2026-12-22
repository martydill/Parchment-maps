import { PORT_NAMES } from "../names.js";

// The merchant network: which ports trade directly with which. Every seed
// places the islands anew, so startup plots each lane's course over the seeded
// sea (bakeMerchantLanes) rather than following authored waypoints.
const MERCHANT_LANES = [
  { a: PORT_NAMES.orvessaQuay, b: PORT_NAMES.narthkel },
  { a: PORT_NAMES.narthkel, b: PORT_NAMES.velquorin },
  { a: PORT_NAMES.velquorin, b: PORT_NAMES.mirravel },
  { a: PORT_NAMES.mirravel, b: PORT_NAMES.kavrenQuay },
  { a: PORT_NAMES.kavrenQuay, b: PORT_NAMES.drazhOvek },
  { a: PORT_NAMES.drazhOvek, b: PORT_NAMES.orvessaQuay },
  { a: PORT_NAMES.orvessaQuay, b: PORT_NAMES.mirelune },
  { a: PORT_NAMES.mirelune, b: PORT_NAMES.thrymmor },
  { a: PORT_NAMES.thrymmor, b: PORT_NAMES.drazhOvek },
  { a: PORT_NAMES.orvessaQuay, b: PORT_NAMES.veyrgloam },
  { a: PORT_NAMES.veyrgloam, b: PORT_NAMES.cindervaleStrand },
  { a: PORT_NAMES.cindervaleStrand, b: PORT_NAMES.orrasanctAnchorage },
  { a: PORT_NAMES.orrasanctAnchorage, b: PORT_NAMES.crimsonharrow },
  { a: PORT_NAMES.orrasanctAnchorage, b: PORT_NAMES.heliovar },
  { a: PORT_NAMES.heliovar, b: PORT_NAMES.pearlveinBay },
  { a: PORT_NAMES.pearlveinBay, b: PORT_NAMES.starrynFall },
  { a: PORT_NAMES.pearlveinBay, b: PORT_NAMES.kavrelHaven },
  { a: PORT_NAMES.kavrelHaven, b: PORT_NAMES.starrynFall },
  { a: PORT_NAMES.kavrelHaven, b: PORT_NAMES.verdigate },
  { a: PORT_NAMES.starrynFall, b: PORT_NAMES.meridQasryn },
  { a: PORT_NAMES.meridQasryn, b: PORT_NAMES.aetherreach },
  { a: PORT_NAMES.aetherreach, b: PORT_NAMES.vesperport },
  { a: PORT_NAMES.vesperport, b: PORT_NAMES.eoswatch },
  { a: PORT_NAMES.eoswatch, b: PORT_NAMES.mirelune },
  { a: PORT_NAMES.crimsonharrow, b: PORT_NAMES.pearlspirel },
  { a: PORT_NAMES.pearlspirel, b: PORT_NAMES.verdigate },
  { a: PORT_NAMES.verdigate, b: PORT_NAMES.cloudhollow },
  { a: PORT_NAMES.cloudhollow, b: PORT_NAMES.stormholden },
  { a: PORT_NAMES.stormholden, b: PORT_NAMES.ossuwhale },
  { a: PORT_NAMES.ossuwhale, b: PORT_NAMES.vesperport },
  { a: PORT_NAMES.meridQasryn, b: PORT_NAMES.stormholden },
  { a: PORT_NAMES.mirravel, b: PORT_NAMES.orrasanctAnchorage },
  { a: PORT_NAMES.kavrenQuay, b: PORT_NAMES.pearlspirel },
  { a: PORT_NAMES.kavrelHaven, b: PORT_NAMES.cloudhollow },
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

/** A fresh copy of the network, one `{ a, b }` per lane, callers may mutate. */
export function createMerchantRoutePaths() {
  return MERCHANT_LANES.map((lane) => ({ ...lane }));
}
