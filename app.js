import { AgenticWebRuntime, PROVIDER_PRESETS } from "./runtime.js";

function highlightDagNodes(trace) {
  const activeAgents = new Set((trace || []).map((t) => t.agent));
  document.querySelectorAll(".dag-node").forEach((node) => {
    const agent = node.getAttribute("data-agent");
    node.classList.toggle("active", activeAgents.has(agent));
  });
}

function renderConformance(report) {
  const summaryEl = document.getElementById("conformance-summary");
  const listEl = document.getElementById("conformance-list");
  summaryEl.textContent = `${report.passed} / ${report.total} PASSED`;
  listEl.innerHTML = "";
  for (const c of report.checks) {
    const row = document.createElement("div");
    row.className = "conformance-item";
    const left = document.createElement("div");
    const title = document.createElement("span");
    title.textContent = c.name;
    const detail = document.createElement("span");
    detail.className = "conformance-detail";
    detail.textContent = c.detail;
    left.appendChild(title);
    left.appendChild(detail);

    const status = document.createElement("span");
    status.className = c.pass ? "status-pass" : "status-fail";
    status.textContent = c.pass ? "PASS" : "FAIL";

    row.appendChild(left);
    row.appendChild(status);
    listEl.appendChild(row);
  }
}

async function boot() {
  const [manifestRes, networkRes, linksRes] = await Promise.all([
    fetch("./agent-manifest.json"),
    fetch("./grant_mesh.network.json"),
    fetch("./links.json")
  ]);
  const manifest = await manifestRes.json();
  const network = await networkRes.json();
  const links = await linksRes.json();
  const runtime = new AgenticWebRuntime({ manifest, network, links });

  const samplesEl = document.getElementById("sample-queries");
  const queryInput = document.getElementById("query-input");
  const outputEl = document.getElementById("agent-output");
  const traceEl = document.getElementById("trace-output");
  const badgeEl = document.getElementById("runtime-mode-badge");
  const peerOutputEl = document.getElementById("peer-output");

  const providerSelect = document.getElementById("router-provider");
  const routerUrlInput = document.getElementById("router-url");
  const routerModelInput = document.getElementById("router-model");

  providerSelect.addEventListener("change", () => {
    const preset = PROVIDER_PRESETS[providerSelect.value] || PROVIDER_PRESETS.demo;
    routerUrlInput.value = preset.baseUrl;
    routerModelInput.value = preset.defaultModel;
  });

  const samples = manifest.networks?.[0]?.sample_queries || [];
  for (const q of samples) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sample-chip";
    btn.textContent = q;
    btn.addEventListener("click", () => {
      queryInput.value = q;
      document.getElementById("query-form").requestSubmit();
    });
    samplesEl.appendChild(btn);
  }

  async function executeQuery() {
    const programId = document.getElementById("program-select").value;
    const countryCode = document.getElementById("country-select").value;
    const estimatedHours = Number(document.getElementById("hours-input").value) || 12;
    const provider = providerSelect.value;
    const routerUrl = routerUrlInput.value.trim();
    const model = routerModelInput.value.trim();
    const apiKey = document.getElementById("router-key").value.trim();

    outputEl.textContent = "Running multi-agent browser runtime...";
    const result = await runtime.runQuery(queryInput.value, {
      programId,
      countryCode,
      estimatedHours,
      provider,
      routerUrl,
      model,
      apiKey
    });

    badgeEl.textContent = result.mode === "byok-llm"
      ? `BYOK LLM Active (${result.provider})`
      : "Offline Demo Mode (No Key)";
    outputEl.textContent = result.answer;
    traceEl.textContent = JSON.stringify(result.trace, null, 2);
    highlightDagNodes(result.trace);
  }

  document.getElementById("query-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    await executeQuery();
  });

  async function runConformance() {
    const report = await runtime.runConformanceChecks({ checkLiveHeaders: true });
    renderConformance(report);
  }

  document.getElementById("run-conformance-top").addEventListener("click", runConformance);

  document.getElementById("check-peer-btn").addEventListener("click", async () => {
    const origin = document.getElementById("peer-origin").value.trim();
    let res = await runtime.inspectPeerManifest(origin);
    if (res.needsConsent) {
      const approved = window.confirm(`Allow OpenGrant Mesh to fetch ${origin}/agent-manifest.json? Your API key will NOT be shared.`);
      if (approved) {
        runtime.approvePeer(origin);
        res = await runtime.inspectPeerManifest(origin);
      }
    }
    peerOutputEl.textContent = JSON.stringify(res, null, 2);
  });

  // Auto-run conformance self-tester and initial DAG pipeline on load for instant out-of-the-box experience
  await Promise.all([runConformance(), executeQuery()]);
}

boot().catch((err) => {
  console.error("Failed to boot OpenGrant Mesh:", err);
});
