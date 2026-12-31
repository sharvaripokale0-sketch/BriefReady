
import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

import { splitSentences } from "@/lib/split";
import { verifyItems } from "@/lib/verify";
import { applyRules } from "@/lib/rules";
import {
  createFallbackReview,
  getGeminiFailureNotice,
} from "@/lib/fallback";
import type { Item } from "@/lib/types";

export const maxDuration = 60;

const aiSchema = z.object({
  requirements: z.array(
    z.object({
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
      text: z.string().min(1),
      quote: z.string().min(1),
      sentence: z.number().int().nonnegative(),
    })
  ),
});

const requestSchema = z.object({
  text: z.string().trim().min(1).max(5000),
});

const responseJsonSchema = {
  type: "object",
  properties: {
    requirements: {
      type: "array",
      items: {
        type: "object",
        properties: {
          category: {
            type: "string",
            enum: [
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
            ],
          },
          text: { type: "string" },
          quote: { type: "string" },
          sentence: { type: "integer" },
        },
        required: [
          "category",
          "text",
          "quote",
          "sentence",
        ],
      },
    },
  },
  required: ["requirements"],
};

export async function POST(request: NextRequest) {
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
      { error: "Enter a valid request of up to 5000 characters." },
      { status: 400 }
    );
  }

  const originalText = parsedRequest.data.text;
  const sentences = splitSentences(originalText);
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return NextResponse.json(
      createFallbackReview(
        sentences,
        "Gemini is not configured. Showing a rules-only review."
      )
    );
  }

  try {
    // Connect to Gemini.
    const ai = new GoogleGenAI({
      apiKey,
    });
    const prompt = `
You are BriefReady, an AI project requirement analyst.

Analyse the client's original project request.

Return ONLY requirements explicitly mentioned in the request.

For every requirement:
1. Assign the most suitable category.
2. Write a short, clear requirement description.
3. Provide an EXACT, continuous quote copied from the original request.
4. Give the zero-based index of the sentence containing that quote.

Allowed categories:
deliverable, feature, content, design, audience,
constraint, deadline, budget, responsibility, done.

Important rules:
- Never invent requirements.
- Never assume missing details.
- Do not turn suggestions into confirmed commitments.
- Include vague expressions if they are relevant.
- Preserve the original meaning.
- Quotes must match the original sentence exactly.
- Do not create Missing items. Our rules engine handles those.

Original client request:
${originalText}

Numbered sentences:
${sentences.map((s, i) => `${i}: ${s}`).join("\n")}
`;

    // Generate structured AI response using Gemini's Interactions API.
    const response = await ai.interactions.create(
      {
        model: "gemini-3.8-flash",
        input: prompt,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: responseJsonSchema,
        },
      },
      {
        timeout_ms: 45_000,
        fetch_options: { signal: AbortSignal.timeout(45_000) },
      }
    );

    if (!response.output_text) {
      throw new Error("Gemini returned an empty response.");
    }

    // Validate generated JSON.
    const rawResult = JSON.parse(response.output_text);
    const validated = aiSchema.parse(rawResult);

    // Convert AI output into our application data model.
    const aiItems: Item[] = validated.requirements.map(
      (requirement, index) => ({
        id: `ai-${index + 1}`,
        category: requirement.category,
        status: "Confirmed",
        text: requirement.text,
        quote: requirement.quote,
        sentence: requirement.sentence,
        origin: "request",
      })
    );

    // Proof Lock: reject unsupported quotations.
    const verifiedItems = verifyItems(
      sentences,
      aiItems
    );

    // Apply vague-word and missing-information rules.
    const finalItems = applyRules(
      sentences,
      verifiedItems
    );

    return NextResponse.json({
      sentences,
      items: finalItems,
      mode: "ai",
    });

  } catch (error) {
    console.error("[BriefReady Gemini error]:", error);

    return NextResponse.json(
      createFallbackReview(
        sentences,
        getGeminiFailureNotice(error)
      )
    );
  }
}
