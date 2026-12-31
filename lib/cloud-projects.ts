"use client";

import type { SavedProject } from "@/lib/types";
import { getSavedProjects } from "@/lib/project-storage";
import { getCloudProjectErrorMessage } from "@/lib/cloud-project-errors";

import {
  mapCloudRowToProject,
  mapProjectToCloudInsert,
} from "./project-mapping";
import { createClient } from "./supabase/client";

export class CloudProjectError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "CloudProjectError";
  }
}

async function getUserId(): Promise<string> {
  const supabase = createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    throw new CloudProjectError("Your session expired. Please sign in again.", {
      cause: error,
    });
  }
  return data.user.id;
}

export async function getCloudProjects(): Promise<SavedProject[]> {
  const supabase = createClient();
  const userId = await getUserId();
  const { data, error } = await supabase
    .from("projects")
    .select("*")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false });

  if (error) {
    throw new CloudProjectError(
      getCloudProjectErrorMessage("load", error),
      { cause: error }
    );
  }
  return data.map(mapCloudRowToProject);
}

export async function saveCloudProject(
  project: SavedProject
): Promise<SavedProject> {
  const supabase = createClient();
  const userId = await getUserId();
  const { data, error } = await supabase
    .from("projects")
    .upsert(mapProjectToCloudInsert(project, userId), { onConflict: "id" })
    .select("*")
    .single();

  if (error) {
    throw new CloudProjectError(getCloudProjectErrorMessage("save", error), {
      cause: error,
    });
  }
  if (!data) {
    throw new CloudProjectError("Supabase did not return the saved project. The project may not have been inserted.");
  }
  return mapCloudRowToProject(data);
}

export async function updateCloudProject(
  project: SavedProject
): Promise<SavedProject> {
  const supabase = createClient();
  const userId = await getUserId();
  const cloudData = mapProjectToCloudInsert(project, userId);
  const { data, error } = await supabase
    .from("projects")
    .update({
      project_name: cloudData.project_name,
      original_request: cloudData.original_request,
      analysis_data: cloudData.analysis_data,
      user_answers: cloudData.user_answers,
      answers_saved: cloudData.answers_saved,
      final_brief: cloudData.final_brief,
      status: cloudData.status,
      updated_at: new Date().toISOString(),
    })
    .eq("id", project.id)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error) {
    throw new CloudProjectError(
      getCloudProjectErrorMessage("update", error),
      { cause: error }
    );
  }
  if (!data) {
    throw new CloudProjectError("Supabase did not return the updated project. It may no longer be accessible to this account.");
  }
  return mapCloudRowToProject(data);
}

export async function deleteCloudProject(id: string): Promise<void> {
  const supabase = createClient();
  const userId = await getUserId();
  const { data, error } = await supabase
    .from("projects")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)
    .select("id")
    .single();

  if (error || !data) {
    throw new CloudProjectError(
      getCloudProjectErrorMessage("delete", error),
      { cause: error ?? undefined }
    );
  }
}

export async function migrateLocalProjectsToCloud(): Promise<void> {
  const localProjects = getSavedProjects();
  if (localProjects.length === 0) return;

  const cloudProjects = await getCloudProjects();
  const cloudIds = new Set(cloudProjects.map((project) => project.id));
  for (const project of localProjects) {
    if (!cloudIds.has(project.id)) {
      await saveCloudProject(project);
      cloudIds.add(project.id);
    }
  }
}
