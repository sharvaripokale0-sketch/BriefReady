
import type { Category, Item } from "./types";

// Words and expressions that need clarification.
const vagueWords: {
  word: RegExp;
  category: Category;
}[] = [
  { word: /\bmodern\b/i, category: "design" },
  { word: /\bsimple\b/i, category: "design" },
  { word: /\bnice\b/i, category: "design" },
  { word: /\bclean\b/i, category: "design" },
  { word: /\bprofessional\b/i, category: "design" },
  { word: /\bfast\b/i, category: "deadline" },
  { word: /\bquickly\b/i, category: "deadline" },
  { word: /\bsoon\b/i, category: "deadline" },
  { word: /\bASAP\b/i, category: "deadline" },
];

// Uncertain language in the client's request.
const hedges = [
  /\bmaybe\b/i,
  /\bmight\b/i,
  /\bpossibly\b/i,
  /\blater\b/i,
  /\bif possible\b/i,
  /\bnot sure\b/i,
];

// Categories that every project should clarify.
const requiredCategories: Category[] = [
  "deliverable",
  "feature",
  "audience",
  "content",
  "design",
  "deadline",
  "budget",
  "responsibility",
  "done",
];

export function applyRules(
  sentences: string[],
  originalItems: Item[]
): Item[] {

  // Work on a copy so the original data stays unchanged.
  const items = originalItems.map((item) => ({ ...item }));

  // Rule 1: Detect uncertain sentences.
  sentences.forEach((sentence, index) => {
    const hasHedge = hedges.some((pattern) =>
      pattern.test(sentence)
    );

    if (hasHedge) {
      items.forEach((item) => {
        if (
          item.sentence === index &&
          item.status !== "Missing"
        ) {
          item.status = "Unclear";
        }
      });
    }
  });

  // Rule 2: Detect vague words.
  sentences.forEach((sentence, sentenceIndex) => {

    vagueWords.forEach(({ word, category }) => {

      const match = sentence.match(word);

      if (!match) return;

      const exactWord = match[0];

      // Check whether an existing item covers this word.
      const covered = items.some(
        (item) =>
          item.category === category &&
          item.sentence === sentenceIndex &&
          item.quote?.toLowerCase().includes(
            exactWord.toLowerCase()
          )
      );

      if (covered) {
        // Mark the corresponding requirement unclear.
        items.forEach((item) => {
          if (
            item.category === category &&
            item.sentence === sentenceIndex &&
            item.quote?.toLowerCase().includes(
              exactWord.toLowerCase()
            )
          ) {
            item.status = "Unclear";
          }
        });
      } else {
        // Create an item when AI did not capture it.
        items.push({
          id: `rule-vague-${sentenceIndex}-${exactWord.toLowerCase()}`,
          category,
          status: "Unclear",
          text: exactWord,
          quote: exactWord,
          sentence: sentenceIndex,
          origin: "rule",
        });
      }
    });
  });

  // Rule 3: Identify missing categories.
  requiredCategories.forEach((category) => {

    const exists = items.some(
      (item) =>
        item.category === category &&
        item.status !== "Missing"
    );

    if (!exists) {
      items.push({
        id: `missing-${category}`,
        category,
        status: "Missing",
        text: "To be confirmed",
        quote: null,
        sentence: null,
        origin: "rule",
      });
    }
  });

  return items;
}
