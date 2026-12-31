import { describe, expect, it } from "vitest";
import {
  calculateProjectStatus,
  deleteProject,
  getSavedProjects,
  ProjectStorageError,
  saveProject,
  updateProject,
} from "../lib/project-storage";
import type { SavedProject } from "../lib/types";

function createStorage(initialValue: string | null = null) {
  let value = initialValue;
  return {
    getItem: () => value,
    setItem: (_key: string, nextValue: string) => {
      value = nextValue;
    },
    read: () => value,
  };
}

function createProject(
  overrides: Partial<SavedProject> = {}
): SavedProject {
  const now = "2026-12-29T12:00:00.000Z";
  return {
    id: "project-1",
    name: "Bakery Website",
    originalRequest: "Build a bakery website.",
    review: null,
    answers: {},
    answersSaved: false,
    finalBrief: null,
    status: "Draft",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("project history storage", () => {
  it("saves, reads, updates, and deletes projects", () => {
    const storage = createStorage();
    const project = createProject();

    expect(saveProject(project, storage)).toHaveLength(1);
    expect(getSavedProjects(storage)[0].name).toBe("Bakery Website");

    const renamed = updateProject(
      project.id,
      { name: "Bakery Redesign" },
      storage
    );
    expect(renamed[0].name).toBe("Bakery Redesign");
    expect(renamed[0].createdAt).toBe(project.createdAt);
    expect(Date.parse(renamed[0].updatedAt)).toBeGreaterThanOrEqual(
      Date.parse(project.updatedAt)
    );

    expect(deleteProject(project.id, storage)).toEqual([]);
    expect(getSavedProjects(storage)).toEqual([]);
  });

  it("keeps previously saved projects when another project is created", () => {
    const storage = createStorage();
    saveProject(createProject(), storage);
    saveProject(
      createProject({
        id: "project-2",
        name: "Portfolio",
        originalRequest: "Build a portfolio site.",
      }),
      storage
    );

    expect(getSavedProjects(storage).map((project) => project.id)).toEqual([
      "project-2",
      "project-1",
    ]);
  });

  it("replaces a saved project with the same ID instead of duplicating it", () => {
    const storage = createStorage();
    const existing = createProject();
    saveProject(existing, storage);
    saveProject({ ...existing, name: "Updated Bakery Website" }, storage);

    const savedProjects = getSavedProjects(storage);
    expect(savedProjects).toHaveLength(1);
    expect(savedProjects[0].id).toBe(existing.id);
    expect(savedProjects[0].name).toBe("Updated Bakery Website");
  });

  it("preserves saved answers and edited final brief content", () => {
    const storage = createStorage();
    const project = createProject({
      answers: { "missing-budget": "$2,000" },
      answersSaved: true,
      finalBrief: {
        sections: [
          {
            title: "Project Overview",
            content: ["Updated bakery website"],
          },
        ],
        text: "FINAL PROJECT BRIEF\n\nPROJECT OVERVIEW\n- Updated bakery website",
      },
    });

    saveProject(project, storage);
    const reopened = getSavedProjects(storage)[0];

    expect(reopened.answers).toEqual({ "missing-budget": "$2,000" });
    expect(reopened.finalBrief?.text).toContain("Updated bakery website");
    expect(reopened.finalBrief?.sections[0].content).toEqual([
      "Updated bakery website",
    ]);
  });

  it("keeps edited brief title and requirements after saving and reopening", () => {
    const storage = createStorage();
    const project = createProject({
      finalBrief: {
        sections: [
          { title: "Project Title", content: ["Bakery Website"] },
          { title: "Functional Requirements", content: ["Menu page"] },
        ],
        text: "FINAL PROJECT BRIEF",
      },
    });
    saveProject(project, storage);

    updateProject(
      project.id,
      {
        name: "Bakery Refresh",
        finalBrief: {
          sections: [
            { title: "Project Title", content: ["Bakery Refresh"] },
            {
              title: "Functional Requirements",
              content: ["Menu page", "Online ordering"],
            },
          ],
          text: "FINAL PROJECT BRIEF\n\nPROJECT TITLE\n- Bakery Refresh\n\nFUNCTIONAL REQUIREMENTS\n- Menu page\n- Online ordering",
        },
      },
      storage
    );

    const reopened = getSavedProjects(storage)[0];
    expect(reopened.name).toBe("Bakery Refresh");
    expect(reopened.finalBrief?.sections[0].content).toEqual(["Bakery Refresh"]);
    expect(reopened.finalBrief?.sections[1].content).toEqual([
      "Menu page",
      "Online ordering",
    ]);
    expect(reopened.finalBrief?.text).toContain("- Online ordering");
  });

  it("ignores malformed project entries while retaining valid ones", () => {
    const storage = createStorage(
      JSON.stringify([createProject(), { id: "invalid", name: 7 }])
    );

    expect(getSavedProjects(storage)).toHaveLength(1);
  });

  it("reports corrupted JSON and storage access failures", () => {
    expect(() => getSavedProjects(createStorage("{broken"))).toThrow(
      ProjectStorageError
    );

    const inaccessibleStorage = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {},
    };
    expect(() => getSavedProjects(inaccessibleStorage)).toThrow(
      "Could not read project history"
    );
  });

  it("calculates status from saved answers, scope decisions, and the saved brief", () => {
    const review = {
      sentences: [],
      items: [
        {
          id: "website",
          category: "deliverable" as const,
          status: "Confirmed" as const,
          text: "website",
          quote: "website",
          sentence: 0,
          origin: "request" as const,
        },
      ],
      mode: "rules-only" as const,
    };
    const brief = {
      sections: [{ title: "Project Overview" as const, content: ["Website"] }],
      text: "FINAL PROJECT BRIEF",
    };

    expect(calculateProjectStatus(createProject())).toBe("Draft");
    expect(
      calculateProjectStatus({ ...createProject(), review, finalBrief: null })
    ).toBe("In Progress");
    expect(
      calculateProjectStatus({ ...createProject(), review, finalBrief: brief })
    ).toBe("Completed");
    expect(
      calculateProjectStatus({
        ...createProject(),
        review: { ...review, items: [{ ...review.items[0], status: "Unclear" }] },
        finalBrief: brief,
      })
    ).toBe("In Progress");
    expect(
      calculateProjectStatus({
        ...createProject(),
        review: {
          ...review,
          items: [{ ...review.items[0], status: "Unclear", futureScopeAccepted: true }],
        },
        answersSaved: true,
        finalBrief: brief,
      })
    ).toBe("Completed");

    const answeredRequirement = {
      ...review,
      items: [{
        ...review.items[0],
        status: "Confirmed" as const,
        text: "$2,000",
        origin: "user" as const,
        answer: "$2,000",
      }],
    };
    expect(
      calculateProjectStatus({
        ...createProject(),
        review: answeredRequirement,
        answers: { website: "$2,000" },
        answersSaved: true,
        finalBrief: brief,
      })
    ).toBe("Completed");
    expect(
      calculateProjectStatus({
        ...createProject(),
        review: answeredRequirement,
        answers: { website: "$1,500" },
        answersSaved: true,
        finalBrief: brief,
      })
    ).toBe("In Progress");
  });
});
