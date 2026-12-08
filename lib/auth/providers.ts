/** Google is hidden until the dashboard provider is on and this flag is set. */
export function googleAuthEnabled(value = process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED): boolean {
  const v = value?.trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes" || v === "on";
}
