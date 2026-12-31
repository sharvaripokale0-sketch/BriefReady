import { serializeBriefSections } from "./brief";
import type { BriefSection, FinalProjectBrief } from "./types";

export type BriefDraft = Partial<Record<BriefSection["title"], string[]>>;

export const MAX_BRIEF_TITLE_LENGTH = 100;
export const MAX_BRIEF_ENTRY_LENGTH = 2000;
export const MAX_BRIEF_ENTRIES_PER_SECTION = 50;

export function createBriefDraft(brief: FinalProjectBrief): BriefDraft {
  return Object.fromEntries(
    brief.sections.map((section) => [section.title, [...section.content]])
  ) as BriefDraft;
}

export function validateBriefDraft(draft: BriefDraft): string | null {
  const title = draft["Project Title"]?.join(" ").trim() ?? "";
  if (!title) return "Project title is required.";
  if (title.length > MAX_BRIEF_TITLE_LENGTH) {
    return `Project title must be ${MAX_BRIEF_TITLE_LENGTH} characters or fewer.`;
  }

  for (const [sectionTitle, entries] of Object.entries(draft)) {
    if (!entries) continue;
    if (entries.length > MAX_BRIEF_ENTRIES_PER_SECTION) {
      return `${sectionTitle} can contain at most ${MAX_BRIEF_ENTRIES_PER_SECTION} items.`;
    }
    if (entries.some((entry) => entry.trim().length > MAX_BRIEF_ENTRY_LENGTH)) {
      return `Each item in ${sectionTitle} must be ${MAX_BRIEF_ENTRY_LENGTH} characters or fewer.`;
    }
  }
  return null;
}

export function applyBriefDraft(
  brief: FinalProjectBrief,
  draft: BriefDraft
): FinalProjectBrief {
  const sections = brief.sections.map((section) => ({
    ...section,
    content: (draft[section.title] ?? section.content)
      .map((entry) => entry.trim())
      .filter(Boolean),
  }));

  return {
    ...brief,
    sections,
    text: serializeBriefSections(sections),
  };
}

export function renameFinalBriefTitle(
  brief: FinalProjectBrief,
  title: string
): FinalProjectBrief {
  let titleSectionFound = false;
  const sections = brief.sections.map((section) => {
    if (section.title !== "Project Title") return section;
    titleSectionFound = true;
    return { ...section, content: [title] };
  });

  if (!titleSectionFound) {
    sections.unshift({ title: "Project Title", content: [title] });
  }

  return { ...brief, sections, text: serializeBriefSections(sections) };
}

export function getBriefDraftTitle(draft: BriefDraft): string {
  return draft["Project Title"]?.join(" ").trim() ?? "";
}