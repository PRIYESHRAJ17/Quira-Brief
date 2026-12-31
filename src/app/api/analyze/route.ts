import { NextResponse } from "next/server";
import {
  AnalyzeRequestSchema,
  formatSseEvent,
  getProviderHealthSnapshot,
  runDualAgentExtraction,
  type AnalyzeCompletePayload,
  type AnalyzeErrorResponse,
  type SseStageEvent,
} from "@/lib/ai";
import {
  computeReadiness,
  detectDependencyTraps,
  detectProjectDomain,
  normalizeSourceText,
  parseThreadMessages,
  runDeterministicFirewall,
  scanVagueness,
} from "@/lib/firewall";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BODY_BYTES = 100_000;
const RATE_WINDOW_MS = 60_000;
const MAX_REQUESTS_LOCAL_PER_WINDOW = 40;
const MAX_REQUESTS_AI_PER_WINDOW = 12;
const MAX_RATE_BUCKETS = 1_000;

interface RateBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();

function getClientKey(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  return "local-client";
}

function checkRateLimit(
  clientKey: string,
  bucketKind: "ai" | "local",
  maxRequests: number
): { allowed: true } | { allowed: false; retryAfterSec: number } {
  const now = Date.now();
  const key = `${bucketKind}:${clientKey}`;

  if (rateBuckets.size > MAX_RATE_BUCKETS) {
    for (const [k, b] of rateBuckets) {
      if (b.resetAt <= now) rateBuckets.delete(k);
    }
    if (rateBuckets.size > MAX_RATE_BUCKETS) {
      const oldest = rateBuckets.keys().next().value;
      if (oldest) rateBuckets.delete(oldest);
    }
  }

  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return { allowed: true };
  }

  if (existing.count >= maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return { allowed: false, retryAfterSec };
  }

  existing.count++;
  return { allowed: true };
}

const BASE_SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
};

function jsonError(
  body: AnalyzeErrorResponse,
  status: number,
  extraHeaders: Record<string, string> = {}
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { ...BASE_SECURITY_HEADERS, ...extraHeaders },
  });
}

/**
 * Reads the request body up to maxBytes to prevent unbounded memory DoS
 * even when Content-Length is missing or spoofed.
 */
async function readBodyWithinLimit(
  request: Request,
  maxBytes: number
): Promise<{ ok: true; text: string } | { ok: false }> {
  const declared = request.headers.get("content-length");
  if (declared !== null) {
    const parsedLen = Number(declared);
    if (Number.isFinite(parsedLen) && parsedLen > maxBytes) {
      return { ok: false };
    }
  }

  if (!request.body) {
    return { ok: true, text: "" };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return { ok: false };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder("utf-8").decode(merged) };
}

export async function POST(request: Request): Promise<Response> {
  // 1. Bounded body read (DoS guard)
  const bodyResult = await readBodyWithinLimit(request, MAX_BODY_BYTES);
  if (!bodyResult.ok) {
    return jsonError(
      {
        error: "Request payload too large (max 100 KB).",
        code: "PAYLOAD_TOO_LARGE",
      },
      413
    );
  }

  // 2. Safe JSON parse
  let rawJson: unknown;
  try {
    rawJson = JSON.parse(bodyResult.text);
  } catch {
    return jsonError(
      {
        error: "Invalid JSON request body.",
        code: "INVALID_JSON",
      },
      400
    );
  }

  // 3. Zod validation
  const parsedBody = AnalyzeRequestSchema.safeParse(rawJson);
  if (!parsedBody.success) {
    return jsonError(
      {
        error: "Request body failed schema validation.",
        code: "VALIDATION_ERROR",
      },
      400
    );
  }

  const { text, piiMaskedTokens, forceHeuristic, piiShieldEnabled } = parsedBody.data;

  // 3b. Sliding-window per-IP rate limit (protects free Gemini quota from abuse loops)
  const limit = checkRateLimit(
    getClientKey(request),
    forceHeuristic ? "local" : "ai",
    forceHeuristic ? MAX_REQUESTS_LOCAL_PER_WINDOW : MAX_REQUESTS_AI_PER_WINDOW
  );
  if (!limit.allowed) {
    return jsonError(
      {
        error: `Too many requests. Please wait ${limit.retryAfterSec}s before trying again.`,
        code: "RATE_LIMITED",
      },
      429,
      { "Retry-After": String(limit.retryAfterSec) }
    );
  }

  // 4. Stage 0 signal quality check BEFORE opening SSE or calling Gemini
  const normalized = normalizeSourceText(text);
  if (normalized.signalQuality !== "valid") {
    return jsonError(
      {
        error: normalized.signalReason ?? "Input could not be analyzed.",
        code: "INVALID_SIGNAL",
        signalQuality: normalized.signalQuality,
      },
      400
    );
  }

  // 5. Stream real SSE events through all 4 deterministic + AI stages
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;

      const closeStream = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // Already closed by consumer disconnect
        }
      };

      const safeEnqueue = (event: string, data: unknown) => {
        if (closed || request.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(formatSseEvent(event, data)));
        } catch {
          closed = true;
        }
      };

      const onAbort = () => closeStream();
      request.signal.addEventListener("abort", onAbort, { once: true });

      const tTotal0 = performance.now();

      try {
        // STAGE 1: Deterministic pre-scan (thread parse, vagueness, dependencies, domain)
        const s1Start: SseStageEvent = {
          stage: "stage1_prescan",
          status: "start",
          detail: "Scanning thread turns, vague terms & dependency traps...",
        };
        safeEnqueue("stage", s1Start);

        const tS10 = performance.now();
        const threadMessages = parseThreadMessages(normalized.text);
        const vaguenessSpans = scanVagueness(normalized.text);
        const dependencyTraps = detectDependencyTraps(normalized.text);
        const detectedDomain = detectProjectDomain(normalized.text);
        const stage1Ms = Math.max(1, Math.round(performance.now() - tS10));

        safeEnqueue("stage", {
          stage: "stage1_prescan",
          status: "done",
          durationMs: stage1Ms,
          detail: `${threadMessages.length} turn(s) · ${vaguenessSpans.length} vague span(s) · ${dependencyTraps.length} trap(s) · ${detectedDomain.label}`,
        } satisfies SseStageEvent);

        // STAGE 2A & 2B: 7-Tier Dual-Agent AI Failover (with automatic local Tier 7 fallback)
        const extraction = await runDualAgentExtraction({
          rawSource: normalized.text,
          vaguenessSpans,
          dependencyTraps,
          forceHeuristic,
          allowKeylessPublic: piiShieldEnabled,
          signal: request.signal,
          onStage: (ev) => safeEnqueue("stage", ev),
        });

        if (request.signal.aborted || closed) {
          return;
        }

        // STAGE 3: Pure-TS Deterministic Hallucination Firewall (ALWAYS runs server-side)
        safeEnqueue("stage", {
          stage: "stage3_firewall",
          status: "start",
          detail: "Verifying every quote verbatim & enforcing zero-invention rules...",
        } satisfies SseStageEvent);

        const tS30 = performance.now();
        const provisionalFirewall = runDeterministicFirewall(
          normalized.text,
          extraction.candidateDraft,
          vaguenessSpans,
          {
            engine: extraction.engine,
            modelUsed: extraction.modelUsed,
            fallbackReason: extraction.fallbackReason,
            piiMaskedTokens,
            stageTimingsMs: {
              stage1PreScan: stage1Ms,
              stage2aMiner: extraction.stage2aMs,
              stage2bSkeptic: extraction.stage2bMs,
              stage3Firewall: 0,
              total: 0,
            },
          }
        );

        const readiness = computeReadiness(
          provisionalFirewall.claims,
          provisionalFirewall.conflicts
        );
        const stage3Ms = Math.max(1, Math.round(performance.now() - tS30));
        const totalMs = Math.max(1, Math.round(performance.now() - tTotal0));

        provisionalFirewall.audit.stageTimingsMs.stage3Firewall = stage3Ms;
        provisionalFirewall.audit.stageTimingsMs.total = totalMs;
        provisionalFirewall.audit.providerHealth = getProviderHealthSnapshot();

        safeEnqueue("stage", {
          stage: "stage3_firewall",
          status: "done",
          durationMs: stage3Ms,
          detail: `${provisionalFirewall.audit.blockedClaims.length} blocked · ${provisionalFirewall.audit.downgradedClaims.length} downgraded · ${readiness.score}/100`,
        } satisfies SseStageEvent);

        const payload: AnalyzeCompletePayload = {
          analyzedText: normalized.text,
          title: provisionalFirewall.title,
          detectedDomain: provisionalFirewall.detectedDomain,
          wasTruncated: normalized.wasTruncated,
          originalLength: normalized.originalLength,
          threadMessages,
          vaguenessSpans,
          claims: provisionalFirewall.claims,
          conflicts: provisionalFirewall.conflicts,
          dependencyTraps: provisionalFirewall.dependencyTraps,
          questions: provisionalFirewall.questions,
          readiness,
          audit: provisionalFirewall.audit,
        };

        safeEnqueue("complete", payload);
      } catch {
        if (!request.signal.aborted && !closed) {
          safeEnqueue("error", {
            error: "Unexpected server error while analyzing brief.",
            code: "INTERNAL_ERROR",
          });
        }
      } finally {
        request.signal.removeEventListener("abort", onAbort);
        closeStream();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      ...BASE_SECURITY_HEADERS,
    },
  });
}
