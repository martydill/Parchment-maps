export const SAVE_VERSION = 1;

export function createSaveData({
  game,
  ship,
  merchants,
  worldEvents,
  exploredMap,
  gameStarted,
  mapSeed,
}) {
  return {
    version: SAVE_VERSION,
    savedAt: new Date().toISOString(),
    game,
    ship,
    merchants,
    worldEvents,
    exploredMap,
    gameStarted,
    mapSeed,
  };
}

export function serializeSave(data) {
  return JSON.stringify(data);
}

export function parseSave(serialized) {
  if (!serialized) return null;

  try {
    const data = JSON.parse(serialized);
    if (
      !data ||
      data.version !== SAVE_VERSION ||
      typeof data.game !== "object" ||
      typeof data.ship !== "object" ||
      !Array.isArray(data.merchants) ||
      typeof data.worldEvents !== "object" ||
      typeof data.gameStarted !== "boolean"
    )
      return null;
    return data;
  } catch {
    return null;
  }
}

// The world seed a save was made on, read without restoring it; null when
// there is no readable save or it predates seeded worlds. The world must be
// built from this seed, not from a separately stored one that may have been
// cleared or replaced since (a running page re-saves on leaving).
export function savedMapSeed(serialized) {
  const data = parseSave(serialized);
  const seed = data?.mapSeed ?? data?.game?.mapSeed;
  return typeof seed === "string" && seed ? seed : null;
}

// The captain's manual save, if it was made on this world. A save from an
// earlier world cannot be restored onto this map, so it reads as none.
export function manualSaveFor(serialized, mapSeed) {
  const data = parseSave(serialized);
  if (!data || !data.gameStarted) return null;
  const seed = data.mapSeed ?? data.game?.mapSeed ?? null;
  return seed === mapSeed ? data : null;
}

// The menu's load button names the day the manual save was made.
export function loadButtonLabel(save) {
  const day = Number(save?.game?.day);
  return Number.isFinite(day) && day > 0
    ? `Load game · Day ${Math.floor(day)}`
    : "Load game";
}
