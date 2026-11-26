/**
 * OpenGrant Mesh — Capability Grant Attenuation, Verification & Payload Guard
 * Zero-dependency Web Crypto (Node >= 20 & Browser) implementation for
 * Open Agentic Web MVP Profile 0.3 Stage-1/Stage-2 conformance hardening.
 * Licensed under the Apache License, Version 2.0
 */

const textEncoder = new TextEncoder();

const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const INJECTION_PATTERN = /(<\s*script\b|javascript\s*:|data\s*:\s*text\/html|on\w+\s*=|[\u0000-\u0008\u000b\u000c\u000e-\u001f])/i;

function getSubtle() {
  if (!globalThis.crypto || !globalThis.crypto.subtle) {
    throw new Error("Web Crypto subtle API is unavailable in this environment.");
  }
  return globalThis.crypto.subtle;
}

function toBase64Url(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = "";
  for (let i = 0; i < arr.length; i += 1) {
    bin += String.fromCharCode(arr[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(str) {
  const padded = String(str).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(str).length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Recursively sorts object keys for deterministic canonical JSON serialization.
 */
export function canonicalizeValue(value) {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item));
  }
  const sorted = {};
  for (const key of Object.keys(value).sort()) {
    if (DANGEROUS_KEYS.has(key)) continue;
    sorted[key] = canonicalizeValue(value[key]);
  }
  return sorted;
}

export function canonicalJson(value) {
  return JSON.stringify(canonicalizeValue(value));
}

export async function sha256Hex(input) {
  const subtle = getSubtle();
  const data = typeof input === "string" ? textEncoder.encode(input) : input;
  const digest = await subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Normalizes an origin URL and rejects userinfo (@), non-http(s) schemes, or malformed URLs.
 */
export function normalizeStrictOrigin(rawOrigin) {
  if (typeof rawOrigin !== "string" || !rawOrigin.trim()) {
    return { ok: false, reason: "Origin must be a non-empty string." };
  }
  const trimmed = rawOrigin.trim();
  if (INJECTION_PATTERN.test(trimmed)) {
    return { ok: false, reason: "Origin contains disallowed control or script characters." };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: `Malformed origin URL: ${trimmed}` };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, reason: `Disallowed origin protocol: ${parsed.protocol}` };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: "Origin must not contain embedded userinfo credentials." };
  }
  return { ok: true, origin: parsed.origin };
}

/**
 * Deeply inspects a JSON / JSON-LD / grant payload for prototype-pollution keys,
 * script/HTML injection strings, and non-finite numbers.
 */
export function inspectPayloadSafety(payload, { maxDepth = 12 } = {}) {
  const issues = [];

  function walk(node, path, depth) {
    if (depth > maxDepth) {
      issues.push(`Payload exceeds max nesting depth (${maxDepth}) at ${path}`);
      return;
    }
    if (node === null || node === undefined) return;
    if (typeof node === "number") {
      if (!Number.isFinite(node)) {
        issues.push(`Non-finite number at ${path}`);
      }
      return;
    }
    if (typeof node === "string") {
      if (INJECTION_PATTERN.test(node)) {
        issues.push(`Potential script/control injection string at ${path}`);
      }
      return;
    }
    if (typeof node !== "object") return;

    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i += 1) {
        walk(node[i], `${path}[${i}]`, depth + 1);
      }
      return;
    }

    for (const key of Object.keys(node)) {
      if (DANGEROUS_KEYS.has(key)) {
        issues.push(`Forbidden prototype-pollution key '${key}' at ${path}`);
        continue;
      }
      if (INJECTION_PATTERN.test(key)) {
        issues.push(`Disallowed characters in key '${key}' at ${path}`);
        continue;
      }
      walk(node[key], `${path}.${key}`, depth + 1);
    }
  }

  walk(payload, "$", 0);
  return { safe: issues.length === 0, issues };
}

/**
 * Validates an Open Agentic Web MVP Profile 0.3 manifest & optional JSON-LD context.
 */
export function validateManifestPayload(manifest) {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return { valid: false, errors: ["Manifest must be a JSON object."] };
  }
  const safety = inspectPayloadSafety(manifest);
  if (!safety.safe) {
    return { valid: false, errors: safety.issues };
  }
  const errors = [];
  if (manifest.spec_profile !== "worldwide-agentic-web-mvp-0.3") {
    errors.push(`Invalid spec_profile: expected 'worldwide-agentic-web-mvp-0.3', got '${manifest.spec_profile}'`);
  }
  if (typeof manifest.brand !== "string" || !manifest.brand.trim()) {
    errors.push("Manifest must declare a non-empty brand.");
  }
  if (!Array.isArray(manifest.networks) || manifest.networks.length === 0) {
    errors.push("Manifest must declare at least one network.");
  } else {
    for (let i = 0; i < manifest.networks.length; i += 1) {
      const net = manifest.networks[i];
      if (!net?.name || !net?.front_man || !net?.hocon) {
        errors.push(`Network[${i}] must define name, front_man, and hocon.`);
      }
    }
  }
  if (manifest["@context"] !== undefined) {
    const ctx = manifest["@context"];
    const validCtx = typeof ctx === "string"
      ? /^https:\/\//i.test(ctx)
      : (typeof ctx === "object" && ctx !== null && !Array.isArray(ctx));
    if (!validCtx) {
      errors.push("JSON-LD @context must be an https:// URI or a plain context object.");
    }
  }
  if (Array.isArray(manifest.allowed_peers)) {
    for (const peer of manifest.allowed_peers) {
      const norm = normalizeStrictOrigin(peer);
      if (!norm.ok) {
        errors.push(`Invalid allowed_peers entry '${peer}': ${norm.reason}`);
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

async function importHmacKey(secret) {
  const subtle = getSubtle();
  const keyBytes = typeof secret === "string" ? textEncoder.encode(secret) : secret;
  return subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

/**
 * Signs a capability grant payload using HMAC-SHA256 over canonical JSON.
 */
export async function signGrant(grantPayload, secret) {
  if (!secret || typeof secret !== "string") {
    throw new Error("Signing secret is required.");
  }
  const safety = inspectPayloadSafety(grantPayload);
  if (!safety.safe) {
    throw new Error(`Unsafe grant payload: ${safety.issues.join("; ")}`);
  }
  const body = { ...grantPayload };
  delete body.sig;
  const canonical = canonicalJson(body);
  const key = await importHmacKey(secret);
  const subtle = getSubtle();
  const sigBuf = await subtle.sign("HMAC", key, textEncoder.encode(canonical));
  return {
    ...canonicalizeValue(body),
    sig: toBase64Url(sigBuf)
  };
}

/**
 * Attenuates a parent grant into a child grant.
 * Enforces strict monotonic narrowing:
 * - child.scopes must be a non-empty subset of parent.scopes
 * - child.aud must equal parent.aud or be a subset of parent.aud (if array)
 * - child.exp must be <= parent.exp
 * - child.nbf must be >= parent.nbf (if present)
 * - child.maxHours / child.maxBudgetUsd cannot exceed parent bounds
 */
export async function delegateGrant(parentGrant, childSpec, secret) {
  if (!parentGrant || typeof parentGrant !== "object") {
    throw new Error("Parent grant is required.");
  }
  const safety = inspectPayloadSafety(childSpec);
  if (!safety.safe) {
    throw new Error(`Unsafe child grant spec: ${safety.issues.join("; ")}`);
  }

  const parentScopes = new Set(Array.isArray(parentGrant.scopes) ? parentGrant.scopes : []);
  const requestedScopes = Array.isArray(childSpec.scopes) ? childSpec.scopes : [];
  if (requestedScopes.length === 0) {
    throw new Error("Delegated grant must specify at least one scope.");
  }
  for (const s of requestedScopes) {
    if (!parentScopes.has(s)) {
      throw new Error(`Scope escalation rejected: '${s}' is not permitted by parent grant.`);
    }
  }

  const parentAuds = Array.isArray(parentGrant.aud) ? parentGrant.aud : [parentGrant.aud];
  const requestedAuds = Array.isArray(childSpec.aud) ? childSpec.aud : [childSpec.aud || parentAuds[0]];
  for (const rawAud of requestedAuds) {
    const norm = normalizeStrictOrigin(rawAud);
    if (!norm.ok) {
      throw new Error(`Invalid audience '${rawAud}': ${norm.reason}`);
    }
    if (!parentAuds.includes(norm.origin)) {
      throw new Error(`Audience escalation rejected: '${norm.origin}' is outside parent aud.`);
    }
  }

  if (typeof childSpec.exp !== "number" || !Number.isFinite(childSpec.exp)) {
    throw new Error("Delegated grant requires a finite numeric exp timestamp.");
  }
  if (childSpec.exp > parentGrant.exp) {
    throw new Error(`Expiry escalation rejected: child exp (${childSpec.exp}) exceeds parent exp (${parentGrant.exp}).`);
  }

  const parentNbf = typeof parentGrant.nbf === "number" ? parentGrant.nbf : 0;
  const childNbf = typeof childSpec.nbf === "number" ? childSpec.nbf : parentNbf;
  if (childNbf < parentNbf) {
    throw new Error(`Validity window escalation rejected: child nbf (${childNbf}) precedes parent nbf (${parentNbf}).`);
  }

  if (typeof parentGrant.maxHours === "number" && typeof childSpec.maxHours === "number" && childSpec.maxHours > parentGrant.maxHours) {
    throw new Error(`Budget escalation rejected: child maxHours (${childSpec.maxHours}) exceeds parent (${parentGrant.maxHours}).`);
  }
  if (typeof parentGrant.maxBudgetUsd === "number" && typeof childSpec.maxBudgetUsd === "number" && childSpec.maxBudgetUsd > parentGrant.maxBudgetUsd) {
    throw new Error(`Budget escalation rejected: child maxBudgetUsd (${childSpec.maxBudgetUsd}) exceeds parent (${parentGrant.maxBudgetUsd}).`);
  }

  const parentDigest = await sha256Hex(canonicalJson({ ...parentGrant, sig: undefined }));

  const childPayload = {
    jti: childSpec.jti,
    iss: childSpec.iss || parentGrant.sub || parentGrant.iss,
    sub: childSpec.sub,
    aud: Array.isArray(childSpec.aud) ? requestedAuds : requestedAuds[0],
    scopes: [...new Set(requestedScopes)].sort(),
    nbf: childNbf,
    exp: childSpec.exp,
    nonce: childSpec.nonce,
    parentJti: parentGrant.jti,
    parentHash: parentDigest,
    depth: (parentGrant.depth || 0) + 1,
    ...(typeof childSpec.maxHours === "number" ? { maxHours: childSpec.maxHours } : {}),
    ...(typeof childSpec.maxBudgetUsd === "number" ? { maxBudgetUsd: childSpec.maxBudgetUsd } : {})
  };

  return signGrant(childPayload, secret);
}

/**
 * Tracks consumed grant nonces to prevent replay attacks.
 */
export class NonceRegistry {
  constructor() {
    this.seen = new Map();
  }

  consume(nonce, expSeconds, nowSeconds = Math.floor(Date.now() / 1000)) {
    if (typeof nonce !== "string" || nonce.trim().length < 8) {
      return { ok: false, reason: "Invalid or missing grant nonce (min 8 chars)." };
    }
    for (const [k, exp] of this.seen.entries()) {
      if (exp <= nowSeconds) {
        this.seen.delete(k);
      }
    }
    if (this.seen.has(nonce)) {
      return { ok: false, reason: `Replay detected: nonce '${nonce}' has already been consumed.` };
    }
    if (typeof expSeconds === "number" && expSeconds <= nowSeconds) {
      return { ok: false, reason: "Cannot consume nonce for an already-expired grant." };
    }
    this.seen.set(nonce, expSeconds || nowSeconds + 300);
    return { ok: true };
  }
}

/**
 * Verifies a single grant or full parent->child delegation chain:
 * - Payload safety (no prototype pollution / injection)
 * - Cryptographic HMAC-SHA256 signature
 * - Expiry (exp) & not-before (nbf)
 * - Revocation list (revokedIds)
 * - Audience (expectedAudience)
 * - Required scope (requiredScope)
 * - Replay nonce (nonceRegistry)
 * - Monotonic attenuation invariants across parent -> child links
 */
export async function verifyGrantChain(grantOrChain, {
  secret,
  expectedAudience,
  requiredScope = null,
  revokedIds = [],
  nonceRegistry = null,
  nowSeconds = Math.floor(Date.now() / 1000)
} = {}) {
  const chain = Array.isArray(grantOrChain) ? grantOrChain : [grantOrChain];
  if (chain.length === 0) {
    return { valid: false, reason: "Grant chain cannot be empty." };
  }
  const revokedSet = new Set(revokedIds);
  const key = await importHmacKey(secret);
  const subtle = getSubtle();

  const normExpectedAud = expectedAudience ? normalizeStrictOrigin(expectedAudience) : null;
  if (expectedAudience && !normExpectedAud.ok) {
    return { valid: false, reason: `Invalid expectedAudience: ${normExpectedAud.reason}` };
  }

  for (let i = 0; i < chain.length; i += 1) {
    const grant = chain[i];
    if (!grant || typeof grant !== "object") {
      return { valid: false, reason: `Grant[${i}] must be an object.` };
    }
    const safety = inspectPayloadSafety(grant);
    if (!safety.safe) {
      return { valid: false, reason: `Grant[${i}] failed safety check: ${safety.issues.join("; ")}` };
    }
    if (!grant.jti || !grant.sig) {
      return { valid: false, reason: `Grant[${i}] missing jti or sig.` };
    }
    if (revokedSet.has(grant.jti)) {
      return { valid: false, reason: `Grant '${grant.jti}' has been revoked.` };
    }
    if (typeof grant.exp !== "number" || grant.exp <= nowSeconds) {
      return { valid: false, reason: `Grant '${grant.jti}' is expired (exp=${grant.exp}, now=${nowSeconds}).` };
    }
    if (typeof grant.nbf === "number" && grant.nbf > nowSeconds) {
      return { valid: false, reason: `Grant '${grant.jti}' is not yet valid (nbf=${grant.nbf}, now=${nowSeconds}).` };
    }

    const body = { ...grant };
    delete body.sig;
    const canonical = canonicalJson(body);
    const expectedSigBuf = await subtle.sign("HMAC", key, textEncoder.encode(canonical));
    const expectedSig = toBase64Url(expectedSigBuf);
    if (!constantTimeEqual(grant.sig, expectedSig)) {
      return { valid: false, reason: `Invalid cryptographic signature on grant '${grant.jti}'.` };
    }

    if (normExpectedAud) {
      const audList = Array.isArray(grant.aud) ? grant.aud : [grant.aud];
      if (!audList.includes(normExpectedAud.origin)) {
        return { valid: false, reason: `Audience mismatch on '${grant.jti}': expected ${normExpectedAud.origin}.` };
      }
    }

    if (i > 0) {
      const parent = chain[i - 1];
      if (grant.parentJti !== parent.jti) {
        return { valid: false, reason: `Broken delegation link: '${grant.jti}' parentJti !== '${parent.jti}'.` };
      }
      const parentDigest = await sha256Hex(canonicalJson({ ...parent, sig: undefined }));
      if (grant.parentHash !== parentDigest) {
        return { valid: false, reason: `Parent digest mismatch on '${grant.jti}'.` };
      }
      const parentScopes = new Set(parent.scopes || []);
      for (const s of grant.scopes || []) {
        if (!parentScopes.has(s)) {
          return { valid: false, reason: `Scope escalation detected in chain at '${grant.jti}': '${s}'.` };
        }
      }
      if (grant.exp > parent.exp) {
        return { valid: false, reason: `Expiry escalation detected in chain at '${grant.jti}'.` };
      }
    }
  }

  const leaf = chain[chain.length - 1];
  if (requiredScope && !(leaf.scopes || []).includes(requiredScope)) {
    return { valid: false, reason: `Leaf grant '${leaf.jti}' lacks required scope '${requiredScope}'.` };
  }
  if (nonceRegistry) {
    const nonceCheck = nonceRegistry.consume(leaf.nonce, leaf.exp, nowSeconds);
    if (!nonceCheck.ok) {
      return { valid: false, reason: nonceCheck.reason };
    }
  }

  return { valid: true, leafJti: leaf.jti, depth: chain.length };
}

/**
 * Produces a deterministic capability tree serialization and SHA-256 fingerprint
 * for auditing and reproducible conformance verification.
 */
export async function serializeCapabilityTree(grantOrChain) {
  const chain = Array.isArray(grantOrChain) ? grantOrChain : [grantOrChain];
  const nodes = chain.map((g, index) => canonicalizeValue({
    level: index,
    jti: g.jti,
    parentJti: g.parentJti || null,
    iss: g.iss,
    sub: g.sub,
    aud: Array.isArray(g.aud) ? [...g.aud].sort() : g.aud,
    scopes: Array.isArray(g.scopes) ? [...g.scopes].sort() : [],
    nbf: g.nbf ?? 0,
    exp: g.exp,
    ...(typeof g.maxHours === "number" ? { maxHours: g.maxHours } : {}),
    ...(typeof g.maxBudgetUsd === "number" ? { maxBudgetUsd: g.maxBudgetUsd } : {})
  }));
  const canonical = canonicalJson({ spec: "opengrant-capability-tree/v1", nodes });
  const digest = await sha256Hex(canonical);
  return { canonical, digest, nodes };
}
