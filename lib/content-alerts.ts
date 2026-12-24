/** News and Outlook posts shown in the notification bell next to signals. */
export type ContentAlert = { kind: "news" | "outlook"; id: string; title: string; at: string };
type Row = { id: string; title: string; published_at: string | null };

export const contentHref = (a: Pick<ContentAlert, "kind" | "id">) => `/${a.kind}?id=${encodeURIComponent(a.id)}`;

/** Published posts from both boards, newest first. Rows without a publish time are skipped. */
export function mergeContentAlerts(news: readonly Row[], outlooks: readonly Row[]): ContentAlert[] {
  const pick = (kind: ContentAlert["kind"], rows: readonly Row[]) => rows.flatMap(r =>
    r.published_at && Number.isFinite(Date.parse(r.published_at)) ? [{ kind, id: r.id, title: r.title, at: r.published_at }] : []);
  return [...pick("news", news), ...pick("outlook", outlooks)].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
