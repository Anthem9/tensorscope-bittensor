/**
 * TensorScope CLI — Zero-Dependency Bittensor Consensus Debugger,
 * Adversarial Auditor, dTAO AMM Simulator & Live Subtensor SCALE Inspector.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  fetchLiveSubtensorState,
  simulateDtaoSwap,
  simulateWeightCopying,
  runFullSubnetAudit,
  validateSetWeights,
  computeWeightCommitHash,
  AUDIT_PRESETS,
} from "./index.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SNAPSHOT_PATH = path.resolve(__dirname, "../data/finney_snapshot.json");

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok.startsWith("--")) {
      const key = tok.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        args[key] = true;
      } else {
        args[key] = next;
        i++;
      }
    } else {
      args._.push(tok);
    }
  }
  return args;
}

function loadOfflineSnapshot() {
  if (!fs.existsSync(SNAPSHOT_PATH)) {
    throw new Error(`Offline snapshot missing at ${SNAPSHOT_PATH}`);
  }
  return JSON.parse(fs.readFileSync(SNAPSHOT_PATH, "utf8"));
}

function pad(str, len, alignRight = false) {
  const s = String(str);
  if (s.length >= len) return s.slice(0, len);
  const gap = " ".repeat(len - s.length);
  return alignRight ? gap + s : s + gap;
}

function printHelp() {
  console.log(`TensorScope v1.0.0 — Bittensor Yuma Consensus v2 Debugger & Live Subtensor Inspector

Usage:
  tensorscope inspect [--network finney|testnet] [--offline] [--netuid <id>] [--limit <n>] [--json]
  tensorscope audit [--preset naive_subnet|hardened_subnet|weak_kappa_cartel|bitts_sn114_profile|all] [--json]
  tensorscope simulate [--epochs 20] [--commit-reveal on|off] [--liquid-alpha on|off] [--kappa 0.5] [--json]
  tensorscope dtao --netuid <id> --amount <n> [--direction stake|unstake] [--offline] [--json]
  tensorscope validate-weights --uids 0,1,2 --weights 0.5,0.3,0.2 [--netuid 1] [--min-weights 1] [--json]
`);
}

async function cmdInspect(args) {
  const offline = Boolean(args.offline);
  const network = args.network || "finney";
  const data = offline ? loadOfflineSnapshot() : await fetchLiveSubtensorState(network);

  let list = data.subnets;
  if (args.netuid !== undefined) {
    const id = Number(args.netuid);
    list = list.filter((s) => s.netuid === id);
  }
  const limit = args.limit ? Number(args.limit) : args.netuid !== undefined ? 1 : 15;
  const sliced = list.slice(0, limit);

  if (args.json) {
    console.log(
      JSON.stringify(
        {
          source: data.source,
          network: data.network,
          blockNumber: data.blockNumber,
          specName: data.specName,
          specVersion: data.specVersion,
          scaleDecode: data.scaleDecode,
          subnets: sliced,
        },
        null,
        2
      )
    );
    return 0;
  }

  console.log(
    `[TensorScope] ${data.chain} (${data.network}) | source=${data.source} | block=#${data.blockNumber} | spec=${data.specName}@${data.specVersion}`
  );
  console.log(
    `[SCALE Decode] ${data.scaleDecode.decodedCount}/${data.scaleDecode.totalSlots} subnets decoded | ${data.scaleDecode.bytesConsumed} bytes consumed, ${data.scaleDecode.bytesRemaining} remaining`
  );
  console.log("");
  console.log(
    `${pad("NETUID", 6, true)}  ${pad("NAME", 18)}  ${pad("TEMPO", 5, true)}  ${pad("TAO POOL", 12, true)}  ${pad("SPOT (TAO)", 11, true)}  ${pad("MOVING", 10, true)}  ${pad("OWNER HOTKEY (SS58)", 22)}`
  );
  console.log("-".repeat(96));
  for (const s of sliced) {
    console.log(
      `${pad(s.netuid, 6, true)}  ${pad(s.name, 18)}  ${pad(s.tempo, 5, true)}  ${pad(s.taoIn.toFixed(2), 12, true)}  ${pad(s.spotPriceTao.toFixed(6), 11, true)}  ${pad(s.movingPrice.toFixed(6), 10, true)}  ${pad(s.ownerHotkey.slice(0, 10) + "..." + s.ownerHotkey.slice(-6), 22)}`
    );
  }
  return 0;
}

async function cmdAudit(args) {
  const presetKey = args.preset || "naive_subnet";
  const keys = presetKey === "all" ? Object.keys(AUDIT_PRESETS) : [presetKey];
  const results = [];

  for (const k of keys) {
    const preset = AUDIT_PRESETS[k];
    if (!preset) {
      throw new Error(`Unknown preset '${k}'. Valid: ${Object.keys(AUDIT_PRESETS).join(", ")}, all`);
    }
    const report = runFullSubnetAudit({
      name: preset.title,
      netuid: preset.netuid,
      params: preset.params,
      pool: preset.pool,
    });
    results.push({ preset: k, ...report });
  }

  if (args.json) {
    console.log(JSON.stringify(results.length === 1 ? results[0] : results, null, 2));
    return 0;
  }

  for (const r of results) {
    console.log(`\n=== AUDIT: ${r.subnet.name} (SN${r.subnet.netuid}) ===`);
    console.log(`Security Score: ${r.securityScore}/100 (Grade ${r.grade})`);
    console.log(
      `  1. Weight-Copying Capture Ratio: ${(r.vectors.weightCopying.steadyStateCaptureRatio * 100).toFixed(1)}% [${r.vectors.weightCopying.severity}] (Hardened baseline: ${(r.vectors.weightCopyingHardenedBaseline.steadyStateCaptureRatio * 100).toFixed(1)}%)`
    );
    console.log(
      `  2. Cartel Break-Even Stake:      ${r.vectors.cartelCollusion.observedBreakEvenStakePct ?? ">60"}% vs kappa=${(r.params.kappa * 100).toFixed(0)}% [${r.vectors.cartelCollusion.severity}]`
    );
    console.log(
      `  3. Sybil Flood Minority Drain:   ${r.vectors.sybilFlood.singleLeakyValidatorEmissionDrainPct}% (clipped=${r.vectors.sybilFlood.clippedUnderMinorityLeak})`
    );
    console.log(
      `  4. Stale Bond Residual (Ep 15):  ${r.vectors.bondSticking.epochFinalStaleDividendPct}% [${r.vectors.bondSticking.severity}]`
    );
    const s500 = r.vectors.dtaoLiquidity.shocks.find((x) => x.shockTao === 500);
    if (s500) {
      console.log(
        `  5. dTAO 500 TAO Shock Impact:    +${s500.stakePriceImpactPct}% price impact / ${s500.stakeSlippagePct}% slippage [${r.vectors.dtaoLiquidity.severity}]`
      );
    }
    if (r.recommendations.length > 0) {
      console.log("  Remediation:");
      for (const rec of r.recommendations) {
        console.log(`    - [${rec.priority}] ${rec.param}: ${rec.current} -> ${rec.recommended} (${rec.impact})`);
      }
    } else {
      console.log("  Remediation: None required (all 5 checks hardened).");
    }
  }
  return 0;
}

async function cmdSimulate(args) {
  const epochs = Number(args.epochs || 20);
  const commitRevealEnabled = String(args["commit-reveal"] || "off").toLowerCase() === "on";
  const liquidAlphaEnabled = String(args["liquid-alpha"] || "off").toLowerCase() === "on";
  const kappa = Number(args.kappa || 0.5);

  const res = simulateWeightCopying({
    epochs,
    commitRevealEnabled,
    commitRevealLag: 2,
    liquidAlphaEnabled,
    kappa,
  });

  if (args.json) {
    console.log(JSON.stringify(res, null, 2));
    return 0;
  }

  console.log(
    `[Weight-Copying Sim] epochs=${epochs} commitReveal=${commitRevealEnabled} liquidAlpha=${liquidAlphaEnabled} kappa=${kappa}`
  );
  console.log(
    `Steady-State Copycat Capture Ratio: ${(res.steadyStateCaptureRatio * 100).toFixed(2)}% | Severity: ${res.severity}`
  );
  console.log("Epoch | Honest Eff | Copycat Eff | Capture % | Copycat vTrust");
  for (const h of res.history.filter((_, idx) => idx % 4 === 0 || idx === res.history.length - 1)) {
    console.log(
      `${pad(h.epoch, 5, true)} | ${pad(h.honestEfficiency.toFixed(4), 10, true)} | ${pad(h.copycatEfficiency.toFixed(4), 11, true)} | ${pad((h.captureRatio * 100).toFixed(1) + "%", 9, true)} | ${pad(h.copycatVTrust.toFixed(4), 14, true)}`
    );
  }
  return 0;
}

async function cmdDtao(args) {
  const netuid = Number(args.netuid ?? 1);
  const amount = Number(args.amount ?? 100);
  const direction = args.direction || "stake";
  const offline = Boolean(args.offline);

  const state = offline ? loadOfflineSnapshot() : await fetchLiveSubtensorState("finney");
  const subnet = state.subnets.find((s) => s.netuid === netuid);
  if (!subnet) {
    throw new Error(`Subnet netuid=${netuid} not found`);
  }

  const swap = simulateDtaoSwap({ taoIn: subnet.taoIn, alphaIn: subnet.alphaIn }, amount, direction);
  const out = { subnet: { netuid: subnet.netuid, name: subnet.name, tokenSymbol: subnet.tokenSymbol }, swap };

  if (args.json) {
    console.log(JSON.stringify(out, null, 2));
    return 0;
  }

  console.log(`[dTAO AMM] SN${subnet.netuid} ${subnet.name} (${direction.toUpperCase()} ${amount})`);
  console.log(`  Pool Before:    ${subnet.taoIn.toFixed(2)} TAO / ${subnet.alphaIn.toFixed(2)} Alpha (spot=${swap.spotBefore.toFixed(6)} TAO)`);
  if (direction === "stake") {
    console.log(`  Alpha Received: ${swap.outputAlpha.toFixed(4)} Alpha (eff=${swap.effectivePrice.toFixed(6)} TAO)`);
  } else {
    console.log(`  TAO Received:   ${swap.outputTao.toFixed(4)} TAO (eff=${swap.effectivePrice.toFixed(6)} TAO)`);
  }
  console.log(`  Price Impact:   ${swap.priceImpactPct.toFixed(4)}% | Slippage: ${swap.slippagePct.toFixed(4)}%`);
  return 0;
}

async function cmdValidateWeights(args) {
  const uids = String(args.uids || "0,1,2,3")
    .split(",")
    .map((x) => Number(x.trim()));
  const weights = String(args.weights || "0.4,0.3,0.2,0.1")
    .split(",")
    .map((x) => Number(x.trim()));
  const netuid = Number(args.netuid ?? 1);
  const minAllowedWeights = Number(args["min-weights"] ?? 1);

  const report = validateSetWeights({ uids, weights, rules: { minAllowedWeights } });
  const commitHash = report.ok
    ? computeWeightCommitHash({
        netuid,
        uids: report.quantized.uids,
        valuesU16: report.quantized.valuesU16,
      })
    : null;

  const full = { ...report, netuid, commitHash };
  if (args.json) {
    console.log(JSON.stringify(full, null, 2));
    return report.ok ? 0 : 1;
  }

  console.log(`[set_weights Linter] SN${netuid} | Status: ${report.ok ? "PASS" : "FAIL"}`);
  if (report.errors.length) console.log("  Errors:", report.errors.join(" | "));
  if (report.warnings.length) console.log("  Warnings:", report.warnings.join(" | "));
  if (report.ok) {
    console.log(`  U16 Payload: [${report.quantized.valuesU16.join(", ")}]`);
    console.log(`  Max Quantization Drift: ${report.stats.maxQuantizationDrift}`);
    console.log(`  Blake2b-256 Commit Hash: ${commitHash}`);
  }
  return report.ok ? 0 : 1;
}

export async function runCli(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  const cmd = args._[0];

  if (!cmd || cmd === "help" || args.help) {
    printHelp();
    return 0;
  }

  switch (cmd) {
    case "inspect":
      return await cmdInspect(args);
    case "audit":
      return await cmdAudit(args);
    case "simulate":
      return await cmdSimulate(args);
    case "dtao":
      return await cmdDtao(args);
    case "validate-weights":
      return await cmdValidateWeights(args);
    default:
      console.error(`Unknown command: ${cmd}`);
      printHelp();
      return 1;
  }
}
