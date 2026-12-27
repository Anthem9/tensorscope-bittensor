import test from "node:test";
import assert from "node:assert/strict";
import {
  simulateWeightCopying,
  simulateCartelSweep,
  simulateSybilFlood,
  simulateBondSticking,
  auditDtaoPoolLiquidity,
  runFullSubnetAudit,
} from "../src/auditor.mjs";
import { AUDIT_PRESETS } from "../src/scenarios.mjs";

test("Commit-Reveal + Liquid Alpha provably reduces Weight-Copying free-rider capture ratio", () => {
  const naive = simulateWeightCopying({
    epochs: 20,
    commitRevealEnabled: false,
    liquidAlphaEnabled: false,
    seed: 1337,
  });
  const hardened = simulateWeightCopying({
    epochs: 20,
    commitRevealEnabled: true,
    commitRevealLag: 2,
    liquidAlphaEnabled: true,
    bondsMovingAverage: 0.85,
    seed: 1337,
  });

  assert.ok(
    naive.steadyStateCaptureRatio > 0.95,
    `Expected naive copycat capture >95%, got ${naive.steadyStateCaptureRatio}`
  );
  assert.ok(
    hardened.steadyStateCaptureRatio < naive.steadyStateCaptureRatio - 0.15,
    `Expected hardened (${hardened.steadyStateCaptureRatio}) to cut capture by >15pp vs naive (${naive.steadyStateCaptureRatio})`
  );
});

test("simulateCartelSweep confirms exact kappa phase transition at 50% and 35%", () => {
  const sweep50 = simulateCartelSweep({ kappa: 0.5 });
  assert.equal(sweep50.observedBreakEvenStakePct, 51);
  assert.equal(sweep50.severity, "LOW");

  const sweep35 = simulateCartelSweep({ kappa: 0.35 });
  assert.equal(sweep35.observedBreakEvenStakePct, 35);
  assert.equal(sweep35.severity, "CRITICAL");
});

test("simulateSybilFlood confirms minority leaky validator is 100% clipped by Yuma consensus", () => {
  const sybil = simulateSybilFlood({ honestMiners: 5, sybilMiners: 20, dustWeightPct: 0.05 });
  assert.equal(sybil.clippedUnderMinorityLeak, true);
  assert.equal(sybil.singleLeakyValidatorEmissionDrainPct, 0);
  assert.ok(sybil.majorityLeakyValidatorEmissionDrainPct > 0);
});

test("simulateBondSticking shows faster decay with lower bondsMovingAverage and Liquid Alpha", () => {
  const sticky = simulateBondSticking({ bondsMovingAverage: 0.95, liquidAlphaEnabled: false });
  const agile = simulateBondSticking({ bondsMovingAverage: 0.75, liquidAlphaEnabled: true });
  assert.ok(sticky.epochFinalStaleDividendPct > agile.epochFinalStaleDividendPct);
});

test("auditDtaoPoolLiquidity classifies thin vs deep pools accurately", () => {
  const thin = auditDtaoPoolLiquidity({ netuid: 99, name: "Thin", taoIn: 2000, alphaIn: 100000 });
  const deep = auditDtaoPoolLiquidity({ netuid: 44, name: "Autonomy", taoIn: 56177.61, alphaIn: 2264415.43 });
  assert.equal(thin.severity, "HIGH");
  assert.equal(deep.severity, "LOW");
});

test("runFullSubnetAudit scores Hardened SN44 strictly higher than Naive and Weak-Kappa presets", () => {
  const naiveReport = runFullSubnetAudit(AUDIT_PRESETS.naive_subnet);
  const weakReport = runFullSubnetAudit(AUDIT_PRESETS.weak_kappa_cartel);
  const hardenedReport = runFullSubnetAudit(AUDIT_PRESETS.hardened_subnet);

  assert.ok(hardenedReport.securityScore >= 90, `Expected hardened >=90, got ${hardenedReport.securityScore}`);
  assert.ok(naiveReport.securityScore < 60, `Expected naive <60, got ${naiveReport.securityScore}`);
  assert.ok(weakReport.securityScore < 50, `Expected weak-kappa <50, got ${weakReport.securityScore}`);
  assert.equal(hardenedReport.recommendations.length, 0);
  assert.ok(naiveReport.recommendations.length >= 3);
});
