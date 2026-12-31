export function getCloudProjectErrorMessage(
  operation: "load" | "save" | "update" | "delete",
  error: { code?: string; message?: string } | null
): string {
  if (
    error?.code === "PGRST205" ||
    /could not find the table.+projects/i.test(error?.message ?? "")
  ) {
    return "The Supabase projects table is missing. In Supabase Dashboard → SQL Editor, run the full supabase/schema.sql file from this project, then refresh this page.";
  }

  if (/row-level security/i.test(error?.message ?? "")) {
    return "Supabase rejected this request under owner-only access. Sign out and back in on localhost using the account that owns these projects. If it persists, check that auth.uid() matches projects.user_id; do not rerun the schema unless the table grants or policies are actually missing.";
  }

  if (/permission denied for table/i.test(error?.message ?? "")) {
    return "Supabase denied access to projects. Run supabase/schema.sql in the Supabase SQL Editor to enable the required owner-only permissions and RLS policies.";
  }

  if (error?.code === "42501") {
    return "Supabase denied this project request. Confirm localhost is signed in to the account that owns these projects and that the projects table grants and owner-only RLS policy are present.";
  }

  if (
    error?.code === "42703" ||
    /column.+does not exist|could not find.+column/i.test(error?.message ?? "")
  ) {
    return "The Supabase projects table is missing required columns. Run the current supabase/schema.sql in the Supabase SQL Editor, then retry.";
  }

  switch (operation) {
    case "load":
      return "Could not load cloud project history. Check your Supabase connection and project table setup.";
    case "save":
      return "Could not save the project to your account. Check the Supabase table and RLS policies.";
    case "update":
      return "Could not update this cloud project. It may have been deleted or your session may have expired.";
    case "delete":
      return "Could not delete this cloud project. Check your session and RLS policies.";
  }
}
