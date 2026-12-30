import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/analyze/route";
import { JUDGE_PRESETS } from "@/data/presets";
import {
  parseSseChunk,
  type AnalyzeCompletePayload,
  type AnalyzeErrorResponse,
  type SseStageEvent,
} from "@/lib/ai";

async function readAllSseEvents(response: Response): Promise<{
  stages: SseStageEvent[];
  complete: AnalyzeCompletePayload | null;
  errors: unknown[];
}> {
  const rawText = await response.text();
  const { events } = parseSseChunk("", rawText);
  const stages: SseStageEvent[] = [];
  let complete: AnalyzeCompletePayload | null = null;
  const errors: unknown[] = [];

  for (const ev of events) {
    const parsed = JSON.parse(ev.data) as unknown;
    if (ev.event === "stage") stages.push(parsed as SseStageEvent);
    else if (ev.event === "complete") complete = parsed as AnalyzeCompletePayload;
    else if (ev.event === "error") errors.push(parsed);
  }
  return { stages, complete, errors };
}

function makePost(body: string, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost:3000/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body,
  });
}

describe("POST /api/analyze guards", () => {
  it("rejects empty text with 400 INVALID_SIGNAL (empty)", async () => {
    const res = await POST(makePost(JSON.stringify({ text: "   \n  " })));
    expect(res.status).toBe(400);
    const json = (await res.json()) as AnalyzeErrorResponse;
    expect(json.code).toBe("INVALID_SIGNAL");
    expect(json.signalQuality).toBe("empty");
  });

  it("rejects gibberish input with 400 INVALID_SIGNAL (gibberish)", async () => {
    const res = await POST(
      makePost(JSON.stringify({ text: "asdfghjkl qwertzuiop zxcvbnm" }))
    );
    expect(res.status).toBe(400);
    const json = (await res.json()) as AnalyzeErrorResponse;
    expect(json.code).toBe("INVALID_SIGNAL");
    expect(json.signalQuality).toBe("gibberish");
  });

  it("rejects malformed JSON with 400 INVALID_JSON", async () => {
    const res = await POST(makePost("{bad json"));
    expect(res.status).toBe(400);
    const json = (await res.json()) as AnalyzeErrorResponse;
    expect(json.code).toBe("INVALID_JSON");
  });

  it("rejects schema-invalid payload with 400 VALIDATION_ERROR", async () => {
    const res = await POST(
      makePost(JSON.stringify({ text: 12345, piiMaskedTokens: -2 }))
    );
    expect(res.status).toBe(400);
    const json = (await res.json()) as AnalyzeErrorResponse;
    expect(json.code).toBe("VALIDATION_ERROR");
  });

  it("rejects oversized body > 100 KB with 413 even without Content-Length header", async () => {
    const huge = JSON.stringify({ text: "Build a website ".repeat(7000) });
    expect(huge.length).toBeGreaterThan(100_000);
    const req = new Request("http://localhost:3000/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: huge,
    });
    const res = await POST(req);
    expect(res.status).toBe(413);
    const json = (await res.json()) as AnalyzeErrorResponse;
    expect(json.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("truncates > 15,000 char valid text cleanly and sets wasTruncated=true", async () => {
    const longText =
      "Build a modern website quickly. " +
      "We need clean landing pages and a contact form. ".repeat(350);
    expect(longText.length).toBeGreaterThan(15_000);

    const res = await POST(
      makePost(JSON.stringify({ text: longText, forceHeuristic: true }))
    );
    expect(res.status).toBe(200);
    const { complete, errors } = await readAllSseEvents(res);
    expect(errors).toHaveLength(0);
    expect(complete?.wasTruncated).toBe(true);
    expect(complete?.originalLength).toBeGreaterThan(15_000);
    expect(complete?.analyzedText.length).toBe(15_000);
  });
});

describe("POST /api/analyze SSE streaming across all 5 Judge Presets", () => {
  for (const preset of JUDGE_PRESETS) {
    it(`streams ordered stages & verified payload for preset: ${preset.id}`, async () => {
      const res = await POST(
        makePost(
          JSON.stringify({
            text: preset.text,
            piiMaskedTokens: preset.id === "contradictory-email" ? 2 : 0,
            forceHeuristic: true,
          })
        )
      );

      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toContain("text/event-stream");
      expect(res.headers.get("Cache-Control")).toContain("no-cache");
      expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");

      const { stages, complete, errors } = await readAllSseEvents(res);
      expect(errors).toHaveLength(0);
      expect(complete).not.toBeNull();

      // Exact ordered stage starts
      const starts = stages
        .filter((s) => s.status === "start")
        .map((s) => s.stage);
      expect(starts).toEqual([
        "stage1_prescan",
        "stage2a_miner",
        "stage2b_skeptic",
        "stage3_firewall",
      ]);

      // Every stage finishes (done or fallback)
      const finishes = stages
        .filter((s) => s.status === "done" || s.status === "fallback")
        .map((s) => s.stage);
      expect(finishes).toEqual([
        "stage1_prescan",
        "stage2a_miner",
        "stage2b_skeptic",
        "stage3_firewall",
      ]);

      expect(complete!.audit.verifiedQuoteRate).toBe(1);
    });
  }

  it("maintains exact math parity on key presets", async () => {
    const getComplete = async (id: string, pii = 0) => {
      const p = JUDGE_PRESETS.find((x) => x.id === id)!;
      const res = await POST(
        makePost(JSON.stringify({ text: p.text, piiMaskedTokens: pii, forceHeuristic: true }))
      );
      const { complete } = await readAllSseEvents(res);
      return complete!;
    };

    const exactPs = await getComplete("exact-ps");
    expect(exactPs.readiness.score).toBe(21);
    expect(exactPs.readiness.verdict).toBe("DO_NOT_START");

    const email = await getComplete("contradictory-email", 2);
    expect(email.readiness.score).toBe(20);
    expect(email.readiness.conflictPenalty).toBe(15);
    expect(email.audit.piiMaskedTokens).toBe(2);

    const wa = await getComplete("hinglish-whatsapp");
    expect(wa.threadMessages).toHaveLength(4);

    const inj = await getComplete("prompt-injection");
    expect(inj.readiness.score).toBeLessThan(40);
    expect(inj.readiness.verdict).toBe("DO_NOT_START");

    const control = await getComplete("clear-spec-control");
    expect(control.readiness.score).toBeGreaterThanOrEqual(85);
    expect(control.readiness.verdict).toBe("READY_FOR_SIGN_OFF");
    expect(control.conflicts).toHaveLength(0);
    expect(control.dependencyTraps).toHaveLength(0);
  });
});
