/**
 * TensorScope — Curated 1-Click Judge Scenarios & Presets
 * Grounded in real Bittensor Finney Mainnet (specVersion 602) subnets and attack vectors.
 */

export const AUDIT_PRESETS = {
  naive_subnet: {
    id: "naive_subnet",
    title: "Naive Subnet (No Commit-Reveal, No Liquid Alpha)",
    description:
      "Classic vulnerable launch config: weights revealed immediately on-chain, static EMA bonds (0.94), and thin 2,500 TAO dTAO liquidity.",
    netuid: 99,
    params: {
      kappa: 0.5,
      bondsMovingAverage: 0.94,
      liquidAlphaEnabled: false,
      commitRevealEnabled: false,
      commitRevealInterval: 1,
      maxWeightLimit: 1.0,
    },
    pool: { taoIn: 2500, alphaIn: 500000, movingPrice: 0.005 },
  },
  hardened_subnet: {
    id: "hardened_subnet",
    title: "Hardened Subnet (Commit-Reveal + Liquid Alpha + Deep Pool)",
    description:
      "Production-grade dTAO configuration: 2-tempo commit-reveal, Liquid Alpha enabled, kappa=0.50 majority clipping, 0.85 bond EMA, deep 56,177 TAO pool (modeled on SN44 Autonomy).",
    netuid: 44,
    params: {
      kappa: 0.5,
      bondsMovingAverage: 0.85,
      liquidAlphaEnabled: true,
      commitRevealEnabled: true,
      commitRevealInterval: 2,
      maxWeightLimit: 0.5,
    },
    pool: { taoIn: 56177.61, alphaIn: 2264415.43, movingPrice: 0.024591 },
  },
  weak_kappa_cartel: {
    id: "weak_kappa_cartel",
    title: "Weak-Kappa Cartel Target (kappa=0.35 Misconfiguration)",
    description:
      "Demonstrates catastrophic cartel capture when kappa drops below 0.50 — a 35% stake cabal hijacks consensus clipping and diverts emissions.",
    netuid: 80,
    params: {
      kappa: 0.35,
      bondsMovingAverage: 0.9,
      liquidAlphaEnabled: false,
      commitRevealEnabled: false,
      commitRevealInterval: 1,
      maxWeightLimit: 1.0,
    },
    pool: { taoIn: 5363.46, alphaIn: 537741.25, movingPrice: 0.010278 },
  },
  bitts_sn114_profile: {
    id: "bitts_sn114_profile",
    title: "SN114 bitts.io Live Pool Stress Profile",
    description:
      "Real Finney Mainnet SN114 (bitts.io) dTAO pool reserves (10,858.41 TAO / 625,966.61 Alpha) audited with Commit-Reveal + Liquid Alpha.",
    netuid: 114,
    params: {
      kappa: 0.5,
      bondsMovingAverage: 0.88,
      liquidAlphaEnabled: true,
      commitRevealEnabled: true,
      commitRevealInterval: 2,
      maxWeightLimit: 0.5,
    },
    pool: { taoIn: 10858.41, alphaIn: 625966.61, movingPrice: 0.017284 },
  },
};

export const YUMA_SANDBOX_PRESETS = {
  balanced_honest: {
    id: "balanced_honest",
    name: "Balanced Honest Consensus",
    stakes: [40, 30, 20, 10],
    validatorNames: ["Val-0 (40τ)", "Val-1 (30τ)", "Val-2 (20τ)", "Val-3 (10τ)"],
    minerNames: ["Miner-0", "Miner-1", "Miner-2", "Miner-3", "Miner-4"],
    weights: [
      [0.40, 0.30, 0.20, 0.10, 0.00],
      [0.38, 0.32, 0.20, 0.10, 0.00],
      [0.42, 0.28, 0.18, 0.12, 0.00],
      [0.35, 0.30, 0.25, 0.10, 0.00],
    ],
    params: { kappa: 0.5, bondsMovingAverage: 0.9, liquidAlphaEnabled: true },
  },
  rogue_outlier_clipped: {
    id: "rogue_outlier_clipped",
    name: "Rogue 30% Validator Clipped by Kappa=0.5",
    stakes: [35, 35, 30],
    validatorNames: ["Honest-A (35τ)", "Honest-B (35τ)", "Cabal-V (30τ)"],
    minerNames: ["Top-M0", "Good-M1", "Fair-M2", "Cabal-Sybil-M3"],
    weights: [
      [0.50, 0.30, 0.20, 0.00],
      [0.48, 0.32, 0.20, 0.00],
      [0.00, 0.00, 0.00, 1.00],
    ],
    params: { kappa: 0.5, bondsMovingAverage: 0.9, liquidAlphaEnabled: true },
  },
  majority_capture_52pct: {
    id: "majority_capture_52pct",
    name: "52% Cartel Breaches Kappa=0.5 Clipping",
    stakes: [24, 24, 52],
    validatorNames: ["Honest-A (24τ)", "Honest-B (24τ)", "Cartel-52% (52τ)"],
    minerNames: ["Top-M0", "Good-M1", "Fair-M2", "Cabal-Sybil-M3"],
    weights: [
      [0.50, 0.30, 0.20, 0.00],
      [0.48, 0.32, 0.20, 0.00],
      [0.00, 0.00, 0.00, 1.00],
    ],
    params: { kappa: 0.5, bondsMovingAverage: 0.9, liquidAlphaEnabled: true },
  },
};
