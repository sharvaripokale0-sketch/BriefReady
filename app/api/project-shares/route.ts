import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

const noStoreHeaders = {
  "Cache-Control": "no-store, max-age=0",
};

export async function GET() {
  const supabase = await createClient();
  const { data: userData, error: authError } = await supabase.auth.getUser();
  if (authError || !userData.user) {
    return NextResponse.json(
      { error: "Sign in to view project sharing status." },
      { status: 401, headers: noStoreHeaders }
    );
  }

  const { data, error } = await supabase
    .from("project_shares")
    .select(
      "project_id, status, approval_status, feedback, shared_at, first_viewed_at, feedback_submitted_at, approved_at, revoked_at"
    )
    .eq("owner_id", userData.user.id)
    .order("updated_at", { ascending: false });

  if (error) {
    return NextResponse.json(
      { error: "Could not load project collaboration status." },
      { status: 500, headers: noStoreHeaders }
    );
  }

  return NextResponse.json(
    {
      shares: data.map((share) => ({
        projectId: share.project_id,
        status: share.status,
        approvalStatus: share.approval_status,
        feedback: share.feedback,
        sharedAt: share.shared_at,
        firstViewedAt: share.first_viewed_at,
        feedbackSubmittedAt: share.feedback_submitted_at,
        approvedAt: share.approved_at,
        revokedAt: share.revoked_at,
      })),
    },
    { headers: noStoreHeaders }
  );
}