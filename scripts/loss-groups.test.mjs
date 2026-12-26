import assert from "node:assert/strict";
import test from "node:test";
import { groupLosses } from "../lib/trading/v2/loss-groups.ts";

const row = (id, status, resultR) => ({ id, status, resultR });
const rows = [row("a", "WIN", 2), row("b", "LOSS", -1), row("c", "TIMEOUT", -0.2), row("d", "OPEN", null), row("e", "LOSS", -1), row("f", "WIN", 1)];

test("losses fold into runs and every signal is still there", () => {
  const g = groupLosses(rows, true);
  assert.deepEqual(g.map(x => [x.key, x.losses, x.rows.length]), [["a", false, 1], ["b", true, 2], ["d", false, 1], ["e", true, 1], ["f", false, 1]]);
  assert.deepEqual(g.flatMap(x => x.rows), rows);
});

test("members see the plain list", () => {
  assert.ok(groupLosses(rows, false).every(x => !x.losses && x.rows.length === 1));
});
