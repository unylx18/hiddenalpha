import { NextResponse, type NextRequest } from "next/server";
import { loginErrorPath, planAuthCallback } from "@/lib/auth/callback";
import { completeAuthPlan } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

/**
 * Lands email confirmations, magic links, password resets and Google sign-in.
 * Supports the PKCE `code` flow and `token_hash` links. OAuth errors come back
 * on this URL and are sent to the login page with a friendly message.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const plan = planAuthCallback({
    code: searchParams.get("code"),
    tokenHash: searchParams.get("token_hash"),
    type: searchParams.get("type"),
    next: searchParams.get("next"),
    error: searchParams.get("error"),
  });
  const supabase = await createClient();
  const result = await completeAuthPlan(supabase, plan);
  const path = result.ok ? result.next : loginErrorPath(result.reason, searchParams.get("next"));
  return NextResponse.redirect(`${origin}${path}`);
}
