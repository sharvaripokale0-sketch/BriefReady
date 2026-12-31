import { jsPDF } from "jspdf";

import { getBriefDateDisplay } from "./brief-date";
import type { FinalProjectBrief } from "./types";

export function createProjectBriefPdf(
  projectName: string,
  brief: FinalProjectBrief,
  projectUpdatedAt?: string
): jsPDF {
  const document = new jsPDF({
    orientation: "portrait",
    unit: "pt",
    format: "a4",
    compress: true,
  });
  const pageWidth = document.internal.pageSize.getWidth();
  const pageHeight = document.internal.pageSize.getHeight();
  const margin = 52;
  const contentWidth = pageWidth - margin * 2;
  const briefDate = getBriefDateDisplay(brief, projectUpdatedAt);
  const dateText = briefDate
    ? `${briefDate.label} ${briefDate.date.toLocaleDateString(undefined, {
        year: "numeric",
        month: "long",
        day: "numeric",
      })}`
    : "Date unavailable";

  document.setProperties({
    title: `${projectName} | Final Project Brief`,
    subject: "BriefReady Final Project Brief",
    creator: "BriefReady",
  });
  document.setFont("helvetica", "bold");
  document.setFontSize(10);
  document.setTextColor(31, 78, 121);
  document.text("BRIEFREADY", margin, 48);
  document.setDrawColor(31, 78, 121);
  document.setLineWidth(1.5);
  document.line(margin, 61, pageWidth - margin, 61);

  let cursorY = 98;
  document.setFontSize(23);
  document.setTextColor(25, 35, 45);
  const titleLines = document.splitTextToSize(projectName || "Untitled Project", contentWidth);
  document.text(titleLines, margin, cursorY);
  cursorY += titleLines.length * 28;

  document.setFont("helvetica", "normal");
  document.setFontSize(9);
  document.setTextColor(92, 102, 112);
  document.text("FINAL PROJECT BRIEF", margin, cursorY + 2);
  document.text(dateText, pageWidth - margin, cursorY + 2, {
    align: "right",
  });
  cursorY += 24;
  document.setDrawColor(220, 226, 232);
  document.setLineWidth(0.7);
  document.line(margin, cursorY, pageWidth - margin, cursorY);
  cursorY += 24;

  const ensureSpace = (height: number) => {
    if (cursorY + height <= pageHeight - margin - 24) return;
    document.addPage();
    cursorY = margin;
  };

  for (const section of brief.sections) {
    if (section.title === "Project Title") continue;

    ensureSpace(34);
    document.setFont("helvetica", "bold");
    document.setFontSize(12);
    document.setTextColor(31, 78, 121);
    document.text(section.title, margin, cursorY);
    cursorY += 17;

    document.setFont("helvetica", "normal");
    document.setFontSize(10);
    document.setTextColor(45, 54, 64);
    for (const entry of section.content) {
      const wrapped = document.splitTextToSize(entry, contentWidth - 12);
      let lineIndex = 0;
      let isFirstChunk = true;
      while (lineIndex < wrapped.length) {
        const availableLines = Math.floor(
          (pageHeight - margin - 24 - cursorY) / 14
        );
        if (availableLines <= 0) {
          document.addPage();
          cursorY = margin;
          continue;
        }

        const chunk = wrapped.slice(lineIndex, lineIndex + availableLines);
        if (isFirstChunk) {
          document.setFillColor(31, 78, 121);
          document.circle(margin + 3, cursorY - 3, 1.4, "F");
        }
        document.text(chunk, margin + 12, cursorY);
        lineIndex += chunk.length;
        cursorY += chunk.length * 14;
        if (lineIndex < wrapped.length) {
          document.addPage();
          cursorY = margin;
        } else {
          cursorY += 5;
        }
        isFirstChunk = false;
      }
    }
    cursorY += 7;
  }

  const pageCount = document.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    document.setPage(page);
    document.setFont("helvetica", "normal");
    document.setFontSize(8);
    document.setTextColor(125, 133, 142);
    document.text("BriefReady", margin, pageHeight - 22);
    document.text(`${page} / ${pageCount}`, pageWidth - margin, pageHeight - 22, {
      align: "right",
    });
  }

  return document;
}

export function downloadProjectBriefPdf(
  projectName: string,
  brief: FinalProjectBrief,
  projectUpdatedAt?: string
): void {
  const document = createProjectBriefPdf(projectName, brief, projectUpdatedAt);
  const fileStem = projectName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "project";
  document.save(`${fileStem}-final-project-brief.pdf`);
}