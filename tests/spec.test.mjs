import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  createWorkspaceState,
  list_programs,
  check_eligibility,
  audit_milestone_budget,
  score_rubric,
  synthesize_proposal,
  shortlist_program,
  get_workspace_state,
  validatePeerOrigin
} from "../site-actions.js";
import { AgenticWebRuntime, BYOKRouter, PROVIDER_PRESETS } from "../runtime.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(__dirname, "..");

const manifest = JSON.parse(fs.readFileSync(path.join(APP_DIR, "agent-manifest.json"), "utf8"));
const wellKnownManifest = JSON.parse(fs.readFileSync(path.join(APP_DIR, ".well-known", "agent-manifest.json"), "utf8"));
const network = JSON.parse(fs.readFileSync(path.join(APP_DIR, "grant_mesh.network.json"), "utf8"));
const links = JSON.parse(fs.readFileSync(path.join(APP_DIR, "links.json"), "utf8"));

test("1. agent-manifest.json strictly conforms to Open Agentic Web MVP 0.3 schema", () => {
  assert.equal(manifest.brand, "OpenGrant Mesh");
  assert.equal(manifest.spec_profile, "worldwide-agentic-web-mvp-0.3");
  assert.equal(manifest.license, "Apache-2.0");
  assert.ok(Array.isArray(manifest.networks) && manifest.networks.length >= 1);
  assert.equal(manifest.networks[0].name, "grant_mesh");
  assert.equal(manifest.networks[0].front_man, "grant_concierge");
  assert.equal(manifest.networks[0].hocon, "./grant_mesh.network.json");
  assert.equal(manifest.llm_router.base_url, "https://api.otari.ai/api/v1");
  assert.equal(manifest.deployment.mode, "static");
  assert.equal(manifest.deployment.self_contained_runtime, true);
  assert.equal(manifest.deployment.direct_byok, true);
  assert.equal(manifest.peer_policy.mode, "allowlist");
  assert.equal(manifest.peer_policy.require_user_consent, true);
});

test("2. .well-known/agent-manifest.json and links.json reference valid manifest & network", () => {
  assert.equal(wellKnownManifest.spec_profile, "worldwide-agentic-web-mvp-0.3");
  assert.equal(wellKnownManifest.manifest, "../agent-manifest.json");
  assert.equal(links.protocol, "nsdeploy-link/v1");
  assert.equal(links.exports[0].network, "grant_mesh");
  assert.equal(links.exports[0].front_man, "grant_concierge");
});

test("3. grant_mesh.network.json defines valid neuro-san-network-json graph and 4-agent DAG", () => {
  assert.equal(network.format, "neuro-san-network-json");
  assert.equal(network.front_man, "grant_concierge");
  assert.equal(network.agents.grant_concierge.allow_to_front, true);
  for (const agentName of [
    "grant_discovery_agent",
    "eligibility_verifier_agent",
    "milestone_budget_auditor_agent",
    "proposal_synthesizer_agent",
    "peer_federation_broker"
  ]) {
    assert.ok(network.agents[agentName], `Missing agent: ${agentName}`);
    assert.ok(typeof network.agents[agentName].instructions === "string");
    assert.ok(Array.isArray(network.agents[agentName].tools) && network.agents[agentName].tools.length > 0);
  }
});

test("4. all tools referenced in grant_mesh.network.json resolve to agents or manifest.actions.agentTools", () => {
  const validTargets = new Set([
    ...Object.keys(network.agents),
    ...manifest.actions.agentTools
  ]);
  for (const [agentName, def] of Object.entries(network.agents)) {
    for (const tool of def.tools) {
      assert.ok(validTargets.has(tool), `Unresolved tool '${tool}' on agent '${agentName}'`);
    }
  }
});

test("5. Grant Discovery Agent filters and sorts programs by minCashUsd and tag", () => {
  const all = list_programs({ minCashUsd: 5000 });
  assert.ok(all.length >= 4);
  assert.ok(all[0].cashPoolUsd >= all[1].cashPoolUsd);

  const byokTagged = list_programs({ tag: "byok" });
  assert.ok(byokTagged.some((p) => p.id === "open-agentic-web"));
});

test("6. Eligibility Verifier confirms China eligible and Brazil/Russia/minor excluded for Open Agentic Web", () => {
  const cn = check_eligibility({ programId: "open-agentic-web", countryCode: "CN", isAgeOfMajority: true });
  assert.equal(cn.eligible, true);
  assert.ok(cn.payoutRails.includes("PayPal"));

  const br = check_eligibility({ programId: "open-agentic-web", countryCode: "BR", isAgeOfMajority: true });
  assert.equal(br.eligible, false);

  const ru = check_eligibility({ programId: "open-agentic-web", countryCode: "ru", isAgeOfMajority: true });
  assert.equal(ru.eligible, false);

  const minor = check_eligibility({ programId: "open-agentic-web", countryCode: "CN", isAgeOfMajority: false });
  assert.equal(minor.eligible, false);
});

test("7. Milestone Budget Auditor computes EV/hr and 100% milestone allocation", () => {
  const audit = audit_milestone_budget({ programId: "open-agentic-web", estimatedHours: 12 });
  assert.equal(audit.estimatedHours, 12);
  assert.ok(audit.evPerHourUsd > 0);
  const totalPct = audit.milestones.reduce((acc, m) => acc + m.sharePct, 0);
  assert.equal(totalPct, 100);
});

test("8. Rubric Strategist computes equal 25% weighted score and clamps out-of-range inputs", () => {
  const res = score_rubric({
    programId: "open-agentic-web",
    scores: {
      "Technological Implementation": 9,
      "Design": 8,
      "Potential Impact": 9,
      "Quality of the Idea": 10
    }
  });
  assert.equal(res.totalScoreOutOf10, 9);
  assert.equal(res.breakdown.length, 4);

  const clamped = score_rubric({
    programId: "open-agentic-web",
    scores: { "Technological Implementation": 99, "Design": -5 }
  });
  assert.equal(clamped.breakdown[0].scoreOutOf10, 10);
  assert.equal(clamped.breakdown[1].scoreOutOf10, 0);
});

test("9. Proposal Synthesizer generates complete brief with checklist and milestones", () => {
  const brief = synthesize_proposal({ programId: "open-agentic-web", countryCode: "CN", estimatedHours: 12 });
  assert.equal(brief.eligibilityStatus, "ELIGIBLE");
  assert.equal(brief.milestones.length, 3);
  assert.ok(brief.requirementsChecklist.length >= 4);
});

test("10. Peer policy enforces allowlist, deny_origins, and explicit visitor consent", () => {
  const state = createWorkspaceState();
  const unlisted = validatePeerOrigin("https://evil.example.com", manifest, state);
  assert.equal(unlisted.allowed, false);

  const needsConsent = validatePeerOrigin("https://worldwideagenticweb.org", manifest, state);
  assert.equal(needsConsent.allowed, false);
  assert.equal(needsConsent.needsConsent, true);

  state.approvedPeers.push("https://worldwideagenticweb.org");
  const approved = validatePeerOrigin("https://worldwideagenticweb.org", manifest, state);
  assert.equal(approved.allowed, true);
});

test("11. Multi-Agent DAG Pipeline executes all 4 specialist agents in deterministic offline mode", async () => {
  const runtime = new AgenticWebRuntime({ manifest, network, links });
  const res = await runtime.runPipeline({
    query: "Run full multi-agent pipeline",
    programId: "open-agentic-web",
    countryCode: "CN",
    estimatedHours: 12
  });
  assert.equal(res.mode, "deterministic-local");
  assert.equal(res.provider, "demo");
  const agentsInTrace = res.trace.map((t) => t.agent);
  assert.ok(agentsInTrace.includes("grant_concierge"));
  assert.ok(agentsInTrace.includes("grant_discovery_agent"));
  assert.ok(agentsInTrace.includes("eligibility_verifier_agent"));
  assert.ok(agentsInTrace.includes("milestone_budget_auditor_agent"));
  assert.ok(agentsInTrace.includes("proposal_synthesizer_agent"));
  assert.match(res.answer, /OpenGrant Mesh Multi-Agent DAG Report/);
});

test("12. Targeted query routing dispatches to eligibility, budget, rubric, discovery, and shortlist", async () => {
  const runtime = new AgenticWebRuntime({ manifest, network, links });
  const q1 = await runtime.runQuery("Am I eligible from China?");
  assert.match(q1.answer, /ELIGIBLE/);

  const q2 = await runtime.runQuery("Audit milestone budget");
  assert.ok(Array.isArray(q2.toolResult.milestones));

  const q3 = await runtime.runQuery("List programs >= $5,000");
  assert.ok(Array.isArray(q3.toolResult) && q3.toolResult.length >= 4);

  const added = shortlist_program(runtime.state, { programId: "mozilla-otari-builders" });
  assert.equal(added.ok, true);
  assert.ok(get_workspace_state(runtime.state).shortlist.includes("mozilla-otari-builders"));
});

test("13. BYOKRouter supports OpenAI/Otari, Gemini, Anthropic, and Ollama protocols with mock fetch", async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, headers: init.headers });
    if (url.includes("generativelanguage.googleapis.com")) {
      return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: "Gemini OK" }] } }] }) };
    }
    if (url.includes("api.anthropic.com")) {
      return { ok: true, json: async () => ({ content: [{ text: "Anthropic OK" }] }) };
    }
    if (url.includes("/api/chat")) {
      return { ok: true, json: async () => ({ message: { content: "Ollama OK" } }) };
    }
    return { ok: true, json: async () => ({ choices: [{ message: { content: "OpenAI OK" } }] }) };
  };

  const router = new BYOKRouter({ fetchImpl: mockFetch });
  const rOpenai = await router.synthesize({ provider: "openai", apiKey: "test-key", systemPrompt: "sys", userPrompt: "usr" });
  const rGemini = await router.synthesize({ provider: "gemini", apiKey: "test-key", systemPrompt: "sys", userPrompt: "usr" });
  const rAnthropic = await router.synthesize({ provider: "anthropic", apiKey: "test-key", systemPrompt: "sys", userPrompt: "usr" });
  const rOllama = await router.synthesize({ provider: "ollama", systemPrompt: "sys", userPrompt: "usr" });

  assert.equal(rOpenai.text, "OpenAI OK");
  assert.equal(rGemini.text, "Gemini OK");
  assert.equal(rAnthropic.text, "Anthropic OK");
  assert.equal(rOllama.text, "Ollama OK");
  assert.equal(calls.length, 4);
  assert.ok(PROVIDER_PRESETS.otari.baseUrl.includes("api.otari.ai"));
});

test("14. BYOKRouter gracefully falls back to deterministic local mode on HTTP error or network failure", async () => {
  const failingFetch = async () => {
    throw new Error("Simulated CORS or offline network error");
  };
  const runtime = new AgenticWebRuntime({ manifest, network, links, fetchImpl: failingFetch });
  const res = await runtime.runPipeline({
    provider: "openai",
    apiKey: "test-key",
    programId: "open-agentic-web",
    countryCode: "CN"
  });
  assert.equal(res.mode, "deterministic-local");
  assert.ok(res.trace.some((t) => t.action === "byok_fallback"));
  assert.match(res.answer, /ELIGIBLE/);
});

test("15. Built-in Stage-1 Conformance self-tester passes all 7 offline conformance gates", async () => {
  const runtime = new AgenticWebRuntime({ manifest, network, links });
  const report = await runtime.runConformanceChecks({ checkLiveHeaders: false });
  assert.equal(report.passed, 7);
  assert.equal(report.total, 7);
  assert.equal(report.allPassed, true);
});

test("16. inspectPeerManifest enforces consent gate and fetches approved peer manifest", async () => {
  const mockFetch = async () => ({
    ok: true,
    json: async () => ({ brand: "Peer Demo", networks: [{ name: "peer_net" }] })
  });
  const runtime = new AgenticWebRuntime({ manifest, network, links, fetchImpl: mockFetch });
  const before = await runtime.inspectPeerManifest("https://worldwideagenticweb.org");
  assert.equal(before.ok, false);
  assert.equal(before.needsConsent, true);

  runtime.approvePeer("https://worldwideagenticweb.org");
  const after = await runtime.inspectPeerManifest("https://worldwideagenticweb.org");
  assert.equal(after.ok, true);
  assert.equal(after.brand, "Peer Demo");
});

test("17. index.html includes inline SVG favicon and zero external CDN script/font dependencies", () => {
  const html = fs.readFileSync(path.join(APP_DIR, "index.html"), "utf8");
  assert.match(html, /rel="icon" type="image\/svg\+xml" href="data:image\/svg\+xml/);
  assert.match(html, /rel="agent-manifest" href="\.\/agent-manifest\.json"/);
  assert.equal(/https?:\/\/fonts\.googleapis|cdn\.jsdelivr|unpkg\.com/.test(html), false);
});

test("18. all app source files contain zero CJK characters and zero hardcoded secret patterns", () => {
  const files = [
    "README.md",
    "package.json",
    "agent-manifest.json",
    ".well-known/agent-manifest.json",
    "grant_mesh.network.json",
    "links.json",
    "index.html",
    "styles.css",
    "site-actions.js",
    "runtime.js",
    "app.js",
    "tests/spec.test.mjs"
  ];
  const cjkRegex = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/;
  const secretRegex = new RegExp(`(sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|AKIA[0-9A-Z]{16}|${["BEGIN", "PRIVATE", "KEY"].join(" ")})`);

  for (const rel of files) {
    const content = fs.readFileSync(path.join(APP_DIR, rel), "utf8");
    assert.equal(cjkRegex.test(content), false, `CJK character found in ${rel}`);
    assert.equal(secretRegex.test(content), false, `Secret pattern found in ${rel}`);
  }
});
