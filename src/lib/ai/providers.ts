/**
 * 7-Tier Failover AI Provider Registry & Lightweight Adapters (Zero extra SDK deps).
 *
 * Exact Chain Order:
 *   Tier 1: gemini-3.5-flash-lite         (Google AI Studio · GEMINI_API_KEY)
 *   Tier 2: gemini-flash-latest           (Google AI Studio · GEMINI_API_KEY)
 *   Tier 3: groq:openai/gpt-oss-120b              (Groq free tier · optional GROQ_API_KEY)
 *   Tier 4: openrouter:nemotron-3.5-lightning:free (OpenRouter :free · optional OPENROUTER_API_KEY)
 *   Tier 5: pollinations:openai           (Keyless public · ONLY when PII Shield is ON)
 *   Tier 6: pollinations:llama            (Keyless alternate · ONLY when PII Shield is ON; short-circuits on 402/429)
 *   Tier 7: local:deterministic-ts        (Unlimited offline pure-TS fallback in <15 ms)
 *
 * Every cloud tier returns raw JSON text that MUST pass strict Zod schema validation
 * AND Stage 3 Pure-TS Deterministic Quote Firewall before anything reaches the user.
 */

export type CloudProviderId = "gemini" | "groq" | "openrouter" | "pollinations";

export interface ProviderTierConfig {
  tier: 1 | 2 | 3 | 4 | 5 | 6;
  id: string;
  provider: CloudProviderId;
  model: string;
  timeoutMs: number;
  requiresKey?: "GEMINI_API_KEY" | "GROQ_API_KEY" | "OPENROUTER_API_KEY";
  requiresPiiShield?: boolean;
  endpoint?: string;
}

export const CLOUD_PROVIDER_TIERS: readonly ProviderTierConfig[] = [
  {
    tier: 1,
    id: "gemini-3.5-flash-lite",
    provider: "gemini",
    model: "gemini-3.5-flash-lite",
    timeoutMs: 16_000,
    requiresKey: "GEMINI_API_KEY",
  },
  {
    tier: 2,
    id: "gemini-flash-latest",
    provider: "gemini",
    model: "gemini-flash-latest",
    timeoutMs: 16_000,
    requiresKey: "GEMINI_API_KEY",
  },
  {
    tier: 3,
    id: "groq:openai/gpt-oss-120b",
    provider: "groq",
    model: "openai/gpt-oss-120b",
    timeoutMs: 10_000,
    requiresKey: "GROQ_API_KEY",
    endpoint: "https://api.groq.com/openai/v1/chat/completions",
  },
  {
    tier: 4,
    id: "openrouter:nemotron-3.5-lightning:free",
    provider: "openrouter",
    model: "nvidia/nemotron-3.5-lightning:free",
    timeoutMs: 10_000,
    requiresKey: "OPENROUTER_API_KEY",
    endpoint: "https://openrouter.ai/api/v1/chat/completions",
  },
  {
    tier: 5,
    id: "pollinations:openai",
    provider: "pollinations",
    model: "openai",
    timeoutMs: 12_000,
    requiresPiiShield: true,
    endpoint: "https://text.pollinations.ai/",
  },
  {
    tier: 6,
    id: "pollinations:llama",
    provider: "pollinations",
    model: "llama",
    timeoutMs: 12_000,
    requiresPiiShield: true,
    endpoint: "https://text.pollinations.ai/",
  },
] as const;

export const AGENT_A_SCHEMA_HINT = `Return ONLY a single valid JSON object matching exactly:
{
  "title": "short 3-8 word title",
  "detectedDomain": "e.g. Marketing / Company Website",
  "claims": [
    {
      "dim": "deliverables|features|timeline|ownership|constraints|definition_of_done",
      "status": "confirmed|unclear|missing",
      "title": "short title",
      "statement": "concise factual statement",
      "partial": true,
      "quote": "EXACT verbatim substring from source or empty string if missing",
      "vagueTerms": [],
      "builderReads": "",
      "clientMayExpect": "",
      "reworkRisk": ""
    }
  ]
}`;

export const AGENT_B_SCHEMA_HINT = `Return ONLY a single valid JSON object matching exactly:
{
  "extraUnclearClaims": [
    {
      "dim": "deliverables|features|timeline|ownership|constraints|definition_of_done",
      "status": "unclear",
      "title": "short title",
      "statement": "why ambiguous",
      "partial": true,
      "quote": "EXACT verbatim substring from source",
      "vagueTerms": ["term"],
      "builderReads": "builder interpretation",
      "clientMayExpect": "client expectation",
      "reworkRisk": "rework impact"
    }
  ],
  "conflicts": [
    {
      "title": "conflict title",
      "description": "why both statements clash",
      "severity": "blocker|high",
      "quoteA": "EXACT verbatim quote A",
      "quoteB": "EXACT verbatim quote B",
      "linkedDimensions": ["timeline"],
      "resolutionHint": "how to resolve",
      "builderReads": "builder assumption",
      "clientMayExpect": "client expectation"
    }
  ],
  "questions": [
    {
      "priority": "blocker|high|medium",
      "dim": "deliverables|features|timeline|ownership|constraints|definition_of_done",
      "question": "concise question",
      "whyItMatters": "impact",
      "optionA": "short option",
      "optionB": "short option",
      "optionC": "short option",
      "evidenceQuote": "verbatim cue or empty string"
    }
  ]
}`;

export const OPTIMIZER_SCHEMA_HINT = `Return ONLY a single valid JSON object matching exactly:
{
  "optimizedPrompt": "complete improved prompt preserving EVERY verbatim quote anchor, STOP gate, and zero-invention guardrail",
  "changelog": ["concise bullet describing each concrete improvement"],
  "warnings": ["optional honest caveat or empty array"],
  "preservedQuoteCount": 0,
  "estimatedScore": 0
}`;

export const GRILL_QUESTIONS_SCHEMA_HINT = `Return ONLY a single valid JSON object matching exactly:
{
  "questions": [
    {
      "id": "q_short_slug",
      "index": 1,
      "dim": "deliverables|features|timeline|ownership|constraints|definition_of_done",
      "category": "Short 2-3 Word Label",
      "question": "Crisp personalized multiple-choice question?",
      "whyItMatters": "1 short sentence explaining why this matters",
      "options": ["Recommended concrete option", "Alternative option 2", "Alternative option 3"],
      "recommendedIndex": 0
    }
  ]
}
Generate 8 to 10 questions. Never invent client facts as confirmed.`;

export function isNonRetryableAuthError(err: unknown): boolean {
  const lower = (err instanceof Error ? err.message : String(err ?? "")).toLowerCase();
  return (
    lower.includes("401") ||
    lower.includes("403") ||
    lower.includes("api_key_invalid") ||
    lower.includes("invalid api key") ||
    lower.includes("unauthenticated") ||
    lower.includes("permission_denied")
  );
}

/**
 * Strips optional markdown code fences or prose preambles so JSON.parse
 * succeeds on well-formed OpenAI-compatible & Pollinations responses.
 */
export function extractJsonObjectText(raw: string): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "{}";

  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenceMatch?.[1]?.trim() ?? trimmed;

  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return candidate.slice(firstBrace, lastBrace + 1);
  }
  return candidate;
}

/**
 * Detects host-level rate limits (e.g., Pollinations 402 / FREE_LIMIT / 429)
 * so sibling tiers on the exact same IP-limited host short-circuit immediately.
 */
export function isHostRateLimitError(err: unknown): boolean {
  const lower = (err instanceof Error ? err.message : String(err ?? "")).toLowerCase();
  return (
    lower.includes("402") ||
    lower.includes("429") ||
    lower.includes("free_limit") ||
    lower.includes("free limit") ||
    lower.includes("rate limit") ||
    lower.includes("quota") ||
    lower.includes("resource_exhausted")
  );
}

export interface ProviderEnvKeys {
  GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
}

export function resolveProviderKeys(overrides?: ProviderEnvKeys): ProviderEnvKeys {
  return {
    GEMINI_API_KEY: (overrides?.GEMINI_API_KEY ?? process.env.GEMINI_API_KEY ?? "").trim(),
    GROQ_API_KEY: (overrides?.GROQ_API_KEY ?? process.env.GROQ_API_KEY ?? "").trim(),
    OPENROUTER_API_KEY: (
      overrides?.OPENROUTER_API_KEY ??
      process.env.OPENROUTER_API_KEY ??
      ""
    ).trim(),
  };
}

export function getEligibleCloudTiers(params: {
  keys: ProviderEnvKeys;
  allowKeylessPublic: boolean;
  tiers?: readonly ProviderTierConfig[];
}): ProviderTierConfig[] {
  const tiers = params.tiers ?? CLOUD_PROVIDER_TIERS;
  return tiers.filter((tier) => {
    if (tier.requiresKey) {
      const val = params.keys[tier.requiresKey];
      if (!val || val.length === 0) return false;
    }
    if (tier.requiresPiiShield && !params.allowKeylessPublic) {
      return false;
    }
    return true;
  });
}

export type FetchLike = typeof fetch;

export type ProviderErrorKind =
  | "rate_limit"
  | "auth"
  | "timeout"
  | "server"
  | "schema"
  | "network";

export interface ProviderHealthEntry {
  id: string;
  tier: number;
  provider: CloudProviderId;
  hits: number;
  successes: number;
  errors: number;
  consecutiveFailures: number;
  avgLatencyMs: number;
  lastLatencyMs: number | null;
  cooldownUntil: number | null;
  cooldownRemainingSec: number;
  lastErrorKind: ProviderErrorKind | null;
  lastStatusAt: string | null;
}

interface MutableHealthState {
  hits: number;
  successes: number;
  errors: number;
  consecutiveFailures: number;
  totalLatencyMs: number;
  lastLatencyMs: number | null;
  cooldownUntil: number;
  lastErrorKind: ProviderErrorKind | null;
  lastStatusAt: string | null;
}

const healthMap = new Map<string, MutableHealthState>();

function getOrCreateHealth(id: string): MutableHealthState {
  let entry = healthMap.get(id);
  if (!entry) {
    entry = {
      hits: 0,
      successes: 0,
      errors: 0,
      consecutiveFailures: 0,
      totalLatencyMs: 0,
      lastLatencyMs: null,
      cooldownUntil: 0,
      lastErrorKind: null,
      lastStatusAt: null,
    };
    healthMap.set(id, entry);
  }
  return entry;
}

export function classifyProviderError(err: unknown): ProviderErrorKind {
  const lower = (err instanceof Error ? err.message : String(err ?? "")).toLowerCase();
  if (
    lower.includes("401") ||
    lower.includes("403") ||
    lower.includes("api_key") ||
    lower.includes("invalid api key") ||
    lower.includes("unauthenticated") ||
    lower.includes("permission_denied")
  ) {
    return "auth";
  }
  if (isHostRateLimitError(err)) return "rate_limit";
  if (lower.includes("abort") || lower.includes("timeout") || lower.includes("timed out")) {
    return "timeout";
  }
  if (err instanceof SyntaxError || lower.includes("json") || lower.includes("zod")) {
    return "schema";
  }
  if (lower.includes("502") || lower.includes("503") || lower.includes("504") || lower.includes("500")) {
    return "server";
  }
  return "network";
}

function parseRetryAfterMs(err: unknown): number | null {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const m = /retry[-_ ]?after[:=\s]+(\d+)/i.exec(msg);
  if (!m?.[1]) return null;
  const sec = Number(m[1]);
  if (!Number.isFinite(sec) || sec <= 0) return null;
  return Math.min(300_000, Math.max(5_000, sec * 1000));
}

export function isTierInCooldown(tierId: string, now = Date.now()): boolean {
  const entry = healthMap.get(tierId);
  return Boolean(entry && entry.cooldownUntil > now);
}

export function recordTierSuccess(tierId: string, latencyMs: number, now = Date.now()): void {
  const entry = getOrCreateHealth(tierId);
  const safeLatency = Math.max(1, Math.round(latencyMs));
  entry.hits++;
  entry.successes++;
  entry.consecutiveFailures = 0;
  entry.totalLatencyMs += safeLatency;
  entry.lastLatencyMs = safeLatency;
  entry.cooldownUntil = 0;
  entry.lastErrorKind = null;
  entry.lastStatusAt = new Date(now).toISOString();
}

export function recordTierFailure(
  tier: ProviderTierConfig,
  err: unknown,
  latencyMs: number,
  now = Date.now()
): { kind: ProviderErrorKind; cooldownMs: number } {
  const entry = getOrCreateHealth(tier.id);
  const kind = classifyProviderError(err);
  entry.hits++;
  entry.errors++;
  entry.consecutiveFailures++;
  entry.lastLatencyMs = Math.max(1, Math.round(latencyMs));
  entry.lastErrorKind = kind;
  entry.lastStatusAt = new Date(now).toISOString();

  const retryAfter = parseRetryAfterMs(err);
  let baseCooldownMs = 0;
  if (kind === "rate_limit") {
    baseCooldownMs = tier.provider === "pollinations" ? 45_000 : 60_000;
  } else if (kind === "auth") {
    baseCooldownMs = 120_000;
  } else if (kind === "server" || kind === "timeout") {
    baseCooldownMs = entry.consecutiveFailures >= 2 ? 30_000 : 12_000;
  } else if (kind === "network") {
    baseCooldownMs = 20_000;
  }
  const cooldownMs = retryAfter ?? baseCooldownMs;
  if (cooldownMs > 0) {
    const expFactor = Math.min(3, Math.pow(1.5, Math.max(0, entry.consecutiveFailures - 1)));
    const finalMs = Math.min(300_000, Math.round(cooldownMs * (retryAfter ? 1 : expFactor)));
    entry.cooldownUntil = now + finalMs;
    return { kind, cooldownMs: finalMs };
  }
  return { kind, cooldownMs: 0 };
}

export function getProviderHealthSnapshot(now = Date.now()): ProviderHealthEntry[] {
  return CLOUD_PROVIDER_TIERS.map((tier) => {
    const h = healthMap.get(tier.id);
    if (!h) {
      return {
        id: tier.id,
        tier: tier.tier,
        provider: tier.provider,
        hits: 0,
        successes: 0,
        errors: 0,
        consecutiveFailures: 0,
        avgLatencyMs: 0,
        lastLatencyMs: null,
        cooldownUntil: null,
        cooldownRemainingSec: 0,
        lastErrorKind: null,
        lastStatusAt: null,
      };
    }
    const remaining = h.cooldownUntil > now ? Math.ceil((h.cooldownUntil - now) / 1000) : 0;
    return {
      id: tier.id,
      tier: tier.tier,
      provider: tier.provider,
      hits: h.hits,
      successes: h.successes,
      errors: h.errors,
      consecutiveFailures: h.consecutiveFailures,
      avgLatencyMs: h.successes > 0 ? Math.round(h.totalLatencyMs / h.successes) : 0,
      lastLatencyMs: h.lastLatencyMs,
      cooldownUntil: remaining > 0 ? h.cooldownUntil : null,
      cooldownRemainingSec: remaining,
      lastErrorKind: h.lastErrorKind,
      lastStatusAt: h.lastStatusAt,
    };
  });
}

export function resetProviderCooldowns(): void {
  healthMap.clear();
}

export async function callOpenAiCompatibleJson(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  systemInstruction: string;
  userPrompt: string;
  schemaHint: string;
  abortSignal: AbortSignal;
  temperature?: number;
  extraHeaders?: Record<string, string>;
  fetchFn?: FetchLike;
}): Promise<string> {
  const doFetch = params.fetchFn ?? fetch;
  const res = await doFetch(params.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
      ...params.extraHeaders,
    },
    body: JSON.stringify({
      model: params.model,
      temperature: params.temperature ?? 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: `${params.systemInstruction}\n\n${params.schemaHint}` },
        { role: "user", content: params.userPrompt },
      ],
    }),
    signal: params.abortSignal,
  });

  if (!res.ok) {
    const retryAfter = res.headers.get("retry-after");
    const snippet = (await res.text().catch(() => "")).slice(0, 180);
    const suffix = retryAfter ? ` (retry-after: ${retryAfter})` : "";
    throw new Error(`HTTP ${res.status}${suffix}: ${snippet || res.statusText}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  return data.choices?.[0]?.message?.content ?? "{}";
}

export async function callPollinationsJson(params: {
  endpoint?: string;
  model: string;
  systemInstruction: string;
  userPrompt: string;
  schemaHint: string;
  abortSignal: AbortSignal;
  fetchFn?: FetchLike;
}): Promise<string> {
  const doFetch = params.fetchFn ?? fetch;
  const endpoint = params.endpoint ?? "https://text.pollinations.ai/";
  const res = await doFetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: params.model,
      jsonMode: true,
      seed: 42,
      messages: [
        { role: "system", content: `${params.systemInstruction}\n\n${params.schemaHint}` },
        { role: "user", content: params.userPrompt },
      ],
    }),
    signal: params.abortSignal,
  });

  if (!res.ok) {
    const retryAfter = res.headers.get("retry-after");
    const snippet = (await res.text().catch(() => "")).slice(0, 180);
    const suffix = retryAfter ? ` (retry-after: ${retryAfter})` : "";
    throw new Error(`HTTP ${res.status}${suffix}: ${snippet || res.statusText}`);
  }

  const rawText = await res.text();
  if (/free[\s_]*limit|rate[\s_]*limit/i.test(rawText) && !rawText.trim().startsWith("{")) {
    throw new Error("HTTP 402 FREE_LIMIT reached on Pollinations");
  }
  return rawText;
}
