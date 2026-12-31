"use client";

import { createBrowserClient } from "@supabase/ssr";

import { getSupabasePublicConfig } from "./config";
import type { Database } from "./database.types";

let browserClient: ReturnType<typeof createBrowserClient<Database>> | undefined;

export function createClient() {
  const { url, key } = getSupabasePublicConfig();

  browserClient ??= createBrowserClient<Database>(url, key);
  return browserClient;
}
