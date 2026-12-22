// The passing notice in the notice stack: showing it, holding an important
// one against lesser news, the queue of notices waiting their turn, and
// moving the stack clear of any open panel. Standing sea conditions share
// the stack (see sea-warning.js). The rules are in core/notices.js; this
// keeps the elements in step with them.
import {
  NOTICE_MARGIN,
  dialogBandTop,
  enqueueNotice,
  headerGapFits,
  headerGapPlacement,
  noticeKind,
  noticeMustWait,
} from "../core/notices.js";

// Panels a notice must never cover. The notice is fixed above them all, so
// while one is open it is moved into space the panel leaves free.
const NOTICE_CLEAR_PANELS = [
  "portPanel",
  "townPanel",
  "explorationPanel",
  "ledgerPanel",
  "shipPanel",
  "menuPanel",
  "leaderboardPanel",
  "shipwreckPanel",
  "reportPanel",
  "combatReport",
  "discoveryPanel",
  "vesselPanel",
  "minimapWrap",
];

export function createNotices({
  element,
  // The container the notice sits in, which is what gets moved.
  stack = element,
  document = globalThis.document,
  now = () => performance.now(),
  viewHeight = () => innerHeight,
  panelIds = NOTICE_CLEAR_PANELS,
  // Controls along the foot of the sea view (a broadside duel's guns and
  // shot) that the stack must rise above while no panel is open.
  floorControls = () => null,
  // Cards shown over an open panel (a milestone's title card) that a notice
  // in a full-screen panel rests above rather than covers.
  panelOverlays = () => [],
}) {
  // Notices waiting for the one on screen to finish (see showMessage).
  const queue = [];
  let remaining = 0;
  let shownAt = -Infinity;
  let placementTimer = 0;

  function showMessage(text, seconds = 2.2) {
    const kind = noticeKind(text);
    if (
      noticeMustWait({
        remaining,
        sinceShownMs: now() - shownAt,
        showing: element.classList.contains("show"),
        kind,
        currentKind: element.dataset.kind,
      })
    ) {
      enqueueNotice(queue, { text, seconds });
      return;
    }
    element.classList.remove("show");
    element.classList.toggle("event", kind !== "normal");
    element.dataset.kind = kind;
    element.textContent = text;
    // Restart the entrance animation for an event notice.
    if (kind !== "normal") void element.offsetWidth;
    element.classList.add("show");
    remaining = seconds;
    shownAt = now();
    placementTimer = 0;
    placeMessage();
  }

  // A notice that must not be lost under the message raised by the same
  // action (shore leave, docking, a dawn at sea). It shows once the current
  // one ends, unconditionally.
  function queueNotice(text, seconds) {
    queue.push({ text, seconds });
  }

  function hideMessage() {
    element.classList.remove("show");
    remaining = 0;
  }

  function openNoticePanel() {
    for (const id of panelIds) {
      const panel = document.getElementById(id);
      if (
        panel &&
        !panel.hidden &&
        getComputedStyle(panel).display !== "none" &&
        panel.getClientRects().length
      )
        return panel;
    }
    return null;
  }

  // Width of a block's text, not of the box it stretches to fill.
  function textRight(block) {
    const range = document.createRange();
    range.selectNodeContents(block);
    return range.getBoundingClientRect().right;
  }

  // Standing sea conditions share the stack and outlast any passing notice,
  // so they too must be kept clear of an open panel's controls.
  function conditionsShowing() {
    const cards = stack.querySelectorAll?.(".condition") ?? [];
    // Read the hidden attribute rather than measure: this runs every tick.
    return [...cards].some((card) => !card.closest("[hidden]"));
  }

  function placeMessage() {
    const style = stack.style;
    style.left = style.top = style.bottom = style.maxWidth = "";
    if (!element.classList.contains("show") && !conditionsShowing()) return;
    const panel = openNoticePanel();
    if (!panel) {
      const floorTop = floorControls()?.getBoundingClientRect().top;
      if (Number.isFinite(floorTop) && floorTop > 0)
        style.bottom = `${Math.max(0, viewHeight() - floorTop + NOTICE_MARGIN * 2)}px`;
      return;
    }
    const height = stack.offsetHeight;
    const header = panel.querySelector(".port-header");
    const identity = header?.querySelector(".port-identity");
    const stats = header?.querySelector(".port-grid");
    if (identity && stats) {
      const placement = headerGapPlacement({
        identityRight: textRight(identity),
        identityBottom: identity.getBoundingClientRect().bottom,
        stats: stats.getBoundingClientRect(),
        header: header.getBoundingClientRect(),
        height,
      });
      if (placement) {
        style.left = `${placement.left}px`;
        style.maxWidth = `${placement.maxWidth}px`;
        style.top = `${placement.top}px`;
        style.bottom = "auto";
        // Narrowed to the gap, a long notice may wrap taller than the header.
        if (headerGapFits(stack.offsetHeight, header.getBoundingClientRect()))
          return;
        style.left = style.top = style.maxWidth = "";
      }
    }
    const paper = panel.firstElementChild?.getBoundingClientRect();
    if (!paper) return;
    style.bottom = "auto";
    style.top = `${dialogBandTop({
      paperTop: paper.top,
      paperBottom: paper.bottom,
      height,
      viewHeight: viewHeight(),
      floorTop: panelFloor(panel),
    })}px`;
  }

  // The top of a full-screen panel's footer, or of a card shown above it.
  function panelFloor(panel) {
    const footer = panel.querySelector(".departure-bar");
    if (!footer) return undefined;
    const tops = [footer, ...panelOverlays()]
      .filter((node) => node && !node.hidden)
      .map((node) => node.getBoundingClientRect())
      .filter((box) => box.height > 0)
      .map((box) => box.top);
    return tops.length ? Math.min(...tops) : undefined;
  }

  function tickNotices(dt) {
    if (remaining > 0) {
      remaining -= dt;
      if (remaining <= 0) element.classList.remove("show");
    }
    // A panel opened or resized under a showing notice or sea condition moves
    // the stack again; once both are gone it returns to its resting place.
    placementTimer -= dt;
    if (placementTimer <= 0) {
      placementTimer = 0.2;
      placeMessage();
    }
    if (queue.length && remaining <= 0) {
      const next = queue.shift();
      showMessage(next.text, next.seconds);
    }
  }

  return {
    hideMessage,
    openNoticePanel,
    placeMessage,
    queueNotice,
    showMessage,
    tickNotices,
  };
}
