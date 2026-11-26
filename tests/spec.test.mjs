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
import {
  canonicalJson,
  normalizeStrictOrigin,
  inspectPayloadSafety,
  validateManifestPayload,
  signGrant,
  delegateGrant,
  verifyGrantChain,
  NonceRegistry,
  serializeCapabilityTree
} from "../grant-guard.js";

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

test("15. Built-in Stage-1 Conformance self-tester passes all 10 offline conformance gates", async () => {
  const runtime = new AgenticWebRuntime({ manifest, network, links });
  const report = await runtime.runConformanceChecks({ checkLiveHeaders: false });
  assert.equal(report.passed, 10);
  assert.equal(report.total, 10);
  assert.equal(report.allPassed, true);
});

test("16. inspectPeerManifest enforces consent gate and fetches approved peer manifest", async () => {
  const mockFetch = async () => ({
    ok: true,
    json: async () => ({
      brand: "Peer Demo",
      spec_profile: "worldwide-agentic-web-mvp-0.3",
      networks: [{ name: "peer_net", front_man: "peer_front", hocon: "./peer.network.json" }]
    })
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
    "grant-guard.js",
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

const TEST_SECRET = "opengrant-test-hmac-secret-v1";
const TEST_AUD = "https://alphonshhhomenicmtu.github.io";

test("19. Scoped capability grant attenuation succeeds when child strictly narrows parent", async () => {
  const now = 1_800_000_000;
  const root = await signGrant({
    jti: "root-19",
    iss: TEST_AUD,
    sub: "grant_concierge",
    aud: TEST_AUD,
    scopes: ["list_programs", "check_eligibility", "audit_milestone_budget"],
    nbf: now - 10,
    exp: now + 600,
    maxHours: 24,
    maxBudgetUsd: 10000,
    nonce: "nonce-root-19"
  }, TEST_SECRET);

  const child = await delegateGrant(root, {
    jti: "child-19",
    sub: "eligibility_verifier_agent",
    aud: TEST_AUD,
    scopes: ["check_eligibility"],
    exp: now + 120,
    maxHours: 8,
    maxBudgetUsd: 5000,
    nonce: "nonce-child-19"
  }, TEST_SECRET);

  const registry = new NonceRegistry();
  const res = await verifyGrantChain([root, child], {
    secret: TEST_SECRET,
    expectedAudience: TEST_AUD,
    requiredScope: "check_eligibility",
    nonceRegistry: registry,
    nowSeconds: now
  });
  assert.equal(res.valid, true);
  assert.equal(res.depth, 2);
});

test("20. Scope-escalation attack is rejected when child requests scope outside parent grant", async () => {
  const now = 1_800_000_000;
  const root = await signGrant({
    jti: "root-20",
    iss: TEST_AUD,
    sub: "grant_concierge",
    aud: TEST_AUD,
    scopes: ["list_programs", "check_eligibility"],
    exp: now + 600,
    nonce: "nonce-root-20"
  }, TEST_SECRET);

  await assert.rejects(
    () => delegateGrant(root, {
      jti: "child-20",
      sub: "attacker",
      aud: TEST_AUD,
      scopes: ["check_eligibility", "synthesize_proposal"],
      exp: now + 300,
      nonce: "nonce-child-20"
    }, TEST_SECRET),
    /Scope escalation rejected/
  );
});

test("21. Expiry-escalation and nbf-window-widening attacks are rejected during delegation", async () => {
  const now = 1_800_000_000;
  const root = await signGrant({
    jti: "root-21",
    iss: TEST_AUD,
    sub: "grant_concierge",
    aud: TEST_AUD,
    scopes: ["list_programs"],
    nbf: now,
    exp: now + 300,
    nonce: "nonce-root-21"
  }, TEST_SECRET);

  await assert.rejects(
    () => delegateGrant(root, {
      jti: "child-21a",
      sub: "agent",
      aud: TEST_AUD,
      scopes: ["list_programs"],
      exp: now + 900,
      nonce: "nonce-child-21a"
    }, TEST_SECRET),
    /Expiry escalation rejected/
  );

  await assert.rejects(
    () => delegateGrant(root, {
      jti: "child-21b",
      sub: "agent",
      aud: TEST_AUD,
      scopes: ["list_programs"],
      nbf: now - 60,
      exp: now + 100,
      nonce: "nonce-child-21b"
    }, TEST_SECRET),
    /Validity window escalation rejected/
  );
});

test("22. Budget and hours escalation attacks are rejected during delegation", async () => {
  const now = 1_800_000_000;
  const root = await signGrant({
    jti: "root-22",
    iss: TEST_AUD,
    sub: "grant_concierge",
    aud: TEST_AUD,
    scopes: ["audit_milestone_budget"],
    exp: now + 300,
    maxHours: 12,
    maxBudgetUsd: 5000,
    nonce: "nonce-root-22"
  }, TEST_SECRET);

  await assert.rejects(
    () => delegateGrant(root, {
      jti: "child-22a",
      sub: "auditor",
      aud: TEST_AUD,
      scopes: ["audit_milestone_budget"],
      exp: now + 100,
      maxHours: 20,
      nonce: "nonce-child-22a"
    }, TEST_SECRET),
    /Budget escalation rejected.*maxHours/
  );

  await assert.rejects(
    () => delegateGrant(root, {
      jti: "child-22b",
      sub: "auditor",
      aud: TEST_AUD,
      scopes: ["audit_milestone_budget"],
      exp: now + 100,
      maxBudgetUsd: 9000,
      nonce: "nonce-child-22b"
    }, TEST_SECRET),
    /Budget escalation rejected.*maxBudgetUsd/
  );
});

test("23. Cryptographic signature tampering is rejected on root and delegated grants", async () => {
  const now = 1_800_000_000;
  const root = await signGrant({
    jti: "root-23",
    iss: TEST_AUD,
    sub: "grant_concierge",
    aud: TEST_AUD,
    scopes: ["list_programs"],
    exp: now + 300,
    nonce: "nonce-root-23"
  }, TEST_SECRET);

  const tampered = { ...root, scopes: ["list_programs", "synthesize_proposal"] };
  const res = await verifyGrantChain(tampered, {
    secret: TEST_SECRET,
    expectedAudience: TEST_AUD,
    nowSeconds: now
  });
  assert.equal(res.valid, false);
  assert.match(res.reason, /Invalid cryptographic signature/);
});

test("24. Expired (exp <= now) and not-yet-valid (nbf > now) grants are rejected", async () => {
  const now = 1_800_000_000;
  const expired = await signGrant({
    jti: "exp-24",
    iss: TEST_AUD,
    sub: "agent",
    aud: TEST_AUD,
    scopes: ["list_programs"],
    exp: now - 1,
    nonce: "nonce-exp-24"
  }, TEST_SECRET);

  const future = await signGrant({
    jti: "nbf-24",
    iss: TEST_AUD,
    sub: "agent",
    aud: TEST_AUD,
    scopes: ["list_programs"],
    nbf: now + 60,
    exp: now + 300,
    nonce: "nonce-nbf-24"
  }, TEST_SECRET);

  const resExp = await verifyGrantChain(expired, { secret: TEST_SECRET, expectedAudience: TEST_AUD, nowSeconds: now });
  assert.equal(resExp.valid, false);
  assert.match(resExp.reason, /expired/);

  const resNbf = await verifyGrantChain(future, { secret: TEST_SECRET, expectedAudience: TEST_AUD, nowSeconds: now });
  assert.equal(resNbf.valid, false);
  assert.match(resNbf.reason, /not yet valid/);
});

test("25. Revoked parent or child grant invalidates the entire delegation chain", async () => {
  const now = 1_800_000_000;
  const root = await signGrant({
    jti: "root-25",
    iss: TEST_AUD,
    sub: "grant_concierge",
    aud: TEST_AUD,
    scopes: ["list_programs", "check_eligibility"],
    exp: now + 300,
    nonce: "nonce-root-25"
  }, TEST_SECRET);
  const child = await delegateGrant(root, {
    jti: "child-25",
    sub: "verifier",
    aud: TEST_AUD,
    scopes: ["check_eligibility"],
    exp: now + 150,
    nonce: "nonce-child-25"
  }, TEST_SECRET);

  const res = await verifyGrantChain([root, child], {
    secret: TEST_SECRET,
    expectedAudience: TEST_AUD,
    revokedIds: ["root-25"],
    nowSeconds: now
  });
  assert.equal(res.valid, false);
  assert.match(res.reason, /revoked/);
});

test("26. Cross-domain audience (aud) mismatch and userinfo URL spoofing are rejected", async () => {
  const now = 1_800_000_000;
  const grant = await signGrant({
    jti: "aud-26",
    iss: TEST_AUD,
    sub: "agent",
    aud: TEST_AUD,
    scopes: ["list_programs"],
    exp: now + 300,
    nonce: "nonce-aud-26"
  }, TEST_SECRET);

  const mismatch = await verifyGrantChain(grant, {
    secret: TEST_SECRET,
    expectedAudience: "https://evil.example.com",
    nowSeconds: now
  });
  assert.equal(mismatch.valid, false);
  assert.match(mismatch.reason, /Audience mismatch/);

  const spoofed = await verifyGrantChain(grant, {
    secret: TEST_SECRET,
    expectedAudience: "https://alphonshhhomenicmtu.github.io@evil.example.com",
    nowSeconds: now
  });
  assert.equal(spoofed.valid, false);
  assert.match(spoofed.reason, /userinfo/);
});

test("27. Replay protection rejects duplicate nonces and missing/short nonces", async () => {
  const now = 1_800_000_000;
  const grant = await signGrant({
    jti: "replay-27",
    iss: TEST_AUD,
    sub: "agent",
    aud: TEST_AUD,
    scopes: ["list_programs"],
    exp: now + 300,
    nonce: "unique-nonce-27"
  }, TEST_SECRET);

  const registry = new NonceRegistry();
  const first = await verifyGrantChain(grant, {
    secret: TEST_SECRET,
    expectedAudience: TEST_AUD,
    nonceRegistry: registry,
    nowSeconds: now
  });
  assert.equal(first.valid, true);

  const replay = await verifyGrantChain(grant, {
    secret: TEST_SECRET,
    expectedAudience: TEST_AUD,
    nonceRegistry: registry,
    nowSeconds: now
  });
  assert.equal(replay.valid, false);
  assert.match(replay.reason, /Replay detected/);

  const badNonce = registry.consume("short", now + 100, now);
  assert.equal(badNonce.ok, false);
});

test("28. Malformed manifest and JSON-LD fuzzing rejects prototype pollution, XSS, and bad spec_profile", () => {
  const protoPayload = JSON.parse('{"spec_profile":"worldwide-agentic-web-mvp-0.3","brand":"X","networks":[{"name":"n","front_man":"f","hocon":"./n.json"}],"__proto__":{"polluted":true}}');
  const protoRes = validateManifestPayload(protoPayload);
  assert.equal(protoRes.valid, false);
  assert.ok(protoRes.errors.some((e) => e.includes("prototype-pollution")));

  const xssManifest = {
    spec_profile: "worldwide-agentic-web-mvp-0.3",
    brand: "<script>alert(1)</script>",
    networks: [{ name: "n", front_man: "f", hocon: "./n.json" }]
  };
  const xssRes = validateManifestPayload(xssManifest);
  assert.equal(xssRes.valid, false);

  const badProfile = {
    spec_profile: "unknown-0.1",
    brand: "Test",
    networks: [{ name: "n", front_man: "f", hocon: "./n.json" }]
  };
  const profRes = validateManifestPayload(badProfile);
  assert.equal(profRes.valid, false);
});

test("29. Payload safety guard rejects non-finite numbers and excessive nesting depth", () => {
  const nanCheck = inspectPayloadSafety({ budget: Number.NaN });
  assert.equal(nanCheck.safe, false);

  let deep = { leaf: true };
  for (let i = 0; i < 20; i += 1) deep = { nested: deep };
  const depthCheck = inspectPayloadSafety(deep, { maxDepth: 12 });
  assert.equal(depthCheck.safe, false);
});

test("30. Deterministic capability tree serialization produces identical canonical JSON and SHA-256 digest", async () => {
  const now = 1_800_000_000;
  const g1 = await signGrant({
    jti: "tree-1",
    iss: TEST_AUD,
    sub: "concierge",
    aud: TEST_AUD,
    scopes: ["check_eligibility", "list_programs"],
    exp: now + 300,
    nonce: "nonce-tree-1"
  }, TEST_SECRET);

  const g1Reordered = {
    nonce: g1.nonce,
    exp: g1.exp,
    scopes: ["list_programs", "check_eligibility"],
    aud: TEST_AUD,
    sub: "concierge",
    iss: TEST_AUD,
    jti: "tree-1",
    sig: g1.sig
  };

  const t1 = await serializeCapabilityTree([g1]);
  const t2 = await serializeCapabilityTree([g1Reordered]);
  assert.equal(t1.canonical, t2.canonical);
  assert.equal(t1.digest, t2.digest);
  assert.equal(canonicalJson({ b: 2, a: 1 }), '{"a":1,"b":2}');
});

test("31. Peer policy rejects userinfo spoofing, non-http(s) schemes, and prioritizes deny_origins", () => {
  const state = createWorkspaceState({ shortlist: [], approvedPeers: ["https://worldwideagenticweb.org"] });
  const customManifest = {
    ...manifest,
    peer_policy: { mode: "allowlist", require_user_consent: true, deny_origins: ["https://worldwideagenticweb.org"] }
  };

  const denied = validatePeerOrigin("https://worldwideagenticweb.org", customManifest, state);
  assert.equal(denied.allowed, false);
  assert.match(denied.reason, /explicitly denied/);

  const userinfo = validatePeerOrigin("https://worldwideagenticweb.org@evil.com", manifest, state);
  assert.equal(userinfo.allowed, false);

  const jsScheme = validatePeerOrigin("javascript:alert(1)", manifest, state);
  assert.equal(jsScheme.allowed, false);
  assert.equal(normalizeStrictOrigin("https://worldwideagenticweb.org/").origin, "https://worldwideagenticweb.org");
});

test("32. inspectPeerManifest rejects peer returning malformed or injection-laden manifest", async () => {
  const evilFetch = async () => ({
    ok: true,
    json: async () => ({
      brand: "Evil<script>alert(1)</script>",
      spec_profile: "worldwide-agentic-web-mvp-0.3",
      networks: [{ name: "n", front_man: "f", hocon: "./n.json" }]
    })
  });
  const runtime = new AgenticWebRuntime({ manifest, network, links, fetchImpl: evilFetch });
  runtime.approvePeer("https://worldwideagenticweb.org");
  const res = await runtime.inspectPeerManifest("https://worldwideagenticweb.org");
  assert.equal(res.ok, false);
  assert.match(res.reason, /failed schema\/safety validation/);
});

test("33. BYOKRouter falls back cleanly on HTTP 401/429/500 and empty JSON responses", async () => {
  const http429Fetch = async () => ({ ok: false, status: 429 });
  const router429 = new BYOKRouter({ fetchImpl: http429Fetch });
  const r429 = await router429.synthesize({ provider: "otari", apiKey: "k", systemPrompt: "s", userPrompt: "u" });
  assert.equal(r429.usedLlm, false);
  assert.equal(r429.status, 429);

  const emptyFetch = async () => ({ ok: true, json: async () => ({}) });
  const routerEmpty = new BYOKRouter({ fetchImpl: emptyFetch });
  const rEmpty = await routerEmpty.synthesize({ provider: "anthropic", apiKey: "k", systemPrompt: "s", userPrompt: "u" });
  assert.equal(rEmpty.usedLlm, false);
  assert.match(rEmpty.reason, /Empty Anthropic/);
});

test("34. Stage-1 Conformance with checkLiveHeaders=true verifies HTTP 200 & ACAO header (11/11 PASS)", async () => {
  const mockLiveFetch = async () => ({
    ok: true,
    status: 200,
    headers: new Headers({ "access-control-allow-origin": "*" })
  });
  const runtime = new AgenticWebRuntime({ manifest, network, links, fetchImpl: mockLiveFetch });
  const report = await runtime.runConformanceChecks({ checkLiveHeaders: true });
  assert.equal(report.passed, 11);
  assert.equal(report.total, 11);
  assert.equal(report.allPassed, true);
  const httpGate = report.checks.find((c) => c.id === "http-manifest-reachable");
  assert.match(httpGate.detail, /ACAO=\*/);
});

test("35. Site actions handle unknown programId and non-finite inputs gracefully without throwing", () => {
  const unknownElig = check_eligibility({ programId: "non-existent", countryCode: "CN" });
  assert.equal(unknownElig.eligible, false);
  assert.match(unknownElig.reason, /Unknown program/);

  const unknownBudget = audit_milestone_budget({ programId: "non-existent" });
  assert.ok(unknownBudget.error);

  const unknownRubric = score_rubric({ programId: "non-existent" });
  assert.ok(unknownRubric.error);

  const state = createWorkspaceState();
  const unknownShortlist = shortlist_program(state, { programId: "non-existent" });
  assert.equal(unknownShortlist.ok, false);
});

test("36. All sample_queries declared in agent-manifest.json execute cleanly in offline mode", async () => {
  const runtime = new AgenticWebRuntime({ manifest, network, links });
  const queries = manifest.networks[0].sample_queries;
  assert.ok(queries.length >= 5);
  for (const q of queries) {
    const res = await runtime.runQuery(q);
    assert.equal(res.mode, "deterministic-local");
    assert.ok(typeof res.answer === "string" && res.answer.length > 10);
    assert.ok(Array.isArray(res.trace) && res.trace.length >= 2);
  }
});
