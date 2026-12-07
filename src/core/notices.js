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
  if (/\bcontracts? delivered\b|\bdelivered\. Earned\b/i.test(value))
    return "delivery";
  if (/^(DISCOVERY|EXPEDITION|STORY ARC RESOLVED|Course complete)/i.test(value))
    return "discovery";
  return "normal";
}
