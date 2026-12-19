/**
 * Instant checkout is offered only when both server secrets exist.
 * The billing page reads this on the server and passes a boolean to the client.
 */
export function xenditCheckoutEnabled(
  secret = process.env.XENDIT_SECRET_KEY,
  service = process.env.SUPABASE_SERVICE_ROLE_KEY,
): boolean {
  return Boolean(secret?.trim() && service?.trim());
}
