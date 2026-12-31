
import { describe, it, expect } from "vitest";
import { calculateCoverage } from "../lib/coverage";
import type { Item } from "../lib/types";

describe("Coverage Calculation", () => {

  const items: Item[] = [
    {
      id: "1",
      category: "feature",
      status: "Confirmed",
      text: "Menu page",
      quote: "menu page",
      sentence: 0,
      origin: "request",
    },
    {
      id: "2",
      category: "design",
      status: "Confirmed",
      text: "Website design",
      quote: "website design",
      sentence: 0,
      origin: "request",
    },
    {
      id: "3",
      category: "feature",
      status: "Unclear",
      text: "Online ordering",
      quote: "online ordering later",
      sentence: 1,
      origin: "request",
    },
    {
      id: "4",
      category: "budget",
      status: "Missing",
      text: "To be confirmed",
      quote: null,
      sentence: null,
      origin: "rule",
    },
  ];

  it("calculates requirement counts", () => {
    const result = calculateCoverage(items);

    expect(result.confirmed).toBe(2);
    expect(result.unclear).toBe(1);
    expect(result.missing).toBe(1);
  });

  it("calculates coverage percentage", () => {
    const result = calculateCoverage(items);

    expect(result.percentage).toBe(50);
  });

  it("returns zero for empty requirements", () => {
    const result = calculateCoverage([]);

    expect(result.percentage).toBe(0);
  });

});
