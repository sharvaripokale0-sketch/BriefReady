import { NextResponse } from "next/server";
import { z } from "zod";

import { hashShareToken, isValidShareToken } from "@/lib/share-token";
import { shareFeedbackSchema } from "@/lib/share-validation";
import { createClient } from "@/lib/supabase/server";

const noStoreHeaders = {
  "Cache-Control": "no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

const sharedProjectSchema = z.object({
  projectName: z.string(),
  brief: z.object({
    sections: z.array(
      z.object({
        title: z.string(),
        content: z.array(z.string()),
      })
    ),
    text: z.string(),
    generatedAt: z.string().optional(),
  }),
  collaborationStatus: z.enum([
    "Shared",
    "Awaiting Feedback",
    "Changes Requested",
    "Approved",
  ]),
  approvalStatus: z.enum(["Awaiting Feedback", "Changes Requested", "Approved"]),
  feedback: z.string(),
  sharedAt: z.string(),
  feedbackSubmittedAt: z.string().nullable(),
  approvedAt: z.string().nullable(),
});

function validTokenResponse(token: string): boolean {
  return isValidShareToken(token);
}

function allowedOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}

export async function GET(
  _request: Request,
  context: RouteContext<"/api/share/[token]">
) {
  const { token } = await context.params;
  if (!validTokenResponse(token)) {
    return NextResponse.json({ error: "This sharing link is invalid or expired." }, {
      status: 404,
      headers: noStoreHeaders,
    });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_shared_project", {
    p_token_hash: hashShareToken(token),
  });

  if (error) {
    return NextResponse.json({ error: "Could not load this shared project." }, {
      status: 503,
      headers: noStoreHeaders,
    });
  }

  const parsed = sharedProjectSchema.safeParse(data);
  if (!parsed.success) {
    return NextResponse.json({ error: "This sharing link is invalid or expired." }, {
      status: 404,
      headers: noStoreHeaders,
    });
  }

  return NextResponse.json(parsed.data, { headers: noStoreHeaders });
}

export async function POST(
  request: Request,
  context: RouteContext<"/api/share/[token]">
) {
  if (!allowedOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, {
      status: 403,
      headers: noStoreHeaders,
    });
  }

  const { token } = await context.params;
  if (!validTokenResponse(token)) {
    return NextResponse.json({ error: "This sharing link is invalid or expired." }, {
      status: 404,
      headers: noStoreHeaders,
    });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter feedback before submitting." }, {
      status: 400,
      headers: noStoreHeaders,
    });
  }
  const parsedBody = shareFeedbackSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json({
      error: "Feedback must be between 1 and 5000 characters, with a valid action.",
    }, { status: 400, headers: noStoreHeaders });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_shared_project_feedback", {
    p_token_hash: hashShareToken(token),
    p_feedback: parsedBody.data.feedback,
    p_action: parsedBody.data.action,
  });

  if (error) {
    return NextResponse.json({ error: "Could not submit client feedback." }, {
      status: 503,
      headers: noStoreHeaders,
    });
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return NextResponse.json({ error: "This sharing link is invalid or has been revoked." }, {
      status: 404,
      headers: noStoreHeaders,
    });
  }

  return NextResponse.json(data, { headers: noStoreHeaders });
}