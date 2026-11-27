# OpenGrant Mesh — Open Agentic Web Challenge

An **Open Agentic Website** built for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/) following the [Worldwide Agentic Web MVP Profile 0.3](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md) specification.

Live Demo: `https://alphonshhhomenicmtu.github.io/opengrant-mesh-agentic-web/`  
Architecture & Conformance Deck (6-slide PDF): [`docs/opengrant-mesh-deck.pdf`](docs/opengrant-mesh-deck.pdf) · [Live PDF](https://alphonshhhomenicmtu.github.io/opengrant-mesh-agentic-web/opengrant-mesh-deck.pdf)

## Architecture & MVP Profile 0.3 Conformance

1. **Machine-Readable Site Manifest ([`agent-manifest.json`](agent-manifest.json) & [`.well-known/agent-manifest.json`](.well-known/agent-manifest.json))**:
   - Declares `spec_profile: "worldwide-agentic-web-mvp-0.3"`, indexed `grant_mesh` network, multi-provider BYOK LLM router config, `nsdeploy-link/v1` exports (`links.json`), and strict `allowlist` peer policy.
2. **Data-Only Portable Agent Network ([`grant_mesh.network.json`](grant_mesh.network.json))**:
   - `grant_concierge` (Front Agent) orchestrating a 4-agent browser DAG:
     - `grant_discovery_agent` — searches & ranks global grants by cash pool and tags.
     - `eligibility_verifier_agent` — verifies country eligibility, age of majority, payout rails, and W-8BEN/KYC requirements.
     - `milestone_budget_auditor_agent` — evaluates official rubric weights, milestone splits, and expected value per hour (EV/hr).
     - `proposal_synthesizer_agent` — generates a submission-ready brief and shortlist.
     - `peer_federation_broker` — enforces `allowed_peers` and explicit visitor consent before cross-origin manifest inspection.
3. **Browser-Side Runtime ([`runtime.js`](runtime.js) + [`site-actions.js`](site-actions.js) + [`grant-guard.js`](grant-guard.js))**:
   - Executes 100% in the visitor's browser tab with zero server-side agent execution.
   - **BYOK LLM Router**: Supports Mozilla Otari, OpenAI, Google Gemini, Anthropic Claude, Local Ollama, and **Offline Demo Mode** (zero API key required) with automatic graceful fallback.
   - **Capability Grant Attenuation & Adversarial Guard ([`grant-guard.js`](grant-guard.js))**: Zero-dependency Web Crypto HMAC-SHA256 signing, monotonic parent-to-child scope/audience/expiry/budget attenuation, `NonceRegistry` replay protection, revocation checks, deterministic capability tree serialization (SHA-256), and JSON-LD/manifest injection & prototype-pollution filtering.
   - **Interactive Conformance Self-Tester**: Built-in Stage-1 Conformance verifier (11/11 live gates, 10/10 offline gates) validating manifest schema, payload safety, DAG integrity, BYOK routing, peer consent boundaries, capability grant attenuation, deterministic tree digest, and live HTTP/CORS reachability.

## Quickstart

Serve the static directory with any CORS-enabled HTTP server:

```bash
npm run serve
# Open http://localhost:8080
```

## Run Unit & Adversarial Conformance Tests

Requires Node.js >= 20 (zero external npm dependencies):

```bash
npm test
# 36 / 36 PASS (schema, DAG, BYOK fallback, grant attenuation, replay/tamper/injection/origin-spoof defense)
```

## License

Apache-2.0 — see [LICENSE](LICENSE).
