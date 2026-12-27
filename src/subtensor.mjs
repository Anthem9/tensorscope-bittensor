/**
 * TensorScope — Zero-Dependency Live Bittensor Subtensor JSON-RPC Client
 * (Finney Mainnet, Bittensor Testnet, and Deterministic Offline Snapshot Fallback).
 */

import { decodeAllDynamicInfo } from "./scale.mjs";

export const NETWORK_ENDPOINTS = {
  finney: "https://entrypoint-finney.opentensor.ai:443",
  testnet: "https://test.finney.opentensor.ai:443",
};

/**
 * Executes a single read-only Substrate JSON-RPC call over HTTP POST.
 */
export async function subtensorRpc(endpoint, method, params = [], timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${endpoint}`);
    }
    const json = await res.json();
    if (json.error) {
      throw new Error(`RPC error ${json.error.code}: ${json.error.message}`);
    }
    return { result: json.result, latencyMs: Date.now() - t0 };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches live chain status + decoded Dynamic TAO (dTAO) subnets from Finney or Testnet.
 * Strictly read-only (0 external writes, 0 API keys, $0.00 spend).
 */
export async function fetchLiveSubtensorState(network = "finney", timeoutMs = 20000) {
  const endpoint = NETWORK_ENDPOINTS[network] || network;

  const [chainRes, verRes, hdrRes, rtRes, dynRes] = await Promise.all([
    subtensorRpc(endpoint, "system_chain", [], timeoutMs),
    subtensorRpc(endpoint, "system_version", [], timeoutMs),
    subtensorRpc(endpoint, "chain_getHeader", [], timeoutMs),
    subtensorRpc(endpoint, "state_getRuntimeVersion", [], timeoutMs),
    subtensorRpc(
      endpoint,
      "state_call",
      ["SubnetInfoRuntimeApi_get_all_dynamic_info", "0x"],
      timeoutMs
    ),
  ]);

  const decoded = decodeAllDynamicInfo(dynRes.result);
  const blockNumber = parseInt(hdrRes.result.number, 16);

  return {
    source: "live_rpc",
    network,
    endpoint,
    fetchedAtUtc: new Date().toISOString(),
    chain: chainRes.result,
    nodeVersion: verRes.result,
    specName: rtRes.result.specName,
    specVersion: rtRes.result.specVersion,
    blockNumber,
    blockNumberHex: hdrRes.result.number,
    parentHash: hdrRes.result.parentHash,
    stateRoot: hdrRes.result.stateRoot,
    rpcLatencyMs: chainRes.latencyMs,
    dynamicInfoLatencyMs: dynRes.latencyMs,
    scaleDecode: {
      totalSlots: decoded.totalSlots,
      decodedCount: decoded.decodedCount,
      bytesConsumed: decoded.bytesConsumed,
      bytesRemaining: decoded.bytesRemaining,
    },
    subnets: decoded.subnets,
  };
}
