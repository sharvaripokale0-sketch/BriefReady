import { describe, expect, it } from "vitest";
import {
  createFallbackReview,
  getGeminiFailureNotice,
} from "../lib/fallback";

describe("rules-only fallback review", () => {
  it("returns rule-based items and makes the fallback explicit", () => {
    const review = createFallbackReview(
      ["Build a modern website."],
      "Gemini is unavailable."
    );

    expect(review.mode).toBe("rules-only");
    expect(review.notice).toBe("Gemini is unavailable.");
    expect(review.items.some((item) => item.text === "modern")).toBe(true);
    expect(review.items.some((item) => item.category === "budget")).toBe(true);
  });

  it("extracts confirmed requirements from the sample request while preserving uncertain items", () => {
    const sentences = [
      "Hi! We need a modern website for our bakery ASAP.",
      "It should have a menu page and a contact form.",
      "We'll send the photos.",
      "Maybe online ordering later.",
    ];
    const review = createFallbackReview(
      sentences,
      "Gemini is unavailable."
    );

    expect(
      review.items.some(
        (item) =>
          item.category === "deliverable" &&
          item.text.toLowerCase() === "website" &&
          item.status === "Confirmed"
      )
    ).toBe(true);
    expect(
      review.items.filter(
        (item) =>
          item.category === "feature" &&
          item.sentence === 1 &&
          item.status === "Confirmed"
      )
    ).toHaveLength(2);
    expect(
      review.items.some(
        (item) =>
          item.category === "content" &&
          item.text.toLowerCase() === "menu"
      )
    ).toBe(false);
    expect(
      review.items.some(
        (item) =>
          item.category === "feature" &&
          item.text.toLowerCase() === "online ordering" &&
          item.status === "Unclear"
      )
    ).toBe(true);
    expect(
      review.items.some(
        (item) =>
          item.category === "content" &&
          item.text.toLowerCase() === "photos" &&
          item.status === "Confirmed"
      )
    ).toBe(true);
    expect(
      review.items.some(
        (item) =>
          item.category === "design" &&
          item.text.toLowerCase() === "modern" &&
          item.status === "Unclear"
      )
    ).toBe(true);
    expect(
      review.items.some(
        (item) =>
          item.category === "deadline" &&
          item.text.toUpperCase() === "ASAP" &&
          item.status === "Unclear"
      )
    ).toBe(true);
  });

  it("explains when the Gemini API quota is exhausted", () => {
    const notice = getGeminiFailureNotice(
      new Error("429 Rate limit exceeded: daily quota reached.")
    );

    expect(notice).toContain("API quota has been reached");
    expect(notice).toContain("use an API key with available quota");
  });

  it("provides a retry hint for Gemini timeouts", () => {
    const notice = getGeminiFailureNotice(
      new Error("Request timed out")
    );

    expect(notice).toContain("did not respond in time");
    expect(notice).toContain("Try again later");
  });
});
