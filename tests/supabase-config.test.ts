import { describe, expect, it } from "vitest";

import {
  SupabaseConfigurationError,
  validateSupabasePublicConfig,
} from "../lib/supabase/config";

const projectUrl = "https://project-ref.supabase.co";
const publishableKey = `sb_publishable_${"A".repeat(24)}`;

function createAnonKey(role = "anon"): string {
  const encode = (value: string) =>
    Buffer.from(value).toString("base64url");
  return `${encode(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${encode(
    JSON.stringify({ role })
  )}.${encode("signature")}`;
}

describe("Supabase public configuration", () => {
  it("accepts the preferred publishable-key environment value", () => {
    expect(
      validateSupabasePublicConfig(projectUrl, publishableKey, undefined)
    ).toEqual({ url: projectUrl, key: publishableKey });
  });

  it("accepts a legacy anon JWT when no publishable key is set", () => {
    const anonKey = createAnonKey();
    expect(
      validateSupabasePublicConfig(projectUrl, undefined, anonKey)
    ).toEqual({ url: projectUrl, key: anonKey });
  });

  it("prefers the publishable key when both supported names exist", () => {
    expect(
      validateSupabasePublicConfig(
        projectUrl,
        publishableKey,
        createAnonKey()
      ).key
    ).toBe(publishableKey);
  });

  it("explains when either required setting is missing", () => {
    expect(() =>
      validateSupabasePublicConfig(undefined, publishableKey, undefined)
    ).toThrow(SupabaseConfigurationError);
    expect(() =>
      validateSupabasePublicConfig(projectUrl, undefined, undefined)
    ).toThrow("configuration is missing");
  });

  it("rejects endpoint URLs, malformed URLs, short keys, and secret/service-role keys", () => {
    expect(() =>
      validateSupabasePublicConfig("https://supabase.com", publishableKey, undefined)
    ).toThrow("configuration is invalid");
    expect(() =>
      validateSupabasePublicConfig(
        "https://project-ref.supabase.co/rest/v1/",
        publishableKey,
        undefined
      )
    ).toThrow("project root URL");
    expect(() =>
      validateSupabasePublicConfig(projectUrl, "too-short-key", undefined)
    ).toThrow("configuration is invalid");
    expect(() =>
      validateSupabasePublicConfig(
        projectUrl,
        undefined,
        createAnonKey("service_role")
      )
    ).toThrow("configuration is invalid");
    expect(() =>
      validateSupabasePublicConfig(
        projectUrl,
        "sb_secret_please-never-use-this-key",
        undefined
      )
    ).toThrow("configuration is invalid");
  });
});
