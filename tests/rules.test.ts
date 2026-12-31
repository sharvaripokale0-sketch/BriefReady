
import { describe, it, expect } from "vitest";
import { applyRules } from "../lib/rules";
import type { Item } from "../lib/types";

describe("BriefReady Requirement Rules", () => {

  it("marks modern as Unclear", () => {

    const sentences = [
      "Build a modern website."
    ];

    const items: Item[] = [];

    const result = applyRules(sentences, items);

    const modern = result.find(
      item => item.text === "modern"
    );

    expect(modern?.status).toBe("Unclear");
  });

  it("marks ASAP as Unclear", () => {

    const sentences = [
      "Complete the project ASAP."
    ];

    const result = applyRules(sentences, []);

    const asap = result.find(
      item => item.text.toLowerCase() === "asap"
    );

    expect(asap?.status).toBe("Unclear");
  });

  it("detects missing budget", () => {

    const sentences = [
      "Build a bakery website."
    ];

    const result = applyRules(sentences, []);

    const budget = result.find(
      item => item.category === "budget"
    );

    expect(budget?.status).toBe("Missing");
  });

  it("marks requirements from maybe sentences Unclear", () => {

    const sentences = [
      "Maybe add online ordering later."
    ];

    const items: Item[] = [{
      id: "1",
      category: "feature",
      status: "Confirmed",
      text: "online ordering",
      quote: "online ordering",
      sentence: 0,
      origin: "request"
    }];

    const result = applyRules(sentences, items);

    expect(result[0].status).toBe("Unclear");
  });

});
