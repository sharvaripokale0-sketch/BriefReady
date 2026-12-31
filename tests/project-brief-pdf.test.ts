import { describe, expect, it } from "vitest";

import { createProjectBriefPdf } from "../lib/project-brief-pdf";
import { getBriefDateDisplay } from "../lib/brief-date";
import { buildProjectBrief } from "../lib/brief";

describe("project brief PDF export", () => {
  it("creates a downloadable PDF with a valid PDF signature", () => {
    const brief = buildProjectBrief(
      "Bakery Website",
      "Build a bakery website with a menu page.",
      []
    );
    const pdf = createProjectBriefPdf("Bakery Website", brief);
    const bytes = new Uint8Array(pdf.output("arraybuffer"));

    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    expect(pdf.getNumberOfPages()).toBeGreaterThan(0);
  });

  it("flows long request text onto additional pages", () => {
    const brief = buildProjectBrief(
      "College Website",
      "Create a college site. " + "Include detailed course information. ".repeat(220),
      []
    );
    const pdf = createProjectBriefPdf("College Website", brief);

    expect(pdf.getNumberOfPages()).toBeGreaterThan(1);
  });

  it("uses the real generation date or a saved project update date without inventing one", () => {
    const brief = buildProjectBrief(
      "Bakery Website",
      "Build a bakery website.",
      [],
      {},
      false,
      "2026-12-29T12:00:00.000Z"
    );

    expect(getBriefDateDisplay(brief)?.label).toBe("Generated");
    expect(
      getBriefDateDisplay({ ...brief, generatedAt: undefined }, "2026-12-30T12:00:00.000Z")
    ).toMatchObject({ label: "Last project update" });
    expect(getBriefDateDisplay({ ...brief, generatedAt: undefined })).toBeNull();
  });
});