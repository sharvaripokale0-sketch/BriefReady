import { describe, expect, it } from "vitest";
import { buildProjectBrief, serializeBriefSections } from "../lib/brief";
import {
  applyBriefDraft,
  createBriefDraft,
  getBriefDraftTitle,
  renameFinalBriefTitle,
  validateBriefDraft,
} from "../lib/brief-editing";
import type { BriefSection, Item } from "../lib/types";

function sectionContent(
  brief: ReturnType<typeof buildProjectBrief>,
  title: BriefSection["title"]
): string[] {
  return brief.sections.find((section) => section.title === title)?.content ?? [];
}

describe("final project brief", () => {
  it("creates all requested sections without promoting a possible feature", () => {
    const items: Item[] = [
      {
        id: "site",
        category: "deliverable",
        status: "Confirmed",
        text: "bakery website",
        quote: "website for our bakery",
        sentence: 0,
        origin: "request",
      },
      {
        id: "menu",
        category: "feature",
        status: "Confirmed",
        text: "menu page",
        quote: "menu page",
        sentence: 1,
        origin: "request",
      },
      {
        id: "optional-ordering",
        category: "feature",
        status: "Unclear",
        text: "online ordering",
        quote: "online ordering",
        sentence: 3,
        origin: "request",
      },
      {
        id: "audience",
        category: "audience",
        status: "Missing",
        text: "To be confirmed",
        quote: null,
        sentence: null,
        origin: "rule",
      },
      {
        id: "budget-answer",
        category: "budget",
        status: "Confirmed",
        text: "$2,000",
        quote: null,
        sentence: null,
        origin: "user",
        answer: "$2,000",
      },
    ];

    const brief = buildProjectBrief(
      "Bakery Website",
      [
        "We need a website for our bakery.",
        "It should have a menu page.",
        "We'll send photos.",
        "Maybe online ordering later.",
      ].join("\n"),
      items,
      { "budget-answer": "$2,000" },
      true
    );

    expect(brief.sections.map((section) => section.title)).toEqual([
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
    ]);
    expect(sectionContent(brief, "Project Title")).toEqual(["Bakery Website"]);
    expect(sectionContent(brief, "Project Overview")[0]).toContain(
      "We need a website for our bakery."
    );
    expect(sectionContent(brief, "Target Audience")).toEqual([
      "Not specified in the client request or saved answers.",
    ]);
    expect(sectionContent(brief, "Functional Requirements")).toContain(
      "menu page"
    );
    expect(sectionContent(brief, "Content and Deliverables")).toContain(
      "bakery website"
    );
    expect(sectionContent(brief, "Budget and Timeline")).toContain("Budget: $2,000");
    expect(sectionContent(brief, "Budget and Timeline")).toContain(
      "Deadline: Not specified in the client request or saved answers"
    );
    expect(sectionContent(brief, "Future Scope")).toContain(
      "Potential future scope (not confirmed): online ordering"
    );
    expect(
      sectionContent(brief, "Assumptions and Pending Client Confirmations")
    ).toContain("Clarification saved: budget: $2,000");
    expect(brief.generatedAt).toBeTruthy();
    expect(brief.text).toContain("FINAL PROJECT BRIEF");
  });

  it("labels missing details without inventing requirements", () => {
    const brief = buildProjectBrief("College Website", "Build a college site.", []);

    expect(sectionContent(brief, "Project Overview")).toEqual([
      "Original client request: Build a college site.",
    ]);
    expect(sectionContent(brief, "Technical Requirements")).toEqual([
      "Not specified in the client request or saved answers.",
    ]);
    expect(
      sectionContent(brief, "Assumptions and Pending Client Confirmations")
    ).toContain("No assumptions have been added to the saved project data.");
  });

  it("lists explicitly accepted unclear requirements under future scope", () => {
    const brief = buildProjectBrief("Bakery Website", "The client may add reporting later.", [
      {
        id: "reporting",
        category: "feature",
        status: "Unclear",
        text: "reporting dashboard",
        quote: "may add reporting later",
        sentence: 0,
        origin: "request",
        futureScopeAccepted: true,
      },
    ]);

    expect(sectionContent(brief, "Future Scope")).toContain(
      "Accepted future scope: reporting dashboard"
    );
    expect(
      sectionContent(brief, "Assumptions and Pending Client Confirmations")
    ).toEqual(["No assumptions have been added to the saved project data."]);
  });

  it("includes saved answers, constraints, and deadlines without filling missing budget", () => {
    const brief = buildProjectBrief(
      "College Website",
      "Build a college website with course listings.",
      [
        {
          id: "booking",
          category: "feature",
          status: "Confirmed",
          text: "course registration",
          quote: null,
          sentence: null,
          origin: "user",
          answer: "Students register for courses online",
        },
        {
          id: "platform",
          category: "constraint",
          status: "Confirmed",
          text: "Use the existing Supabase account system",
          quote: null,
          sentence: null,
          origin: "user",
          answer: "Use the existing Supabase account system",
        },
        {
          id: "deadline",
          category: "deadline",
          status: "Confirmed",
          text: "Launch before fall enrollment",
          quote: null,
          sentence: null,
          origin: "user",
          answer: "Launch before fall enrollment",
        },
        {
          id: "budget",
          category: "budget",
          status: "Missing",
          text: "Budget not provided",
          quote: null,
          sentence: null,
          origin: "rule",
        },
      ],
      {
        booking: "Students register for courses online",
        platform: "Use the existing Supabase account system",
        deadline: "Launch before fall enrollment",
      },
      true
    );

    expect(sectionContent(brief, "Functional Requirements")).toContain(
      "Students register for courses online"
    );
    expect(sectionContent(brief, "Technical Requirements")).toContain(
      "Use the existing Supabase account system"
    );
    expect(sectionContent(brief, "Budget and Timeline")).toContain(
      "Deadline: Launch before fall enrollment"
    );
    expect(sectionContent(brief, "Budget and Timeline")).toContain(
      "Budget: Pending client confirmation"
    );
  });

  it("keeps request facts out of the brief when they were never supplied", () => {
    const brief = buildProjectBrief("Untitled", "A project request.", []);

    expect(sectionContent(brief, "Project Objectives")).toEqual([
      "Not specified in the client request or saved answers.",
    ]);
    expect(sectionContent(brief, "Target Audience")).toEqual([
      "Not specified in the client request or saved answers.",
    ]);
  });

  it("serializes the new brief headings for PDF and text export", () => {
    const text = serializeBriefSections([
      { title: "Project Title", content: ["Bakery Website"] },
      { title: "Functional Requirements", content: ["menu page"] },
    ]);

    expect(text).toContain("PROJECT TITLE");
    expect(text).toContain("FUNCTIONAL REQUIREMENTS");
    expect(text).toContain("- menu page");
  });
});

describe("editable final project brief", () => {
  it("keeps individual edited items through draft creation and application", () => {
    const brief = buildProjectBrief("Bakery", "Build a bakery website.", []);
    const draft = createBriefDraft(brief);
    draft["Project Title"] = ["Bakery refresh"];
    draft["Functional Requirements"] = ["Menu page", "Online ordering"];

    const updated = applyBriefDraft(brief, draft);

    expect(getBriefDraftTitle(draft)).toBe("Bakery refresh");
    expect(
      updated.sections.find((section) => section.title === "Functional Requirements")?.content
    ).toEqual(["Menu page", "Online ordering"]);
    expect(updated.text).toContain("- Online ordering");
  });

  it("validates title and individual entry lengths", () => {
    expect(validateBriefDraft({ "Project Title": [" "] })).toBe(
      "Project title is required."
    );
    expect(validateBriefDraft({ "Project Title": ["x".repeat(101)] })).toContain(
      "100 characters or fewer"
    );
    expect(
      validateBriefDraft({
        "Project Title": ["Project"],
        "Functional Requirements": ["x".repeat(2001)],
      })
    ).toContain("2000 characters or fewer");
  });

  it("keeps the saved brief title and serialized text in sync after project rename", () => {
    const brief = buildProjectBrief("Bakery", "Build a bakery website.", []);
    const renamed = renameFinalBriefTitle(brief, "Bakery Refresh");

    expect(renamed.sections[0]).toEqual({
      title: "Project Title",
      content: ["Bakery Refresh"],
    });
    expect(renamed.text).toContain("- Bakery Refresh");
  });
});
