export type SupabasePublicConfig = {
  url: string;
  key: string;
};

export class SupabaseConfigurationError extends Error {
  readonly code: "missing" | "invalid";

  constructor(code: "missing" | "invalid", message: string) {
    super(message);
    this.name = "SupabaseConfigurationError";
    this.code = code;
  }
}

const missingConfigurationMessage =
  "Supabase configuration is missing. Set NEXT_PUBLIC_SUPABASE_URL and either NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local, then restart Next.js.";

const invalidConfigurationMessage =
  "Supabase configuration is invalid. Use the project root URL (https://<project-ref>.supabase.co), not an API endpoint path, and a full publishable key (sb_publishable_...) or legacy anon JWT. Do not use a service-role or secret key in frontend configuration.";

function isValidAnonKey(key: string): boolean {
  const segments = key.split(".");
  if (segments.length !== 3 || segments.some((segment) => !segment)) {
    return false;
  }

  try {
    const encodedPayload = segments[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(
      atob(encodedPayload.padEnd(Math.ceil(encodedPayload.length / 4) * 4, "="))
    ) as { role?: unknown };
    return payload.role === "anon";
  } catch {
    return false;
  }
}

function isValidPublishableKey(key: string): boolean {
  return /^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(key);
}

function isValidProjectUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      (url.protocol === "https:" || url.protocol === "http:") &&
      (url.pathname === "/" || url.pathname === "") &&
      !url.search &&
      !url.hash &&
      url.hostname !== "supabase.com" &&
      url.hostname !== "www.supabase.com" &&
      !url.hostname.includes("your-project") &&
      !url.hostname.includes("example.com")
    );
  } catch {
    return false;
  }
}

export function validateSupabasePublicConfig(
  urlValue: string | undefined,
  publishableKeyValue: string | undefined,
  anonKeyValue: string | undefined
): SupabasePublicConfig {
  const url = urlValue?.trim();
  const key = publishableKeyValue?.trim() || anonKeyValue?.trim();

  if (!url || !key) {
    throw new SupabaseConfigurationError(
      "missing",
      missingConfigurationMessage
    );
  }

  if (
    !isValidProjectUrl(url) ||
    key.startsWith("sb_secret_") ||
    (!isValidPublishableKey(key) && !isValidAnonKey(key))
  ) {
    throw new SupabaseConfigurationError(
      "invalid",
      invalidConfigurationMessage
    );
  }

  return { url, key };
}

export function getSupabasePublicConfig(): SupabasePublicConfig {
  return validateSupabasePublicConfig(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export function getSupabaseSqlEditorUrl(): string {
  const { url } = getSupabasePublicConfig();
  const hostname = new URL(url).hostname;
  const projectReference = hostname.match(/^([a-z0-9-]+)\.supabase\.co$/)?.[1];
  return projectReference
    ? `https://supabase.com/dashboard/project/${projectReference}/sql/new`
    : "https://supabase.com/dashboard";
}
