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

  it("distinguishes an RLS owner mismatch from missing table grants", () => {
    expect(
      getCloudProjectErrorMessage("load", {
        code: "42501",
        message: "new row violates row-level security policy for table projects",
      })
    ).toContain("account that owns these projects");
    expect(
      getCloudProjectErrorMessage("load", {
        code: "42501",
        message: "permission denied for table projects",
      })
    ).toContain("Run supabase/schema.sql");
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
