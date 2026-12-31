import { z } from "zod";
import { normalizeSavedProject } from "./project-normalization";
import { calculateProjectStatus as calculateStatus } from "./project-completion";

import type {
  BriefSection,
  FinalProjectBrief,
  Item,
  ProjectStatus,
  ReviewResponse,
  SavedProject,
} from "./types";

const STORAGE_KEY = "briefready.projects.v1";

const itemSchema = z.object({
  id: z.string(),
  category: z.enum([
    "deliverable",
    "feature",
    "content",
    "design",
    "audience",
    "constraint",
    "deadline",
    "budget",
    "responsibility",
    "done",
  ]),
  status: z.enum(["Confirmed", "Unclear", "Missing"]),
  text: z.string(),
  quote: z.string().nullable(),
  sentence: z.number().int().nonnegative().nullable(),
  origin: z.enum(["request", "rule", "user", "client-answer"]),
  answer: z.string().optional(),
  futureScopeAccepted: z.boolean().optional(),
});

const reviewSchema = z.object({
  sentences: z.array(z.string()),
  items: z.array(itemSchema),
  mode: z.enum(["ai", "rules-only"]),
  notice: z.string().optional(),
});

const briefSectionSchema = z.object({
  title: z.enum([
    "Project Title",
    "Project Overview",
    "Project Objectives",
    "Target Audience",
    "Functional Requirements",
    "Design Requirements",
    "Content and Deliverables",
    "Budget and Timeline",
    "Technical Requirements",
    "Future Scope",
    "Assumptions and Pending Client Confirmations",
  ]),
  content: z.array(z.string()),
});

const finalBriefSchema = z.object({
  sections: z.array(briefSectionSchema),
  text: z.string(),
  generatedAt: z.string().datetime().optional(),
});

const projectSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(100),
  originalRequest: z.string(),
  review: reviewSchema.nullable(),
  answers: z.record(z.string(), z.string()),
  answersSaved: z.boolean(),
  finalBrief: finalBriefSchema.nullable(),
  status: z.enum(["Draft", "In Progress", "Completed"]),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

type StorageAdapter = Pick<Storage, "getItem" | "setItem">;

export class ProjectStorageError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ProjectStorageError";
  }
}

function getStorage(): StorageAdapter {
  if (typeof window === "undefined") {
    throw new ProjectStorageError("Project history is only available in a browser.");
  }

  try {
    return window.localStorage;
  } catch (error) {
    throw new ProjectStorageError(
      "Browser storage is unavailable. Check your browser privacy settings.",
      { cause: error }
    );
  }
}

function readProjects(storage: StorageAdapter): SavedProject[] {
  let raw: string | null;

  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch (error) {
    throw new ProjectStorageError(
      "Could not read project history from browser storage.",
      { cause: error }
    );
  }

  if (raw === null) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new ProjectStorageError(
      "Saved project history is damaged and could not be read.",
      { cause: error }
    );
  }

  if (!Array.isArray(parsed)) {
    throw new ProjectStorageError(
      "Saved project history has an invalid format."
    );
  }

  return parsed.flatMap((entry) => {
    const normalized = normalizeSavedProject(entry);
    return normalized ? [normalized] : [];
  });
}

function writeProjects(
  projects: SavedProject[],
  storage: StorageAdapter
): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(projects));
  } catch (error) {
    throw new ProjectStorageError(
      "Could not save project history. Check available browser storage.",
      { cause: error }
    );
  }
}

export function getSavedProjects(
  storage: StorageAdapter = getStorage()
): SavedProject[] {
  return readProjects(storage).sort(
    (first, second) =>
      Date.parse(second.updatedAt) - Date.parse(first.updatedAt)
  );
}

export function saveProject(
  project: SavedProject,
  storage: StorageAdapter = getStorage()
): SavedProject[] {
  const validated = projectSchema.parse(project);
  const projects = readProjects(storage);
  const existing = projects.find((entry) => entry.id === validated.id);
  const now = new Date().toISOString();
  const savedProject: SavedProject = {
    ...validated,
    createdAt: existing?.createdAt ?? validated.createdAt,
    updatedAt: now,
  };
  const updatedProjects = [
    savedProject,
    ...projects.filter((entry) => entry.id !== savedProject.id),
  ];

  writeProjects(updatedProjects, storage);
  return updatedProjects;
}

export function updateProject(
  id: string,
  updates: Partial<
    Pick<
      SavedProject,
      | "name"
      | "originalRequest"
      | "review"
      | "answers"
      | "answersSaved"
      | "finalBrief"
      | "status"
    >
  >,
  storage: StorageAdapter = getStorage()
): SavedProject[] {
  const projects = readProjects(storage);
  const existing = projects.find((project) => project.id === id);

  if (!existing) {
    throw new ProjectStorageError("The selected project no longer exists.");
  }

  const updated = projectSchema.parse({
    ...existing,
    ...updates,
    updatedAt: new Date().toISOString(),
  });
  const updatedProjects = projects.map((project) =>
    project.id === id ? updated : project
  );

  writeProjects(updatedProjects, storage);
  return updatedProjects.sort(
    (first, second) =>
      Date.parse(second.updatedAt) - Date.parse(first.updatedAt)
  );
}

export function deleteProject(
  id: string,
  storage: StorageAdapter = getStorage()
): SavedProject[] {
  const updatedProjects = readProjects(storage).filter(
    (project) => project.id !== id
  );
  writeProjects(updatedProjects, storage);
  return updatedProjects;
}

export function calculateProjectStatus(
  project: Pick<
    SavedProject,
    "review" | "answers" | "answersSaved" | "finalBrief"
  >
): ProjectStatus {
  return calculateStatus(project);
}

export function createSavedProject(
  values: Omit<SavedProject, "id" | "createdAt" | "updatedAt">
): SavedProject {
  const now = new Date().toISOString();
  return {
    ...values,
    id: globalThis.crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
  };
}

export function isSavedProject(value: unknown): value is SavedProject {
  return normalizeSavedProject(value) !== null;
}

export type { BriefSection, FinalProjectBrief, Item, ProjectStatus, ReviewResponse };
