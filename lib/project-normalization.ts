import type {
  BriefSection,
  Category,
  FinalProjectBrief,
  Item,
  ProjectStatus,
  ReviewResponse,
  SavedProject,
  Status,
} from "./types";

const categories: Category[] = [
  "deliverable", "feature", "content", "design", "audience", "constraint",
  "deadline", "budget", "responsibility", "done",
];

const briefTitles: BriefSection["title"][] = [
  "Project Title", "Project Overview", "Project Objectives", "Target Audience",
  "Functional Requirements", "Design Requirements", "Content and Deliverables",
  "Budget and Timeline", "Technical Requirements", "Future Scope",
  "Assumptions and Pending Client Confirmations",
];

const legacyBriefTitles: Record<string, BriefSection["title"]> = {
  "Required Features and Deliverables": "Functional Requirements",
  "Design and Content Requirements": "Design Requirements",
  "Future Enhancements": "Future Scope",
  "Pending Clarifications": "Assumptions and Pending Client Confirmations",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringValue(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function normalizeDate(value: unknown, fallback: string): string {
  if (typeof value === "string" && value.trim()) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  return fallback;
}

function normalizeAnswers(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, answer]) =>
      typeof answer === "string" ? [[key, answer]] : []
    )
  );
}

function normalizeReview(value: unknown): ReviewResponse | null {
  if (!isRecord(value)) {
    if (Array.isArray(value)) {
      return normalizeReview({ sentences: [], items: value, mode: "rules-only" });
    }
    return null;
  }

  const sourceItems = Array.isArray(value.items) ? value.items : [];
  const items: Item[] = sourceItems.flatMap((entry, index) => {
    if (!isRecord(entry)) return [];

    const status: Status =
      entry.status === "Confirmed" || entry.status === "Unclear" || entry.status === "Missing"
        ? entry.status
        : "Missing";
    const category: Category = categories.includes(entry.category as Category)
      ? (entry.category as Category)
      : "deliverable";
    const origin = entry.origin;

    return [{
      id: stringValue(entry.id, `requirement-${index + 1}`),
      category,
      status,
      text: stringValue(entry.text),
      quote: typeof entry.quote === "string" ? entry.quote : null,
      sentence:
        typeof entry.sentence === "number" && Number.isInteger(entry.sentence) && entry.sentence >= 0
          ? entry.sentence
          : null,
      origin:
        origin === "request" || origin === "rule" || origin === "user" || origin === "client-answer"
          ? origin
          : "rule",
      ...(typeof entry.answer === "string" ? { answer: entry.answer } : {}),
      ...(typeof entry.futureScopeAccepted === "boolean"
        ? { futureScopeAccepted: entry.futureScopeAccepted }
        : {}),
    }];
  });

  return {
    sentences: Array.isArray(value.sentences)
      ? value.sentences.filter((entry): entry is string => typeof entry === "string")
      : [],
    items,
    mode: value.mode === "ai" ? "ai" : "rules-only",
    ...(typeof value.notice === "string" ? { notice: value.notice } : {}),
  };
}

function normalizeFinalBrief(value: unknown): FinalProjectBrief | null {
  if (!isRecord(value)) return null;

  const sections: BriefSection[] = Array.isArray(value.sections)
    ? value.sections.flatMap((entry) => {
        if (!isRecord(entry)) return [];
        const title = briefTitles.includes(entry.title as BriefSection["title"])
          ? (entry.title as BriefSection["title"])
          : legacyBriefTitles[stringValue(entry.title)] ?? "Project Overview";
        const content = Array.isArray(entry.content)
          ? entry.content.filter((item): item is string => typeof item === "string")
          : [];
        return [{ title, content }];
      })
    : [];

  const text = stringValue(value.text);
  if (!text && sections.length === 0) return null;
  return {
    sections,
    text,
    ...(typeof value.generatedAt === "string" ? { generatedAt: value.generatedAt } : {}),
  };
}

export function normalizeSavedProject(value: unknown): SavedProject | null {
  if (!isRecord(value)) return null;

  const id = stringValue(value.id).trim();
  if (!id) return null;

  const rawName = value.name ?? value.project_name ?? value.projectName;
  if (typeof rawName !== "string" || !rawName.trim()) return null;

  const now = new Date().toISOString();
  const name = rawName.trim();
  const status: ProjectStatus =
    value.status === "Completed" || value.status === "In Progress" || value.status === "Draft"
      ? value.status
      : "Draft";

  return {
    id,
    name: name || "Untitled Project",
    originalRequest: stringValue(
      value.originalRequest ?? value.original_request
    ),
    review: normalizeReview(value.review),
    answers: normalizeAnswers(value.answers),
    answersSaved:
      typeof value.answersSaved === "boolean"
        ? value.answersSaved
        : typeof value.answers_saved === "boolean"
          ? value.answers_saved
          : false,
    finalBrief: normalizeFinalBrief(value.finalBrief ?? value.final_brief),
    status,
    createdAt: normalizeDate(value.createdAt ?? value.created_at, now),
    updatedAt: normalizeDate(value.updatedAt ?? value.updated_at, now),
  };
}
