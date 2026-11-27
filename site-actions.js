/**
 * OpenGrant Mesh — Page-local Site Actions & Peer Policy Guard
 * Licensed under the Apache License, Version 2.0
 */

import { normalizeStrictOrigin } from "./grant-guard.js";

export const PROGRAMS = [
  {
    id: "open-agentic-web",
    name: "Open Agentic Web Challenge",
    platform: "Devpost",
    url: "https://cognizant-agenticweb.devpost.com/",
    deadline: "2027-01-11T08:00:00-08:00",
    cashPoolUsd: 10000,
    topPrizeUsd: 5000,
    creditsPoolUsd: 2750,
    creditsProvider: "Mozilla Otari",
    tags: ["agentic-web", "browser-runtime", "byok", "open-standards"],
    sponsors: ["Cognizant AI Lab", "Mozilla", "MIT Media Lab NANDA", "AWS", "UT Austin", "AI Commons"],
    excludedCountries: ["BR", "CA-QC", "RU", "CU", "IR", "KP", "SY", "UA-43"],
    payoutRails: ["Bank Wire", "PayPal", "Hyperwallet"],
    taxForm: "W-8BEN (non-US) / W-9 (US)",
    winProbabilityEst: 0.14,
    rubric: [
      { criterion: "Technological Implementation", weight: 0.25 },
      { criterion: "Design", weight: 0.25 },
      { criterion: "Potential Impact", weight: 0.25 },
      { criterion: "Quality of the Idea", weight: 0.25 }
    ],
    requirements: [
      "Publicly accessible website (HTML/CSS/JS/JSON) with CORS",
      "agent-manifest.json + resolved *.network.json",
      "Browser-side runtime + visitor BYOK LLM router config",
      "Public YouTube demo video (< 2 min) and screenshots"
    ]
  },
  {
    id: "mozilla-otari-builders",
    name: "Mozilla Otari Open Agents Grant",
    platform: "Mozilla Builders",
    url: "https://otari.ai/",
    deadline: "2027-02-15T23:59:00Z",
    cashPoolUsd: 25000,
    topPrizeUsd: 10000,
    creditsPoolUsd: 5000,
    creditsProvider: "Mozilla Otari",
    tags: ["open-source", "privacy", "byok", "local-first"],
    sponsors: ["Mozilla"],
    excludedCountries: ["KP", "IR", "CU", "SY", "RU"],
    payoutRails: ["Bank Wire", "Wise", "PayPal"],
    taxForm: "W-8BEN / W-9",
    winProbabilityEst: 0.10,
    rubric: [
      { criterion: "User Agency & Privacy", weight: 0.35 },
      { criterion: "Open Standards Adoption", weight: 0.30 },
      { criterion: "Technical Execution", weight: 0.20 },
      { criterion: "Community Reusability", weight: 0.15 }
    ],
    requirements: [
      "OSI-approved open-source license (Apache-2.0 / MIT)",
      "Zero server-side key storage (BYOK or local inference)",
      "Reproducible test suite and public documentation"
    ]
  },
  {
    id: "solana-global-builders",
    name: "Solana Global Agentic Grants",
    platform: "Superteam / Solana Foundation",
    url: "https://earn.superteam.fun/",
    deadline: "2027-01-31T23:59:00Z",
    cashPoolUsd: 15000,
    topPrizeUsd: 7500,
    creditsPoolUsd: 0,
    creditsProvider: null,
    tags: ["agents", "web3", "global", "open-source"],
    sponsors: ["Solana Foundation", "Superteam"],
    excludedCountries: ["KP", "IR", "CU", "SY", "RU"],
    payoutRails: ["USDC (Solana)", "Bank Wire"],
    taxForm: "KYC + Invoice / W-8BEN",
    winProbabilityEst: 0.11,
    rubric: [
      { criterion: "Ecosystem Utility", weight: 0.35 },
      { criterion: "Technical Completeness", weight: 0.30 },
      { criterion: "UX & Onboarding", weight: 0.20 },
      { criterion: "Documentation", weight: 0.15 }
    ],
    requirements: [
      "Public GitHub repository with setup guide",
      "Live interactive demo and walkthrough video"
    ]
  },
  {
    id: "concordium-trusted-agents",
    name: "Concordium Trusted Agents Grant",
    platform: "Concordium",
    url: "https://concordium.com/",
    deadline: "2027-01-20T23:59:00Z",
    cashPoolUsd: 8000,
    topPrizeUsd: 4000,
    creditsPoolUsd: 0,
    creditsProvider: null,
    tags: ["identity", "compliance", "agents"],
    sponsors: ["Concordium"],
    excludedCountries: ["KP", "IR", "CU", "SY", "RU"],
    payoutRails: ["CCD / Stablecoin"],
    taxForm: "KYB / KYC on payout",
    winProbabilityEst: 0.12,
    rubric: [
      { criterion: "Identity & Trust Verification", weight: 0.40 },
      { criterion: "Technical Completeness", weight: 0.30 },
      { criterion: "Real-World Impact", weight: 0.30 }
    ],
    requirements: [
      "Verifiable agent identity integration",
      "Open-source repo and live demo"
    ]
  }
];

export const DEFAULT_STATE = {
  shortlist: ["open-agentic-web"],
  approvedPeers: []
};

export function createWorkspaceState(initial = DEFAULT_STATE) {
  return {
    shortlist: [...(initial.shortlist || [])],
    approvedPeers: [...(initial.approvedPeers || [])]
  };
}

export function list_programs({ minCashUsd = 0, tag = "" } = {}) {
  const normalizedTag = String(tag || "").trim().toLowerCase();
  return PROGRAMS.filter((p) => {
    if (p.cashPoolUsd < minCashUsd) return false;
    if (normalizedTag && !(p.tags || []).some((t) => t.toLowerCase().includes(normalizedTag))) {
      return false;
    }
    return true;
  })
    .sort((a, b) => b.cashPoolUsd - a.cashPoolUsd)
    .map((p) => ({
      id: p.id,
      name: p.name,
      platform: p.platform,
      deadline: p.deadline,
      cashPoolUsd: p.cashPoolUsd,
      topPrizeUsd: p.topPrizeUsd,
      creditsPoolUsd: p.creditsPoolUsd,
      tags: p.tags
    }));
}

export function check_eligibility({ programId = "open-agentic-web", countryCode = "CN", isAgeOfMajority = true } = {}) {
  const program = PROGRAMS.find((p) => p.id === programId);
  if (!program) {
    return { eligible: false, reason: `Unknown program: ${programId}` };
  }
  const normalized = String(countryCode).trim().toUpperCase();
  if (!isAgeOfMajority) {
    return {
      programId: program.id,
      programName: program.name,
      countryCode: normalized,
      eligible: false,
      reason: "Participant must meet the legal age of majority in their jurisdiction."
    };
  }
  if (program.excludedCountries.includes(normalized)) {
    return {
      programId: program.id,
      programName: program.name,
      countryCode: normalized,
      eligible: false,
      reason: `Jurisdiction ${normalized} is on the excluded territory list for ${program.name}.`
    };
  }
  return {
    programId: program.id,
    programName: program.name,
    countryCode: normalized,
    eligible: true,
    payoutRails: program.payoutRails,
    taxForm: program.taxForm,
    reason: `Jurisdiction ${normalized} is eligible (not in excluded list: ${program.excludedCountries.join(", ")}).`
  };
}

export function score_rubric({ programId = "open-agentic-web", scores = {} } = {}) {
  const program = PROGRAMS.find((p) => p.id === programId);
  if (!program) {
    return { error: `Unknown program: ${programId}` };
  }
  let weightedTotal = 0;
  const breakdown = program.rubric.map((item) => {
    const raw = Number(scores[item.criterion] ?? 8.8);
    const clamped = Math.max(0, Math.min(10, Number.isFinite(raw) ? raw : 0));
    const weighted = clamped * item.weight;
    weightedTotal += weighted;
    return {
      criterion: item.criterion,
      weight: item.weight,
      scoreOutOf10: clamped,
      weightedContribution: Number(weighted.toFixed(3))
    };
  });
  return {
    programId: program.id,
    programName: program.name,
    totalScoreOutOf10: Number(weightedTotal.toFixed(2)),
    breakdown
  };
}

export function audit_milestone_budget({ programId = "open-agentic-web", estimatedHours = 12, teamSize = 1 } = {}) {
  const program = PROGRAMS.find((p) => p.id === programId);
  if (!program) {
    return { error: `Unknown program: ${programId}` };
  }
  const hours = Math.max(1, Number(estimatedHours) || 12);
  const members = Math.max(1, Number(teamSize) || 1);
  const expectedCashUsd = Number((program.topPrizeUsd * (program.winProbabilityEst || 0.1)).toFixed(2));
  const evPerHourUsd = Number((expectedCashUsd / hours).toFixed(2));

  const milestones = [
    {
      phase: "M1: Spec & Manifest Architecture",
      sharePct: 25,
      hoursAllocated: Number((hours * 0.25).toFixed(1)),
      budgetAllocationUsd: Number((program.topPrizeUsd * 0.25).toFixed(0)),
      deliverable: "agent-manifest.json, *.network.json, CORS static hosting"
    },
    {
      phase: "M2: Browser Multi-Agent Runtime & BYOK",
      sharePct: 45,
      hoursAllocated: Number((hours * 0.45).toFixed(1)),
      budgetAllocationUsd: Number((program.topPrizeUsd * 0.45).toFixed(0)),
      deliverable: "4-agent DAG pipeline, BYOK router, deterministic offline mode"
    },
    {
      phase: "M3: Conformance Suite, 1080p Demo & Docs",
      sharePct: 30,
      hoursAllocated: Number((hours * 0.30).toFixed(1)),
      budgetAllocationUsd: Number((program.topPrizeUsd * 0.30).toFixed(0)),
      deliverable: "15+ automated tests, 1080p screenshots, <2m YouTube video"
    }
  ];

  return {
    programId: program.id,
    programName: program.name,
    cashPoolUsd: program.cashPoolUsd,
    topPrizeUsd: program.topPrizeUsd,
    estimatedHours: hours,
    teamSize: members,
    expectedCashUsd,
    evPerHourUsd,
    riskRating: evPerHourUsd >= 35 ? "HIGH_EV" : evPerHourUsd >= 20 ? "BALANCED_EV" : "EXPLORATORY",
    milestones
  };
}

export function synthesize_proposal({
  programId = "open-agentic-web",
  countryCode = "CN",
  projectTitle = "OpenGrant Mesh",
  estimatedHours = 12
} = {}) {
  const program = PROGRAMS.find((p) => p.id === programId);
  if (!program) {
    return { error: `Unknown program: ${programId}` };
  }
  const eligibility = check_eligibility({ programId, countryCode, isAgeOfMajority: true });
  const rubric = score_rubric({ programId });
  const budget = audit_milestone_budget({ programId, estimatedHours });

  return {
    projectTitle,
    programId: program.id,
    programName: program.name,
    platform: program.platform,
    deadline: program.deadline,
    eligibilityStatus: eligibility.eligible ? "ELIGIBLE" : "EXCLUDED",
    eligibilityReason: eligibility.reason,
    payoutRails: eligibility.payoutRails || [],
    taxForm: program.taxForm,
    rubricScoreOutOf10: rubric.totalScoreOutOf10,
    expectedCashUsd: budget.expectedCashUsd,
    evPerHourUsd: budget.evPerHourUsd,
    milestones: budget.milestones,
    requirementsChecklist: program.requirements
  };
}

export function shortlist_program(state, { programId } = {}) {
  const program = PROGRAMS.find((p) => p.id === programId);
  if (!program) {
    return { ok: false, error: `Unknown program: ${programId}`, shortlist: state.shortlist };
  }
  if (!state.shortlist.includes(programId)) {
    state.shortlist.push(programId);
  }
  return { ok: true, shortlist: [...state.shortlist], added: programId };
}

export function get_workspace_state(state) {
  return {
    shortlist: [...state.shortlist],
    approvedPeers: [...state.approvedPeers],
    programCount: PROGRAMS.length
  };
}

/**
 * Enforces manifest peer_policy before any cross-origin fetch.
 * Normalizes origins, rejects userinfo/non-http(s) spoofing, blocks deny_origins,
 * enforces allowed_peers, and requires explicit user consent.
 */
export function validatePeerOrigin(origin, manifest, state) {
  const norm = normalizeStrictOrigin(origin);
  if (!norm.ok) {
    return { allowed: false, reason: norm.reason };
  }
  const normalizedOrigin = norm.origin;
  const allowed = (Array.isArray(manifest?.allowed_peers) ? manifest.allowed_peers : [])
    .map((o) => normalizeStrictOrigin(o))
    .filter((r) => r.ok)
    .map((r) => r.origin);
  const denied = (Array.isArray(manifest?.peer_policy?.deny_origins) ? manifest.peer_policy.deny_origins : [])
    .map((o) => normalizeStrictOrigin(o))
    .filter((r) => r.ok)
    .map((r) => r.origin);

  if (denied.includes(normalizedOrigin)) {
    return { allowed: false, reason: `Origin ${normalizedOrigin} is explicitly denied by peer_policy.` };
  }
  if (!allowed.includes(normalizedOrigin)) {
    return { allowed: false, reason: `Origin ${normalizedOrigin} is not in manifest.allowed_peers.` };
  }
  const requiresConsent = manifest?.peer_policy?.require_user_consent !== false;
  const approvedNormalized = (state?.approvedPeers || [])
    .map((o) => normalizeStrictOrigin(o))
    .filter((r) => r.ok)
    .map((r) => r.origin);
  if (requiresConsent && !approvedNormalized.includes(normalizedOrigin)) {
    return { allowed: false, needsConsent: true, reason: `Visitor consent required before contacting ${normalizedOrigin}.` };
  }
  return { allowed: true, origin: normalizedOrigin };
}
