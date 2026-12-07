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
