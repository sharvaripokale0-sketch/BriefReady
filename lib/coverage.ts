
import type { Item } from "./types";

export type CoverageResult = {
  confirmed: number;
  unclear: number;
  missing: number;
  total: number;
  percentage: number;
};

export function calculateCoverage(
  items: Item[]
): CoverageResult {

  const confirmed = items.filter(
    item => item.status === "Confirmed"
  ).length;

  const unclear = items.filter(
    item => item.status === "Unclear"
  ).length;

  const missing = items.filter(
    item => item.status === "Missing"
  ).length;

  const total = confirmed + unclear + missing;

  const percentage =
    total === 0
      ? 0
      : Math.round((confirmed / total) * 100);

  return {
    confirmed,
    unclear,
    missing,
    total,
    percentage,
  };
}
