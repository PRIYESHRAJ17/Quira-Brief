import { beforeEach, describe, expect, it } from "vitest";
import {
  handleOptimizePromptPost,
  type OptimizePromptResponse,
} from "@/lib/ai/optimize-prompt-handler";
import { resetProviderCooldowns } from "@/lib/ai/providers";
import { resetRateLimits } from "@/lib/ai/route-guards";

function makeReq(body: unknown, ip = "10.0.0.1"): Request {
  return new Request("http://localhost:3000/api/optimize-prompt", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": ip,
    },
    body: JSON.stringify(body),
  });
}

const BASE_BODY = {
  compiledPrompt:
    'Today is 2026-12-31.\n<hard_stop_gate>HARD STOP</hard_stop_gate>\n- **[CONFIRMED]** Deliverables: 4 pages — quote [14:27]: "4 named pages"',
  rawSource: "Deliverables: 4 named pages — Home, Services, Case Studies, Contact.",
  verifiedQuotes: ["4 named pages"],
  targetId: "universal",
  modelFamily: "standard_chat",
  mode: "strict",
  isLockedStopMode: true,
  piiShieldEnabled: true,
  expectedResults: "Executive summary table",
  refinementInstruction: "Add risk register",
  forceLocal: false,
};

describe("/api/optimize-prompt", () => {
  beforeEach(() => {
    resetRateLimits();
    resetProviderCooldowns();
  });

  it("rejects invalid schema (unknown strict keys) with 400", async () => {
    const res = await handleOptimizePromptPost(makeReq({ ...BASE_BODY, extraEvil: true }));
    expect(res.status).toBe(400);
    const json = (await res.json()) as { code: string };
    expect(json.code).toBe("VALIDATION_ERROR");
  });

  it("returns local optimized output when forceLocal=true", async () => {
    const res = await handleOptimizePromptPost(makeReq({ ...BASE_BODY, forceLocal: true }));
    expect(res.status).toBe(200);
    const json = (await res.json()) as OptimizePromptResponse;
    expect(json.engine).toBe("local");
    expect(json.verifierStatus).toBe("verified");
    expect(json.optimizedPrompt).toContain("<expected_results>");
    expect(json.optimizedPrompt).toContain("Risk Register");
  });

  it("returns verified cloud response and repairs stripped STOP gate", async () => {
    const res = await handleOptimizePromptPost(makeReq(BASE_BODY, "10.0.0.2"), {
      providerKeysOverride: { GEMINI_API_KEY: "test-key" },
      tiersOverride: [
        {
          tier: 1,
          id: "gemini-3.5-flash-lite",
          provider: "gemini",
          model: "gemini-3.5-flash-lite",
          timeoutMs: 5000,
          requiresKey: "GEMINI_API_KEY",
        },
      ],
      geminiGenerateJsonOverride: async () =>
        JSON.stringify({
          optimizedPrompt:
            'Today is 2026-12-31.\n- **[CONFIRMED]** Deliverables: 4 pages — quote [14:27]: "4 named pages"\nOutput clean table.',
          changelog: ["Reordered cleanly"],
          warnings: [],
          preservedQuoteCount: 1,
          estimatedScore: 95,
        }),
    });

    expect(res.status).toBe(200);
    const json = (await res.json()) as OptimizePromptResponse;
    expect(json.engine).toBe("cloud");
    expect(json.verifierStatus).toBe("repaired");
    expect(json.optimizedPrompt).toContain("HARD STOP");
  });

  it("rejects cloud hallucinations (fabricated quotes) and auto-falls back to local optimizer", async () => {
    const res = await handleOptimizePromptPost(makeReq(BASE_BODY, "10.0.0.3"), {
      providerKeysOverride: { GEMINI_API_KEY: "test-key" },
      tiersOverride: [
        {
          tier: 1,
          id: "gemini-3.5-flash-lite",
          provider: "gemini",
          model: "gemini-3.5-flash-lite",
          timeoutMs: 5000,
          requiresKey: "GEMINI_API_KEY",
        },
      ],
      geminiGenerateJsonOverride: async () =>
        JSON.stringify({
          optimizedPrompt:
            'Today is 2026-12-31.\n- **[CONFIRMED]** Scope: free iOS app — quote [0:19]: "build a free iOS app"',
          changelog: ["Hallucinated quote"],
          warnings: [],
          preservedQuoteCount: 0,
        }),
    });

    expect(res.status).toBe(200);
    const json = (await res.json()) as OptimizePromptResponse;
    expect(json.engine).toBe("local");
    expect(json.verifierStatus).toBe("rejected_hallucination");
    expect(json.violations.length).toBeGreaterThan(0);
    expect(json.optimizedPrompt).not.toContain("build a free iOS app");
  });

  it("masks secrets server-side before passing prompt to cloud optimizer and gates keyless tiers on piiShieldEnabled=false", async () => {
    let seenPrompt = "";
    await handleOptimizePromptPost(
      makeReq(
        {
          ...BASE_BODY,
          compiledPrompt: `${BASE_BODY.compiledPrompt}\nkey=sk-proj-9999999999abcdefghij`,
        },
        "10.0.0.4"
      ),
      {
        providerKeysOverride: { GEMINI_API_KEY: "test-key" },
        tiersOverride: [
          {
            tier: 1,
            id: "gemini-3.5-flash-lite",
            provider: "gemini",
            model: "gemini-3.5-flash-lite",
            timeoutMs: 5000,
            requiresKey: "GEMINI_API_KEY",
          },
        ],
        geminiGenerateJsonOverride: async (params) => {
          seenPrompt = params.userPrompt;
          return JSON.stringify({
            optimizedPrompt: BASE_BODY.compiledPrompt,
            changelog: ["Kept clean"],
            warnings: [],
            preservedQuoteCount: 1,
          });
        },
      }
    );
    expect(seenPrompt).not.toContain("sk-proj-9999999999abcdefghij");
    expect(seenPrompt).toContain("[SECRET_1]");

    // No keys + piiShieldEnabled=false -> skips Pollinations keyless tiers, runs local
    const noKeyRes = await handleOptimizePromptPost(
      makeReq({ ...BASE_BODY, piiShieldEnabled: false }, "10.0.0.5"),
      {
        providerKeysOverride: { GEMINI_API_KEY: "", GROQ_API_KEY: "", OPENROUTER_API_KEY: "" },
      }
    );
    const noKeyJson = (await noKeyRes.json()) as OptimizePromptResponse;
    expect(noKeyJson.engine).toBe("local");
    expect(noKeyJson.fallbackReason).toMatch(/PII Shield OFF/i);
  });

  it("enforces 8/min AI rate limit cleanly", async () => {
    const ip = "10.0.0.99";
    let lastStatus = 200;
    for (let i = 0; i < 9; i++) {
      const r = await handleOptimizePromptPost(
        makeReq({ ...BASE_BODY, piiShieldEnabled: false }, ip),
        {
          providerKeysOverride: { GEMINI_API_KEY: "", GROQ_API_KEY: "", OPENROUTER_API_KEY: "" },
        }
      );
      lastStatus = r.status;
    }
    expect(lastStatus).toBe(429);
  });
});
