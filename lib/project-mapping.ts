import { isSavedProject } from "./project-storage";
import { normalizeSavedProject } from "./project-normalization";
import type { SavedProject } from "./types";

import type { Database, Json } from "./supabase/database.types";

export type CloudProjectRow =
  Database["public"]["Tables"]["projects"]["Row"];

export class ProjectMappingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProjectMappingError";
  }
}

function toJson(value: unknown): Json {
  return JSON.parse(JSON.stringify(value)) as Json;
}

export function mapCloudRowToProject(row: CloudProjectRow): SavedProject {
  const analysis =
    typeof row.analysis_data === "object" && row.analysis_data !== null && !Array.isArray(row.analysis_data)
      ? row.analysis_data as Record<string, unknown>
      : {};

  const candidate = normalizeSavedProject({
    id: row.id,
    name: row.project_name,
    originalRequest:
      typeof row.original_request === "string"
        ? row.original_request
        : analysis.originalRequest,
    review: analysis.review ?? (analysis as Record<string, unknown>).analysis,
    answers:
      typeof row.user_answers === "object" && row.user_answers !== null && !Array.isArray(row.user_answers)
        ? row.user_answers
        : analysis.answers,
    answersSaved:
      typeof row.answers_saved === "boolean"
        ? row.answers_saved
        : analysis.answersSaved,
    finalBrief: row.final_brief,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });

  if (!candidate) {
    throw new ProjectMappingError(
      `Project "${row.project_name || "Untitled Project"}" does not contain a recoverable project ID.`
    );
  }
  return candidate;
}

export function mapProjectToCloudInsert(
  project: SavedProject,
  userId: string
): Database["public"]["Tables"]["projects"]["Insert"] {
  return {
    id: project.id,
    user_id: userId,
    project_name: project.name,
    original_request: project.originalRequest,
    analysis_data: toJson({
      review: project.review,
      answers: project.answers,
      answersSaved: project.answersSaved,
    }),
    user_answers: toJson(project.answers),
    answers_saved: project.answersSaved,
    final_brief: project.finalBrief ? toJson(project.finalBrief) : null,
    status: project.status,
    created_at: project.createdAt,
    updated_at: new Date().toISOString(),
  };
}
