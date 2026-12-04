/**
 * The connect button is shown only when the public bot username is set.
 * The bot token itself stays a Supabase Edge Function secret, not a Vercel env.
 */
export function telegramAlertsEnabled(username = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME): boolean {
  return Boolean(username?.trim());
}
