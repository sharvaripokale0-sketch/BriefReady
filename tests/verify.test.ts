
import { describe, it, expect } from "vitest";
import { verifyItems } from "../lib/verify";
import type { Item } from "../lib/types";

describe("Proof Lock Verification", () => {

  const sentences = [
    "Build a bakery website with a menu page."
  ];

  const createItem = (
    quote: string | null,
    status: Item["status"] = "Confirmed"
  ): Item => ({
    id: "1",
    category: "feature",
    status,
    text: quote ?? "To be confirmed",
    quote,
    sentence: quote ? 0 : null,
    origin: "request"
  });

  it("accepts an exact quote", () => {
    const result = verifyItems(
      sentences,
      [createItem("menu page")]
    );

    expect(result).toHaveLength(1);
  });

  it("rejects an invented quote", () => {
    const result = verifyItems(
      sentences,
      [createItem("online payment system")]
    );

    expect(result).toHaveLength(0);
  });

  it("rejects an invalid sentence index", () => {
    const item = createItem("menu page");
    item.sentence = 5;

    const result = verifyItems(sentences, [item]);

    expect(result).toHaveLength(0);
  });

  it("accepts a Missing item without a quote", () => {
    const result = verifyItems(
      sentences,
      [createItem(null, "Missing")]
    );

    expect(result).toHaveLength(1);
  });

});
