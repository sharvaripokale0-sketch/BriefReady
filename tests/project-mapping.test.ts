import { describe, expect, it } from "vitest";

import {
  mapCloudRowToProject,
  mapProjectToCloudInsert,
  ProjectMappingError,
} from "../lib/project-mapping";
import type { CloudProjectRow } from "../lib/project-mapping";
import type { SavedProject } from "../lib/types";

const savedProject: SavedProject = {
  id: "ee7b94fc-e435-435e-96e1-77731f8952f8",
  name: "Bakery Website",
  originalRequest: "Build a bakery website.",
  review: {
    sentences: ["Build a bakery website."],
    items: [
      {
        id: "missing-budget",
        category: "budget",
        status: "Confirmed",
        text: "$2,000",
        quote: null,
        sentence: null,
        origin: "user",
        answer: "$2,000",
      },
    ],
    mode: "rules-only",
  },
  answers: { "missing-budget": "$2,000" },
  answersSaved: true,
  finalBrief: {
    sections: [
      {
        title: "Project Overview",
        content: ["Updated bakery website"],
      },
    ],
    text: "Final edited project brief",
  },
  status: "Completed",
  createdAt: "2026-12-29T12:00:00.000Z",
  updatedAt: "2026-12-29T13:00:00.000Z",
};

function createCloudRow(): CloudProjectRow {
  const insert = mapProjectToCloudInsert(savedProject, "user-123");
  return {
    id: savedProject.id,
    user_id: "user-123",
    project_name: insert.project_name,
    original_request: insert.original_request,
    analysis_data: insert.analysis_data,
    user_answers: insert.user_answers,
    answers_saved: insert.answers_saved,
    final_brief: insert.final_brief,
    status: insert.status,
    created_at: savedProject.createdAt,
    updated_at: savedProject.updatedAt,
  };
}

describe("cloud project mapping", () => {
  it("maps complete project data to a user-owned database row", () => {
    const row = mapProjectToCloudInsert(savedProject, "user-123");

    expect(row.user_id).toBe("user-123");
    expect(row.project_name).toBe(savedProject.name);
    expect(row.original_request).toBe(savedProject.originalRequest);
    expect(row.analysis_data).toMatchObject({
      review: savedProject.review,
      answers: savedProject.answers,
      answersSaved: true,
    });
    expect(row.user_answers).toEqual(savedProject.answers);
    expect(row.answers_saved).toBe(true);
    expect(row.final_brief).toEqual(savedProject.finalBrief);
    expect(row.status).toBe("Completed");
    expect(row.created_at).toBe(savedProject.createdAt);
  });

  it("restores answers and edited briefs when reopening a cloud project", () => {
    expect(mapCloudRowToProject(createCloudRow())).toEqual(savedProject);
  });

  it("persists an accepted future-scope decision in requirement analysis", () => {
    const acceptedProject: SavedProject = {
      ...savedProject,
      status: "In Progress",
      review: {
        sentences: ["Maybe add reporting later."],
        items: [{
          id: "reporting",
          category: "feature",
          status: "Unclear",
          text: "reporting dashboard",
          quote: "Maybe add reporting later.",
          sentence: 0,
          origin: "request",
          futureScopeAccepted: true,
        }],
        mode: "rules-only",
      },
    };
    const cloudRow = mapProjectToCloudInsert(acceptedProject, "user-123");
    const restored = mapCloudRowToProject({
      ...createCloudRow(),
      analysis_data: cloudRow.analysis_data,
      user_answers: cloudRow.user_answers,
      answers_saved: cloudRow.answers_saved,
      status: cloudRow.status,
    });

    expect(restored.review?.items[0].futureScopeAccepted).toBe(true);
  });

  it("normalizes legacy brief headings when reopening saved projects", () => {
    const row = createCloudRow();
    const restored = mapCloudRowToProject({
      ...row,
      final_brief: {
        sections: [
          {
            title: "Required Features and Deliverables",
            content: ["feature: course listings"],
          },
          {
            title: "Pending Clarifications",
            content: ["budget: Not specified"],
          },
        ],
        text: "Legacy brief",
      },
    });

    expect(restored.finalBrief?.sections.map((section) => section.title)).toEqual([
      "Functional Requirements",
      "Assumptions and Pending Client Confirmations",
    ]);
  });

  it("normalizes missing optional analysis data safely", () => {
    const row = createCloudRow();
    const recovered = mapCloudRowToProject({
      ...row,
      analysis_data: [],
      user_answers: null as never,
      answers_saved: null as never,
      final_brief: null,
    });

    expect(recovered.id).toBe(savedProject.id);
    expect(recovered.name).toBe(savedProject.name);
    expect(recovered.review).toBeNull();
    expect(recovered.answers).toEqual({});
    expect(recovered.finalBrief).toBeNull();
  });

  it("rejects only data with no recoverable project ID", () => {
    const row = createCloudRow();
    expect(() =>
      mapCloudRowToProject({ ...row, id: "" })
    ).toThrow(ProjectMappingError);
  });

  it("opens legacy snake_case project rows with incomplete optional fields", () => {
    const row = createCloudRow();
    const recovered = mapCloudRowToProject({
      ...row,
      project_name: "College Website",
      original_request: "Build a college website",
      analysis_data: {
        review: {
          sentences: ["Build a college website"],
          items: [
            {
              id: "legacy-budget",
              category: "unknown-category",
              status: "UnknownStatus",
              text: "Budget not provided",
              quote: null,
              sentence: null,
            },
          ],
        },
        answers: { "legacy-budget": "$1000" },
      },
      user_answers: null as never,
      answers_saved: true,
      final_brief: null,
    });

    expect(recovered.name).toBe("College Website");
    expect(recovered.originalRequest).toBe("Build a college website");
    expect(recovered.answers).toEqual({ "legacy-budget": "$1000" });
    expect(recovered.review?.items[0].category).toBe("deliverable");
    expect(recovered.review?.items[0].status).toBe("Missing");
  });
});
