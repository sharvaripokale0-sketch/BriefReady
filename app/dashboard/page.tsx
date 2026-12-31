import { redirect } from "next/navigation";
import { connection } from "next/server";

import WorkspaceClient from "@/components/WorkspaceClient";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export default async function DashboardPage() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) redirect("/login");

  const email = user.email ?? "";
  const metadataName = user.user_metadata.full_name;
  const profile = {
    id: user.id,
    email,
    name:
      typeof metadataName === "string" && metadataName.trim()
        ? metadataName
        : email || "BriefReady user",
  };

  return <WorkspaceClient profile={profile} />;
}
