import assert from "node:assert/strict";
import test from "node:test";
import { hasValidBearer } from "../lib/security/bearer.ts";

test("accepts exact bearer secret", () => {
  assert.equal(hasValidBearer("Bearer s3cret-value", "s3cret-value"), true);
});

test("rejects wrong, partial, or differently sized secrets", () => {
  assert.equal(hasValidBearer("Bearer s3cret-valuX", "s3cret-value"), false);
  assert.equal(hasValidBearer("Bearer s3cret", "s3cret-value"), false);
  assert.equal(hasValidBearer("Bearer s3cret-value-extra", "s3cret-value"), false);
});

test("rejects missing header, wrong scheme and empty bearer", () => {
  assert.equal(hasValidBearer(null, "s3cret-value"), false);
  assert.equal(hasValidBearer("Basic s3cret-value", "s3cret-value"), false);
  assert.equal(hasValidBearer("s3cret-value", "s3cret-value"), false);
  assert.equal(hasValidBearer("Bearer ", "s3cret-value"), false);
});

test("fails closed when the server secret is not configured", () => {
  assert.equal(hasValidBearer("Bearer anything", undefined), false);
  assert.equal(hasValidBearer("Bearer ", ""), false);
});
