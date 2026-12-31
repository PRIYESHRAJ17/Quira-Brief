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

export async function callOpenAiCompatibleJson(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  systemInstruction: string;
  userPrompt: string;
  schemaHint: string;
  abortSignal: AbortSignal;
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
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: `${params.systemInstruction}\n\n${params.schemaHint}` },
        { role: "user", content: params.userPrompt },
      ],
    }),
    signal: params.abortSignal,
  });

  if (!res.ok) {
    const snippet = (await res.text().catch(() => "")).slice(0, 180);
    throw new Error(`HTTP ${res.status}: ${snippet || res.statusText}`);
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
    const snippet = (await res.text().catch(() => "")).slice(0, 180);
    throw new Error(`HTTP ${res.status}: ${snippet || res.statusText}`);
  }

  const rawText = await res.text();
  if (/free[\s_]*limit|rate[\s_]*limit/i.test(rawText) && !rawText.trim().startsWith("{")) {
    throw new Error("HTTP 402 FREE_LIMIT reached on Pollinations");
  }
  return rawText;
}
