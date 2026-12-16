import { getShipModelProfile } from "../core/ship-models.js";
import { platePins } from "../core/ship-plate.js";
import { shipPlateUrl } from "../ship-plate-rendering.js";

// One engraved vessel plate is shared by the catalog and dock inspection.
// The painted images remain the fallback where no canvas can engrave one.
const VESSEL_ART = {
  cutter: "./assets/vessels/cutter.webp",
  sloop: "./assets/vessels/sloop.webp",
  carrack: "./assets/vessels/carrack.webp",
  barque: "./assets/vessels/barque.webp",
  brig: "./assets/vessels/brig.webp",
  dhow: "./assets/vessels/dhow.webp",
  // No plate of her own yet: the galleon borrows the carrack's painting.
  galleon: "./assets/vessels/carrack.webp",
};

function vesselArtworkUrl(id = "cutter") {
  return shipPlateUrl(id) || VESSEL_ART[id] || VESSEL_ART.cutter;
}

export function vesselIllustration(id = "cutter") {
  return `<img class="vessel-art" src="${vesselArtworkUrl(id)}" width="1536" height="1024" alt="" aria-hidden="true" decoding="sync" draggable="false">`;
}

// Hit areas are boxes around each pin, in plate pixels.
const box = ([x, y], w, h) => `M${x - w / 2} ${y - h / 2}h${w}v${h}h${-w}Z`;

export function vesselInspectionArtwork(id = "cutter") {
  const pins = platePins(getShipModelProfile(id));
  const parts = [
    { key: "hull", point: pins.hull, area: box(pins.hull, 700, 150) },
    { key: "rigging", point: pins.rigging, area: box(pins.rigging, 620, 420) },
    { key: "rudder", point: pins.rudder, area: box(pins.rudder, 180, 200) },
    {
      key: "fittings",
      point: pins.fittings,
      area: box(pins.fittings, 360, 120),
    },
    { key: "weapons", point: pins.weapons, area: box(pins.weapons, 240, 120) },
  ];
  const targets = parts
    .map(
      ({ key, point: [x, y], area }, i) =>
        `<g class="ship-section" data-part="${key}"><path class="inspection-hit" d="${area}"/><g class="inspection-pin" transform="translate(${x} ${y})"><circle class="inspection-pin-halo" r="60"/><circle class="inspection-pin-face" r="42"/><text text-anchor="middle" dominant-baseline="central">${i + 1}</text></g></g>`,
    )
    .join("");
  return `<div class="inspection-vessel-plate"><svg class="inspection-diagram" viewBox="0 0 1536 1024" aria-hidden="true" focusable="false"><image href="${vesselArtworkUrl(id)}" width="1536" height="1024"/>${targets}</svg></div>`;
}
