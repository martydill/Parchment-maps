// A new captain's first days are kept quiet: no officer favors, market
// emergencies, world events or customs inspections until the captain has made
// a few deliveries or a few days have passed, whichever comes first.
export const EARLY_GRACE_DELIVERIES = 3;
export const EARLY_GRACE_DAYS = 6;

export function inEarlyVoyageGrace({ completedContracts = 0, day = 1 } = {}) {
  const deliveries = Number(completedContracts) || 0;
  const today = Number(day);
  return (
    deliveries < EARLY_GRACE_DELIVERIES &&
    Number.isFinite(today) &&
    today < EARLY_GRACE_DAYS
  );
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
