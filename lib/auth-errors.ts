type AuthErrorLike = {
  code?: unknown;
  message?: unknown;
  status?: unknown;
};

export type BriefReadyAuthError =
  | "email-unconfirmed"
  | "email-rate-limited"
  | "confirmation-expired"
  | "generic";

export function classifyAuthError(error: unknown): BriefReadyAuthError {
  if (!error || typeof error !== "object") return "generic";

  const candidate = error as AuthErrorLike;
  const code = typeof candidate.code === "string" ? candidate.code : "";
  const message =
    typeof candidate.message === "string" ? candidate.message : "";
  const status =
    typeof candidate.status === "number" ? candidate.status : undefined;

  if (
    /otp_expired|token.*expired|expired.*token|invalid.*token/i.test(
      `${code} ${message}`
    )
  ) {
    return "confirmation-expired";
  }

  if (
    status === 429 ||
    /rate.?limit|over_email_send_rate_limit|email rate limit exceeded/i.test(
      `${code} ${message}`
    )
  ) {
    return "email-rate-limited";
  }

  if (
    code === "email_not_confirmed" ||
    /email not confirmed/i.test(message)
  ) {
    return "email-unconfirmed";
  }

  return "generic";
}

export function getAuthErrorMessage(errorType: BriefReadyAuthError): string {
  switch (errorType) {
    case "email-unconfirmed":
      return "Your account exists, but its email address is not confirmed. Check your inbox, or request a new confirmation email below.";
    case "email-rate-limited":
      return "Supabase is temporarily limiting confirmation emails. Don’t create another account or keep retrying; wait for the email limit to clear, then use Resend confirmation email. If it keeps happening, your Supabase project owner can configure custom SMTP in Supabase Auth settings.";
    case "confirmation-expired":
      return "That confirmation link has expired or was already used. Sign in if you have confirmed your email, or request a fresh link below.";
    case "generic":
      return "Authentication failed. Please check your details and try again.";
  }
}
