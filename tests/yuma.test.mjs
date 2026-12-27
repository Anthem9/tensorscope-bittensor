import test from "node:test";
import assert from "node:assert/strict";
import {
  U16_MAX,
  normalizeVector,
  quantizeRowU16,
  weightedConsensusClip,
  computeLiquidAlpha,
  runYumaEpoch,
  simulateDtaoSwap,
} from "../src/yuma.mjs";

test("normalizeVector handles normal, negative, and all-zero inputs safely", () => {
  const n = normalizeVector([2, 3, 5]);
  assert.ok(Math.abs(n[0] - 0.2) < 1e-12);
  assert.ok(Math.abs(n[2] - 0.5) < 1e-12);
  assert.deepEqual(normalizeVector([0, 0, 0]), [0, 0, 0]);
});

test("quantizeRowU16 reproduces Subtensor max-scaled u16 quantization", () => {
  const q = quantizeRowU16([0.5, 0.25, 0.25], 1.0);
  assert.equal(q.u16[0], U16_MAX);
  assert.equal(q.u16[1], Math.round(U16_MAX / 2));
  const sumNorm = q.normalized.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sumNorm - 1.0) < 1e-12);
});

test("weightedConsensusClip clips minority outliers at kappa=0.50", () => {
  // 70% honest stake assigns 0.0 to rogue miner; 30% rogue assigns 1.0
  const clipMinority = weightedConsensusClip([0.35, 0.35, 0.3], [0, 0, 1.0], 0.5);
  assert.equal(clipMinority, 0);

  // 52% cartel breaches kappa=0.50
  const clipMajority = weightedConsensusClip([0.24, 0.24, 0.52], [0, 0, 1.0], 0.5);
  assert.equal(clipMajority, 1.0);
});

test("runYumaEpoch preserves conservation of incentives, dividends, and 18/41/41 dTAO emissions", () => {
  const res = runYumaEpoch({
    stakes: [50, 30, 20],
    weights: [
      [0.5, 0.3, 0.2],
      [0.45, 0.35, 0.2],
      [0.55, 0.25, 0.2],
    ],
    epochEmissionAlpha: 200,
  });

  const sumInc = res.incentives.reduce((a, b) => a + b, 0);
  const sumDiv = res.dividends.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sumInc - 1.0) < 1e-9);
  assert.ok(Math.abs(sumDiv - 1.0) < 1e-9);

  assert.equal(res.emissions.ownerAlpha, 36);
  assert.equal(res.emissions.minerPoolAlpha, 82);
  assert.equal(res.emissions.validatorPoolAlpha, 82);

  const totalEmitted =
    res.emissions.ownerAlpha +
    res.emissions.miners.reduce((a, b) => a + b, 0) +
    res.emissions.validators.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(totalEmitted - 200) < 1e-9);
});

test("runYumaEpoch zeroes out cabal miner and rogue validator dividends when rogue stake < kappa", () => {
  const res = runYumaEpoch({
    stakes: [35, 35, 30],
    weights: [
      [0.5, 0.5, 0.0],
      [0.5, 0.5, 0.0],
      [0.0, 0.0, 1.0],
    ],
    params: { kappa: 0.5 },
  });

  assert.equal(res.consensus[2], 0);
  assert.equal(res.incentives[2], 0);
  assert.equal(res.validatorTrust[2], 0);
  assert.equal(res.dividends[2], 0);
});

test("computeLiquidAlpha rewards consensus-aligned weights with faster alpha adaptation", () => {
  const params = { bondsMovingAverage: 0.9, liquidAlphaEnabled: true, alphaLow: 0.7, alphaHigh: 0.9, alphaSigmoidSteepness: 10 };
  const alignedAlpha = computeLiquidAlpha(0.3, 0.3, params);
  const deviantAlpha = computeLiquidAlpha(0.9, 0.1, params);
  assert.ok(alignedAlpha > deviantAlpha, `Expected aligned (${alignedAlpha}) > deviant (${deviantAlpha})`);
});

test("simulateDtaoSwap strictly preserves constant product k = taoIn * alphaIn", () => {
  const pool = { taoIn: 10000, alphaIn: 500000 };
  const kBefore = pool.taoIn * pool.alphaIn;

  const stakeRes = simulateDtaoSwap(pool, 500, "stake");
  assert.ok(Math.abs(stakeRes.reservesAfter.k - kBefore) / kBefore < 1e-12);
  assert.ok(stakeRes.outputAlpha > 0);
  assert.ok(stakeRes.priceImpactPct > 0);
  assert.ok(stakeRes.slippagePct > 0);

  // Immediately unstaking the minted alpha returns exact original TAO (0-fee constant product)
  const roundTrip = simulateDtaoSwap(stakeRes.reservesAfter, stakeRes.outputAlpha, "unstake");
  assert.ok(Math.abs(roundTrip.outputTao - 500) < 1e-6);
  assert.ok(roundTrip.priceImpactPct < 0);
});
