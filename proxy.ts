import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isAccountPath, isAppPath, isGuestOnlyPath, isPaidApi, isProtectedApi } from "@/lib/auth/routes";
import { movedToNewDomain } from "@/lib/auth/site-url";

/**
 * Refreshes the Supabase session cookie on every page/API request and keeps
 * guests out of the app. Paid access for pages is enforced again in the
 * (app) layout; paid APIs are checked here with ha_has_access().
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const path = request.nextUrl.pathname;
  const moved = movedToNewDomain(request.headers.get("host"), path, request.nextUrl.search, request.method, request.headers.get("user-agent") ?? "");
  if (moved) return NextResponse.redirect(moved, 307);
  const needsUser = isAppPath(path) || isAccountPath(path) || isProtectedApi(path);

  if (!url || !key) {
    return needsUser
      ? NextResponse.json({ success: false, error: "Authentication is not configured." }, { status: 503 })
      : response;
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() { return request.cookies.getAll(); },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();

  const redirectTo = (target: string) => {
    const redirect = NextResponse.redirect(new URL(target, request.url));
    response.cookies.getAll().forEach(c => redirect.cookies.set(c));
    return redirect;
  };

  if (!user && needsUser) {
    if (path.startsWith("/api/")) {
      return NextResponse.json({ success: false, error: "Sign in required." }, { status: 401 });
    }
    return redirectTo(`/login?next=${encodeURIComponent(path + request.nextUrl.search)}`);
  }
  if (user && isGuestOnlyPath(path)) return redirectTo("/radar");

  if (user && isPaidApi(path)) {
    const { data: allowed } = await supabase.rpc("ha_has_access");
    if (allowed !== true) {
      return NextResponse.json({ success: false, error: "Your trial or plan has ended. Choose a plan to continue." }, { status: 402 });
    }
  }
  return response;
}

export const config = {
  matcher: [
    // Everything except static assets, the cron trigger and the payment webhook.
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|api/cron|api/billing/xendit|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
