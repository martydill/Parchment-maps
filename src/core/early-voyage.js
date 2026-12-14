// A new captain's first days are kept quiet: no officer favors, market
// emergencies, world events or customs inspections until the captain has made
// a few deliveries or a few days have passed, whichever comes first.
export const EARLY_GRACE_DELIVERIES = 3;
// Three of today's six-watch days: a little longer than the five two-watch
// days the grace used to give, so the first deliveries are still covered.
export const EARLY_GRACE_DAYS = 3;

export function inEarlyVoyageGrace({ completedContracts = 0, day = 1 } = {}) {
  const deliveries = Number(completedContracts) || 0;
  const today = Number(day);
  return (
    deliveries < EARLY_GRACE_DELIVERIES &&
    Number.isFinite(today) &&
    today < EARLY_GRACE_DAYS
  );
}

// When each storyline may first reach the captain. The grace period ends all
// at once, so the storylines it holds back are spread over the days after it
// rather than arriving in a single crowded morning.
export const STORYLINE_ONSET_DAYS = Object.freeze({
  officerFavors: EARLY_GRACE_DAYS + 1,
  rivalSchemes: EARLY_GRACE_DAYS + 2,
});

export function storylineOpen(kind, game = {}) {
  if (inEarlyVoyageGrace(game)) return false;
  const onset = STORYLINE_ONSET_DAYS[kind] ?? EARLY_GRACE_DAYS;
  return Number(game.day) >= onset;
}

// Customs waived during the grace period: the manifest clears unread.
export function gracefulCustomsClearance(state) {
  return {
    admitted: true,
    state,
    scrutiny: 0,
    inspected: false,
    forgeryDetected: false,
    confiscated: [],
    fine: 0,
    standingChange: 0,
    remoteFee: 0,
    waived: true,
  };
}

// The first scheduled world event starts no earlier than the end of the
// grace period; later ones keep their spacing after it.
export function deferPastEarlyGrace(startDay, firstStartDay) {
  const delay = Math.max(0, EARLY_GRACE_DAYS - firstStartDay);
  return startDay + delay;
}
