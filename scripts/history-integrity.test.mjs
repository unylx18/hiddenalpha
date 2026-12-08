import test from "node:test";
import assert from "node:assert/strict";
import { collectHistory } from "../lib/trading/v2/history-pages.ts";
import { journey } from "../lib/trading/v2/stake.ts";
import { feedStats } from "../lib/trading/v2/signal-feed.ts";

const closed = { id: "0000", status: "WIN", resultR: 2.2088, filledAt: "2026-12-03T08:00:00Z", closedAt: "2026-12-04T23:39:00Z" };
const later = { id: "0001", status: "WIN", resultR: 1, filledAt: "2026-12-05T00:00:00Z", closedAt: "2026-12-05T01:00:00Z" };
const cancellation = i => ({ id: String(i + 2).padStart(4, "0"), status: "EXPIRED", resultR: null, filledAt: null, closedAt: "2026-12-06T01:00:00Z" });

for (const count of [200, 500, 1000, 1500]) {
  test(`complete history and old winner survive ${count} newer cancellations`, async () => {
    const rows = [closed, later, ...Array.from({length: count}, (_, i) => cancellation(i))];
    const all = await collectHistory(async (after, limit) => rows.filter(r => after === null || r.id > after).slice(0, Math.min(73, limit)));
    assert.equal(all.length, count + 2);
    const j = journey(all);
    assert.equal(j.byId.get(closed.id), 662.64);
    assert.equal(j.byId.get(later.id), journey([closed, later]).byId.get(later.id));
    assert.equal(j.curve.length, 2);
    assert.equal(feedStats(all).closed, 2);
    assert.equal(j.equity, journey([closed, later]).equity);
  });
}
test("failed or invalid history pagination must not return partial results", async () => {
  await assert.rejects(collectHistory(async after => { if (after) throw new Error("network"); return [closed]; }), /network/);
  await assert.rejects(collectHistory(async () => [closed]), /cursor/);
});
test("closed dollar outcome uses actual fill, not earlier signal timestamp", () => {
  const j = journey([closed, { ...later, signalAt: "2026-12-03T09:00:00Z" }]);
  assert.ok(Math.abs(j.byId.get(later.id) - 306.6264) < 1e-8);
  assert.equal(journey([{ ...closed, status: "EXPIRED" }]).pnl, 0);
});
