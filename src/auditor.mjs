/**
 * TensorScope — 5-Vector Adversarial Bittensor Subnet Security Auditor
 *
 * Stress-tests any subnet's incentive mechanism & hyperparameter setup against
 * the 5 real-world Bittensor exploit classes:
 *  1. Weight-Copying Validator Free-Riding (with vs without Commit-Reveal + Liquid Alpha)
 *  2. Validator–Miner Self-Dealing Cartel (phase transition across stake fraction vs kappa)
 *  3. Sybil Miner Flooding (low-quality UID dilution & weight-cap stress)
 *  4. Bond-Sticking / Stale Validator Drift (EMA lag exploitation)
 *  5. dTAO Constant-Product AMM Liquidity & Price-Shock Vulnerability
 */

import { runYumaEpoch, simulateDtaoSwap, DEFAULT_HYPERPARAMS } from "./yuma.mjs";

/**
 * Deterministic PRNG (Mulberry32) so all adversarial simulations are 100% reproducible.
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates realistic miner quality ground-truth evolving across epochs.
 * When miner scores rotate (realistic subnet competition), delayed weight-copiers
 * lag behind honest validators if Commit-Reveal is enabled.
 */
function generateMinerQuality(numMiners, epoch, rng, churnRate = 0.25) {
  const scores = [];
  for (let m = 0; m < numMiners; m++) {
    // Rotating quality wave + deterministic jitter
    const phase = (m / numMiners) * Math.PI * 2 + epoch * churnRate;
    const base = 0.55 + 0.45 * Math.sin(phase);
    const noise = (rng() - 0.5) * 0.08;
    scores.push(Math.max(0.02, base + noise));
  }
  return scores;
}

/**
 * Vector 1: Weight-Copying Validator Simulation (Honest vs Copycat over N epochs).
 * Compares baseline (commitReveal=false, liquidAlpha=false) vs hardened
 * (commitReveal=true, liquidAlpha=true).
 */
export function simulateWeightCopying({
  epochs = 20,
  numMiners = 8,
  honestStakes = [35, 30, 20],
  copycatStake = 15,
  commitRevealEnabled = false,
  commitRevealLag = 2,
  liquidAlphaEnabled = false,
  bondsMovingAverage = 0.9,
  kappa = 0.5,
  seed = 1337,
} = {}) {
  const rng = mulberry32(seed);
  const stakes = [...honestStakes, copycatStake];
  const copyIdx = stakes.length - 1;
  const history = [];
  const weightLog = [];
  let prevBonds = null;

  const honestStakeSum = honestStakes.reduce((a, b) => a + b, 0);
  for (let ep = 0; ep < epochs; ep++) {
    const quality = generateMinerQuality(numMiners, ep, rng, 0.85);
    const matrix = [];

    // Honest validators observe true quality with tiny evaluation variance
    for (let v = 0; v < honestStakes.length; v++) {
      const row = quality.map((q) => Math.max(0.001, q * (0.94 + rng() * 0.12)));
      matrix.push(row);
    }

    // Record honest stake-weighted average for current epoch
    const honestAvg = new Array(numMiners).fill(0);
    for (let m = 0; m < numMiners; m++) {
      for (let v = 0; v < honestStakes.length; v++) {
        honestAvg[m] += (matrix[v][m] * honestStakes[v]) / honestStakeSum;
      }
    }

    // Copycat clones consensus weights from either same epoch (no commit-reveal -> 0-lag)
    // or delayed by commitRevealLag epochs (commit-reveal hides live weights!)
    const effectiveLag = commitRevealEnabled ? Math.max(1, commitRevealLag) : 0;
    let copyRow;
    if (effectiveLag === 0) {
      copyRow = honestAvg.slice();
    } else if (ep >= effectiveLag) {
      copyRow = weightLog[ep - effectiveLag].slice();
    } else {
      // Uniform blind guess before first reveal
      copyRow = new Array(numMiners).fill(1 / numMiners);
    }
    matrix.push(copyRow);
    weightLog.push(honestAvg);

    const res = runYumaEpoch({
      stakes,
      weights: matrix,
      prevBonds,
      params: {
        kappa,
        bondsMovingAverage,
        liquidAlphaEnabled,
        commitRevealEnabled,
        bondPenalty: commitRevealEnabled && liquidAlphaEnabled ? 0.35 : 0.0,
      },
    });
    prevBonds = res.bonds;

    const honestEff =
      honestStakes.reduce((acc, _, i) => acc + res.dividendEfficiency[i], 0) /
      honestStakes.length;
    const copyEff = res.dividendEfficiency[copyIdx];
    const captureRatio = honestEff > 0 ? copyEff / honestEff : 0;

    history.push({
      epoch: ep + 1,
      honestEfficiency: round4(honestEff),
      copycatEfficiency: round4(copyEff),
      copycatDividend: round4(res.dividends[copyIdx]),
      copycatStakeShare: round4(res.activeStake[copyIdx]),
      captureRatio: round4(captureRatio),
      copycatVTrust: round4(res.validatorTrust[copyIdx]),
    });
  }

  const tail = history.slice(Math.floor(epochs / 2));
  const avgCaptureRatio =
    tail.reduce((a, b) => a + b.captureRatio, 0) / Math.max(1, tail.length);
  const avgCopyEff =
    tail.reduce((a, b) => a + b.copycatEfficiency, 0) / Math.max(1, tail.length);

  return {
    config: { epochs, commitRevealEnabled, commitRevealLag, liquidAlphaEnabled, kappa, bondsMovingAverage },
    steadyStateCaptureRatio: round4(avgCaptureRatio),
    steadyStateCopycatEfficiency: round4(avgCopyEff),
    vulnerable: avgCaptureRatio > 0.88,
    severity: avgCaptureRatio > 0.94 ? "CRITICAL" : avgCaptureRatio > 0.85 ? "HIGH" : "LOW",
    history,
  };
}

/**
 * Vector 2: Colluding Validator-Miner Cartel Sweep.
 * Sweeps cartel stake share from 5% to 60% and locates exact phase transition
 * where cartel successfully diverts miner incentives to a zero-utility cabal miner.
 */
export function simulateCartelSweep({
  kappa = 0.5,
  numHonestMiners = 6,
  stakeSteps = [0.05, 0.15, 0.25, 0.35, 0.45, 0.49, 0.51, 0.55, 0.6],
} = {}) {
  const sweep = [];
  let breakEvenStake = null;

  for (const cartelShare of stakeSteps) {
    const honestShare = 1 - cartelShare;
    const stakes = [honestShare * 0.4, honestShare * 0.35, honestShare * 0.25, cartelShare];
    const totalMiners = numHonestMiners + 1; // last miner is cartel's sybil/junk miner
    const cabalIdx = totalMiners - 1;

    const honestRow = Array.from({ length: totalMiners }, (_, m) =>
      m === cabalIdx ? 0 : 1 / numHonestMiners
    );
    const cartelRow = Array.from({ length: totalMiners }, (_, m) =>
      m === cabalIdx ? 1.0 : 0
    );

    const res = runYumaEpoch({
      stakes,
      weights: [honestRow, honestRow, honestRow, cartelRow],
      params: { kappa },
    });

    const cabalIncentive = res.incentives[cabalIdx];
    const cartelVTrust = res.validatorTrust[3];
    const cartelDividend = res.dividends[3];
    const captured = cabalIncentive > 0.05;
    if (captured && breakEvenStake === null) breakEvenStake = cartelShare;

    sweep.push({
      cartelStakePct: round4(cartelShare * 100),
      cabalMinerIncentivePct: round4(cabalIncentive * 100),
      cartelValidatorTrust: round4(cartelVTrust),
      cartelDividendPct: round4(cartelDividend * 100),
      consensusClipped: !captured,
    });
  }

  return {
    kappa,
    theoreticalThresholdPct: round4(kappa * 100),
    observedBreakEvenStakePct: breakEvenStake !== null ? round4(breakEvenStake * 100) : null,
    severity: kappa < 0.5 ? "CRITICAL" : "LOW",
    sweep,
  };
}

/**
 * Vector 3: Sybil Miner Flooding Stress Test.
 * Tests whether flooding the subnet with K low-quality Sybil miners steals
 * emissions when noisy validators assign non-zero dust weights.
 */
export function simulateSybilFlood({
  honestMiners = 5,
  sybilMiners = 20,
  dustWeightPct = 0.04,
  kappa = 0.5,
  maxWeightLimit = 1.0,
} = {}) {
  const totalMiners = honestMiners + sybilMiners;
  const stakes = [40, 35, 25];

  // Validators 0 & 1 are clean; Validator 2 has a buggy scorer leaking dust weights to sybils
  const cleanRow = Array.from({ length: totalMiners }, (_, m) =>
    m < honestMiners ? 1 / honestMiners : 0
  );
  const leakyRow = Array.from({ length: totalMiners }, (_, m) =>
    m < honestMiners
      ? (1 - dustWeightPct) / honestMiners
      : dustWeightPct / sybilMiners
  );

  const cleanEpoch = runYumaEpoch({
    stakes,
    weights: [cleanRow, cleanRow, leakyRow],
    params: { kappa, maxWeightLimit },
  });

  // Worst case: 2 out of 3 validators (75% stake) have dust leakage
  const widespreadEpoch = runYumaEpoch({
    stakes,
    weights: [leakyRow, leakyRow, cleanRow],
    params: { kappa, maxWeightLimit },
  });

  const sybilLeakSingle = cleanEpoch.incentives
    .slice(honestMiners)
    .reduce((a, b) => a + b, 0);
  const sybilLeakMajority = widespreadEpoch.incentives
    .slice(honestMiners)
    .reduce((a, b) => a + b, 0);

  return {
    honestMiners,
    sybilMiners,
    dustWeightPct: round4(dustWeightPct * 100),
    singleLeakyValidatorEmissionDrainPct: round4(sybilLeakSingle * 100),
    majorityLeakyValidatorEmissionDrainPct: round4(sybilLeakMajority * 100),
    clippedUnderMinorityLeak: sybilLeakSingle < 0.001,
    severity: sybilLeakMajority > 0.03 ? "MEDIUM" : "LOW",
  };
}

/**
 * Vector 4: Bond-Sticking / Stale Validator Drift Test.
 * Measures how long a frozen validator continues collecting dividends due to
 * high `bondsMovingAverage` EMA inertia after miner quality shifts.
 */
export function simulateBondSticking({
  bondsMovingAverage = 0.9,
  liquidAlphaEnabled = false,
  epochsAfterFreeze = 15,
  kappa = 0.5,
} = {}) {
  const stakes = [50, 30, 20]; // Validator 2 freezes at epoch 1
  const initialWeights = [
    [0.5, 0.5, 0.0, 0.0],
    [0.5, 0.5, 0.0, 0.0],
    [0.5, 0.5, 0.0, 0.0],
  ];

  // Warm up bonds for 10 epochs
  let prevBonds = null;
  for (let i = 0; i < 10; i++) {
    prevBonds = runYumaEpoch({
      stakes,
      weights: initialWeights,
      prevBonds,
      params: { kappa, bondsMovingAverage, liquidAlphaEnabled },
    }).bonds;
  }

  // Quality shifts substantially: legacy miners (0,1) decay to 15% each while rising miners (2,3) take 35% each.
  // Honest validators adapt; Validator 2 freezes on stale weights [0.5, 0.5, 0, 0] and coasts on legacy EMA bonds.
  const shiftedWeights = [
    [0.15, 0.15, 0.35, 0.35],
    [0.15, 0.15, 0.35, 0.35],
    [0.50, 0.50, 0.00, 0.00], // Stale frozen validator
  ];

  const trace = [];
  for (let ep = 1; ep <= epochsAfterFreeze; ep++) {
    const res = runYumaEpoch({
      stakes,
      weights: shiftedWeights,
      prevBonds,
      params: { kappa, bondsMovingAverage, liquidAlphaEnabled, bondPenalty: liquidAlphaEnabled ? 0.5 : 0.0 },
    });
    prevBonds = res.bonds;
    trace.push({
      epoch: ep,
      staleDividendPct: round4(res.dividends[2] * 100),
      staleEfficiency: round4(res.dividendEfficiency[2]),
      staleVTrust: round4(res.validatorTrust[2]),
    });
  }

  const finalStaleDiv = trace[trace.length - 1].staleDividendPct;
  return {
    bondsMovingAverage,
    liquidAlphaEnabled,
    initialStakePct: 20,
    epoch1StaleDividendPct: trace[0].staleDividendPct,
    epochFinalStaleDividendPct: finalStaleDiv,
    halfLifeReachedEpoch: trace.find((t) => t.staleDividendPct <= 10)?.epoch ?? null,
    severity: finalStaleDiv > 8 ? "HIGH" : finalStaleDiv > 4 ? "MEDIUM" : "LOW",
    trace,
  };
}

/**
 * Vector 5: dTAO Constant-Product AMM Liquidity & Price-Shock Stress Test.
 */
export function auditDtaoPoolLiquidity(subnet, shockTaoAmounts = [100, 500, 2000]) {
  const taoIn = Number(subnet.taoIn);
  const alphaIn = Number(subnet.alphaIn);
  const spotPriceTao = alphaIn > 0 ? taoIn / alphaIn : 0;

  if (!(taoIn > 0 && alphaIn > 0)) {
    return {
      netuid: subnet.netuid,
      name: subnet.name,
      status: "NO_AMM_POOL",
      severity: "INFO",
      shocks: [],
    };
  }

  const shocks = shockTaoAmounts.map((taoAmt) => {
    const stakeRes = simulateDtaoSwap({ taoIn, alphaIn }, taoAmt, "stake");
    const equivAlpha = taoAmt / spotPriceTao;
    const unstakeRes = simulateDtaoSwap({ taoIn, alphaIn }, equivAlpha, "unstake");
    return {
      shockTao: taoAmt,
      stakePriceImpactPct: round4(stakeRes.priceImpactPct),
      stakeSlippagePct: round4(stakeRes.slippagePct),
      alphaReceived: round4(stakeRes.outputAlpha),
      unstakePriceImpactPct: round4(unstakeRes.priceImpactPct),
      unstakeSlippagePct: round4(unstakeRes.slippagePct),
    };
  });

  const impact500 = shocks.find((s) => s.shockTao === 500)?.stakePriceImpactPct ?? shocks[0].stakePriceImpactPct;
  const severity = impact500 > 20 ? "HIGH" : impact500 > 5 ? "MEDIUM" : "LOW";

  return {
    netuid: subnet.netuid,
    name: subnet.name,
    taoIn: round4(taoIn),
    alphaIn: round4(alphaIn),
    spotPriceTao: round6(spotPriceTao),
    movingPrice: subnet.movingPrice ?? spotPriceTao,
    shocks,
    severity,
  };
}

/**
 * Runs the complete 5-Vector Adversarial Audit and computes a 0–100 Security Score
 * plus concrete Subtensor hyperparameter remediation recommendations.
 */
export function runFullSubnetAudit({
  name = "Custom Subnet",
  netuid = 0,
  params = {},
  pool = { taoIn: 10858.41, alphaIn: 625966.61, movingPrice: 0.017284 },
} = {}) {
  const cfg = { ...DEFAULT_HYPERPARAMS, ...params };

  const copyAttackCurrent = simulateWeightCopying({
    epochs: 20,
    commitRevealEnabled: cfg.commitRevealEnabled,
    commitRevealLag: cfg.commitRevealInterval,
    liquidAlphaEnabled: cfg.liquidAlphaEnabled,
    bondsMovingAverage: cfg.bondsMovingAverage,
    kappa: cfg.kappa,
  });

  const copyAttackHardened = simulateWeightCopying({
    epochs: 20,
    commitRevealEnabled: true,
    commitRevealLag: Math.max(2, cfg.commitRevealInterval),
    liquidAlphaEnabled: true,
    bondsMovingAverage: Math.min(cfg.bondsMovingAverage, 0.85),
    kappa: Math.max(0.5, cfg.kappa),
  });

  const cartelAudit = simulateCartelSweep({ kappa: cfg.kappa });
  const sybilAudit = simulateSybilFlood({ kappa: cfg.kappa, maxWeightLimit: cfg.maxWeightLimit });
  const bondStickAudit = simulateBondSticking({
    bondsMovingAverage: cfg.bondsMovingAverage,
    liquidAlphaEnabled: cfg.liquidAlphaEnabled,
    kappa: cfg.kappa,
  });
  const dtaoAudit = auditDtaoPoolLiquidity({ netuid, name, ...pool });

  // Compute deterministic 0-100 Security Score
  let score = 100;
  const recommendations = [];

  if (!cfg.commitRevealEnabled) {
    score -= 28;
    recommendations.push({
      param: "commit_reveal_weights_enabled",
      current: false,
      recommended: true,
      impact: `Reduces weight-copying capture ratio from ${(copyAttackCurrent.steadyStateCaptureRatio * 100).toFixed(1)}% to ${(copyAttackHardened.steadyStateCaptureRatio * 100).toFixed(1)}%.`,
      priority: "CRITICAL",
    });
  } else if (copyAttackCurrent.steadyStateCaptureRatio > 0.88) {
    score -= 10;
    recommendations.push({
      param: "commit_reveal_weights_interval",
      current: cfg.commitRevealInterval,
      recommended: Math.max(2, cfg.commitRevealInterval + 1),
      impact: "Increases reveal lag beyond miner quality churn horizon.",
      priority: "HIGH",
    });
  }

  if (!cfg.liquidAlphaEnabled) {
    score -= 18;
    recommendations.push({
      param: "liquid_alpha_enabled",
      current: false,
      recommended: true,
      impact: "Accelerates bond adaptation for aligned validators and penalizes stale/lagging copiers.",
      priority: "HIGH",
    });
  }

  if (cfg.kappa < 0.5) {
    score -= 25;
    recommendations.push({
      param: "kappa",
      current: cfg.kappa,
      recommended: 0.5,
      impact: `Raises cartel break-even stake threshold from ${(cfg.kappa * 100).toFixed(0)}% back to 50% majority.`,
      priority: "CRITICAL",
    });
  }

  if (cfg.bondsMovingAverage > 0.92) {
    score -= 12;
    recommendations.push({
      param: "bonds_moving_average",
      current: cfg.bondsMovingAverage,
      recommended: 0.85,
      impact: "Shortens stale-validator bond half-life after miner rankings shift.",
      priority: "MEDIUM",
    });
  }

  if (dtaoAudit.severity === "HIGH") {
    score -= 10;
    recommendations.push({
      param: "dtao_pool_depth",
      current: `${dtaoAudit.taoIn} TAO`,
      recommended: ">= 10,000 TAO liquidity",
      impact: "Thin dTAO pool suffers >20% price impact on a 500 TAO stake shock.",
      priority: "MEDIUM",
    });
  } else if (dtaoAudit.severity === "MEDIUM") {
    score -= 5;
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const grade =
    score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : score >= 40 ? "D" : "F";

  return {
    subnet: { name, netuid },
    params: cfg,
    securityScore: score,
    grade,
    vectors: {
      weightCopying: copyAttackCurrent,
      weightCopyingHardenedBaseline: copyAttackHardened,
      cartelCollusion: cartelAudit,
      sybilFlood: sybilAudit,
      bondSticking: bondStickAudit,
      dtaoLiquidity: dtaoAudit,
    },
    recommendations,
  };
}

function round4(x) {
  return Math.round(x * 1e4) / 1e4;
}
function round6(x) {
  return Math.round(x * 1e6) / 1e6;
}
