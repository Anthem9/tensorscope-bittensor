import test from "node:test";
import assert from "node:assert/strict";
import { validateSetWeights, computeWeightCommitHash } from "../src/validator.mjs";

test("validateSetWeights passes clean weight vector and computes deterministic Blake2b commit hash", () => {
  const res = validateSetWeights({
    uids: [0, 1, 2, 3],
    weights: [0.4, 0.3, 0.2, 0.1],
    rules: { minAllowedWeights: 2 },
  });
  assert.equal(res.ok, true);
  assert.equal(res.errors.length, 0);
  assert.equal(res.warnings.length, 0);
  assert.equal(res.quantized.valuesU16[0], 65535);

  const h1 = computeWeightCommitHash({ netuid: 114, uids: res.quantized.uids, valuesU16: res.quantized.valuesU16 });
  const h2 = computeWeightCommitHash({ netuid: 114, uids: res.quantized.uids, valuesU16: res.quantized.valuesU16 });
  assert.equal(h1, h2);
  assert.equal(h1.length, 66); // 0x + 64 hex chars (32-byte Blake2b-256)
});

test("validateSetWeights catches duplicate UIDs, negative weights, NaN, and SettingWeightsTooFew", () => {
  const res = validateSetWeights({
    uids: [1, 1, 300],
    weights: [0.5, -0.1, Number.NaN],
    rules: { minAllowedWeights: 3, maxUids: 256 },
  });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes("Duplicate UID")));
  assert.ok(res.errors.some((e) => e.includes("Negative weight")));
  assert.ok(res.errors.some((e) => e.includes("Non-finite weight")));
  assert.ok(res.errors.some((e) => e.includes("SettingWeightsTooFew")));
});

test("validateSetWeights warns on maxWeightLimit clipping and U16 dust rounding to zero", () => {
  const res = validateSetWeights({
    uids: [0, 1, 2],
    weights: [0.8, 0.199999, 0.000001],
    rules: { minAllowedWeights: 2, maxWeightLimitU16: 32768 },
  });
  assert.equal(res.ok, true);
  assert.ok(res.warnings.some((w) => w.includes("maxWeightLimit")));
  assert.ok(res.warnings.some((w) => w.includes("rounded down to 0")));
  assert.equal(res.stats.zeroedAfterU16, 1);
});
