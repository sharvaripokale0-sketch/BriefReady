import { splitSentences } from "./split";
import type { BriefSection, Category, FinalProjectBrief, Item } from "./types";

export const projectBriefSectionTitles: BriefSection["title"][] = [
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
];

function itemAnswer(item: Item, answers: Record<string, string>, answersSaved: boolean): string {
  if (!answersSaved) return item.answer?.trim() ?? "";
  return item.answer?.trim() || answers[item.id]?.trim() || "";
}

function itemText(
  item: Item,
  answers: Record<string, string>,
  answersSaved: boolean
): string {
  return itemAnswer(item, answers, answersSaved) || item.text.trim();
}

function isResolved(
  item: Item,
  answers: Record<string, string>,
  answersSaved: boolean
): boolean {
  return item.status === "Confirmed" || Boolean(itemAnswer(item, answers, answersSaved));
}

function resolvedItems(
  items: Item[],
  categories: Category[],
  answers: Record<string, string>,
  answersSaved: boolean
): Item[] {
  return items.filter(
    (item) =>
      isResolved(item, answers, answersSaved) && categories.includes(item.category)
  );
}

function valuesFor(
  items: Item[],
  categories: Category[],
  answers: Record<string, string>,
  answersSaved: boolean
): string[] {
  return resolvedItems(items, categories, answers, answersSaved).map((item) =>
    itemText(item, answers, answersSaved)
  );
}

export function serializeBriefSections(sections: BriefSection[]): string {
  return [
    "FINAL PROJECT BRIEF",
    ...sections.flatMap((section) => [
      "",
      section.title.toUpperCase(),
      ...section.content.map((entry) => `- ${entry}`),
    ]),
  ].join("\n");
}

export function buildProjectBrief(
  projectName: string,
  originalRequest: string,
  items: Item[],
  answers: Record<string, string> = {},
  answersSaved = false,
  generatedAt = new Date().toISOString()
): FinalProjectBrief {
  const sentences = splitSentences(originalRequest);
  const possibleFeatures = items.filter((item) => {
    if (
      item.category !== "feature" ||
      item.status !== "Unclear" ||
      item.futureScopeAccepted
    ) return false;

    const source =
      item.sentence === null ? item.quote ?? item.text : sentences[item.sentence] ?? "";
    return /\b(maybe|might|possibly|could|later|if possible|potential(?:ly)?|future|optional)\b/i.test(
      source
    );
  });
  const acceptedFutureScope = items.filter(
    (item) => item.futureScopeAccepted
  );
  const futureFeatureIds = new Set(possibleFeatures.map((item) => item.id));

  const objectives = valuesFor(items, ["done"], answers, answersSaved);
  const audience = valuesFor(items, ["audience"], answers, answersSaved);
  const features = valuesFor(items, ["feature"], answers, answersSaved);
  const design = valuesFor(items, ["design"], answers, answersSaved);
  const deliverables = valuesFor(
    items,
    ["deliverable", "content"],
    answers,
    answersSaved
  );
  const budgetAndTimeline: string[] = [];

  for (const category of ["budget", "deadline"] as const) {
    const categoryLabel = category === "budget" ? "Budget" : "Deadline";
    const categoryItems = items.filter((item) => item.category === category);
    const confirmed = categoryItems.filter((item) =>
      isResolved(item, answers, answersSaved)
    );
    const unclear = categoryItems.filter(
      (item) =>
        (item.status === "Missing" || item.status === "Unclear") &&
        !item.futureScopeAccepted &&
        !itemAnswer(item, answers, answersSaved)
    );

    if (confirmed.length > 0) {
      budgetAndTimeline.push(
        ...confirmed.map(
          (item) => `${categoryLabel}: ${itemText(item, answers, answersSaved)}`
        )
      );
    } else if (unclear.length > 0) {
      budgetAndTimeline.push(`${categoryLabel}: Pending client confirmation`);
    } else {
      budgetAndTimeline.push(
        `${categoryLabel}: Not specified in the client request or saved answers`
      );
    }
  }

  const futureScope = [
    ...acceptedFutureScope.map(
      (item) =>
        `Accepted future scope: ${itemText(item, answers, answersSaved)}`
    ),
    ...possibleFeatures.map(
      (item) =>
        `Potential future scope (not confirmed): ${item.quote ?? item.text}`
    ),
  ];

  const savedAnswers = items
    .filter((item) => item.origin === "user" && itemAnswer(item, answers, answersSaved))
    .map(
      (item) =>
        `Clarification saved: ${item.category}: ${itemText(item, answers, answersSaved)}`
    );
  const responsibilities = valuesFor(
    items,
    ["responsibility"],
    answers,
    answersSaved
  ).map((entry) => `Confirmed responsibility: ${entry}`);
  const pendingConfirmations = items
    .filter(
      (item) =>
        (item.status === "Missing" || item.status === "Unclear") &&
        !item.futureScopeAccepted &&
        !itemAnswer(item, answers, answersSaved)
    )
    .map((item) => {
      if (item.status === "Missing") {
        return `Pending client confirmation: ${item.category} has not been specified.`;
      }
      if (futureFeatureIds.has(item.id)) {
        return `Pending client confirmation: decide whether ${item.quote ?? item.text} belongs in the current scope.`;
      }
      return `Pending clarification: ${item.category}: ${item.quote ?? item.text}`;
    });
  const pendingAssumptions = [
    "No assumptions have been added to the saved project data.",
    ...savedAnswers,
    ...responsibilities,
    ...pendingConfirmations,
  ];

  const contentByTitle: Record<BriefSection["title"], string[]> = {
    "Project Title": [projectName.trim() || "Untitled Project"],
    "Project Overview": [
      originalRequest.trim()
        ? `Original client request: ${originalRequest.trim()}`
        : "Not specified in the saved project data.",
    ],
    "Project Objectives": objectives,
    "Target Audience": audience,
    "Functional Requirements": features,
    "Design Requirements": design,
    "Content and Deliverables": deliverables,
    "Budget and Timeline": budgetAndTimeline,
    "Technical Requirements": valuesFor(
      items,
      ["constraint"],
      answers,
      answersSaved
    ),
    "Future Scope": futureScope,
    "Assumptions and Pending Client Confirmations": pendingAssumptions,
  };

  const sections = projectBriefSectionTitles.map((title) => ({
    title,
    content:
      contentByTitle[title].length > 0
        ? contentByTitle[title]
        : title === "Assumptions and Pending Client Confirmations"
          ? ["No pending confirmations in the saved project data."]
          : ["Not specified in the client request or saved answers."],
  }));

  return {
    sections,
    text: serializeBriefSections(sections),
    generatedAt,
  };
}
