import { describe, expect, it } from "vitest";

import {
  applySavedAnswersToReview,
  getProjectCompletionChecklist,
} from "../lib/project-completion";
import type { SavedProject } from "../lib/types";

function project(overrides: Partial<SavedProject> = {}): SavedProject {
  return {
    id: "travel-1",
    name: "Travel Website",
    originalRequest: "Build a travel website.",
    review: {
      sentences: [],
      mode: "rules-only",
      items: [
        {
          id: "destination-search",
          category: "feature",
          status: "Missing",
          text: "Destination search behavior",
          quote: null,
          sentence: null,
          origin: "rule",
        },
        {
          id: "online-booking",
          category: "feature",
          status: "Unclear",
          text: "Online booking integration",
          quote: "booking integration",
          sentence: 0,
          origin: "request",
        },
      ],
    },
    answers: {},
    answersSaved: false,
    finalBrief: null,
    status: "In Progress",
    createdAt: "2026-12-30T12:00:00.000Z",
    updatedAt: "2026-12-30T12:00:00.000Z",
    ...overrides,
  };
}

const savedBrief = {
  sections: [{ title: "Project Title" as const, content: ["Travel Website"] }],
  text: "FINAL PROJECT BRIEF\nTravel Website",
};

describe("project completion assessment", () => {
  it("repairs answered Missing and clarified Unclear analysis from persisted answers", () => {
    const saved = project({
      answers: {
        "destination-search": "Search by destination and travel dates",
        "online-booking": "Use the existing booking provider",
      },
      answersSaved: true,
      finalBrief: savedBrief,
    });
    const repairedReview = applySavedAnswersToReview(
      saved.review,
      saved.answers,
      saved.answersSaved
    );

    expect(repairedReview?.items.map((item) => item.status)).toEqual([
      "Confirmed",
      "Confirmed",
    ]);
    expect(repairedReview?.items[0].answer).toBe(
      "Search by destination and travel dates"
    );
    expect(repairedReview?.items[1].answer).toBe(
      "Use the existing booking provider"
    );
  });

  it("marks accepted future scope separately from unresolved unclear items", () => {
    const saved = project({
      review: {
        sentences: [],
        mode: "rules-only",
        items: [{
          id: "mobile-app",
          category: "feature",
          status: "Unclear",
          text: "Mobile app",
          quote: null,
          sentence: null,
          origin: "request",
          futureScopeAccepted: true,
        }],
      },
      answersSaved: true,
      finalBrief: savedBrief,
    });
    const checklist = getProjectCompletionChecklist(saved, {
      finalBriefSaved: true,
      databaseStatus: "Completed",
    });

    expect(checklist.unclearRequirementsResolved).toBe(true);
    expect(checklist.blockers).toEqual([]);
  });

  it("reports precise blockers when answers and saved brief are incomplete", () => {
    const checklist = getProjectCompletionChecklist(project(), {
      finalBriefSaved: false,
      databaseStatus: "In Progress",
    });

    expect(checklist.missingRequirementsAnswered).toBe(false);
    expect(checklist.unclearRequirementsResolved).toBe(false);
    expect(checklist.finalBriefGenerated).toBe(false);
    expect(checklist.finalBriefSaved).toBe(false);
    expect(checklist.databaseStatusUpdated).toBe(false);
    expect(checklist.blockers).toEqual([
      "Answer and save 1 Missing requirement: Destination search behavior.",
      "Resolve or accept 1 Unclear requirement as future scope: Online booking integration.",
      "Generate the final project brief.",
    ]);
  });

  it("requires a saved brief and a confirmed database status before completion", () => {
    const saved = project({
      review: {
        sentences: [],
        mode: "rules-only",
        items: [{
          id: "destination-search",
          category: "feature",
          status: "Confirmed",
          text: "Search by destination and travel dates",
          quote: null,
          sentence: null,
          origin: "user",
          answer: "Search by destination and travel dates",
        }],
      },
      answers: {
        "destination-search": "Search by destination and travel dates",
      },
      answersSaved: true,
      finalBrief: savedBrief,
    });

    const unsavedBrief = getProjectCompletionChecklist(saved, {
      finalBriefSaved: false,
      databaseStatus: "In Progress",
    });
    expect(unsavedBrief.finalBriefGenerated).toBe(true);
    expect(unsavedBrief.finalBriefSaved).toBe(false);
    expect(unsavedBrief.blockers).toContain("Save the final project brief to Supabase.");

    const statusNotUpdated = getProjectCompletionChecklist(saved, {
      finalBriefSaved: true,
      databaseStatus: "In Progress",
    });
    expect(statusNotUpdated.complete).toBe(false);
    expect(statusNotUpdated.blockers).toContain(
      "The Supabase status has not yet been confirmed as Completed."
    );
  });
});