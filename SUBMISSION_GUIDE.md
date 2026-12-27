# HackQuest Submission Guide — TensorScope (Sprint 07)

**Target Hackathon**: [2026 Bittensor Global Hackathon](https://www.hackquest.io/hackathons/2026-Bittensor-Global-Hackathon)  
**Selected Track**: **Track 2 — Developer Tools & Infrastructure** (`$3,000 USD` pool: 1st `$1,500`, 2nd `$1,000`, 5× `$100` Community Prizes; part of `$17,000 USD` total pool)  
**Submission Deadline**: **January 19, 2027, 23:59 UTC+8** (`2027-01-19T15:59:00Z`)  
**Judging Ends**: January 23, 2027, 23:59 UTC+8 — On-chain **USDC** payout within 30 days.  
**Eligibility Verified**: 100% Online, Worldwide 18+, China/UTC+8 native, Solo (1–5 members), `$0.00` spend, **no Testnet NetUID required** (`Testnet Deployment (Only Track 1)`).

---

## 1. Exact HackQuest Form Fields (Copy-Paste Ready)

| HackQuest Field | Value to Enter |
| --- | --- |
| **Project Name** | `TensorScope` |
| **Selected Track** | `Developer Tools & Infrastructure` |
| **One-Line Tagline** | `Zero-dependency Bittensor Yuma Consensus v2 debugger, 5-vector adversarial weight-matrix auditor, dTAO AMM simulator & live Subtensor SCALE inspector.` |
| **E-mail Address** | `<coordinator HackQuest account email>` |
| **Wallet Address** | `<coordinator EVM/USDC payout address>` |
| **Testnet NetUID** | `N/A (Track 2 — Developer Tools & Infrastructure; reads live Finney Mainnet & Testnet Subtensor RPCs)` |
| **GitHub Repository Link** | `https://github.com/<owner>/tensorscope` *(publish this directory as public MIT repo)* |
| **Project URL (Live Demo)** | `https://<owner>.github.io/tensorscope/` *(enable GitHub Pages from `main` branch `/docs` folder)* |
| **Demo & Pitch Video Link** | `<YouTube / Loom / X video URL — <90s storyboard below>` |

### Project Description (Paste into HackQuest Form)

> **TensorScope** is a zero-dependency developer toolkit, CLI, ESM SDK, and interactive browser workbench for debugging, auditing, and stress-testing **Bittensor** subnet incentive mechanisms and **Dynamic TAO (dTAO)** economics.
>
> **What It Does:**
> 1. **Bit-Exact Live Subtensor SCALE + SS58 Inspector**: Connects directly over read-only Substrate JSON-RPC (`state_call SubnetInfoRuntimeApi_get_all_dynamic_info`) to Bittensor **Finney Mainnet** (`node-subtensor@602`, 145/145 live subnets decoded with 0 remaining bytes) and **Testnet** using pure-JS RFC 7693 Blake2b-512 + Base58 SS58 encoding — zero dependencies, zero API keys, zero Docker overhead.
> 2. **Yuma Consensus v2 & Liquid Alpha Engine**: Reproduces Subtensor's U16 weight quantization, stake-weighted median consensus clipping ($\kappa$), clipped ranks/trust/vTrust, Liquid Alpha EMA bonds, validator dividends, 18/41/41 dTAO emission splits, and constant-product AMM swaps ($k = \text{tao\_in} \times \text{alpha\_in}$).
> 3. **5-Vector Adversarial Subnet Security Auditor**: Stress-tests subnet hyperparameters against Weight-Copying Free-Riders (demonstrating Commit-Reveal + Liquid Alpha drops copycat efficiency capture from **100.6% → 59.7%**), Colluding Cartels (exact $\kappa$ phase-transition sweep), Sybil Miner Flooding, Stale Bond-Sticking, and dTAO AMM liquidity shocks — outputting a 0–100 Security Score and concrete Subtensor remediation steps.
> 4. **Pre-Flight `set_weights` Extrinsic Linter & Commit Hasher**: Catches duplicate UIDs, `SettingWeightsTooFew`, `max_weight_limit` clipping, and U16 dust rounding loss before validators broadcast transactions, and computes deterministic Blake2b-256 `commit_weights` digests.
>
> **Go-To-Market & Adoption**: Designed as an instant drop-in `npx` / CI gate for Bitstarter-incubated subnets, validator operators, and subnet researchers. Zero runtime dependencies (`dependencies: {}`), MIT licensed, 28/28 automated tests passing, and a zero-CDN interactive workbench runnable directly on GitHub Pages.

---

## 2. Four Required URLs Checklist (Coordinator Publishing Steps)

Before clicking **Submit** on HackQuest, complete these 4 zero-cost publishing steps:

1. **Public GitHub Repo (`GitHub Repository Link`)**:
   - Create public repo `tensorscope` on GitHub (`MIT` license already included).
   - Push this local `main` branch (`git remote add origin ... && git push -u origin main`).
2. **Live Interactive Workbench (`Project URL`)**:
   - In GitHub Repo Settings → Pages → Source: **Deploy from a branch** → Branch `main`, folder **`/docs`** → Save.
   - Verify `https://<owner>.github.io/tensorscope/` loads with zero console errors and all 6 one-click demo buttons work.
3. **Demo & Pitch Video (`Demo & Pitch Video Link`, <90 seconds)**:
   - Record a crisp 75–85s screen walkthrough following the storyboard in Section 3 below (e.g., open `docs/index.html` + terminal running `npm test` and `node bin/tensorscope.mjs inspect --network finney --netuid 114`).
   - Upload to YouTube (Unlisted or Public) or Loom.
4. **X (Twitter) Announcement Post (optional bonus / social proof)**:
   - Publish the `<=240-char` X post from Section 4 linking to the GitHub Pages workbench and repo.

---

## 3. `<90s` Demo Video Storyboard (Exact 80-Second Script)

| Time | Screen / Action | Voiceover / Caption |
| --- | --- | --- |
| **0:00–0:12** | Open `docs/index.html` top bar showing `Finney #9,811,816`, `node-subtensor@602`, `SCALE: 145/145 (0 rem)`. | *"Meet TensorScope — a zero-dependency Yuma Consensus v2 debugger, adversarial auditor, and live Subtensor SCALE inspector for Bittensor builders."* |
| **0:12–0:26** | Click **Demo 1 (Naive Subnet, Score 32/100)** → show `100.6%` copycat capture & red remediation table → click **Demo 2 (Hardened SN44, Score 100/100)**. | *"Naive subnets let weight-copying validators capture 100.6% of honest efficiency. Enabling Commit-Reveal and Liquid Alpha cuts free-riding by 41 percentage points to 59.7%, taking security from Grade F to 100/100."* |
| **0:26–0:42** | Click **Demo 4 (Cartel Phase Transition)** → drag `κ` slider from `0.50` down to `0.35` and watch bars flip red at 35% stake. | *"Drag Subtensor's kappa clipping threshold and immediately see the exact stake phase transition where a colluding cartel breaches consensus."* |
| **0:42–0:58** | Click **Demo 5 (Finney dTAO Explorer)** filtered to Judges' Subnets **SN44 Autonomy, SN80 OpenRoboto, SN114 bitts.io** → click SN114 → run 500 TAO stake shock. | *"TensorScope decodes all 145 live Finney Mainnet dTAO subnets bit-for-bit from raw SCALE bytes with pure-JS SS58 keys, letting you stress-test real AMM pools like SN44, SN80, and SN114."* |
| **0:58–1:12** | Click **Demo 6 (set_weights Linter)** → click *Load Dust & Cap Warning* and *Load Subtensor Revert Error* → show Blake2b-256 commit digest. | *"Before broadcasting set_weights, catch duplicate UIDs, U16 dust rounding loss, and generate deterministic Blake2b commit hashes."* |
| **1:12–1:20** | Switch to terminal: run `node bin/tensorscope.mjs inspect --network finney --limit 6` + `npm test` (`28/28 passing`). | *"Zero runtime dependencies, 28/28 tests passing, MIT open source — built for the 2026 Bittensor Global Hackathon."* |

---

## 4. `<=240-Char` X Post Copy

> Built **TensorScope** for the 2026 @opentensor Bittensor Global Hackathon on @HackQuest_! Zero-dep Yuma Consensus v2 debugger, 5-vector adversarial auditor (proving Commit-Reveal cuts copycats 100.6%→59.7%) & live Finney SCALE inspector (145/145 subnets). Demo: <LIVE_URL>

*(Length: 238 characters excluding `<LIVE_URL>` placeholder — adjust URL so final post stays `<= 240` chars, or shorten `@opentensor` to `#Bittensor` → 231 chars with a short URL.)*

Compact 218-char version (guaranteed `<= 240` chars even with full GitHub Pages URL):

> Built TensorScope for the 2026 #Bittensor Global Hackathon on @HackQuest_: zero-dep Yuma Consensus v2 debugger, 5-vector weight-copying & cartel auditor + live Finney dTAO SCALE inspector (145/145 subnets). Try it: <URL>
