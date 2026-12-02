// Break prose into paragraph-sized pieces for paged reading panels without
// splitting a sentence. Sentences gather into a piece until it reaches
// `maxWords`; a single sentence longer than that stays whole (the reader
// still fits it to the page by measurement).
export function sentenceChunks(text, maxWords = 35) {
  const sentences = String(text ?? "")
    .trim()
    .split(/(?<=[.!?…])\s+(?=\S)/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  const chunks = [];
  let current = [];
  let words = 0;
  for (const sentence of sentences) {
    const count = sentence.split(/\s+/).length;
    if (current.length && words + count > maxWords) {
      chunks.push(current.join(" "));
      current = [];
      words = 0;
    }
    current.push(sentence);
    words += count;
  }
  if (current.length) chunks.push(current.join(" "));
  return chunks;
}

// Drop empty blocks and sentence-length blocks already quoted inside another
// block, so composed descriptions never repeat a sentence. Short fragments
// (figures, labels) are always kept.
export const MIN_DEDUPLICATED_LENGTH = 24;

export function distinctBlocks(blocks) {
  const texts = blocks.map((block) =>
    typeof block === "string" ? block.trim() : block,
  );
  return texts.filter((block, index) => {
    if (typeof block !== "string") return block != null;
    if (!block) return false;
    if (block.length < MIN_DEDUPLICATED_LENGTH) return true;
    return !texts.some(
      (other, otherIndex) =>
        typeof other === "string" &&
        ((other === block && otherIndex < index) ||
          (other.length > block.length && other.includes(block))),
    );
  });
}
