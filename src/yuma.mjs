/**
 * TensorScope — Bittensor Yuma Consensus v2, Liquid Alpha, EMA Bonds,
 * U16 Weight Quantization, and Dynamic TAO (dTAO) Constant-Product AMM Engine.
 *
 * Formulas faithfully mirror opentensor/subtensor `pallets/subtensor/src/epoch/run_epoch.rs`
 * and Dynamic TAO AMM swap/emission mechanics (specVersion 602).
 */

export const U16_MAX = 65535;

export const DEFAULT_HYPERPARAMS = {
  kappa: 0.5, // Consensus clipping majority threshold (default 32767/65535 ~= 0.5)
  bondsMovingAverage: 0.9, // Historical bond weight (1 - alpha_base); default 900_000 / 1_000_000
  liquidAlphaEnabled: true,
  alphaLow: 0.7, // Lower alpha bound in Liquid Alpha sigmoid (70% new / 30% old or Subtensor scaled)
  alphaHigh: 0.9, // Upper alpha bound in Liquid Alpha sigmoid
  alphaSigmoidSteepness: 10.0, // Steepness of Liquid Alpha logistic transition
  bondPenalty: 0.0, // Optional Subtensor bond penalty factor for out-of-consensus weights [0, 1]
  quantizeU16: true, // Enforce Subtensor u16 (0..65535) row quantization
  maxWeightLimit: 1.0, // Max normalized single-UID weight (Subtensor max_weights_limit)
  commitRevealEnabled: false,
  commitRevealInterval: 1, // Tempo intervals before weights reveal
  tempo: 360,
  ownerEmissionShare: 0.18, // dTAO Subnet Owner cut (18%)
  minerEmissionShare: 0.41, // dTAO Miner cut (41%)
  validatorEmissionShare: 0.41, // dTAO Validator cut (41%)
};

/**
 * Normalizes a non-negative vector to sum to 1. Returns all zeros if sum == 0.
 */
export function normalizeVector(vec) {
  let sum = 0;
  for (let i = 0; i < vec.length; i++) {
    const v = Math.max(0, Number(vec[i]) || 0);
    sum += v;
  }
  if (sum <= 0) return vec.map(() => 0);
  return vec.map((x) => Math.max(0, Number(x) || 0) / sum);
}

/**
 * Quantizes a normalized weight row to Subtensor u16 (0..65535) and re-normalizes,
 * reproducing Subtensor `normalize_weights` / `set_weights` quantization behavior.
 */
export function quantizeRowU16(row, maxWeightLimit = 1.0) {
  const preNorm = normalizeVector(row);
  const capped = preNorm.map((w) => Math.min(w, maxWeightLimit));
  const norm = normalizeVector(capped);
  let maxVal = 0;
  for (const v of norm) if (v > maxVal) maxVal = v;
  if (maxVal <= 0) return { u16: row.map(() => 0), normalized: row.map(() => 0) };

  const u16 = norm.map((v) => Math.min(U16_MAX, Math.round((v / maxVal) * U16_MAX)));
  const u16Sum = u16.reduce((a, b) => a + b, 0);
  const normalized = u16Sum > 0 ? u16.map((q) => q / u16Sum) : u16.map(() => 0);
  return { u16, normalized };
}

/**
 * Stake-weighted quantile (weighted_median_col) matching Subtensor Yuma Consensus:
 * Returns the highest weight threshold C_j supported by at least `kappa` fraction of active stake.
 */
export function weightedConsensusClip(stakes, colWeights, kappa = 0.5) {
  const pairs = [];
  let totalStake = 0;
  for (let i = 0; i < stakes.length; i++) {
    const s = Math.max(0, stakes[i]);
    if (s <= 0) continue;
    totalStake += s;
    pairs.push({ stake: s, weight: Math.max(0, colWeights[i] || 0) });
  }
  if (totalStake <= 0 || pairs.length === 0) return 0;

  // Sort descending by weight; accumulate stake until cumulative >= kappa * totalStake
  pairs.sort((a, b) => b.weight - a.weight);
  const threshold = kappa * totalStake;
  let acc = 0;
  for (const p of pairs) {
    acc += p.stake;
    if (acc + 1e-12 >= threshold) {
      return p.weight;
    }
  }
  return pairs[pairs.length - 1].weight;
}

/**
 * Computes Liquid Alpha per validator-miner pair (i, j) based on consensus closeness.
 * In Subtensor Liquid Alpha, validators aligned with consensus adapt faster (higher alpha),
 * while out-of-consensus or delayed weights face tighter bond decay.
 */
export function computeLiquidAlpha(weightIJ, consensusJ, params) {
  const baseAlpha = Math.max(0.01, Math.min(0.99, 1 - params.bondsMovingAverage));
  if (!params.liquidAlphaEnabled) return baseAlpha;

  const diff = Math.abs(weightIJ - consensusJ);
  const steepness = params.alphaSigmoidSteepness ?? 10.0;
  const sig = 1 / (1 + Math.exp(steepness * (diff - 0.15)));
  const low = Math.max(0.01, Math.min(0.99, 1 - params.alphaHigh));
  const high = Math.max(low, Math.min(0.99, 1 - params.alphaLow));
  return low + (high - low) * sig;
}

/**
 * Executes a single epoch of Bittensor Yuma Consensus v2.
 *
 * @param {object} input
 * @param {number[]} input.stakes - Validator stakes (length V)
 * @param {number[][]} input.weights - Weight matrix W[V][M] (V validators x M miners)
 * @param {number[][]|null} [input.prevBonds] - Previous epoch EMA bonds B[V][M]
 * @param {object} [input.params] - Subtensor hyperparameters
 * @param {number} [input.epochEmissionAlpha=100] - Total Alpha emitted in epoch
 */
export function runYumaEpoch({
  stakes,
  weights,
  prevBonds = null,
  params = {},
  epochEmissionAlpha = 100,
}) {
  const cfg = { ...DEFAULT_HYPERPARAMS, ...params };
  const V = stakes.length;
  const M = weights.length > 0 ? weights[0].length : 0;

  if (weights.length !== V) {
    throw new Error(`Weight matrix row count (${weights.length}) must match stakes length (${V})`);
  }
  if (V === 0 || M === 0) {
    throw new Error("Need at least 1 validator and 1 miner");
  }

  const activeStake = normalizeVector(stakes);

  // 1. Row-normalize & optionally U16-quantize weight matrix
  const normWeights = [];
  const u16Weights = [];
  for (let i = 0; i < V; i++) {
    if (cfg.quantizeU16) {
      const q = quantizeRowU16(weights[i], cfg.maxWeightLimit);
      normWeights.push(q.normalized);
      u16Weights.push(q.u16);
    } else {
      const preNorm = normalizeVector(weights[i]);
      const capped = preNorm.map((w) => Math.min(w, cfg.maxWeightLimit));
      normWeights.push(normalizeVector(capped));
      u16Weights.push(null);
    }
  }

  // 2. Consensus clipping per miner column j (stake-weighted median at kappa)
  const consensus = new Array(M).fill(0);
  for (let j = 0; j < M; j++) {
    const col = normWeights.map((row) => row[j]);
    consensus[j] = weightedConsensusClip(activeStake, col, cfg.kappa);
  }

  // 3. Clipped weights W_bar[i][j] = min(W[i][j], C[j])
  const clippedWeights = normWeights.map((row) =>
    row.map((w, j) => Math.min(w, consensus[j]))
  );

  // 4. Preranks, Ranks, Miner Trust, Validator Trust, Incentives
  const preranks = new Array(M).fill(0);
  const ranks = new Array(M).fill(0);
  const trust = new Array(M).fill(0);
  const validatorTrust = new Array(V).fill(0);

  for (let i = 0; i < V; i++) {
    let vTrust = 0;
    for (let j = 0; j < M; j++) {
      preranks[j] += activeStake[i] * normWeights[i][j];
      ranks[j] += activeStake[i] * clippedWeights[i][j];
      if (normWeights[i][j] > 0) trust[j] += activeStake[i];
      vTrust += clippedWeights[i][j];
    }
    validatorTrust[i] = vTrust;
  }

  const incentives = normalizeVector(ranks);

  // 5. Instantaneous Bonds (normalized per miner column j) with optional bondPenalty
  const rawBondDelta = Array.from({ length: V }, () => new Array(M).fill(0));
  for (let j = 0; j < M; j++) {
    let colSum = 0;
    for (let i = 0; i < V; i++) {
      const penaltyFactor =
        normWeights[i][j] > consensus[j] && cfg.bondPenalty > 0
          ? Math.max(0, 1 - cfg.bondPenalty)
          : 1;
      const b = activeStake[i] * clippedWeights[i][j] * penaltyFactor;
      rawBondDelta[i][j] = b;
      colSum += b;
    }
    if (colSum > 0) {
      for (let i = 0; i < V; i++) rawBondDelta[i][j] /= colSum;
    }
  }

  // 6. EMA Bonds with optional Liquid Alpha
  const bonds = Array.from({ length: V }, () => new Array(M).fill(0));
  const effectiveAlphas = Array.from({ length: V }, () => new Array(M).fill(0));

  for (let i = 0; i < V; i++) {
    for (let j = 0; j < M; j++) {
      const alpha = computeLiquidAlpha(normWeights[i][j], consensus[j], cfg);
      effectiveAlphas[i][j] = alpha;
      if (prevBonds && prevBonds[i] && typeof prevBonds[i][j] === "number") {
        bonds[i][j] = alpha * rawBondDelta[i][j] + (1 - alpha) * prevBonds[i][j];
      } else {
        bonds[i][j] = rawBondDelta[i][j];
      }
    }
  }

  // Re-normalize bonds per miner column j so sum_i B_ij == 1 where nonzero
  for (let j = 0; j < M; j++) {
    let colSum = 0;
    for (let i = 0; i < V; i++) colSum += bonds[i][j];
    if (colSum > 0) {
      for (let i = 0; i < V; i++) bonds[i][j] /= colSum;
    }
  }

  // 7. Validator Dividends D_i = norm(sum_j B_ij * I_j)
  const rawDividends = new Array(V).fill(0);
  for (let i = 0; i < V; i++) {
    let acc = 0;
    for (let j = 0; j < M; j++) {
      acc += bonds[i][j] * incentives[j];
    }
    rawDividends[i] = acc;
  }
  const dividends = normalizeVector(rawDividends);

  // 8. dTAO Emission Split (18% owner / 41% miners / 41% validators)
  const ownerEmission = epochEmissionAlpha * cfg.ownerEmissionShare;
  const minerPool = epochEmissionAlpha * cfg.minerEmissionShare;
  const validatorPool = epochEmissionAlpha * cfg.validatorEmissionShare;
  const minerEmissions = incentives.map((inc) => inc * minerPool);
  const validatorEmissions = dividends.map((div) => div * validatorPool);

  // 9. Diagnostic metrics
  const clippingLoss = preranks.map((p, j) => Math.max(0, p - ranks[j]));
  const totalClippingLoss = clippingLoss.reduce((a, b) => a + b, 0);
  const dividendEfficiency = activeStake.map((s, i) =>
    s > 0 ? dividends[i] / s : 0
  );

  return {
    params: cfg,
    activeStake,
    normWeights,
    u16Weights,
    consensus,
    clippedWeights,
    preranks,
    ranks,
    trust,
    validatorTrust,
    incentives,
    bonds,
    effectiveAlphas,
    dividends,
    dividendEfficiency,
    clippingLoss,
    totalClippingLoss,
    emissions: {
      totalAlpha: epochEmissionAlpha,
      ownerAlpha: ownerEmission,
      minerPoolAlpha: minerPool,
      validatorPoolAlpha: validatorPool,
      miners: minerEmissions,
      validators: validatorEmissions,
    },
  };
}

/**
 * Simulates a Dynamic TAO (dTAO) Constant-Product AMM swap (k = tao_in * alpha_in).
 *
 * @param {object} pool - { taoIn, alphaIn, movingPrice? }
 * @param {number} amount - Positive TAO to stake (buy Alpha) or Alpha to unstake (sell Alpha)
 * @param {'stake'|'unstake'} direction
 */
export function simulateDtaoSwap(pool, amount, direction = "stake") {
  const taoIn = Number(pool.taoIn);
  const alphaIn = Number(pool.alphaIn);
  if (!(taoIn > 0 && alphaIn > 0)) {
    throw new Error("Pool reserves taoIn and alphaIn must be strictly positive");
  }
  if (!(amount > 0)) {
    throw new Error("Swap amount must be strictly positive");
  }

  const k = taoIn * alphaIn;
  const spotBefore = taoIn / alphaIn;

  if (direction === "stake") {
    const newTaoIn = taoIn + amount;
    const newAlphaIn = k / newTaoIn;
    const alphaOut = alphaIn - newAlphaIn;
    const effectivePrice = amount / alphaOut;
    const spotAfter = newTaoIn / newAlphaIn;
    const priceImpactPct = ((spotAfter - spotBefore) / spotBefore) * 100;
    const slippagePct = ((effectivePrice - spotBefore) / spotBefore) * 100;
    return {
      direction,
      inputTao: amount,
      outputAlpha: alphaOut,
      spotBefore,
      spotAfter,
      effectivePrice,
      priceImpactPct,
      slippagePct,
      reservesBefore: { taoIn, alphaIn, k },
      reservesAfter: { taoIn: newTaoIn, alphaIn: newAlphaIn, k: newTaoIn * newAlphaIn },
    };
  }

  if (direction === "unstake") {
    const newAlphaIn = alphaIn + amount;
    const newTaoIn = k / newAlphaIn;
    const taoOut = taoIn - newTaoIn;
    const effectivePrice = taoOut / amount;
    const spotAfter = newTaoIn / newAlphaIn;
    const priceImpactPct = ((spotAfter - spotBefore) / spotBefore) * 100;
    const slippagePct = ((spotBefore - effectivePrice) / spotBefore) * 100;
    return {
      direction,
      inputAlpha: amount,
      outputTao: taoOut,
      spotBefore,
      spotAfter,
      effectivePrice,
      priceImpactPct,
      slippagePct,
      reservesBefore: { taoIn, alphaIn, k },
      reservesAfter: { taoIn: newTaoIn, alphaIn: newAlphaIn, k: newTaoIn * newAlphaIn },
    };
  }

  throw new Error(`Unsupported direction '${direction}' (expected 'stake' or 'unstake')`);
}
