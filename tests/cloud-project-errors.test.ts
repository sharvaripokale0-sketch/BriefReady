import { describe, expect, it } from "vitest";

import { getCloudProjectErrorMessage } from "../lib/cloud-project-errors";

describe("cloud project error guidance", () => {
  it("explains how to create a missing Supabase projects table", () => {
    expect(
      getCloudProjectErrorMessage("load", {
        code: "PGRST205",
        message: "Could not find the table 'public.projects' in the schema cache",
      })
    ).toContain("run the full supabase/schema.sql");
  });

  it("points RLS and permission errors to the owner policies", () => {
    expect(
      getCloudProjectErrorMessage("load", {
        code: "42501",
        message: "permission denied for table projects",
      })
    ).toContain("owner-only permissions and RLS policies");
  });

  it("uses operation-specific guidance for other errors", () => {
    expect(getCloudProjectErrorMessage("save", { code: "network" })).toContain(
      "Could not save the project"
    );
  });

  it("explains missing project columns and the required schema migration", () => {
    expect(
      getCloudProjectErrorMessage("save", {
        code: "42703",
        message: 'column "user_answers" does not exist',
      })
    ).toContain("Run the current supabase/schema.sql");
  });
});
