/**
 * Origin placed in Supabase `emailRedirectTo`.
 *
 * A confirmation link that lands on http://localhost:3000 came from the
 * Supabase Site URL, which is still the local default, or from
 * NEXT_PUBLIC_SITE_URL being copied from .env.example onto the public host.
 * This helper never sends a localhost redirect when the page itself is public.
 * Local `npm run dev` still uses localhost so signup can be finished there.
 */
export const PRODUCTION_SITE_URL = "https://hiddenalpha.vercel.app";

export function isLocalOrigin(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

function clean(url: string): string {
  return url.trim().replace(/\/$/, "");
}

export function authRedirectOrigin(pageOrigin: string, configured = process.env.NEXT_PUBLIC_SITE_URL ?? ""): string {
  const page = clean(pageOrigin);
  const env = clean(configured);
  if (page && isLocalOrigin(page)) return page;
  if (env && !isLocalOrigin(env)) return env;
  if (page && !isLocalOrigin(page)) return page;
  return PRODUCTION_SITE_URL;
}

/** Absolute callback Supabase is allowed to redirect to after the user confirms. */
export function authCallbackUrl(pageOrigin: string, nextPath: string, configured?: string): string {
  const origin = authRedirectOrigin(pageOrigin, configured);
  return `${origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
}
