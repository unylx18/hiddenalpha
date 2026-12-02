import { createClient } from "@supabase/supabase-js";

export function createAdminClient() {
  // The service-role key bypasses RLS. Refuse to run anywhere but the server.
  if (typeof window !== "undefined") {
    throw new Error("createAdminClient must only be used on the server");
  }

  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}