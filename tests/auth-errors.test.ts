import { describe, expect, it } from "vitest";

import {
  classifyAuthError,
  getAuthErrorMessage,
} from "../lib/auth-errors";

describe("authentication error guidance", () => {
  it("recognizes expired email confirmation links", () => {
    expect(
      classifyAuthError({
        code: "otp_expired",
        message: "Email link is invalid or has expired",
      })
    ).toBe("confirmation-expired");
    expect(
      getAuthErrorMessage("confirmation-expired")
    ).toContain("expired or was already used");
  });

  it("recognizes Supabase email send limits", () => {
    expect(
      classifyAuthError({
        code: "over_email_send_rate_limit",
        message: "email rate limit exceeded",
        status: 429,
      })
    ).toBe("email-rate-limited");
    expect(getAuthErrorMessage("email-rate-limited")).toContain(
      "Don’t create another account"
    );
  });

  it("recognizes unconfirmed account sign-ins", () => {
    expect(
      classifyAuthError({
        code: "email_not_confirmed",
        message: "Email not confirmed",
      })
    ).toBe("email-unconfirmed");
  });

  it("falls back safely for unrelated errors", () => {
    expect(classifyAuthError(new Error("Network error"))).toBe("generic");
  });
});
