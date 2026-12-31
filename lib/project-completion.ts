import type { ProjectStatus, ReviewResponse, SavedProject } from "./types";

export type ProjectCompletionChecklist = {
  missingRequirementsAnswered: boolean;
  unclearRequirementsResolved: boolean;
  finalBriefGenerated: boolean;
  finalBriefSaved: boolean;
  databaseStatusUpdated: boolean;
  answersReflectedInAnalysis: boolean;
  complete: boolean;
  blockers: string[];
};

export function applySavedAnswersToReview(
  review: ReviewResponse | null,
  answers: Record<string, string>,
  answersSaved: boolean
): ReviewResponse | null {
  if (!review || !answersSaved) return review;

  return {
    ...review,
    items: review.items.map((item) => {
      const answer = answers[item.id]?.trim();
      if (!answer || (item.status !== "Missing" && item.status !== "Unclear")) {
        return item;
      }

      return {
        ...item,
        status: "Confirmed",
        text: answer,
        answer,
        origin: "user",
        futureScopeAccepted: false,
      };
    }),
  };
}

export function getProjectCompletionChecklist(
  project: Pick<
    SavedProject,
    "review" | "answers" | "answersSaved" | "finalBrief"
  >,
  options: {
    finalBriefSaved?: boolean;
    databaseStatus?: ProjectStatus;
  } = {}
): ProjectCompletionChecklist {
  const items = project.review?.items ?? [];
  const missingItems = items.filter((item) => item.status === "Missing");
  const unclearItems = items.filter((item) => item.status === "Unclear");
  const unresolvedUnclearItems = unclearItems.filter(
    (item) => !item.futureScopeAccepted || !project.answersSaved
  );
  const userAnsweredItems = items.filter(
    (item) => item.origin === "user" && Boolean(item.answer?.trim())
  );
  const answersReflectedInAnalysis = userAnsweredItems.every((item) => {
    const savedAnswer = project.answers[item.id]?.trim();
    return (
      project.answersSaved &&
      savedAnswer === item.answer?.trim() &&
      item.status === "Confirmed"
    );
  });
  const missingRequirementsAnswered = missingItems.length === 0;
  const unclearRequirementsResolved = unclearItems.every(
    (item) => item.futureScopeAccepted === true && project.answersSaved
  );
  const finalBriefGenerated = Boolean(
    project.finalBrief?.text.trim() && project.finalBrief.sections.length > 0
  );
  const finalBriefSaved =
    options.finalBriefSaved ?? finalBriefGenerated;
  const prerequisitesComplete =
    Boolean(project.review) &&
    missingRequirementsAnswered &&
    unclearRequirementsResolved &&
    answersReflectedInAnalysis &&
    finalBriefGenerated &&
    finalBriefSaved;
  const databaseStatusUpdated = options.databaseStatus === "Completed";
  const blockers: string[] = [];

  if (!project.review) blockers.push("Requirement analysis has not been saved.");
  if (missingItems.length > 0) {
    blockers.push(
      `Answer and save ${missingItems.length} Missing requirement${missingItems.length === 1 ? "" : "s"}: ${missingItems.map((item) => item.text).join("; ")}.`
    );
  }
  if (unresolvedUnclearItems.length > 0) {
    blockers.push(
      `Resolve or accept ${unresolvedUnclearItems.length} Unclear requirement${unresolvedUnclearItems.length === 1 ? "" : "s"} as future scope: ${unresolvedUnclearItems.map((item) => item.text).join("; ")}.`
    );
  }
  if (!answersReflectedInAnalysis) {
    blockers.push("Saved answers are not fully reflected in confirmed requirement analysis.");
  }
  if (!finalBriefGenerated) blockers.push("Generate the final project brief.");
  if (finalBriefGenerated && !finalBriefSaved) blockers.push("Save the final project brief to Supabase.");
  if (prerequisitesComplete && !databaseStatusUpdated) {
    blockers.push("The Supabase status has not yet been confirmed as Completed.");
  }

  return {
    missingRequirementsAnswered,
    unclearRequirementsResolved,
    finalBriefGenerated,
    finalBriefSaved,
    databaseStatusUpdated,
    answersReflectedInAnalysis,
    complete: prerequisitesComplete && databaseStatusUpdated,
    blockers,
  };
}

export function calculateProjectStatus(
  project: Pick<
    SavedProject,
    "review" | "answers" | "answersSaved" | "finalBrief"
  >
): ProjectStatus {
  const checklist = getProjectCompletionChecklist(project, {
    finalBriefSaved: true,
    databaseStatus: "Completed",
  });

  if (!project.review) return "Draft";
  return checklist.complete ? "Completed" : "In Progress";
}