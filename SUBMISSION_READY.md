# OpenGrant Mesh — Devpost Submission Ready Pack

## Live URLs & Verification

- **GitHub Repository (Apache-2.0)**: `https://github.com/alphonshhhomenicmtu/opengrant-mesh-agentic-web`
- **Live Open Agentic Website (GitHub Pages)**: `https://alphonshhhomenicmtu.github.io/opengrant-mesh-agentic-web/`
- **Agent Manifest (`HTTP/2 200`, `Access-Control-Allow-Origin: *`)**: `https://alphonshhhomenicmtu.github.io/opengrant-mesh-agentic-web/agent-manifest.json`
- **Network Definition (`HTTP/2 200`, `Access-Control-Allow-Origin: *`)**: `https://alphonshhhomenicmtu.github.io/opengrant-mesh-agentic-web/grant_mesh.network.json`
- **6-Slide Conformance & Architecture Deck (PDF, `HTTP/2 200`)**: `https://alphonshhhomenicmtu.github.io/opengrant-mesh-agentic-web/opengrant-mesh-deck.pdf` (`docs/opengrant-mesh-deck.pdf`)
- **YouTube Demo Video (Public, 63s, 1080p/30fps, -14 LUFS, oEmbed HTTP 200)**: `https://www.youtube.com/watch?v=IcZta5OiItA`
- **Google Drive Video Mirror (Public Reader)**: `https://drive.google.com/file/d/1bYPNSpxT8UN0Tr9O0eaPAOw1VCLjaS1h/view?usp=sharing`

---

## Verification Summary

- **Automated Unit & Adversarial Conformance Tests (`npm test`)**: **36 / 36 PASS** (`node --test tests/*.test.mjs`, 0 failures, 0 CJK, 0 secrets).
- **Interactive Browser Stage-1 Conformance Self-Tester**: **11 / 11 PASSED** on live GitHub Pages (`10 / 10` offline + live HTTP/CORS check).
- **Headless Chrome Audit**: **0 console errors, 0 page errors, 0 HTTP >= 400 errors** at 1920x1080.

---

## Devpost Submission Copy (Ready to Paste)

### Project Name
OpenGrant Mesh

### Tagline
A browser-native Open Agentic Website (MVP Profile 0.3) that audits global grant eligibility, milestone budgets, and rubric alignment with zero server-side agent execution.

### Inspiration
Cross-border builders, researchers, and indie teams spend hours parsing fragmented hackathon and grant rules—jurisdiction exclusions, W-8BEN/KYC requirements, judging rubric weights, and payout rails. Making this hub an **Open Agentic Website** lets both human visitors and personal AI agents query verified compliance and budget data directly in the browser.

### What It Does
OpenGrant Mesh implements **Worldwide Agentic Web MVP Profile 0.3** with a 4-agent browser DAG (`grant_concierge` orchestrator):
1. **Grant Discovery Agent** (`grant_discovery_agent`): Ranks global grant & hackathon programs by cash pool, credits, and domain tags.
2. **Eligibility Verifier Agent** (`eligibility_verifier_agent`): Checks country/territory exclusions (e.g., China eligible vs. Brazil/Russia excluded for Open Agentic Web Challenge), legal age of majority, payout rails, and tax forms.
3. **Milestone Budget Auditor Agent** (`milestone_budget_auditor_agent`): Computes judging rubric scores, 3-phase milestone budget splits, and expected value per hour (EV/hr).
4. **Proposal Synthesizer Agent** (`proposal_synthesizer_agent`): Generates a submission-ready brief and updates the workspace shortlist.
5. **Peer Federation Broker** (`peer_federation_broker`): Enforces `allowed_peers` and explicit visitor consent before contacting external origins, never forwarding visitor API keys.

### Built With
- Vanilla ES Modules (`HTML5`, `CSS3`, `JavaScript`, `JSON`) — zero build step, zero external CDN dependencies
- Worldwide Agentic Web MVP Profile 0.3 (`agent-manifest.json`, `.well-known/agent-manifest.json`, `grant_mesh.network.json`, `links.json`)
- Multi-Provider Visitor BYOK LLM Router (Mozilla Otari, OpenAI, Google Gemini, Anthropic Claude, Local Ollama + Offline Deterministic Demo Mode)
- Node.js 24 native `node:test` suite (36 tests covering MVP 0.3 schema, DAG routing, BYOK fallback, and adversarial grant attenuation/replay/injection defense)

### Screenshots (`docs/screenshots/`)
1. `docs/screenshots/01-dag-pipeline-conformance.png` — 4-Agent Browser DAG Pipeline & 8/8 Stage-1 Conformance Self-Tester
2. `docs/screenshots/02-eligibility-exclusion-audit.png` — Eligibility Verifier Agent catching territory exclusions
3. `docs/screenshots/03-milestone-budget-otari.png` — Milestone Budget Auditor & EV/hr analysis for Mozilla Otari ($25,000)
4. `docs/screenshots/04-byok-router-peer-guard.png` — Multi-Provider BYOK Router & Peer Federation Boundary guard
