import { createBrowserClient } from "@supabase/ssr";

// Client navigateur : clé publishable uniquement, soumis à la RLS.
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}
