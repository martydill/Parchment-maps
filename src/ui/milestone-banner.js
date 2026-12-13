// The delivery milestone title card: shows a milestone's title and detail
// for a few seconds, and dismisses early on a click or tap.
export const MILESTONE_BANNER_MS = 4600;

export function createMilestoneBanner({
  element,
  titleElement,
  detailElement,
  setTimer = (callback, ms) => setTimeout(callback, ms),
  clearTimer = (id) => clearTimeout(id),
}) {
  let timer = null;

  function hide() {
    if (timer !== null) clearTimer(timer);
    timer = null;
    element.hidden = true;
  }

  function celebrate(milestone) {
    if (!milestone) return;
    titleElement.textContent = milestone.title;
    detailElement.textContent = milestone.detail ?? "";
    // Restart the entrance animation when a card is already up.
    element.hidden = true;
    void element.offsetWidth;
    element.hidden = false;
    if (timer !== null) clearTimer(timer);
    timer = setTimer(hide, MILESTONE_BANNER_MS);
  }

  element.addEventListener("click", hide);
  return { celebrate, hide };
}
