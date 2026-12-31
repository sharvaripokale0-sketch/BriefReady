import { NextResponse } from "next/server";
import { z } from "zod";

import { createShareToken, hashShareToken } from "@/lib/share-token";
import { getShareCreationErrorMessage } from "@/lib/share-errors";
import { createClient } from "@/lib/supabase/server";

const idSchema = z.string().uuid();
const noStoreHeaders = { "Cache-Control": "no-store, max-age=0" };

function originIsAllowed(request: Request): boolean {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}

export async function POST(
  request: Request,
  context: RouteContext<"/api/projects/[id]/share">
) {
  if (!originIsAllowed(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid project ID." }, { status: 400 });
  }

  try {
    const supabase = await createClient();
    const { data: userData, error: authError } = await supabase.auth.getUser();
    if (authError || !userData.user) {
      return NextResponse.json(
        { error: "Sign in to share this project." },
        { status: 401, headers: noStoreHeaders }
      );
    }

    const { data: project, error: projectError } = await supabase
      .from("projects")
      .select("id, project_name, final_brief")
      .eq("id", id)
      .single();

    if (projectError || !project) {
      return NextResponse.json(
        { error: "Project not found or not available to this account." },
        { status: 404, headers: noStoreHeaders }
      );
    }
    if (!project.final_brief) {
      return NextResponse.json(
        { error: "Generate and save the final brief before sharing this project." },
        { status: 409, headers: noStoreHeaders }
      );
    }

    const token = createShareToken();
    const { data: share, error: shareError } = await supabase
      .from("project_shares")
      .upsert(
        {
          project_id: project.id,
          owner_id: userData.user.id,
          token_hash: hashShareToken(token),
          status: "Shared",
          approval_status: "Awaiting Feedback",
          feedback: "",
          shared_at: new Date().toISOString(),
          first_viewed_at: null,
          feedback_submitted_at: null,
          approved_at: null,
          revoked_at: null,
        },
        { onConflict: "project_id" }
      )
      .select("project_id, status, approval_status, shared_at")
      .single();

    if (shareError || !share) {
      if (shareError) {
        console.error("[BriefReady project share failed]", {
          code: shareError.code,
        });
      }
      return NextResponse.json(
        {
          error: getShareCreationErrorMessage(
            shareError ?? new Error("Supabase returned no sharing record.")
          ),
        },
        { status: 503, headers: noStoreHeaders }
      );
    }

    const shareUrl = new URL(`/share/${token}`, request.url).toString();
    return NextResponse.json(
      {
        share: {
          projectId: share.project_id,
          status: share.status,
          approvalStatus: share.approval_status,
          sharedAt: share.shared_at,
        },
        shareUrl,
      },
      { headers: noStoreHeaders }
    );
  } catch (error) {
    console.error("[BriefReady project share failed]", {
      code:
        typeof error === "object" && error !== null && "code" in error &&
        typeof error.code === "string"
          ? error.code
          : "unknown",
    });
    return NextResponse.json(
      { error: getShareCreationErrorMessage(error) },
      { status: 503, headers: noStoreHeaders }
    );
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext<"/api/projects/[id]/share">
) {
  if (!originIsAllowed(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid project ID." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: userData, error: authError } = await supabase.auth.getUser();
  if (authError || !userData.user) {
    return NextResponse.json(
      { error: "Sign in to revoke this sharing link." },
      { status: 401, headers: noStoreHeaders }
    );
  }

  const { data: share, error } = await supabase
    .from("project_shares")
    .update({
      token_hash: hashShareToken(createShareToken()),
      status: "Not Shared",
      revoked_at: new Date().toISOString(),
    })
    .eq("project_id", id)
    .eq("owner_id", userData.user.id)
    .is("revoked_at", null)
    .select("project_id, status, approval_status, feedback, shared_at, first_viewed_at, feedback_submitted_at, approved_at, revoked_at")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "Could not revoke the sharing link." },
      { status: 500, headers: noStoreHeaders }
    );
  }
  if (!share) {
    return NextResponse.json(
      { error: "No active sharing link was found for this project." },
      { status: 404, headers: noStoreHeaders }
    );
  }

  return NextResponse.json(
    {
      share: {
        projectId: share.project_id,
        status: share.status,
        approvalStatus: share.approval_status,
        feedback: share.feedback,
        sharedAt: share.shared_at,
        firstViewedAt: share.first_viewed_at,
        feedbackSubmittedAt: share.feedback_submitted_at,
        approvedAt: share.approved_at,
        revokedAt: share.revoked_at,
      },
    },
    { headers: noStoreHeaders }
  );
}