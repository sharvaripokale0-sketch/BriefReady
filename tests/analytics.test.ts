import { describe, expect, it } from "vitest";

import {
  buildProjectActivity,
  countProjectStatuses,
  countRequirements,
  getProjectsInRange,
} from "../lib/analytics";
import type { SavedProject } from "../lib/types";

function project(overrides: Partial<SavedProject>): SavedProject {
  return {
    id: "project-1",
    name: "Test project",
    originalRequest: "Build a website",
    review: null,
    answers: {},
    answersSaved: false,
    finalBrief: null,
    status: "Draft",
    createdAt: "2026-12-29T12:00:00.000Z",
    updatedAt: "2026-12-29T12:00:00.000Z",
    ...overrides,
  };
}

describe("project analytics", () => {
  it("counts real project statuses", () => {
    const counts = countProjectStatuses([
      project({ status: "Draft" }),
      project({ id: "2", status: "In Progress" }),
      project({ id: "3", status: "Completed" }),
    ]);
    expect(counts).toEqual({ total: 3, Draft: 1, "In Progress": 1, Completed: 1 });
  });

  it("recalculates dashboard totals when a saved project becomes completed", () => {
    const projects = [
      project({ id: "completed-1", status: "Completed" }),
      ...Array.from({ length: 4 }, (_, index) =>
        project({ id: `progress-${index + 1}`, status: "In Progress" })
      ),
    ];
    expect(countProjectStatuses(projects)).toEqual({
      total: 5,
      Draft: 0,
      "In Progress": 4,
      Completed: 1,
    });

    const updatedProjects = projects.map((entry) =>
      entry.id === "progress-1" ? { ...entry, status: "Completed" as const } : entry
    );
    expect(countProjectStatuses(updatedProjects)).toEqual({
      total: 5,
      Draft: 0,
      "In Progress": 3,
      Completed: 2,
    });
  });

  it("counts requirement statuses safely", () => {
    const counts = countRequirements([
      project({
        review: {
          sentences: [],
          mode: "rules-only",
          items: [
            { id: "1", category: "feature", status: "Confirmed", text: "Menu", quote: null, sentence: null, origin: "request" },
            { id: "2", category: "budget", status: "Missing", text: "Budget", quote: null, sentence: null, origin: "rule" },
          ],
        },
      }),
      project({ review: null }),
    ]);
    expect(counts).toEqual({ confirmed: 1, unclear: 0, missing: 1 });
  });

  it("filters projects by date range and builds activity points", () => {
    const now = new Date("2026-12-30T12:00:00.000Z");
    const projects = [
      project({ createdAt: "2026-12-30T10:00:00.000Z" }),
      project({ id: "old", createdAt: "2026-01-01T10:00:00.000Z" }),
    ];
    expect(getProjectsInRange(projects, "7", now)).toHaveLength(1);
    expect(buildProjectActivity(projects, "7", now).at(-1)?.projects).toBe(1);
  });
});
