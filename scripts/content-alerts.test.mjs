import test from "node:test";
import assert from "node:assert/strict";
import { contentHref, mergeContentAlerts } from "../lib/content-alerts.ts";

test("news and outlook posts merge newest first and skip rows without a publish time", () => {
  const merged = mergeContentAlerts(
    [{ id: "n1", title: "CPI", published_at: "2026-12-24T08:00:00Z" }, { id: "n2", title: "Draft", published_at: null }],
    [{ id: "o1", title: "BTC", published_at: "2026-12-24T09:00:00Z" }]);
  assert.deepEqual(merged.map(a => [a.kind, a.id]), [["outlook", "o1"], ["news", "n1"]]);
  assert.equal(contentHref(merged[0]), "/outlook?id=o1");
  assert.equal(contentHref(merged[1]), "/news?id=n1");
});
