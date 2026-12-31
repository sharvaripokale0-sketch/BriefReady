import type { FinalProjectBrief } from "./types";

export type BriefDateDisplay = {
  label: "Generated" | "Last project update";
  date: Date;
} | null;

export function getBriefDateDisplay(
  brief: FinalProjectBrief,
  projectUpdatedAt?: string
): BriefDateDisplay {
  const generatedAt = brief.generatedAt ? new Date(brief.generatedAt) : null;
  if (generatedAt && Number.isFinite(generatedAt.getTime())) {
    return { label: "Generated", date: generatedAt };
  }

  const updatedAt = projectUpdatedAt ? new Date(projectUpdatedAt) : null;
  if (updatedAt && Number.isFinite(updatedAt.getTime())) {
    return { label: "Last project update", date: updatedAt };
  }

  return null;
}