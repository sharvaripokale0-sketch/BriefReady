type ShareErrorLike = {
  code?: unknown;
  message?: unknown;
};

export function getShareCreationErrorMessage(error: unknown): string {
  const detail =
    typeof error === "object" && error !== null
      ? error as ShareErrorLike
      : {};
  const code = typeof detail.code === "string" ? detail.code : "";
  const message = typeof detail.message === "string" ? detail.message : "";

  if (
    ["PGRST205", "PGRST204", "42P01", "42703", "42P10", "23502"].includes(code)
  ) {
    return "The Supabase sharing schema is missing or outdated. Run the latest supabase/schema.sql in this project's Supabase SQL Editor, then retry.";
  }
  if (code === "42501") {
    return "Supabase denied sharing access. Confirm you are signed in as the project owner and that the latest sharing RLS policies have been applied.";
  }
  if (code === "23503") {
    return "This project is no longer available to the signed-in account. Refresh Project History and try again.";
  }
  if (/Supabase configuration is (missing|invalid)/i.test(message)) {
    return message;
  }
  if (/fetch failed|network|timeout/i.test(message)) {
    return "Could not reach Supabase. Check the connection and retry sharing.";
  }
  return "Could not create a secure sharing link. Check Supabase sharing setup and retry.";
}