import { applyRules } from "./rules";
import type { Category, Item, ReviewResponse } from "./types";

const requirementPatterns: {
  category: Category;
  pattern: RegExp;
}[] = [
  {
    category: "deliverable",
    pattern:
      /\b(?:website|web site|web app|mobile app|application|landing page|online store|e-commerce store|report|presentation|dashboard|prototype|logo|brochure)\b/gi,
  },
  {
    category: "feature",
    pattern:
      /\b(?:menu page|contact form|online ordering|shopping cart|checkout|search|login|sign[- ]?up|booking|payment|newsletter|gallery|blog|dashboard|navigation|filter(?:ing)?|upload|download|notification)\b/gi,
  },
  {
    category: "content",
    pattern:
      /\b(?:photos?|images?|copy|written content|text|videos?|logo|product descriptions?)\b/gi,
  },
  {
    category: "design",
    pattern:
      /\b(?:modern|simple|nice|clean|professional|minimal|colorful|accessible|responsive|dark mode)\b/gi,
  },
  {
    category: "audience",
    pattern:
      /\b(?:customers?|users?|visitors?|audience|clients?|members?|students?|employees?)\b/gi,
  },
  {
    category: "constraint",
    pattern:
      /\b(?:must|must not|cannot|can't|only|without|required|requirement|constraint|accessible|mobile[- ]first)\b/gi,
  },
  {
    category: "deadline",
    pattern:
      /\b(?:ASAP|by (?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|the end of this week|the end of the month|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?)|within \d+ (?:days?|weeks?|months?)|before [^,.!?]+)\b/gi,
  },
  {
    category: "budget",
    pattern:
      /\b(?:budget|cost|price|pricing|spend|spending|\$\s?\d[\d,]*(?:\.\d{2})?)\b/gi,
  },
  {
    category: "responsibility",
    pattern:
      /\b(?:(?:I|we|you|the client|our team)\s+(?:will|can|should|must|shall)\s+(?:send|provide|supply|deliver|write|create|approve|review|maintain|host|pay)|(?:I'll|we'll|you'll)\s+(?:send|provide|supply|deliver|write|create|approve|review|maintain|host|pay))\b/gi,
  },
  {
    category: "done",
    pattern:
      /\b(?:acceptance criteria|definition of done|success criteria|completed when|done when|launch criteria)\b/gi,
  },
];

export function getGeminiFailureNotice(error: unknown): string {
  const message = error instanceof Error ? error.message : "";

  if (/\b429\b|rate.?limit|quota/i.test(message)) {
    return "Gemini's API quota has been reached. Wait for it to reset or use an API key with available quota. Showing a rules-only review.";
  }

  if (/\b503\b|high demand|temporarily unavailable/i.test(message)) {
    return "Gemini is temporarily busy. Try again later. Showing a rules-only review.";
  }

  if (/time(?:d\s+out|out)|deadline_exceeded|deadline expired/i.test(message)) {
    return "Gemini did not respond in time. Try again later. Showing a rules-only review.";
  }

  return "Gemini could not complete the analysis. Showing a rules-only review instead.";
}

export function createFallbackReview(
  sentences: string[],
  notice: string
): ReviewResponse {
  const extractedItems: Item[] = [];

  sentences.forEach((sentence, sentenceIndex) => {
    requirementPatterns.forEach(({ category, pattern }) => {
      for (const match of sentence.matchAll(pattern)) {
        const quote = match[0];
        const duplicate = extractedItems.some(
          (item) =>
            item.category === category &&
            item.sentence === sentenceIndex &&
            item.quote?.toLowerCase() === quote.toLowerCase()
        );

        if (!duplicate) {
          extractedItems.push({
            id: `fallback-${category}-${sentenceIndex}-${match.index}`,
            category,
            status: "Confirmed",
            text: quote,
            quote,
            sentence: sentenceIndex,
            origin: "rule",
          });
        }
      }
    });
  });

  return {
    sentences,
    items: applyRules(sentences, extractedItems),
    mode: "rules-only",
    notice,
  };
}
