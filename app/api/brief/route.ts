import { NextResponse } from "next/server";
import { z } from "zod";

import { buildProjectBrief } from "@/lib/brief";
import type { Item } from "@/lib/types";

const itemSchema = z.object({
  id: z.string(),
  category: z.enum([
    "deliverable",
    "feature",
    "content",
    "design",
    "audience",
    "constraint",
    "deadline",
    "budget",
    "responsibility",
    "done",
  ]),
  status: z.enum(["Confirmed", "Unclear", "Missing"]),
  text: z.string(),
  quote: z.string().nullable(),
  sentence: z.number().int().nonnegative().nullable(),
  origin: z.enum(["request", "rule", "user", "client-answer"]),
  answer: z.string().optional(),
  futureScopeAccepted: z.boolean().optional(),
});

const requestSchema = z.object({
  projectName: z.string().trim().min(1).max(100).default("Untitled Project"),
  originalRequest: z.string().trim().min(1).max(5000),
  answers: z.record(z.string(), z.string()).default({}),
  answersSaved: z.boolean().default(false),
  items: z.array(itemSchema),
});

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must contain valid JSON." },
      { status: 400 }
    );
  }

  const parsedRequest = requestSchema.safeParse(body);
  if (!parsedRequest.success) {
    return NextResponse.json(
      { error: "A valid original request and requirement list are required." },
      { status: 400 }
    );
  }

  const items: Item[] = parsedRequest.data.items;
  return NextResponse.json(
    buildProjectBrief(
      parsedRequest.data.projectName,
      parsedRequest.data.originalRequest,
      items,
      parsedRequest.data.answers,
      parsedRequest.data.answersSaved
    )
  );
}
