import { beforeEach, describe, expect, it } from "vitest";
import {
  CLOUD_PROVIDER_TIERS,
  extractJsonObjectText,
  getEligibleCloudTiers,
  isHostRateLimitError,
  resetProviderCooldowns,
  runDualAgentExtraction,
  type FetchLike,
} from "@/lib/ai";
import { runDeterministicFirewall, scanVagueness } from "@/lib/firewall";

const SAMPLE_SRC = "Build a modern website quickly";

const VALID_MINER_JSON = JSON.stringify({
  title: "Modern Website",
  detectedDomain: "Marketing / Company Website",
  claims: [
    {
      dim: "deliverables",
      status: "confirmed",
      title: "Website",
      statement: "Website requested.",
      partial: true,
      quote: "website",
      vagueTerms: [],
      builderReads: "",
      clientMayExpect: "",
      reworkRisk: "",
    },
  ],
});

const VALID_SKEPTIC_JSON = JSON.stringify({
  extraUnclearClaims: [],
  conflicts: [],
  questions: [
    {
      priority: "high",
      dim: "deliverables",
      question: "How many pages are required?",
      whyItMatters: "Controls build time.",
      optionA: "3 pages",
      optionB: "5 pages",
      optionC: "Discuss",
      evidenceQuote: "website",
    },
  ],
});

function okOpenAiResponse(content: string): Response {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content } }],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}

function okTextResponse(body: string): Response {
  return new Response(body, { status: 200, headers: { "Content-Type": "text/plain" } });
}

describe("Wave 6 — 7-Tier AI Failover Chain", () => {
  beforeEach(() => {
    resetProviderCooldowns();
  });

  it("registers the exact 6 cloud tiers in priority order before Tier 7 local engine", () => {
    expect(CLOUD_PROVIDER_TIERS.map((t) => `${t.tier}:${t.id}`)).toEqual([
      "1:gemini-3.5-flash-lite",
      "2:gemini-flash-latest",
      "3:groq:openai/gpt-oss-120b",
      "4:openrouter:nemotron-3.5-lightning:free",
      "5:pollinations:openai",
      "6:pollinations:llama",
    ]);
  });

  it("extracts clean JSON objects from markdown fences and prose wrappers", () => {
    const fenced = "Here is the JSON:\n```json\n{\"title\":\"OK\"}\n```\nDone.";
    expect(extractJsonObjectText(fenced)).toBe("{\"title\":\"OK\"}");
    expect(extractJsonObjectText("  {\"a\":1}  ")).toBe("{\"a\":1}");
  });

  it("detects host-level rate limits for Pollinations short-circuiting", () => {
    expect(isHostRateLimitError(new Error("HTTP 402 FREE_LIMIT reached"))).toBe(true);
    expect(isHostRateLimitError(new Error("429 Too Many Requests"))).toBe(true);
    expect(isHostRateLimitError(new Error("HTTP 500 model error"))).toBe(false);
  });

  it("excludes Pollinations public keyless tiers (5 & 6) when PII Shield is OFF", () => {
    const tiers = getEligibleCloudTiers({
      keys: { GEMINI_API_KEY: "g-key" },
      allowKeylessPublic: false,
    });
    expect(tiers.some((t) => t.provider === "pollinations")).toBe(false);
    expect(tiers.map((t) => t.tier)).toEqual([1, 2]);
  });

  it("includes optional Groq (3), OpenRouter (4), and Pollinations (5,6) when eligible", () => {
    const tiers = getEligibleCloudTiers({
      keys: {
        GEMINI_API_KEY: "g",
        GROQ_API_KEY: "q",
        OPENROUTER_API_KEY: "o",
      },
      allowKeylessPublic: true,
    });
    expect(tiers.map((t) => t.tier)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("fails over cleanly from Groq (429) -> OpenRouter (fenced JSON) and reports exact modelUsed", async () => {
    const calledEndpoints: string[] = [];
    let openRouterHadHeaders = false;

    const mockFetch: FetchLike = async (input, init) => {
      const url = String(input);
      calledEndpoints.push(url);
      if (url.includes("api.groq.com")) {
        return new Response("Rate limited", { status: 429 });
      }
      if (url.includes("openrouter.ai")) {
        const hdrs = (init?.headers ?? {}) as Record<string, string>;
        openRouterHadHeaders = Boolean(hdrs["HTTP-Referer"] && hdrs["X-Title"]);
        const body = JSON.parse(String(init?.body ?? "{}"));
        const sys = String(body.messages?.[0]?.content ?? "");
        const content = sys.includes("Literal Fact Miner")
          ? `\`\`\`json\n${VALID_MINER_JSON}\n\`\`\``
          : VALID_SKEPTIC_JSON;
        return okOpenAiResponse(content);
      }
      return new Response("Should not reach later tiers", { status: 500 });
    };

    const result = await runDualAgentExtraction({
      rawSource: SAMPLE_SRC,
      vaguenessSpans: scanVagueness(SAMPLE_SRC),
      dependencyTraps: [],
      allowKeylessPublic: true,
      providerKeysOverride: {
        GEMINI_API_KEY: "",
        GROQ_API_KEY: "test-groq-key",
        OPENROUTER_API_KEY: "test-or-key",
      },
      fetchOverride: mockFetch,
    });

    expect(result.engine).toBe("gemini+ts");
    expect(result.modelUsed).toBe("openrouter:nemotron-3.5-lightning:free");
    expect(openRouterHadHeaders).toBe(true);
    expect(calledEndpoints.some((u) => u.includes("api.groq.com"))).toBe(true);
    expect(calledEndpoints.some((u) => u.includes("pollinations.ai"))).toBe(false);
  });

  it("fails over from Tier 5 (pollinations:openai bad JSON) -> Tier 6 (pollinations:llama)", async () => {
    const modelsCalled: string[] = [];

    const mockFetch: FetchLike = async (_input, init) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      modelsCalled.push(String(body.model));
      if (body.model === "openai") {
        return okTextResponse("not valid json at all");
      }
      const sys = String(body.messages?.[0]?.content ?? "");
      return okTextResponse(sys.includes("Literal Fact Miner") ? VALID_MINER_JSON : VALID_SKEPTIC_JSON);
    };

    const result = await runDualAgentExtraction({
      rawSource: SAMPLE_SRC,
      vaguenessSpans: scanVagueness(SAMPLE_SRC),
      dependencyTraps: [],
      allowKeylessPublic: true,
      providerKeysOverride: {
        GEMINI_API_KEY: "",
        GROQ_API_KEY: "",
        OPENROUTER_API_KEY: "",
      },
      fetchOverride: mockFetch,
    });

    expect(result.engine).toBe("gemini+ts");
    expect(result.modelUsed).toBe("pollinations:llama");
    expect(modelsCalled).toContain("openai");
    expect(modelsCalled).toContain("llama");
  });

  it("short-circuits Tier 6 immediately on Tier 5 HTTP 402 FREE_LIMIT -> Tier 7 local engine", async () => {
    const modelsCalled: string[] = [];

    const mockFetch: FetchLike = async (_input, init) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      modelsCalled.push(String(body.model));
      return new Response("FREE_LIMIT reached: 1 req per 45s", { status: 402 });
    };

    const result = await runDualAgentExtraction({
      rawSource: SAMPLE_SRC,
      vaguenessSpans: scanVagueness(SAMPLE_SRC),
      dependencyTraps: [],
      allowKeylessPublic: true,
      providerKeysOverride: {
        GEMINI_API_KEY: "",
        GROQ_API_KEY: "",
        OPENROUTER_API_KEY: "",
      },
      fetchOverride: mockFetch,
    });

    expect(modelsCalled).toEqual(["openai"]);
    expect(result.engine).toBe("heuristic");
    expect(result.candidateDraft.claims.length).toBeGreaterThan(0);
  });

  it("skips cloud Pollinations entirely and drops straight to Tier 7 when PII Shield is OFF and no keys set", async () => {
    let fetchCalls = 0;
    const mockFetch: FetchLike = async () => {
      fetchCalls++;
      return new Response("should never be called", { status: 500 });
    };

    const result = await runDualAgentExtraction({
      rawSource: SAMPLE_SRC,
      vaguenessSpans: scanVagueness(SAMPLE_SRC),
      dependencyTraps: [],
      allowKeylessPublic: false,
      providerKeysOverride: {
        GEMINI_API_KEY: "",
        GROQ_API_KEY: "",
        OPENROUTER_API_KEY: "",
      },
      fetchOverride: mockFetch,
    });

    expect(fetchCalls).toBe(0);
    expect(result.engine).toBe("heuristic");
    expect(result.fallbackReason).toContain("PII Shield OFF");
  });

  it("still enforces Stage 3 Quote Firewall on claims returned by Tier 3–6 providers", async () => {
    const hallucinatedMiner = JSON.stringify({
      title: "Fake Scope",
      detectedDomain: "Marketing / Company Website",
      claims: [
        {
          dim: "deliverables",
          status: "confirmed",
          title: "10 pages with CMS",
          statement: "Fabricated claim.",
          partial: false,
          quote: "ten pages including Shopify CMS",
          vagueTerms: [],
          builderReads: "",
          clientMayExpect: "",
          reworkRisk: "",
        },
        {
          dim: "deliverables",
          status: "confirmed",
          title: "Website",
          statement: "Real website mention.",
          partial: true,
          quote: "website",
          vagueTerms: [],
          builderReads: "",
          clientMayExpect: "",
          reworkRisk: "",
        },
      ],
    });

    const mockFetch: FetchLike = async (_input, init) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      const sys = String(body.messages?.[0]?.content ?? "");
      return okOpenAiResponse(sys.includes("Literal Fact Miner") ? hallucinatedMiner : VALID_SKEPTIC_JSON);
    };

    const vagueness = scanVagueness(SAMPLE_SRC);
    const extraction = await runDualAgentExtraction({
      rawSource: SAMPLE_SRC,
      vaguenessSpans: vagueness,
      dependencyTraps: [],
      allowKeylessPublic: false,
      providerKeysOverride: {
        GEMINI_API_KEY: "",
        GROQ_API_KEY: "test-groq-key",
        OPENROUTER_API_KEY: "",
      },
      fetchOverride: mockFetch,
    });

    expect(extraction.modelUsed).toBe("groq:openai/gpt-oss-120b");

    const fw = runDeterministicFirewall(SAMPLE_SRC, extraction.candidateDraft, vagueness, {
      engine: extraction.engine,
      modelUsed: extraction.modelUsed,
      piiMaskedTokens: 0,
      stageTimingsMs: { stage1PreScan: 1, stage2aMiner: 1, stage2bSkeptic: 1, stage3Firewall: 1, total: 4 },
    });

    expect(fw.audit.blockedClaims).toHaveLength(1);
    expect(fw.audit.blockedClaims[0]!.attemptedQuote).toContain("Shopify CMS");
    expect(fw.claims.some((c) => c.status === "confirmed" && c.evidence?.quote === "website")).toBe(true);
  });
});
