import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const AUDIO_BUCKET = "recordings";

/**
 * Next.js only inlines NEXT_PUBLIC_* when accessed with a static key
 * (process.env.NEXT_PUBLIC_FOO). Dynamic process.env[name] is undefined in the browser.
 */
function getPublicSupabaseUrl(): string {
  const value = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!value) {
    throw new Error("Missing required environment variable: NEXT_PUBLIC_SUPABASE_URL");
  }
  return value;
}

function getPublicAnonKey(): string {
  const value = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!value) {
    throw new Error("Missing required environment variable: NEXT_PUBLIC_SUPABASE_ANON_KEY");
  }
  return value;
}

function getServiceRoleKey(): string {
  const value = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!value) {
    throw new Error("Missing required environment variable: SUPABASE_SERVICE_ROLE_KEY");
  }
  return value;
}

/** Browser client — anon key for Storage uploads and public URLs. */
export function createBrowserClient(): SupabaseClient {
  return createClient(getPublicSupabaseUrl(), getPublicAnonKey());
}

/** Server client — service role for writing to `recordings` without RLS friction. */
export function createServerClient(): SupabaseClient {
  return createClient(getPublicSupabaseUrl(), getServiceRoleKey(), {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/** Lazy singleton for client components that call createBrowserClient once. */
let browserClient: SupabaseClient | null = null;

export function getBrowserSupabase(): SupabaseClient {
  if (typeof window === "undefined") {
    throw new Error("getBrowserSupabase() must be called in the browser");
  }
  if (!browserClient) {
    browserClient = createBrowserClient();
  }
  return browserClient;
}
