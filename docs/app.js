(function () {
  "use strict";

  const TS = window.TensorScope;
  if (!TS) {
    document.body.innerHTML = "<pre style='color:#f87171;padding:24px'>TensorScope bundle failed to load.</pre>";
    return;
  }

  let activeSnapshot = TS.FINNEY_SNAPSHOT;
  let selectedNetuid = 114; // Default highlight: SN114 bitts.io
  let filterJudgesOnly = false;
  let currentYumaState = clone(TS.YUMA_SANDBOX_PRESETS.rogue_outlier_clipped);

  function clone(x) {
    return JSON.parse(JSON.stringify(x));
  }

  function esc(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // ---------------------------------------------------------------------------
  // Tab Switching & 1-Click Judge Demos
  // ---------------------------------------------------------------------------
  function switchTab(tabId) {
    document.querySelectorAll(".tab-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tabId);
    });
    document.querySelectorAll(".panel").forEach((p) => {
      p.classList.toggle("active", p.id === `tab-${tabId}`);
    });
  }

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  function applyAuditPreset(key) {
    const p = TS.AUDIT_PRESETS[key];
    if (!p) return;
    document.getElementById("audit-preset").value = key;
    document.getElementById("audit-kappa").value = p.params.kappa;
    document.getElementById("audit-bma").value = p.params.bondsMovingAverage;
    document.getElementById("audit-cr").value = p.params.commitRevealEnabled ? "on" : "off";
    document.getElementById("audit-la").value = p.params.liquidAlphaEnabled ? "on" : "off";
    document.getElementById("audit-taoin").value = Math.round(p.pool.taoIn);
    renderAuditor();
  }

  document.querySelectorAll(".demo-btn[data-demo]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".demo-btn[data-demo]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const mode = btn.dataset.demo;
      if (mode === "naive_audit") {
        switchTab("auditor");
        applyAuditPreset("naive_subnet");
      } else if (mode === "hardened_audit") {
        switchTab("auditor");
        applyAuditPreset("hardened_subnet");
      } else if (mode === "copycat_lab") {
        switchTab("attacks");
        document.getElementById("sim-lag").value = 2;
        document.getElementById("sim-epochs").value = 20;
        renderAttackLab();
      } else if (mode === "cartel_phase") {
        switchTab("attacks");
        document.getElementById("cartel-kappa").value = 0.5;
        renderAttackLab();
      } else if (mode === "judges_dtao") {
        switchTab("explorer");
        filterJudgesOnly = true;
        selectedNetuid = 114;
        document.getElementById("exp-search").value = "";
        renderExplorer();
      } else if (mode === "linter_demo") {
        switchTab("linter");
        document.getElementById("lint-uids").value = "0, 1, 2, 3, 4";
        document.getElementById("lint-weights").value = "0.45, 0.30, 0.15, 0.09999, 0.000001";
        document.getElementById("lint-netuid").value = 114;
        document.getElementById("lint-min").value = 2;
        document.getElementById("lint-maxu16").value = 26214;
        renderLinter();
      }
    });
  });

  // ---------------------------------------------------------------------------
  // Live Finney Read-Only RPC Refresh Button
  // ---------------------------------------------------------------------------
  function updateTelemetry() {
    const srcLabel = activeSnapshot.source === "live_rpc" ? "LIVE RPC" : "Snapshot";
    document.getElementById("tel-source").innerHTML = `${srcLabel}: <strong>Finney #${activeSnapshot.blockNumber.toLocaleString()}</strong>`;
    document.getElementById("tel-spec").innerHTML = `Spec: <strong>${esc(activeSnapshot.specName)}@${activeSnapshot.specVersion}</strong>`;
    document.getElementById("tel-scale").innerHTML = `SCALE: <strong>${activeSnapshot.scaleDecode.decodedCount}/${activeSnapshot.scaleDecode.totalSlots} (${activeSnapshot.scaleDecode.bytesRemaining} rem)</strong>`;
  }

  document.getElementById("btn-live-finney").addEventListener("click", async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = "Querying Finney...";
    try {
      const live = await TS.fetchLiveSubtensorState("finney", 15000);
      activeSnapshot = live;
      updateTelemetry();
      renderExplorer();
      document.getElementById("explorer-banner").innerHTML =
        `<strong>LIVE RPC REFRESHED</strong> from <span class="mono">entrypoint-finney.opentensor.ai</span> at block <strong>#${live.blockNumber.toLocaleString()}</strong> (${live.dynamicInfoLatencyMs} ms) — decoded <strong>${live.scaleDecode.decodedCount}/${live.scaleDecode.totalSlots}</strong> subnets (${live.scaleDecode.bytesRemaining} remaining bytes).`;
    } catch (err) {
      document.getElementById("explorer-banner").innerHTML =
        `Browser CORS blocked direct RPC (${esc(err.message)}). Showing verified Finney snapshot <strong>#${activeSnapshot.blockNumber.toLocaleString()}</strong> (run <span class="mono">node bin/tensorscope.mjs inspect --network finney</span> for direct live CLI fetch).`;
    } finally {
      btn.disabled = false;
      btn.textContent = "Refresh Live Finney";
    }
  });

  // ---------------------------------------------------------------------------
  // SVG Chart Helpers (Zero External Chart Libraries!)
  // ---------------------------------------------------------------------------
  function buildLineChartSVG(seriesList, { width = 560, height = 220, yMax = 120, yUnit = "%", xLabel = "Epoch" }) {
    const padL = 44, padR = 16, padT = 16, padB = 30;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const maxLen = Math.max(...seriesList.map((s) => s.points.length));

    let grid = "";
    for (let i = 0; i <= 4; i++) {
      const yVal = (yMax * i) / 4;
      const y = padT + plotH - (yVal / yMax) * plotH;
      grid += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${width - padR}" y2="${y.toFixed(1)}" stroke="#1e293b" stroke-width="1"/>`;
      grid += `<text x="${padL - 6}" y="${(y + 4).toFixed(1)}" fill="#8ea0b8" font-size="10" text-anchor="end" font-family="monospace">${yVal.toFixed(0)}${yUnit}</text>`;
    }

    let paths = "";
    for (const s of seriesList) {
      const coords = s.points.map((pt, idx) => {
        const x = padL + (maxLen > 1 ? (idx / (maxLen - 1)) * plotW : 0);
        const y = padT + plotH - (Math.min(yMax, Math.max(0, pt)) / yMax) * plotH;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      });
      paths += `<polyline fill="none" stroke="${s.color}" stroke-width="2.5" points="${coords.join(" ")}"/>`;
      const last = coords[coords.length - 1].split(",");
      paths += `<circle cx="${last[0]}" cy="${last[1]}" r="4" fill="${s.color}"/>`;
    }

    return `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      ${grid}
      ${paths}
      <text x="${padL + plotW / 2}" y="${height - 6}" fill="#8ea0b8" font-size="10" text-anchor="middle" font-family="monospace">${esc(xLabel)} (1 → ${maxLen})</text>
    </svg>`;
  }

  function buildCartelBarSVG(sweep, kappa, { width = 560, height = 220 }) {
    const padL = 44, padR = 16, padT = 18, padB = 34;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const barW = plotW / sweep.length - 8;

    let bars = "";
    for (let i = 0; i <= 4; i++) {
      const val = i * 25;
      const y = padT + plotH - (val / 100) * plotH;
      bars += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${width - padR}" y2="${y.toFixed(1)}" stroke="#1e293b"/>`;
      bars += `<text x="${padL - 6}" y="${(y + 4).toFixed(1)}" fill="#8ea0b8" font-size="10" text-anchor="end" font-family="monospace">${val}%</text>`;
    }

    sweep.forEach((pt, idx) => {
      const x = padL + idx * (plotW / sweep.length) + 4;
      const h = (Math.min(100, pt.cabalMinerIncentivePct) / 100) * plotH;
      const y = padT + plotH - h;
      const color = pt.consensusClipped ? "#34d399" : "#f87171";
      bars += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(8, barW).toFixed(1)}" height="${Math.max(2, h).toFixed(1)}" rx="3" fill="${color}"/>`;
      bars += `<text x="${(x + barW / 2).toFixed(1)}" y="${height - 14}" fill="#8ea0b8" font-size="10" text-anchor="middle" font-family="monospace">${pt.cartelStakePct.toFixed(0)}%</text>`;
      bars += `<text x="${(x + barW / 2).toFixed(1)}" y="${Math.max(12, y - 4).toFixed(1)}" fill="${color}" font-size="9.5" text-anchor="middle" font-family="monospace">${pt.cabalMinerIncentivePct.toFixed(0)}%</text>`;
    });

    return `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      ${bars}
      <text x="${padL + plotW / 2}" y="${height - 2}" fill="#8ea0b8" font-size="10" text-anchor="middle" font-family="monospace">Cartel Stake Share % (κ threshold = ${(kappa * 100).toFixed(0)}%)</text>
    </svg>`;
  }

  // ---------------------------------------------------------------------------
  // TAB 1: 5-Vector Adversarial Auditor
  // ---------------------------------------------------------------------------
  function renderAuditor() {
    const presetKey = document.getElementById("audit-preset").value;
    const preset = TS.AUDIT_PRESETS[presetKey];
    const kappa = Number(document.getElementById("audit-kappa").value);
    const bma = Number(document.getElementById("audit-bma").value);
    const cr = document.getElementById("audit-cr").value === "on";
    const la = document.getElementById("audit-la").value === "on";
    const taoIn = Math.max(100, Number(document.getElementById("audit-taoin").value) || 2500);

    document.getElementById("audit-kappa-val").textContent = kappa.toFixed(2);
    document.getElementById("audit-bma-val").textContent = bma.toFixed(2);

    const alphaIn = preset ? preset.pool.alphaIn * (taoIn / preset.pool.taoIn) : taoIn * 100;
    const report = TS.runFullSubnetAudit({
      name: preset ? preset.title : "Custom Subnet",
      netuid: preset ? preset.netuid : 99,
      params: {
        kappa,
        bondsMovingAverage: bma,
        commitRevealEnabled: cr,
        commitRevealInterval: 2,
        liquidAlphaEnabled: la,
      },
      pool: { taoIn, alphaIn, movingPrice: taoIn / alphaIn },
    });

    const badge = document.getElementById("audit-grade-badge");
    badge.className = `badge ${report.grade}`;
    badge.textContent = `Score ${report.securityScore}/100 • Grade ${report.grade}`;

    const wc = report.vectors.weightCopying;
    const cart = report.vectors.cartelCollusion;
    const bs = report.vectors.bondSticking;
    const s500 = report.vectors.dtaoLiquidity.shocks.find((x) => x.shockTao === 500);

    document.getElementById("audit-kpis").innerHTML = `
      <div class="kpi">
        <div class="kpi-label">1. Copycat Capture</div>
        <div class="kpi-val">${(wc.steadyStateCaptureRatio * 100).toFixed(1)}%</div>
        <div class="kpi-sub"><span class="badge ${wc.severity}">${wc.severity}</span> vs Honest Val</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">2. Cartel Threshold</div>
        <div class="kpi-val">${cart.observedBreakEvenStakePct ?? ">60"}%</div>
        <div class="kpi-sub"><span class="badge ${cart.severity}">${cart.severity}</span> κ=${(kappa * 100).toFixed(0)}% majority</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">3. Stale Bond (Ep 15)</div>
        <div class="kpi-val">${bs.epochFinalStaleDividendPct.toFixed(2)}%</div>
        <div class="kpi-sub"><span class="badge ${bs.severity}">${bs.severity}</span> Sybil leak: ${report.vectors.sybilFlood.singleLeakyValidatorEmissionDrainPct}%</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">4. dTAO 500τ Shock</div>
        <div class="kpi-val">+${s500.stakePriceImpactPct.toFixed(2)}%</div>
        <div class="kpi-sub"><span class="badge ${report.vectors.dtaoLiquidity.severity}">${report.vectors.dtaoLiquidity.severity}</span> Slippage ${s500.stakeSlippagePct.toFixed(2)}%</div>
      </div>
    `;

    document.getElementById("audit-copy-chart").innerHTML = buildLineChartSVG(
      [
        { color: "#f87171", points: wc.history.map((h) => h.captureRatio * 100) },
        { color: "#34d399", points: report.vectors.weightCopyingHardenedBaseline.history.map((h) => h.captureRatio * 100) },
      ],
      { yMax: 120, yUnit: "%", xLabel: "Epoch" }
    );

    if (report.recommendations.length === 0) {
      document.getElementById("audit-recs").innerHTML =
        `<div class="banner-note" style="border-color:rgba(52,211,153,0.5);background:rgba(52,211,153,0.1)"><strong>All 5 adversarial checks passed.</strong> Subnet hyperparameters meet production-grade dTAO security standards.</div>`;
    } else {
      document.getElementById("audit-recs").innerHTML = `
        <div class="table-wrap">
          <table>
            <thead><tr><th>Priority</th><th>Subtensor Param</th><th>Current → Target</th></tr></thead>
            <tbody>
              ${report.recommendations
                .map(
                  (r) => `<tr>
                    <td><span class="badge ${r.priority}">${r.priority}</span></td>
                    <td class="mono">${esc(r.param)}</td>
                    <td class="mono">${esc(r.current)} → <strong>${esc(r.recommended)}</strong><br/><span class="muted">${esc(r.impact)}</span></td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>`;
    }
  }

  document.getElementById("audit-preset").addEventListener("change", (e) => applyAuditPreset(e.target.value));
  ["audit-kappa", "audit-bma", "audit-cr", "audit-la", "audit-taoin"].forEach((id) => {
    document.getElementById(id).addEventListener("input", renderAuditor);
    document.getElementById(id).addEventListener("change", renderAuditor);
  });

  // ---------------------------------------------------------------------------
  // TAB 2: Attack Lab
  // ---------------------------------------------------------------------------
  function renderAttackLab() {
    const lag = Number(document.getElementById("sim-lag").value);
    const epochs = Number(document.getElementById("sim-epochs").value);
    const kappa = Number(document.getElementById("cartel-kappa").value);
    document.getElementById("sim-lag-val").textContent = lag;
    document.getElementById("sim-epochs-val").textContent = epochs;
    document.getElementById("cartel-kappa-val").textContent = kappa.toFixed(2);

    const naive = TS.simulateWeightCopying({ epochs, commitRevealEnabled: false, liquidAlphaEnabled: false });
    const hardened = TS.simulateWeightCopying({
      epochs,
      commitRevealEnabled: true,
      commitRevealLag: lag,
      liquidAlphaEnabled: true,
      bondsMovingAverage: 0.85,
    });

    document.getElementById("lab-copy-chart").innerHTML = buildLineChartSVG(
      [
        { color: "#f87171", points: naive.history.map((h) => h.captureRatio * 100) },
        { color: "#34d399", points: hardened.history.map((h) => h.captureRatio * 100) },
      ],
      { yMax: 120, yUnit: "%", xLabel: "Epoch" }
    );
    document.getElementById("lab-copy-summary").innerHTML =
      `<span style="color:#f87171">● No Commit-Reveal:</span> copycat captures <strong>${(naive.steadyStateCaptureRatio * 100).toFixed(1)}%</strong> of honest efficiency. &nbsp;|&nbsp; <span style="color:#34d399">● Commit-Reveal (${lag}-tempo) + Liquid Alpha:</span> drops to <strong>${(hardened.steadyStateCaptureRatio * 100).toFixed(1)}%</strong> (delta: <strong>-${((naive.steadyStateCaptureRatio - hardened.steadyStateCaptureRatio) * 100).toFixed(1)}pp</strong>).`;

    const cartel = TS.simulateCartelSweep({ kappa });
    document.getElementById("lab-cartel-chart").innerHTML = buildCartelBarSVG(cartel.sweep, kappa, {});
    document.getElementById("lab-cartel-summary").innerHTML =
      `At <span class="mono">κ=${kappa.toFixed(2)}</span>, Yuma Consensus clips 100% of cabal miner incentives below <strong>${cartel.theoreticalThresholdPct}%</strong> stake; first observed breach at <strong>${cartel.observedBreakEvenStakePct ?? ">60"}%</strong>.`;
  }

  ["sim-lag", "sim-epochs", "cartel-kappa"].forEach((id) => {
    document.getElementById(id).addEventListener("input", renderAttackLab);
  });

  // ---------------------------------------------------------------------------
  // TAB 3: Yuma Consensus v2 Sandbox
  // ---------------------------------------------------------------------------
  function renderYumaMatrixInputs() {
    const st = currentYumaState;
    const head = `<tr><th>Validator</th><th class="num">Stake (τ)</th>${st.minerNames.map((m) => `<th class="num">${esc(m)}</th>`).join("")}</tr>`;
    const rows = st.stakes
      .map((stk, i) => {
        const wCells = st.weights[i]
          .map(
            (w, j) =>
              `<td class="num"><input class="matrix-input yuma-w" data-v="${i}" data-m="${j}" type="number" min="0" max="1" step="0.05" value="${w.toFixed(2)}"/></td>`
          )
          .join("");
        return `<tr>
          <td class="mono">${esc(st.validatorNames[i])}</td>
          <td class="num"><input class="matrix-input yuma-s" data-v="${i}" type="number" min="0" step="5" value="${stk}"/></td>
          ${wCells}
        </tr>`;
      })
      .join("");
    document.getElementById("yuma-matrix-wrap").innerHTML = `<table><thead>${head}</thead><tbody>${rows}</tbody></table>`;

    document.querySelectorAll(".yuma-s").forEach((inp) => {
      inp.addEventListener("input", () => {
        currentYumaState.stakes[Number(inp.dataset.v)] = Math.max(0, Number(inp.value) || 0);
        renderYumaOutputs();
      });
    });
    document.querySelectorAll(".yuma-w").forEach((inp) => {
      inp.addEventListener("input", () => {
        currentYumaState.weights[Number(inp.dataset.v)][Number(inp.dataset.m)] = Math.max(0, Number(inp.value) || 0);
        renderYumaOutputs();
      });
    });
    renderYumaOutputs();
  }

  function renderYumaOutputs() {
    const kappa = Number(document.getElementById("yuma-kappa").value);
    const emission = Math.max(1, Number(document.getElementById("yuma-emission").value) || 100);
    document.getElementById("yuma-kappa-val").textContent = kappa.toFixed(2);

    const res = TS.runYumaEpoch({
      stakes: currentYumaState.stakes,
      weights: currentYumaState.weights,
      params: { kappa, liquidAlphaEnabled: true, quantizeU16: true },
      epochEmissionAlpha: emission,
    });

    const minerRows = currentYumaState.minerNames
      .map(
        (m, j) => `<tr>
          <td class="mono">${esc(m)}</td>
          <td class="num">${res.consensus[j].toFixed(4)}</td>
          <td class="num">${(res.trust[j] * 100).toFixed(1)}%</td>
          <td class="num"><strong>${(res.incentives[j] * 100).toFixed(2)}%</strong></td>
          <td class="num" style="color:#34d399">${res.emissions.miners[j].toFixed(2)} α</td>
        </tr>`
      )
      .join("");

    const valRows = currentYumaState.validatorNames
      .map(
        (v, i) => `<tr>
          <td class="mono">${esc(v)}</td>
          <td class="num">${(res.activeStake[i] * 100).toFixed(1)}%</td>
          <td class="num">${res.validatorTrust[i].toFixed(4)}</td>
          <td class="num"><strong>${(res.dividends[i] * 100).toFixed(2)}%</strong></td>
          <td class="num" style="color:#22d3ee">${res.emissions.validators[i].toFixed(2)} α</td>
        </tr>`
      )
      .join("");

    document.getElementById("yuma-results").innerHTML = `
      <div class="muted" style="margin-bottom:8px">
        dTAO Split (${emission} α): Owner <strong>${res.emissions.ownerAlpha.toFixed(1)} α (18%)</strong> • Miners <strong>${res.emissions.minerPoolAlpha.toFixed(1)} α (41%)</strong> • Validators <strong>${res.emissions.validatorPoolAlpha.toFixed(1)} α (41%)</strong> • Clipping Loss: <span class="mono">${res.totalClippingLoss.toFixed(4)}</span>
      </div>
      <div class="table-wrap" style="margin-bottom:10px">
        <table>
          <thead><tr><th>Miner</th><th class="num">Consensus C_j</th><th class="num">Trust</th><th class="num">Incentive</th><th class="num">Emission</th></tr></thead>
          <tbody>${minerRows}</tbody>
        </table>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Validator</th><th class="num">Stake %</th><th class="num">vTrust</th><th class="num">Dividend</th><th class="num">Emission</th></tr></thead>
          <tbody>${valRows}</tbody>
        </table>
      </div>
    `;
  }

  document.getElementById("yuma-preset").addEventListener("change", (e) => {
    currentYumaState = clone(TS.YUMA_SANDBOX_PRESETS[e.target.value]);
    renderYumaMatrixInputs();
  });
  ["yuma-kappa", "yuma-emission"].forEach((id) => {
    document.getElementById(id).addEventListener("input", renderYumaOutputs);
  });

  // ---------------------------------------------------------------------------
  // TAB 4: Finney dTAO Explorer & AMM
  // ---------------------------------------------------------------------------
  function renderExplorer() {
    const query = document.getElementById("exp-search").value.trim().toLowerCase();
    const sortBy = document.getElementById("exp-sort").value;
    let list = activeSnapshot.subnets.slice();

    if (filterJudgesOnly) {
      list = list.filter((s) => s.netuid === 44 || s.netuid === 80 || s.netuid === 114);
    } else if (query) {
      list = list.filter(
        (s) =>
          String(s.netuid) === query ||
          s.name.toLowerCase().includes(query) ||
          s.subnetName.toLowerCase().includes(query)
      );
    }

    if (sortBy === "tao_desc") list.sort((a, b) => b.taoIn - a.taoIn);
    else if (sortBy === "price_desc") list.sort((a, b) => b.spotPriceTao - a.spotPriceTao);
    else list.sort((a, b) => a.netuid - b.netuid);

    document.getElementById("btn-filter-judges").classList.toggle("active", filterJudgesOnly);

    const tbody = document.getElementById("exp-tbody");
    tbody.innerHTML = list
      .map(
        (s) => `<tr data-netuid="${s.netuid}" class="${s.netuid === selectedNetuid ? "selected-row" : ""}" style="cursor:pointer">
          <td class="num">${s.netuid}</td>
          <td><strong>${esc(s.name)}</strong> <span class="muted mono">${esc(s.tokenSymbol)}</span></td>
          <td class="num">${s.taoIn.toLocaleString(undefined, { maximumFractionDigits: 1 })}</td>
          <td class="num">${s.spotPriceTao.toFixed(5)}</td>
          <td class="num">${s.movingPrice.toFixed(5)}</td>
          <td class="num">${s.tempo}</td>
        </tr>`
      )
      .join("");

    tbody.querySelectorAll("tr").forEach((row) => {
      row.addEventListener("click", () => {
        selectedNetuid = Number(row.dataset.netuid);
        renderExplorer();
      });
    });

    renderAmmPanel();
  }

  function renderAmmPanel() {
    const s = activeSnapshot.subnets.find((x) => x.netuid === selectedNetuid) || activeSnapshot.subnets[1];
    if (!s) return;
    document.getElementById("amm-title").textContent = `SN${s.netuid} ${s.name} — dTAO AMM Simulator`;
    document.getElementById("amm-meta").innerHTML = `
      Owner Hotkey (SS58): <span class="mono" style="color:#e6edf5">${esc(s.ownerHotkey)}</span><br/>
      Pool: <strong>${s.taoIn.toLocaleString()} TAO</strong> / <strong>${s.alphaIn.toLocaleString()} Alpha</strong> • Spot: <span class="mono">${s.spotPriceTao.toFixed(6)} τ</span> • Moving EMA: <span class="mono">${s.movingPrice.toFixed(6)} τ</span> (${s.priceDivergencePct >= 0 ? "+" : ""}${s.priceDivergencePct}%)
    `;

    const dir = document.getElementById("amm-dir").value;
    const amt = Math.max(1, Number(document.getElementById("amm-amount").value) || 100);
    if (!(s.taoIn > 0 && s.alphaIn > 0)) {
      document.getElementById("amm-output").innerHTML = `<div class="muted">No active AMM reserves on SN${s.netuid}.</div>`;
      return;
    }

    const swap = TS.simulateDtaoSwap({ taoIn: s.taoIn, alphaIn: s.alphaIn }, amt, dir);
    const audit = TS.auditDtaoPoolLiquidity(s, [100, 500, 2000]);

    document.getElementById("amm-output").innerHTML = `
      <div class="grid-2" style="margin-bottom:12px">
        <div class="kpi">
          <div class="kpi-label">${dir === "stake" ? "Alpha Minted" : "TAO Returned"}</div>
          <div class="kpi-val">${(dir === "stake" ? swap.outputAlpha : swap.outputTao).toLocaleString(undefined, { maximumFractionDigits: 2 })}</div>
          <div class="kpi-sub">Eff. Price: ${swap.effectivePrice.toFixed(6)} τ</div>
        </div>
        <div class="kpi">
          <div class="kpi-label">Price Impact / Slippage</div>
          <div class="kpi-val">${swap.priceImpactPct >= 0 ? "+" : ""}${swap.priceImpactPct.toFixed(2)}%</div>
          <div class="kpi-sub">Slippage: ${swap.slippagePct.toFixed(2)}% • Depth: <span class="badge ${audit.severity}">${audit.severity}</span></div>
        </div>
      </div>
      <h3>Multi-Size Liquidity Shock Table</h3>
      <div class="table-wrap">
        <table>
          <thead><tr><th class="num">Shock (TAO)</th><th class="num">Stake Impact</th><th class="num">Stake Slippage</th><th class="num">Unstake Impact</th></tr></thead>
          <tbody>
            ${audit.shocks
              .map(
                (sh) => `<tr>
                  <td class="num">${sh.shockTao} τ</td>
                  <td class="num" style="color:#fbbf24">+${sh.stakePriceImpactPct.toFixed(2)}%</td>
                  <td class="num">${sh.stakeSlippagePct.toFixed(2)}%</td>
                  <td class="num" style="color:#f87171">${sh.unstakePriceImpactPct.toFixed(2)}%</td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  document.getElementById("btn-filter-judges").addEventListener("click", () => {
    filterJudgesOnly = !filterJudgesOnly;
    renderExplorer();
  });
  ["exp-search", "exp-sort"].forEach((id) => {
    document.getElementById(id).addEventListener("input", renderExplorer);
    document.getElementById(id).addEventListener("change", renderExplorer);
  });
  ["amm-dir", "amm-amount"].forEach((id) => {
    document.getElementById(id).addEventListener("input", renderAmmPanel);
    document.getElementById(id).addEventListener("change", renderAmmPanel);
  });

  // ---------------------------------------------------------------------------
  // TAB 5: Pre-Flight set_weights Linter
  // ---------------------------------------------------------------------------
  function renderLinter() {
    const uids = document
      .getElementById("lint-uids")
      .value.split(",")
      .map((x) => Number(x.trim()));
    const weights = document
      .getElementById("lint-weights")
      .value.split(",")
      .map((x) => Number(x.trim()));
    const netuid = Number(document.getElementById("lint-netuid").value) || 1;
    const minAllowedWeights = Number(document.getElementById("lint-min").value) || 1;
    const maxWeightLimitU16 = Number(document.getElementById("lint-maxu16").value) || 65535;

    const report = TS.validateSetWeights({
      uids,
      weights,
      rules: { minAllowedWeights, maxWeightLimitU16 },
    });

    if (!report.ok) {
      document.getElementById("lint-output").innerHTML = `
        <div class="banner-note" style="border-color:rgba(248,113,113,0.5);background:rgba(248,113,113,0.12)">
          <span class="badge FAIL">PRE-FLIGHT REJECTED</span>
          <ul style="margin:8px 0 0;padding-left:18px">${report.errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>
        </div>`;
      return;
    }

    const commitHash = TS.computeWeightCommitHash({
      netuid,
      uids: report.quantized.uids,
      valuesU16: report.quantized.valuesU16,
    });

    const warnHtml = report.warnings.length
      ? `<div class="banner-note" style="border-color:rgba(251,191,36,0.5);background:rgba(251,191,36,0.12)">
          <span class="badge WARN">WARNINGS</span>
          <ul style="margin:8px 0 0;padding-left:18px">${report.warnings.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>
        </div>`
      : "";

    document.getElementById("lint-output").innerHTML = `
      <div class="banner-note" style="border-color:rgba(52,211,153,0.5);background:rgba(52,211,153,0.12)">
        <span class="badge PASS">VALID SUBTENSOR PAYLOAD</span>
        &nbsp; Max U16 Quantization Drift: <strong class="mono">${report.stats.maxQuantizationDrift}</strong> •
        Zeroed Dust UIDs: <strong class="mono">${report.stats.zeroedAfterU16}</strong><br/>
        <span class="muted">Blake2b-256 Commit-Reveal Digest (SN${netuid}):</span> <code class="mono" style="word-break:break-all">${esc(commitHash)}</code>
      </div>
      ${warnHtml}
      <div class="table-wrap">
        <table>
          <thead><tr><th class="num">UID</th><th class="num">Input Weight</th><th class="num">Subtensor U16 (0..65535)</th><th class="num">Post-U16 Normalized</th></tr></thead>
          <tbody>
            ${report.quantized.uids
              .map(
                (u, i) => `<tr>
                  <td class="num">${u}</td>
                  <td class="num">${weights[i]}</td>
                  <td class="num"><strong>${report.quantized.valuesU16[i]}</strong></td>
                  <td class="num">${(report.quantized.normalized[i] * 100).toFixed(4)}%</td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  ["lint-uids", "lint-weights", "lint-netuid", "lint-min", "lint-maxu16"].forEach((id) => {
    document.getElementById(id).addEventListener("input", renderLinter);
  });
  document.getElementById("lint-preset-clean").addEventListener("click", () => {
    document.getElementById("lint-uids").value = "0, 1, 2, 3";
    document.getElementById("lint-weights").value = "0.25, 0.25, 0.25, 0.25";
    document.getElementById("lint-min").value = 2;
    document.getElementById("lint-maxu16").value = 65535;
    renderLinter();
  });
  document.getElementById("lint-preset-warn").addEventListener("click", () => {
    document.getElementById("lint-uids").value = "0, 1, 2, 3, 4";
    document.getElementById("lint-weights").value = "0.45, 0.30, 0.15, 0.09999, 0.000001";
    document.getElementById("lint-min").value = 2;
    document.getElementById("lint-maxu16").value = 26214;
    renderLinter();
  });
  document.getElementById("lint-preset-fail").addEventListener("click", () => {
    document.getElementById("lint-uids").value = "1, 1, 300";
    document.getElementById("lint-weights").value = "0.6, -0.2, NaN";
    document.getElementById("lint-min").value = 4;
    renderLinter();
  });

  // Initial render
  updateTelemetry();
  applyAuditPreset("naive_subnet");
  renderAttackLab();
  renderYumaMatrixInputs();
  renderExplorer();
  renderLinter();
})();
