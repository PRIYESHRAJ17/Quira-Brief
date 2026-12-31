import { describe, expect, it } from "vitest";
import {
  handleGrillQuestionsPost,
  type GrillQuestionsResponse,
} from "@/lib/ai/grill-questions-handler";

function makeReq(body: unknown): Request {
  return new Request("http://localhost:3000/api/grill-questions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.42" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/grill-questions", () => {
  it("rejects unknown fields via strict Zod schema with 400", async () => {
    const resp = await handleGrillQuestionsPost(
      makeReq({ rawSource: "Build a site", unexpected: true })
    );
    expect(resp.status).toBe(400);
    expect(resp.headers.get("X-Frame-Options")).toBe("DENY");
  });

  it("returns local fallback cleanly on forceLocal=true with security headers", async () => {
    const resp = await handleGrillQuestionsPost(
      makeReq({
        rawSource: "I want good website of apple level",
        customGoal: "I want good website of apple level",
        detectedDomain: "Marketing / Company Website",
        title: "Apple-level Showcase",
        forceLocal: true,
      })
    );
    expect(resp.status).toBe(200);
    expect(resp.headers.get("X-Frame-Options")).toBe("DENY");
    expect(resp.headers.get("X-Content-Type-Options")).toBe("nosniff");
    const json = (await resp.json()) as GrillQuestionsResponse;
    expect(json.engine).toBe("local");
    expect(json.questions).toEqual([]);
  });

  it("returns validated cloud questions when AI tier responds with 8-10 tailored Qs", async () => {
    const questions = Array.from({ length: 8 }, (_, idx) => ({
      id: `q_ai_${idx + 1}`,
      index: idx + 1,
      dim: "deliverables" as const,
      category: `Axis ${idx + 1}`,
      question: `What exact choice do you prefer for axis ${idx + 1}?`,
      whyItMatters: "Prevents silent guessing before prompting.",
      options: ["Recommended A", "Alternative B", "Alternative C"],
      recommendedIndex: 0,
    }));

    const resp = await handleGrillQuestionsPost(
      makeReq({
        rawSource: "I want good website of apple level",
        customGoal: "I want good website of apple level",
        detectedDomain: "Marketing / Company Website",
        title: "Apple Showcase",
        piiShieldEnabled: true,
        forceLocal: false,
      }),
      {
        providerKeysOverride: { GEMINI_API_KEY: "test-key" },
        geminiGenerateJsonOverride: async () => JSON.stringify({ questions }),
      }
    );

    expect(resp.status).toBe(200);
    const json = (await resp.json()) as GrillQuestionsResponse;
    expect(json.engine).toBe("cloud");
    expect(json.questions.length).toBe(8);
    expect(json.questions[0]!.recommendedIndex).toBe(0);
  });
});
