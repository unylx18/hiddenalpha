/** Every way to hand a one-time link code to the bot. The website cannot see whether Telegram opened. */
export function telegramLinks(botName: string, code: string) {
  const bot = botName.replace(/^@/, "");
  return {
    app: `https://t.me/${bot}?start=${code}`,
    // Telegram Web logs in inside the browser, so it works on a computer without the Telegram app.
    web: `https://web.telegram.org/k/#?tgaddr=${encodeURIComponent(`tg://resolve?domain=${bot}&start=${code}`)}`,
    command: `/start ${code}`,
  };
}
