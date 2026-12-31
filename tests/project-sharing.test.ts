import { describe, expect, it } from "vitest";

import {
  createShareToken,
  hashShareToken,
  isValidShareToken,
} from "../lib/share-token";
import { getShareCreationErrorMessage } from "../lib/share-errors";
import { shareFeedbackSchema } from "../lib/share-validation";

describe("secure project sharing", () => {
  it("creates unique bearer tokens and stores only a fixed-size digest", () => {
    const firstToken = createShareToken();
    const secondToken = createShareToken();
    const digest = hashShareToken(firstToken);

    expect(isValidShareToken(firstToken)).toBe(true);
    expect(isValidShareToken(secondToken)).toBe(true);
    expect(firstToken).not.toBe(secondToken);
    expect(digest).toMatch(/^[a-f0-9]{64}$/);
    expect(digest).not.toBe(firstToken);
    expect(hashShareToken(firstToken)).toBe(digest);
  });

  it("rejects malformed, truncated, and empty sharing tokens", () => {
    expect(isValidShareToken("")).toBe(false);
    expect(isValidShareToken("short-token")).toBe(false);
    expect(isValidShareToken(`${"a".repeat(42)}!`)).toBe(false);
  });

  it("validates bounded feedback and supported decisions", () => {
    expect(
      shareFeedbackSchema.safeParse({
        feedback: "Please add a traveler profile section.",
        action: "request_changes",
      }).success
    ).toBe(true);
    expect(
      shareFeedbackSchema.safeParse({ feedback: "", action: "approve" }).success
    ).toBe(true);
      expect(
        shareFeedbackSchema.safeParse({ feedback: "", action: "request_changes" }).success
      ).toBe(false);
    expect(
      shareFeedbackSchema.safeParse({ feedback: "Approved", action: "delete_project" }).success
    ).toBe(false);
    expect(
      shareFeedbackSchema.safeParse({
        feedback: "x".repeat(5001),
        action: "feedback",
      }).success
    ).toBe(false);
  });

  it("turns common Supabase share failures into actionable safe messages", () => {
    expect(getShareCreationErrorMessage({ code: "PGRST205", message: "private detail" }))
      .toContain("Run the latest supabase/schema.sql");
    expect(getShareCreationErrorMessage({ code: "42501", message: "private detail" }))
      .toContain("RLS policies");
    expect(getShareCreationErrorMessage({ code: "23503", message: "private detail" }))
      .toContain("project is no longer available");
    expect(getShareCreationErrorMessage({ code: "unknown", message: "private detail" }))
      .not.toContain("private detail");
  });
});