
import type { Item } from "./types";

export function verifyItems(
  sentences: string[],
  items: Item[]
): Item[] {

  return items
    .filter((item) => {

      // Missing requirements have no source quote.
      if (item.status === "Missing") {
        return item.quote === null;
      }

      // Other requirements must have an exact quote.
      if (!item.quote || !item.quote.trim()) {
        return false;
      }

      // Check whether the sentence index is valid.
      if (
        item.sentence === null ||
        item.sentence < 0 ||
        item.sentence >= sentences.length
      ) {
        return false;
      }

      // Verify the exact quote exists in that sentence.
      return sentences[item.sentence].includes(item.quote);
    })
    .map((item) => ({
      ...item,
      text: item.quote ?? item.text,
    }));
}
