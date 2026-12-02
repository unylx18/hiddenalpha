import { timingSafeEqual } from "node:crypto";

/**
 * Constant-time check of an `Authorization: Bearer <secret>` header.
 * Returns false when the secret is not configured, so callers fail closed.
 * Pure and dependency-free so it can be unit tested without Next.js.
 */
export function hasValidBearer(
  header: string | null | undefined,
  secret: string | null | undefined
): boolean {
  if (!secret || !header || !header.startsWith("Bearer ")) {
    return false;
  }

  const received = Buffer.from(header.slice("Bearer ".length), "utf8");
  const expected = Buffer.from(secret, "utf8");

  return received.length === expected.length &&
    timingSafeEqual(received, expected);
}
