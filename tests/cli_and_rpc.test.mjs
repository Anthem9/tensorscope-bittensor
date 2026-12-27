import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { fetchLiveSubtensorState } from "../src/subtensor.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const binPath = path.join(root, "bin/tensorscope.mjs");

test("CLI inspect --offline --json returns decoded Finney snapshot cleanly", () => {
  const out = execFileSync("node", [binPath, "inspect", "--offline", "--netuid", "114", "--json"], {
    encoding: "utf8",
  });
  const parsed = JSON.parse(out);
  assert.equal(parsed.specVersion, 602);
  assert.equal(parsed.scaleDecode.bytesRemaining, 0);
  assert.equal(parsed.subnets.length, 1);
  assert.equal(parsed.subnets[0].netuid, 114);
  assert.equal(parsed.subnets[0].name, "bitts.io");
});

test("CLI audit --preset all --json runs all 4 presets cleanly", () => {
  const out = execFileSync("node", [binPath, "audit", "--preset", "all", "--json"], {
    encoding: "utf8",
  });
  const reports = JSON.parse(out);
  assert.equal(reports.length, 4);
  const hardened = reports.find((r) => r.preset === "hardened_subnet");
  assert.equal(hardened.securityScore, 100);
});

test("CLI dtao --offline --netuid 44 --amount 500 --json computes AMM slippage", () => {
  const out = execFileSync(
    "node",
    [binPath, "dtao", "--offline", "--netuid", "44", "--amount", "500", "--json"],
    { encoding: "utf8" }
  );
  const res = JSON.parse(out);
  assert.equal(res.subnet.netuid, 44);
  assert.ok(res.swap.outputAlpha > 0);
  assert.ok(res.swap.priceImpactPct > 0);
});

test("CLI validate-weights --json returns PASS and Blake2b-256 commit hash", () => {
  const out = execFileSync(
    "node",
    [binPath, "validate-weights", "--uids", "0,1,2", "--weights", "0.5,0.3,0.2", "--netuid", "80", "--json"],
    { encoding: "utf8" }
  );
  const res = JSON.parse(out);
  assert.equal(res.ok, true);
  assert.ok(res.commitHash.startsWith("0x"));
});

test("Zero-CDN browser bundle docs/tensorscope-bundle.js executes cleanly in isolated VM and contains zero external CDNs", () => {
  const html = fs.readFileSync(path.join(root, "docs/index.html"), "utf8");
  assert.equal(/https?:\/\/(cdn|unpkg|jsdelivr|fonts\.googleapis)/i.test(html), false);

  const bundleCode = fs.readFileSync(path.join(root, "docs/tensorscope-bundle.js"), "utf8");
  const sandbox = { window: {}, globalThis: {}, TextEncoder, TextDecoder };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(bundleCode, sandbox);

  assert.ok(sandbox.TensorScope, "Expected window.TensorScope to be defined");
  assert.equal(sandbox.TensorScope.FINNEY_SNAPSHOT.scaleDecode.bytesRemaining, 0);
  const audit = sandbox.TensorScope.runFullSubnetAudit(sandbox.TensorScope.AUDIT_PRESETS.hardened_subnet);
  assert.equal(audit.securityScore, 100);
});

test("Live read-only Subtensor RPC probe decodes Finney Mainnet & Testnet bit-for-bit (0 remaining bytes)", async () => {
  const finney = await fetchLiveSubtensorState("finney", 20000);
  assert.equal(finney.chain, "Bittensor");
  assert.equal(finney.specName, "node-subtensor");
  assert.ok(finney.blockNumber > 9_000_000);
  assert.equal(finney.scaleDecode.bytesRemaining, 0);
  assert.ok(finney.scaleDecode.decodedCount >= 100);

  const testnet = await fetchLiveSubtensorState("testnet", 20000);
  assert.equal(testnet.chain, "Bittensor");
  assert.ok(testnet.blockNumber > 8_000_000);
  assert.equal(testnet.scaleDecode.bytesRemaining, 0);
});
