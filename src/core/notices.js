// How a notice is styled and how much it matters. A delivery confirmation or
// a danger outranks routine news, so a lesser notice raised a moment later
// waits for it instead of replacing it.
export const NOTICE_PRIORITY = Object.freeze({
  normal: 1,
  discovery: 2,
  delivery: 3,
  danger: 3,
});

export function noticeKind(text) {
  const value = String(text ?? "");
  if (/\b(storm|squall)\b|^COMMISSIONS? LAPSED/i.test(value)) return "danger";
  if (
    /\bcontracts? delivered\b|\bdelivered(?: late)?\. (?:Earned|Paid)\b|\brefused without payment\b/i.test(
      value,
    )
  )
    return "delivery";
  if (/^(DISCOVERY|EXPEDITION|STORY ARC RESOLVED|Course complete)/i.test(value))
    return "discovery";
  return "normal";
}

export const MAX_QUEUED_NOTICES = 3;
// A notice shown this recently is not cut short by a lesser one.
const NOTICE_HOLD_MS = 1500;
export const NOTICE_MARGIN = 6;
const NOTICE_MIN_WIDTH = 220;

/**
 * Whether a new notice must wait for the one on screen: a confirmation the
 * captain needs (a delivery paid, a danger) is not cut short by a lesser
 * notice raised in the same moment. Later feedback still shows at once.
 */
export function noticeMustWait({
  remaining,
  sinceShownMs,
  showing,
  kind,
  currentKind = "normal",
}) {
  return (
    remaining > 0.4 &&
    sinceShownMs < NOTICE_HOLD_MS &&
    showing &&
    NOTICE_PRIORITY[kind] < NOTICE_PRIORITY[currentKind || "normal"]
  );
}

/** Adds a waiting notice unless the queue is full or already holds its text. */
export function enqueueNotice(queue, notice, limit = MAX_QUEUED_NOTICES) {
  if (queue.length >= limit || queue.some((item) => item.text === notice.text))
    return false;
  queue.push(notice);
  return true;
}

/**
 * In harbor the header has a gap between the port's name and the purse
 * readouts: the notice sits there, clear of the tabs and the purse. Returns
 * null when the gap is too narrow or the readouts wrap below the name.
 */
export function headerGapPlacement({
  identityRight,
  identityBottom,
  stats,
  header,
  height,
}) {
  const start = identityRight + NOTICE_MARGIN * 2;
  const end = stats.left - NOTICE_MARGIN * 2;
  if (stats.top >= identityBottom || end - start < NOTICE_MIN_WIDTH)
    return null;
  return {
    left: (start + end) / 2,
    maxWidth: Math.min(540, end - start),
    top: Math.max(NOTICE_MARGIN, header.top + (header.height - height) / 2),
  };
}

/**
 * A centred dialog usually leaves a band above or below its paper; the
 * notice is centred in whichever fits. A dialog that fills the screen (a
 * harbor on a phone) keeps it at the top edge, over its title, never its
 * controls. Returns the notice's top.
 */
export function dialogBandTop({ paperTop, paperBottom, height, viewHeight }) {
  const room = height + NOTICE_MARGIN * 2;
  if (paperTop >= room) return Math.max(NOTICE_MARGIN, (paperTop - height) / 2);
  if (viewHeight - paperBottom >= room)
    return paperBottom + (viewHeight - paperBottom - height) / 2;
  return NOTICE_MARGIN;
}
