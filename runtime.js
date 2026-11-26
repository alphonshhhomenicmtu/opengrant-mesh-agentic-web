/**
 * OpenGrant Mesh — Browser-Side Open Agentic Web Runtime
 * Conforms to Worldwide Agentic Web MVP Profile 0.3
 * Licensed under the Apache License, Version 2.0
 */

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
} from "./site-actions.js";
import {
  validateManifestPayload,
  signGrant,
  delegateGrant,
  verifyGrantChain,
  NonceRegistry,
  serializeCapabilityTree
} from "./grant-guard.js";

export const PROVIDER_PRESETS = {
  demo: {
    label: "Offline Demo Mode (Zero API Key)",
    baseUrl: "",
    defaultModel: "deterministic-dag-v1",
    protocol: "offline-deterministic"
  },
  otari: {
    label: "Mozilla Otari (OpenAI-Compatible)",
    baseUrl: "https://api.otari.ai/api/v1",
    defaultModel: "gpt-4o-mini",
    protocol: "openai-chat-completions"
  },
  openai: {
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    protocol: "openai-chat-completions"
  },
  gemini: {
    label: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    defaultModel: "gemini-2.5-flash",
    protocol: "gemini-generate-content"
  },
  anthropic: {
    label: "Anthropic Claude",
    baseUrl: "https://api.anthropic.com/v1",
    defaultModel: "claude-3-5-sonnet-latest",
    protocol: "anthropic-messages"
  },
  ollama: {
    label: "Local Ollama",
    baseUrl: "http://localhost:11434",
    defaultModel: "llama3.2",
    protocol: "ollama-chat"
  }
};

export class BYOKRouter {
  constructor({ fetchImpl = globalThis.fetch } = {}) {
    this.fetchImpl = fetchImpl === globalThis.fetch && typeof globalThis.fetch === "function"
      ? globalThis.fetch.bind(globalThis)
      : fetchImpl;
  }

  async synthesize({ provider = "demo", routerUrl = "", apiKey = "", model = "", systemPrompt, userPrompt }) {
    const chosenProvider = String(provider || "demo").toLowerCase();
    if (chosenProvider === "demo" || (!apiKey && chosenProvider !== "ollama")) {
      return { usedLlm: false, reason: "Offline Demo Mode active (zero API key required)." };
    }
    if (typeof this.fetchImpl !== "function") {
      return { usedLlm: false, reason: "Fetch API unavailable in current environment." };
    }

    const preset = PROVIDER_PRESETS[chosenProvider] || PROVIDER_PRESETS.openai;
    const baseUrl = (routerUrl || preset.baseUrl).replace(/\/$/, "");
    const chosenModel = model || preset.defaultModel;

    try {
      if (chosenProvider === "gemini") {
        const endpoint = `${baseUrl}/models/${encodeURIComponent(chosenModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const resp = await this.fetchImpl(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts: [{ text: userPrompt }] }]
          })
        });
        if (!resp.ok) return { usedLlm: false, status: resp.status, reason: `Gemini HTTP ${resp.status}` };
        const data = await resp.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        return text ? { usedLlm: true, provider: chosenProvider, model: chosenModel, text } : { usedLlm: false, reason: "Empty Gemini response" };
      }

      if (chosenProvider === "anthropic") {
        const endpoint = `${baseUrl}/messages`;
        const resp = await this.fetchImpl(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
            "anthropic-dangerous-direct-browser-access": "true"
          },
          body: JSON.stringify({
            model: chosenModel,
            max_tokens: 700,
            system: systemPrompt,
            messages: [{ role: "user", content: userPrompt }]
          })
        });
        if (!resp.ok) return { usedLlm: false, status: resp.status, reason: `Anthropic HTTP ${resp.status}` };
        const data = await resp.json();
        const text = data?.content?.[0]?.text;
        return text ? { usedLlm: true, provider: chosenProvider, model: chosenModel, text } : { usedLlm: false, reason: "Empty Anthropic response" };
      }

      if (chosenProvider === "ollama") {
        const endpoint = `${baseUrl}/api/chat`;
        const resp = await this.fetchImpl(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: chosenModel,
            stream: false,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userPrompt }
            ]
          })
        });
        if (!resp.ok) return { usedLlm: false, status: resp.status, reason: `Ollama HTTP ${resp.status}` };
        const data = await resp.json();
        const text = data?.message?.content;
        return text ? { usedLlm: true, provider: chosenProvider, model: chosenModel, text } : { usedLlm: false, reason: "Empty Ollama response" };
      }

      // OpenAI / Mozilla Otari / OpenAI-compatible
      const endpoint = `${baseUrl}/chat/completions`;
      const resp = await this.fetchImpl(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: chosenModel,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt }
          ]
        })
      });
      if (!resp.ok) return { usedLlm: false, status: resp.status, reason: `Router HTTP ${resp.status}` };
      const data = await resp.json();
      const text = data?.choices?.[0]?.message?.content;
      return text ? { usedLlm: true, provider: chosenProvider, model: chosenModel, text } : { usedLlm: false, reason: "Empty OpenAI-compatible response" };
    } catch (err) {
      return { usedLlm: false, reason: err.message };
    }
  }
}

export class AgenticWebRuntime {
  constructor({ manifest, network, links = null, state = createWorkspaceState(), fetchImpl = globalThis.fetch } = {}) {
    this.manifest = manifest;
    this.network = network;
    this.links = links;
    this.state = state;
    this.fetchImpl = fetchImpl === globalThis.fetch && typeof globalThis.fetch === "function"
      ? globalThis.fetch.bind(globalThis)
      : fetchImpl;
    this.router = new BYOKRouter({ fetchImpl: this.fetchImpl });
  }

  /**
   * Executes the full 4-agent DAG pipeline:
   * grant_discovery_agent -> eligibility_verifier_agent -> milestone_budget_auditor_agent -> proposal_synthesizer_agent
   */
  async runPipeline({
    query = "Run full multi-agent pipeline",
    programId = "open-agentic-web",
    countryCode = "CN",
    estimatedHours = 12,
    provider = "demo",
    routerUrl = "",
    apiKey = "",
    model = ""
  } = {}) {
    const trace = [];
    const frontAgent = this.network?.front_man || "grant_concierge";
    trace.push({ agent: frontAgent, action: "orchestrate_dag", input: { query, programId, countryCode, estimatedHours } });

    // Step 1: Grant Discovery Agent
    const discovered = list_programs({ minCashUsd: 5000 });
    trace.push({
      agent: "grant_discovery_agent",
      action: "list_programs",
      status: "completed",
      output: { matchCount: discovered.length, topProgram: discovered[0]?.id }
    });

    // Step 2: Eligibility Verifier Agent
    const eligibility = check_eligibility({ programId, countryCode, isAgeOfMajority: true });
    trace.push({
      agent: "eligibility_verifier_agent",
      action: "check_eligibility",
      status: "completed",
      output: eligibility
    });

    // Step 3: Milestone Budget Auditor Agent
    const budget = audit_milestone_budget({ programId, estimatedHours });
    const rubric = score_rubric({ programId });
    trace.push({
      agent: "milestone_budget_auditor_agent",
      action: "audit_milestone_budget_and_rubric",
      status: "completed",
      output: { evPerHourUsd: budget.evPerHourUsd, rubricScoreOutOf10: rubric.totalScoreOutOf10, milestones: budget.milestones.length }
    });

    // Step 4: Proposal Synthesizer Agent
    const proposal = synthesize_proposal({ programId, countryCode, estimatedHours });
    shortlist_program(this.state, { programId });
    trace.push({
      agent: "proposal_synthesizer_agent",
      action: "synthesize_proposal",
      status: "completed",
      output: { programId: proposal.programId, eligibilityStatus: proposal.eligibilityStatus, evPerHourUsd: proposal.evPerHourUsd }
    });

    const toolResult = { discovered, eligibility, budget, rubric, proposal };

    // Optional BYOK LLM synthesis
    const effectiveProvider = apiKey && provider === "demo" ? "otari" : provider;
    const llmRes = await this.router.synthesize({
      provider: effectiveProvider,
      routerUrl: routerUrl || this.manifest?.llm_router?.base_url || "",
      apiKey,
      model: model || this.network?.llm_config?.model_name || "",
      systemPrompt: this.network?.agents?.[frontAgent]?.instructions || "Summarize the multi-agent grant audit.",
      userPrompt: `Query: ${query}\nVerified Multi-Agent DAG Output:\n${JSON.stringify(proposal, null, 2)}`
    });

    if (llmRes.usedLlm) {
      trace.push({ agent: frontAgent, action: "byok_llm_synthesis", provider: llmRes.provider, model: llmRes.model });
      return { mode: "byok-llm", provider: llmRes.provider, answer: llmRes.text, toolResult, trace };
    }

    if (apiKey || effectiveProvider === "ollama") {
      trace.push({ agent: frontAgent, action: "byok_fallback", provider: effectiveProvider, reason: llmRes.reason });
    }

    return {
      mode: "deterministic-local",
      provider: "demo",
      answer: this.formatPipelineAnswer(toolResult),
      toolResult,
      trace
    };
  }

  /**
   * Executes a user query through the browser runtime.
   * Routes either full DAG pipeline or targeted specialist agent.
   */
  async runQuery(query, {
    programId = "open-agentic-web",
    countryCode = "CN",
    estimatedHours = 12,
    provider = "demo",
    routerUrl = "",
    apiKey = "",
    model = ""
  } = {}) {
    const q = String(query || "").toLowerCase();
    if (q.includes("pipeline") || q.includes("full") || q.includes("synthesize") || q.includes("proposal")) {
      return this.runPipeline({ query, programId, countryCode, estimatedHours, provider, routerUrl, apiKey, model });
    }

    const trace = [];
    const frontAgent = this.network?.front_man || "grant_concierge";
    trace.push({ agent: frontAgent, action: "route_query", input: query });

    let toolResult;
    let specialist = "eligibility_verifier_agent";

    if (q.includes("budget") || q.includes("milestone") || q.includes("ev")) {
      specialist = "milestone_budget_auditor_agent";
      toolResult = audit_milestone_budget({ programId, estimatedHours });
      trace.push({ agent: specialist, action: "audit_milestone_budget", output: toolResult });
    } else if (q.includes("rubric") || q.includes("score") || q.includes("weight")) {
      specialist = "milestone_budget_auditor_agent";
      toolResult = score_rubric({ programId });
      trace.push({ agent: specialist, action: "score_rubric", output: toolResult });
    } else if (q.includes("shortlist") || q.includes("save") || q.includes("export")) {
      specialist = "proposal_synthesizer_agent";
      toolResult = shortlist_program(this.state, { programId });
      trace.push({ agent: specialist, action: "shortlist_program", output: toolResult });
    } else if (q.includes("list") || q.includes("compare") || q.includes("programs") || q.includes("discover")) {
      specialist = "grant_discovery_agent";
      toolResult = list_programs({ minCashUsd: 5000 });
      trace.push({ agent: specialist, action: "list_programs", output: toolResult });
    } else {
      const countryMatch = q.match(/\b(cn|us|sg|de|jp|gb|br|ru|china|united states|brazil|russia)\b/i);
      const map = { china: "CN", "united states": "US", brazil: "BR", russia: "RU" };
      const rawCode = countryMatch ? countryMatch[1].toLowerCase() : countryCode;
      const resolvedCountry = map[rawCode] || rawCode.toUpperCase();
      toolResult = check_eligibility({ programId, countryCode: resolvedCountry });
      trace.push({ agent: specialist, action: "check_eligibility", output: toolResult });
    }

    const effectiveProvider = apiKey && provider === "demo" ? "otari" : provider;
    const llmRes = await this.router.synthesize({
      provider: effectiveProvider,
      routerUrl: routerUrl || this.manifest?.llm_router?.base_url || "",
      apiKey,
      model: model || this.network?.llm_config?.model_name || "",
      systemPrompt: this.network?.agents?.[frontAgent]?.instructions || "Summarize the tool output concisely.",
      userPrompt: `Query: ${query}\nVerified tool output: ${JSON.stringify(toolResult)}`
    });

    if (llmRes.usedLlm) {
      trace.push({ agent: frontAgent, action: "byok_llm_synthesis", provider: llmRes.provider, model: llmRes.model });
      return { mode: "byok-llm", provider: llmRes.provider, answer: llmRes.text, toolResult, trace };
    }

    if (apiKey || effectiveProvider === "ollama") {
      trace.push({ agent: frontAgent, action: "byok_fallback", provider: effectiveProvider, reason: llmRes.reason });
    }

    return {
      mode: "deterministic-local",
      provider: "demo",
      answer: this.formatDeterministicAnswer(specialist, toolResult),
      toolResult,
      trace
    };
  }

  formatPipelineAnswer({ discovered, eligibility, budget, rubric, proposal }) {
    const lines = [
      `=== OpenGrant Mesh Multi-Agent DAG Report ===`,
      `[1. Grant Discovery Agent] Indexed ${discovered.length} active programs >= $5,000 (Top pool: $${discovered[0]?.cashPoolUsd.toLocaleString()}).`,
      `[2. Eligibility Verifier Agent] ${eligibility.programName} (${eligibility.countryCode}): ${eligibility.eligible ? "ELIGIBLE" : "NOT ELIGIBLE"} — ${eligibility.reason}`,
      eligibility.eligible ? `    Payout Rails: ${eligibility.payoutRails.join(", ")} | Tax Form: ${eligibility.taxForm}` : "",
      `[3. Milestone Budget Auditor Agent] Rubric: ${rubric.totalScoreOutOf10}/10 | Expected Cash: $${budget.expectedCashUsd} | EV/hr: $${budget.evPerHourUsd}/hr (${budget.riskRating})`,
      ...budget.milestones.map((m) => `    - ${m.phase}: ${m.sharePct}% (${m.hoursAllocated}h) -> ${m.deliverable}`),
      `[4. Proposal Synthesizer Agent] Status: ${proposal.eligibilityStatus} | Checklist items: ${proposal.requirementsChecklist.length} | Shortlist updated.`
    ];
    return lines.filter(Boolean).join("\n");
  }

  formatDeterministicAnswer(specialist, toolResult) {
    if (Array.isArray(toolResult)) {
      return `Found ${toolResult.length} matching programs >= $5,000:\n` +
        toolResult.map((p) => `- ${p.name} (${p.platform}): $${p.cashPoolUsd.toLocaleString()} cash, due ${p.deadline}`).join("\n");
    }
    if (toolResult && typeof toolResult.eligible === "boolean") {
      return `[${specialist}] ${toolResult.programName} (${toolResult.countryCode}): ${toolResult.eligible ? "ELIGIBLE" : "NOT ELIGIBLE"} — ${toolResult.reason}` +
        (toolResult.eligible ? ` Payout rails: ${toolResult.payoutRails.join(", ")}.` : "");
    }
    if (toolResult && Array.isArray(toolResult.milestones)) {
      return `[${specialist}] ${toolResult.programName} Budget Audit: $${toolResult.evPerHourUsd}/hr EV (${toolResult.riskRating})\n` +
        toolResult.milestones.map((m) => `- ${m.phase}: ${m.sharePct}% (${m.hoursAllocated}h)`).join("\n");
    }
    if (toolResult && Array.isArray(toolResult.breakdown)) {
      return `[${specialist}] ${toolResult.programName} Rubric Score: ${toolResult.totalScoreOutOf10}/10\n` +
        toolResult.breakdown.map((b) => `- ${b.criterion} (${Math.round(b.weight * 100)}%): ${b.scoreOutOf10}/10`).join("\n");
    }
    if (toolResult && Array.isArray(toolResult.shortlist)) {
      return `Updated shortlist: ${toolResult.shortlist.join(", ")}`;
    }
    return JSON.stringify(toolResult, null, 2);
  }

  /**
   * Runs MVP Profile 0.3 Stage-1 Conformance self-checks in the browser or Node test suite.
   */
  async runConformanceChecks({ checkLiveHeaders = false } = {}) {
    const checks = [];
    const m = this.manifest || {};
    const n = this.network || {};

    checks.push({
      id: "manifest-profile",
      name: "agent-manifest.json spec_profile === worldwide-agentic-web-mvp-0.3",
      pass: m.spec_profile === "worldwide-agentic-web-mvp-0.3" && Boolean(m.brand),
      detail: `brand=${m.brand || "missing"}, profile=${m.spec_profile || "missing"}`
    });

    const netEntry = Array.isArray(m.networks) ? m.networks[0] : null;
    checks.push({
      id: "manifest-network-index",
      name: "Manifest indexes >= 1 resolved *.network.json with front_man",
      pass: Boolean(netEntry?.name && netEntry?.front_man && netEntry?.hocon),
      detail: netEntry ? `${netEntry.name} -> ${netEntry.front_man} (${netEntry.hocon})` : "No networks indexed"
    });

    const frontAgent = n.agents?.[n.front_man];
    const specialistNames = ["grant_discovery_agent", "eligibility_verifier_agent", "milestone_budget_auditor_agent", "proposal_synthesizer_agent"];
    const allSpecialistsExist = specialistNames.every((name) => Boolean(n.agents?.[name]));
    checks.push({
      id: "network-dag-integrity",
      name: "Network JSON defines front_man (allow_to_front) and 4-agent DAG",
      pass: n.format === "neuro-san-network-json" && Boolean(frontAgent?.allow_to_front) && allSpecialistsExist,
      detail: `front_man=${n.front_man}, agents=${Object.keys(n.agents || {}).length}`
    });

    const providers = m.llm_router?.supported_providers || [];
    checks.push({
      id: "byok-router-config",
      name: "BYOK LLM Router configured (direct_byok + multi-provider + offline demo)",
      pass: Boolean(m.deployment?.direct_byok) && ["demo", "openai", "gemini", "anthropic", "ollama"].every((p) => providers.includes(p)),
      detail: `providers=${providers.join(", ")}`
    });

    checks.push({
      id: "static-self-contained",
      name: "Browser-side self_contained_runtime === true (no server agent required)",
      pass: m.deployment?.mode === "static" && m.deployment?.self_contained_runtime === true,
      detail: `mode=${m.deployment?.mode}, self_contained=${m.deployment?.self_contained_runtime}`
    });

    const testState = createWorkspaceState();
    const blocked = validatePeerOrigin("https://untrusted.example.com", m, testState);
    const consentGate = validatePeerOrigin("https://worldwideagenticweb.org", m, testState);
    checks.push({
      id: "peer-policy-boundary",
      name: "Peer policy blocks unlisted origins and enforces explicit consent",
      pass: blocked.allowed === false && consentGate.allowed === false && consentGate.needsConsent === true,
      detail: `mode=${m.peer_policy?.mode}, require_user_consent=${m.peer_policy?.require_user_consent}`
    });

    const demoRun = await this.runPipeline({ query: "Conformance self-test", programId: "open-agentic-web", countryCode: "CN" });
    checks.push({
      id: "deterministic-dag-execution",
      name: "4-agent DAG executes deterministically in browser with zero API key",
      pass: demoRun.mode === "deterministic-local" && demoRun.trace.length >= 5,
      detail: `mode=${demoRun.mode}, traceSteps=${demoRun.trace.length}`
    });

    const manifestSafety = validateManifestPayload(m);
    checks.push({
      id: "manifest-payload-safety",
      name: "Manifest & JSON-LD payload passes injection & origin safety audit",
      pass: manifestSafety.valid,
      detail: manifestSafety.valid ? "0 injection/prototype/origin issues" : manifestSafety.errors.join("; ")
    });

    let attenuationPass = false;
    let attenuationDetail = "";
    try {
      const now = Math.floor(Date.now() / 1000);
      const demoSecret = "opengrant-conformance-ephemeral-key";
      const root = await signGrant({
        jti: "root-grant-1",
        iss: "https://alphonshhhomenicmtu.github.io",
        sub: "grant_concierge",
        aud: "https://alphonshhhomenicmtu.github.io",
        scopes: ["list_programs", "check_eligibility", "audit_milestone_budget"],
        nbf: now - 10,
        exp: now + 300,
        nonce: "root-nonce-0001"
      }, demoSecret);
      const child = await delegateGrant(root, {
        jti: "child-grant-1",
        sub: "eligibility_verifier_agent",
        aud: "https://alphonshhhomenicmtu.github.io",
        scopes: ["check_eligibility"],
        exp: now + 120,
        nonce: "child-nonce-0001"
      }, demoSecret);
      const registry = new NonceRegistry();
      const verified = await verifyGrantChain([root, child], {
        secret: demoSecret,
        expectedAudience: "https://alphonshhhomenicmtu.github.io",
        requiredScope: "check_eligibility",
        nonceRegistry: registry,
        nowSeconds: now
      });
      const replayed = await verifyGrantChain([root, child], {
        secret: demoSecret,
        expectedAudience: "https://alphonshhhomenicmtu.github.io",
        requiredScope: "check_eligibility",
        nonceRegistry: registry,
        nowSeconds: now
      });
      let escalatedBlocked = false;
      try {
        await delegateGrant(root, {
          jti: "evil-child",
          sub: "attacker",
          aud: "https://alphonshhhomenicmtu.github.io",
          scopes: ["synthesize_proposal"],
          exp: now + 60,
          nonce: "evil-nonce-0001"
        }, demoSecret);
      } catch {
        escalatedBlocked = true;
      }
      attenuationPass = verified.valid && !replayed.valid && escalatedBlocked;
      attenuationDetail = `chainValid=${verified.valid}, replayBlocked=${!replayed.valid}, escalationBlocked=${escalatedBlocked}`;

      const treeA = await serializeCapabilityTree([root, child]);
      const treeB = await serializeCapabilityTree([{ ...root }, { ...child }]);
      checks.push({
        id: "capability-grant-attenuation",
        name: "Scoped capability grant attenuation, signature & replay guard verified",
        pass: attenuationPass,
        detail: attenuationDetail
      });
      checks.push({
        id: "deterministic-capability-tree",
        name: "Deterministic capability tree serialization produces stable SHA-256 digest",
        pass: treeA.digest === treeB.digest && treeA.digest.length === 64,
        detail: `sha256=${treeA.digest.slice(0, 16)}...`
      });
    } catch (err) {
      checks.push({
        id: "capability-grant-attenuation",
        name: "Scoped capability grant attenuation, signature & replay guard verified",
        pass: false,
        detail: err.message
      });
      checks.push({
        id: "deterministic-capability-tree",
        name: "Deterministic capability tree serialization produces stable SHA-256 digest",
        pass: false,
        detail: "Skipped due to grant error"
      });
    }

    if (checkLiveHeaders && typeof this.fetchImpl === "function") {
      try {
        const res = await this.fetchImpl("./agent-manifest.json", { method: "HEAD" });
        const acao = res.headers?.get?.("access-control-allow-origin") || "(same-origin / local)";
        checks.push({
          id: "http-manifest-reachable",
          name: "agent-manifest.json HTTP 200 reachable",
          pass: res.ok,
          detail: `HTTP ${res.status}, ACAO=${acao}`
        });
      } catch (err) {
        checks.push({
          id: "http-manifest-reachable",
          name: "agent-manifest.json HTTP 200 reachable",
          pass: false,
          detail: err.message
        });
      }
    }

    const passed = checks.filter((c) => c.pass).length;
    return { passed, total: checks.length, allPassed: passed === checks.length, checks };
  }

  approvePeer(origin) {
    if (!this.state.approvedPeers.includes(origin)) {
      this.state.approvedPeers.push(origin);
    }
    return get_workspace_state(this.state);
  }

  async inspectPeerManifest(origin) {
    const check = validatePeerOrigin(origin, this.manifest, this.state);
    if (!check.allowed) {
      return { ok: false, ...check };
    }
    const safeOrigin = check.origin || origin.replace(/\/$/, "");
    const res = await this.fetchImpl(`${safeOrigin}/agent-manifest.json`);
    if (!res.ok) {
      return { ok: false, reason: `HTTP ${res.status} fetching peer manifest.` };
    }
    const peerManifest = await res.json();
    const validation = validateManifestPayload(peerManifest);
    if (!validation.valid) {
      return { ok: false, reason: `Peer manifest failed schema/safety validation: ${validation.errors.join("; ")}` };
    }
    return { ok: true, origin: safeOrigin, brand: peerManifest.brand, networks: peerManifest.networks || [] };
  }
}
