/**
 * TensorScope — Pre-Flight Bittensor `set_weights` & Commit-Reveal Extrinsic Linter.
 *
 * Catches real Subtensor runtime revert conditions BEFORE validators broadcast
 * transactions (and computes exact u16 weight payloads + Blake2b commit hashes).
 */

import { U16_MAX, quantizeRowU16 } from "./yuma.mjs";
import { blake2b, bytesToHex } from "./scale.mjs";

export const DEFAULT_WEIGHT_RULES = {
  minAllowedWeights: 1,
  maxWeightLimitU16: U16_MAX, // e.g., 65535 (100%) or 16384 (25%)
  maxUids: 256,
  versionKey: 0,
};

/**
 * Validates a validator's proposed `(uids, weights)` payload against Subtensor
 * pallet rules, returning errors, warnings, quantized U16 payload, and drift metrics.
 */
export function validateSetWeights({ uids, weights, rules = {} }) {
  const cfg = { ...DEFAULT_WEIGHT_RULES, ...rules };
  const errors = [];
  const warnings = [];

  if (!Array.isArray(uids) || !Array.isArray(weights)) {
    return {
      ok: false,
      errors: ["Both 'uids' and 'weights' must be arrays."],
      warnings,
      quantized: null,
    };
  }

  if (uids.length !== weights.length) {
    errors.push(`Length mismatch: uids (${uids.length}) !== weights (${weights.length}).`);
  }

  const seen = new Set();
  let nonZeroCount = 0;
  let sumRaw = 0;

  for (let i = 0; i < Math.min(uids.length, weights.length); i++) {
    const uid = uids[i];
    const w = weights[i];

    if (!Number.isInteger(uid) || uid < 0 || uid >= cfg.maxUids) {
      errors.push(`Invalid UID at index ${i}: ${uid} (must be integer in [0, ${cfg.maxUids - 1}]).`);
    } else if (seen.has(uid)) {
      errors.push(`Duplicate UID ${uid} at index ${i} (Subtensor rejects duplicate UIDs).`);
    } else {
      seen.add(uid);
    }

    if (typeof w !== "number" || !Number.isFinite(w)) {
      errors.push(`Non-finite weight at UID ${uid}: ${w}.`);
    } else if (w < 0) {
      errors.push(`Negative weight at UID ${uid}: ${w}.`);
    } else {
      sumRaw += w;
      if (w > 0) nonZeroCount++;
    }
  }

  if (nonZeroCount < cfg.minAllowedWeights) {
    errors.push(
      `Subtensor SettingWeightsTooFew: ${nonZeroCount} non-zero weights < minAllowedWeights (${cfg.minAllowedWeights}).`
    );
  }

  if (sumRaw <= 0) {
    errors.push("Total weight sum is zero (Subtensor rejects zero-sum weight vectors).");
  }

  if (errors.length > 0) {
    return { ok: false, errors, warnings, quantized: null };
  }

  const maxLimitFrac = cfg.maxWeightLimitU16 / U16_MAX;
  const rawNorm = weights.map((w) => w / sumRaw);
  const maxRawFrac = Math.max(...rawNorm);
  if (maxRawFrac > maxLimitFrac + 1e-9) {
    warnings.push(
      `Max weight ${(maxRawFrac * 100).toFixed(2)}% exceeds maxWeightLimit (${(maxLimitFrac * 100).toFixed(2)}%) — will be clipped by Subtensor.`
    );
  }

  const q = quantizeRowU16(weights, maxLimitFrac);
  let maxDrift = 0;
  let zeroedAfterU16 = 0;
  for (let i = 0; i < weights.length; i++) {
    const drift = Math.abs(rawNorm[i] - q.normalized[i]);
    if (drift > maxDrift) maxDrift = drift;
    if (weights[i] > 0 && q.u16[i] === 0) zeroedAfterU16++;
  }

  if (zeroedAfterU16 > 0) {
    warnings.push(
      `${zeroedAfterU16} positive weight(s) rounded down to 0 during U16 quantization (dust weights lost).`
    );
  }

  return {
    ok: true,
    errors,
    warnings,
    stats: {
      uidCount: uids.length,
      nonZeroCount,
      zeroedAfterU16,
      maxQuantizationDrift: Math.round(maxDrift * 1e6) / 1e6,
      sumU16: q.u16.reduce((a, b) => a + b, 0),
    },
    quantized: {
      uids: uids.slice(),
      valuesU16: q.u16,
      normalized: q.normalized.map((x) => Math.round(x * 1e6) / 1e6),
    },
  };
}

/**
 * Computes a deterministic Blake2b-256 Commit-Reveal weight commitment digest
 * (`commit_weights` preimage: netuid, uids, valuesU16, salt, versionKey).
 */
export function computeWeightCommitHash({
  netuid,
  uids,
  valuesU16,
  salt = [1, 2, 3, 4],
  versionKey = 0,
}) {
  const payload = JSON.stringify({ netuid, uids, valuesU16, salt, versionKey });
  const bytes = new TextEncoder().encode(payload);
  return bytesToHex(blake2b(bytes, 32));
}
