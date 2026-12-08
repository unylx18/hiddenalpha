import { safeNext } from "./routes.ts";

const OTP_TYPES = ["signup", "invite", "magiclink", "recovery", "email_change", "email"] as const;
export type SupportedOtpType = (typeof OTP_TYPES)[number];

export function isEmailOtpType(value: string | null | undefined): value is SupportedOtpType {
  return !!value && (OTP_TYPES as readonly string[]).includes(value);
}

export type AuthCallbackPlan =
  | { kind: "exchange"; code: string; next: string }
  | { kind: "verify"; tokenHash: string; otpType: SupportedOtpType; next: string }
  | { kind: "fail"; reason: "link" | "oauth" };

/** Where a successful email or OAuth callback should land. */
export function destinationFor(type: string | null | undefined, next: string | null | undefined): string {
  if (type === "recovery") return "/reset-password";
  const fallback = type === "magiclink" ? "/radar" : "/onboarding";
  return safeNext(next, fallback);
}

/**
 * Decide what /auth/callback and /auth/confirm should do.
 * OAuth failures arrive as ?error= on the callback and must not dead-end there.
 */
export function planAuthCallback(input: {
  code?: string | null;
  tokenHash?: string | null;
  type?: string | null;
  next?: string | null;
  error?: string | null;
}): AuthCallbackPlan {
  if (input.error?.trim()) return { kind: "fail", reason: "oauth" };
  const next = destinationFor(input.type, input.next);
  const code = input.code?.trim();
  if (code) return { kind: "exchange", code, next };
  const tokenHash = input.tokenHash?.trim();
  if (tokenHash && isEmailOtpType(input.type)) {
    return { kind: "verify", tokenHash, otpType: input.type, next };
  }
  return { kind: "fail", reason: "link" };
}

/** Login page path for a failed link or OAuth return. Keeps a safe `next`. */
export function loginErrorPath(reason: "link" | "oauth", next: string | null | undefined): string {
  const params = new URLSearchParams({ error: reason });
  if (next && safeNext(next, "") === next) params.set("next", next);
  return `/login?${params.toString()}`;
}
