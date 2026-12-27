# TensorScope

**Zero-Dependency Bittensor Yuma Consensus v2 Debugger, 5-Vector Adversarial Weight-Matrix Stress Tester, dTAO AMM Simulator & Live Subtensor SCALE Inspector**

Built for the **2026 Bittensor Global Hackathon — Track 2: Developer Tools & Infrastructure** (`https://www.hackquest.io/hackathons/2026-Bittensor-Global-Hackathon`).

---

## Why TensorScope Exists

Bittensor subnet creators and validator engineers face three expensive, slow feedback loops today:

1. **Incentive-Mechanism Blind Spots**: Misconfiguring `commit_reveal_weights_enabled`, `liquid_alpha_enabled`, `kappa`, or `bonds_moving_average` lets weight-copying validators earn **>100% of honest validator dividend efficiency** (the classic variance-averaging copycat paradox) or lets a minority cartel hijack miner emissions.
2. **Heavyweight Tooling Friction**: Testing a single weight-matrix edge case or inspecting live Dynamic TAO (`dTAO`) AMM pool reserves usually requires multi-GB Python/PyTorch/Docker local Subtensor stacks.
3. **Opaque Subtensor SCALE State & Silent Extrinsic Reverts**: `SubnetInfoRuntimeApi_get_all_dynamic_info` returns raw Substrate SCALE binary bytes (`Vec<Option<DynamicInfo>>` with `Vec<Compact<u8>>` names and `I96F32` fixed-point prices), while `set_weights` extrinsics silently lose dust weights to U16 quantization or revert on `SettingWeightsTooFew` / duplicate UIDs.

**TensorScope** solves all three in **zero runtime dependencies** (`dependencies: {}`, pure Node.js >=20 ESM + browser bundle):

- **Bit-Exact Substrate SCALE + SS58 Decoder (`src/scale.mjs`)**: Pure-JS RFC 7693 Blake2b-512 + Base58 SS58 encoder + SCALE `Compact<uN>` / `Vec<Compact<u8>>` / `I96F32` decoder verified live against **Bittensor Finney Mainnet** (`node-subtensor@602`, block `#9,811,816`, **145 / 145 subnets decoded with 0 remaining bytes**) and **Bittensor Testnet** (`node-subtensor@602`, block `#8,750,152`, **0 remaining bytes**).
- **Yuma Consensus v2 & dTAO AMM Engine (`src/yuma.mjs`)**: Implements Subtensor's U16 weight quantization, stake-weighted median consensus clipping ($\kappa$), clipped ranks/trust/validator-trust, Liquid Alpha sigmoid EMA bonds, validator dividends, 18% / 41% / 41% dTAO Alpha emission splits, and exact constant-product $k = \text{tao\_in} \times \text{alpha\_in}$ AMM swaps.
- **5-Vector Adversarial Security Auditor (`src/auditor.mjs`)**: Automatically stress-tests any subnet against (1) Weight-Copying Free-Riders (proving Commit-Reveal + Liquid Alpha drops copycat capture from **100.6% → 59.7%**), (2) Validator–Miner Colluding Cartels (sweeping 5%–60% stake vs $\kappa$), (3) Sybil Miner Flooding, (4) Bond-Sticking / Stale Validator Drift, and (5) dTAO AMM Liquidity Shocks — producing a **0–100 Security Score** and actionable Subtensor hyperparameter fixes.
- **Pre-Flight `set_weights` Linter & Blake2b-256 Commit Hasher (`src/validator.mjs`)**: Catches Subtensor pallet revert errors and U16 quantization dust-loss before broadcasting transactions.
- **Zero-CDN Interactive Judge Workbench (`docs/index.html`)**: 100% self-contained web UI compiled directly from `src/` + verified Finney snapshot with 6 one-click demo scenarios and optional live Finney RPC refresh.

---

## Architecture

```
                         ┌──────────────────────────────────────────────┐
                         │  Live Bittensor Subtensor JSON-RPC (Read-Only)│
                         │  • Finney:  entrypoint-finney.opentensor.ai  │
                         │  • Testnet: test.finney.opentensor.ai        │
                         └──────────────────────┬───────────────────────┘
                                                │ HTTP POST state_call
                                                ▼
┌─────────────────────────┐    ┌─────────────────────────────────────────┐
│ data/finney_snapshot.json│───▶│ src/scale.mjs + src/subtensor.mjs      │
│ (Verified Finney #9.81M) │    │ • Pure-JS Blake2b-512 & SS58 (prefix 42)│
└─────────────────────────┘    │ • Bit-exact DynamicInfo SCALE decoder   │
                               └────────────────────┬────────────────────┘
                                                    │
             ┌──────────────────────────────────────┼──────────────────────────────┐
             ▼                                      ▼                              ▼
┌────────────────────────────┐   ┌─────────────────────────────────┐   ┌──────────────────────────┐
│ src/yuma.mjs               │   │ src/auditor.mjs                 │   │ src/validator.mjs        │
│ • U16 weight quantization  │◀──│ 1. Weight-Copying Simulator     │   │ • Duplicate / range UIDs │
│ • Kappa consensus clipping │   │ 2. Cartel Phase-Transition Sweep│   │ • SettingWeightsTooFew   │
│ • Liquid Alpha EMA bonds   │   │ 3. Sybil Miner Flood Stress     │   │ • maxWeightLimit cap     │
│ • 18/41/41 dTAO emissions  │   │ 4. Stale Bond-Sticking Decay    │   │ • U16 dust-loss check    │
│ • Constant-product AMM     │   │ 5. dTAO AMM Liquidity Shock     │   │ • Blake2b-256 commit hash│
└─────────────┬──────────────┘   └────────────────┬────────────────┘   └────────────┬─────────────┘
              │                                   │                                 │
              └─────────────────────────┬─────────┴─────────────────────────────────┘
                                        ▼
         ┌────────────────────────────────────────────────────────────┐
         │  Dual Delivery Surfaces (Single Tested Source of Truth)    │
         │  • CLI & ESM SDK: bin/tensorscope.mjs & src/index.mjs      │
         │  • Interactive Web Workbench: docs/index.html (0 CDNs)     │
         └────────────────────────────────────────────────────────────┘
```

---

## Quick Start (Zero Dependencies, <1 Second)

Requires only **Node.js >= 20** (zero `npm install` packages needed).

```bash
# 1. Build the zero-CDN interactive workbench bundle & run the full 28-test suite
npm run verify

# 2. Inspect ALL 145 live Bittensor Finney Mainnet dTAO subnets (read-only RPC)
node bin/tensorscope.mjs inspect --network finney --limit 10

# 3. Inspect a specific subnet offline from the verified Finney snapshot (e.g., SN44, SN80, SN114)
node bin/tensorscope.mjs inspect --offline --netuid 114

# 4. Run the 5-vector adversarial security audit across all presets
node bin/tensorscope.mjs audit --preset all

# 5. Simulate Weight-Copying WITH vs WITHOUT Commit-Reveal + Liquid Alpha
node bin/tensorscope.mjs simulate --epochs 20 --commit-reveal off --liquid-alpha off
node bin/tensorscope.mjs simulate --epochs 20 --commit-reveal on --liquid-alpha on

# 6. Simulate a 500 TAO dTAO AMM stake shock on SN44 (Autonomy)
node bin/tensorscope.mjs dtao --offline --netuid 44 --amount 500 --direction stake

# 7. Lint a validator set_weights payload & generate its Blake2b-256 commit digest
node bin/tensorscope.mjs validate-weights --uids 0,1,2,3 --weights 0.45,0.30,0.15,0.10 --netuid 114
```

### Interactive Judge Workbench (`docs/index.html`)

Open `docs/index.html` directly in any browser (works via `file://` or GitHub Pages with **zero external CDNs** and **zero backend**):

- **Demo 1**: Naive Subnet 5-Vector Audit (`32/100 Grade F`, 100.6% copycat capture)
- **Demo 2**: Hardened SN44 Profile (`100/100 Grade A`, 59.7% copycat capture)
- **Demo 3**: Weight-Copying vs Commit-Reveal + Liquid Alpha side-by-side SVG chart
- **Demo 4**: Colluding Cartel Phase Transition across 5%–60% stake ($\kappa=0.50$)
- **Demo 5**: Live Finney dTAO Explorer filtered to Judges' Subnets (`SN44 Autonomy`, `SN80 OpenRoboto`, `SN114 bitts.io`) + interactive AMM slippage calculator
- **Demo 6**: Pre-Flight `set_weights` Linter & Blake2b-256 Commit-Reveal Hasher

---

## Live Subtensor Verification Evidence

Verified read-only at `$0.00` spend against official OpenTensor endpoints:

| Network | Endpoint | Verified Block | Runtime Spec | Decoded Subnets | SCALE Remaining Bytes |
| --- | --- | --- | --- | --- | --- |
| **Finney Mainnet** | `https://entrypoint-finney.opentensor.ai:443` | `#9,811,816` | `node-subtensor@602` | `145 / 145` | **`0`** |
| **Bittensor Testnet** | `https://test.finney.opentensor.ai:443` | `#8,750,152` | `node-subtensor@602` | All live slots | **`0`** |

Sample decoded live Finney subnets from `data/finney_snapshot.json`:

| NetUID | Subnet | Tempo | TAO Pool (`tao_in`) | Spot Price (`τ/α`) | Moving EMA (`τ/α`) | Owner Hotkey (SS58) |
| ---: | --- | ---: | ---: | ---: | ---: | --- |
| 1 | Apex | 99 | 19,767.09 τ | 0.004906 | 0.004919 | `5HCFWvRq...L1wgDHh` |
| 4 | Targon | 360 | 128,666.00 τ | 0.045802 | 0.045698 | `5...` (decoded live) |
| 44 | Autonomy | 360 | 56,177.80 τ | 0.024809 | 0.024591 | `5FsREvyU...P1nQkwu` |
| 80 | OpenRoboto | 360 | 5,363.40 τ | 0.009974 | 0.010278 | `5HTwtytU...fg2N1Zo6` |
| 114 | bitts.io | 360 | 10,858.57 τ | 0.017347 | 0.017284 | `5H1nRfbC...8KpUKju` |

---

## Programmatic ESM SDK Usage

```js
import {
  fetchLiveSubtensorState,
  runFullSubnetAudit,
  runYumaEpoch,
  simulateDtaoSwap,
  validateSetWeights,
} from "./src/index.mjs";

const live = await fetchLiveSubtensorState("finney");
const sn114 = live.subnets.find((s) => s.netuid === 114);
const swap = simulateDtaoSwap({ taoIn: sn114.taoIn, alphaIn: sn114.alphaIn }, 500, "stake");
const audit = runFullSubnetAudit({
  name: sn114.name,
  netuid: sn114.netuid,
  params: { kappa: 0.5, commitRevealEnabled: true, liquidAlphaEnabled: true },
  pool: { taoIn: sn114.taoIn, alphaIn: sn114.alphaIn },
});
console.log(audit.securityScore, swap.priceImpactPct);
```

---

## Alignment to Track 2 Judging Rubric (100 pts)

| Criterion | Weight | How TensorScope Delivers |
| --- | ---: | --- |
| **Problem Relevance & Significance** | 10% | Directly targets Bittensor's #1 subnet launch risks: weight-copying, cartel collusion, stale bonds, dTAO slippage, and `set_weights` reverts. |
| **Practical Utility & Impact** | 25% | Instant local CLI + SDK + browser workbench cuts incentive-mechanism debugging from hours of Docker/testnet cycles to milliseconds. |
| **Technical Execution & Reliability** | 25% | 28/28 automated tests passing, RFC 7693 Blake2b + Substrate SS58 vectors verified, bit-exact `specVersion 602` SCALE decoding (0 remaining bytes). |
| **Originality & Differentiation** | 10% | First zero-dependency JS/browser Subtensor SCALE `DynamicInfo` decoder unified with a 5-vector Yuma Consensus v2 adversarial auditor. |
| **Developer Experience & Ease of Adoption** | 15% | Zero `npm install` bloat (`dependencies: {}`), single-command CLI, JSON output mode for CI gates, and 6 one-click judge demos. |
| **Interoperability & Extensibility** | 15% | Speaks native Substrate JSON-RPC directly to live Finney Mainnet & Testnet nodes; modular ESM exports plug cleanly into CI pipelines or custom subnet dashboards. |

---

## License

MIT — see [LICENSE](LICENSE).
