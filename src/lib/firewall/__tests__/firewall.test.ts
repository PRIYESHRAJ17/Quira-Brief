import { describe, expect, it } from "vitest";
import corpusData from "@/data/adversarial-corpus.json";
import { JUDGE_PRESETS } from "@/data/presets";
import {
  compileBriefArtifacts,
  formatBriefAsMarkdown,
  formatChecklistAsMarkdown,
  formatQuestionsForChannel,
} from "../brief-compiler";
import { runOfflineHeuristicAnalysis } from "../fallback";
import { runDeterministicFirewall } from "../firewall";
import { normalizeSourceText } from "../normalizer";
import { maskPii } from "../pii-shield";
import { runAllProofBenchTests } from "../proof-bench";
import {
  computeClaimWhatIfLift,
  computeConflictWhatIfLift,
  computeReadiness,
} from "../readiness";
import type { BriefSession } from "../schema";
import { parseThreadMessages } from "../thread-parser";
import { scanVagueness } from "../vagueness-scanner";

function makeSession(raw: string): BriefSession {
  const norm = normalizeSourceText(raw);
  const pii = maskPii(norm.text);
  const result = runOfflineHeuristicAnalysis(norm.text, {
    piiMaskedTokens: pii.totalMasked,
  });
  return {
    id: "sess-test",
    title: result.title,
    createdAt: "2026-12-30T12:00:00Z",
    updatedAt: "2026-12-30T12:00:00Z",
    rawSource: norm.text,
    maskedSource: pii.maskedText,
    piiShieldEnabled: true,
    piiMap: pii.piiMap,
    detectedDomain: result.detectedDomain,
    wasTruncated: norm.wasTruncated,
    originalLength: norm.originalLength,
    threadMessages: parseThreadMessages(norm.text),
    vaguenessSpans: result.vaguenessSpans,
    claims: result.claims,
    conflicts: result.conflicts,
    dependencyTraps: result.dependencyTraps,
    questions: result.questions,
    briefEdits: {},
    checklistOverrides: {},
    readiness: result.readiness,
    audit: result.audit,
  };
}

describe("deterministic firewall invariants", () => {
  it("hard-blocks unquoted LLM claims and auto-downgrades vague smuggling", () => {
    const src = "Build a modern website quickly";
    const vague = scanVagueness(src);
    const res = runDeterministicFirewall(
      src,
      {
        title: "Test",
        detectedDomain: "Marketing Website",
        claims: [
          {
            dim: "deliverables",
            status: "confirmed",
            title: "5 pages invented",
            statement: "Home, About, Services, Portfolio, Contact",
            partial: false,
            quote: "Home, About, Services, Portfolio, Contact",
            vagueTerms: [],
            builderReads: "",
            clientMayExpect: "",
            reworkRisk: "",
          },
          {
            dim: "constraints",
            status: "confirmed",
            title: "Modern design",
            statement: "Confirmed modern",
            partial: false,
            quote: "modern website",
            vagueTerms: [],
            builderReads: "",
            clientMayExpect: "",
            reworkRisk: "",
          },
          {
            dim: "deliverables",
            status: "confirmed",
            title: "Website",
            statement: "Website requested",
            partial: true,
            quote: "website",
            vagueTerms: [],
            builderReads: "",
            clientMayExpect: "",
            reworkRisk: "",
          },
        ],
        conflicts: [
          {
            title: "Fake conflict",
            description: "Should be blocked",
            severity: "blocker",
            quoteA: "Friday",
            quoteB: "next week",
            linkedDimensions: ["timeline"],
            resolutionHint: "Ask",
            builderReads: "",
            clientMayExpect: "",
          },
        ],
        questions: [],
      },
      vague,
      {
        engine: "gemini+ts",
        piiMaskedTokens: 0,
        stageTimingsMs: { stage1PreScan: 1, stage2aMiner: 100, stage2bSkeptic: 100, stage3Firewall: 1, total: 202 },
      }
    );

    expect(res.audit.blockedClaims.length).toBe(2); // 1 fake claim + 1 fake conflict
    expect(res.audit.downgradedClaims.length).toBe(1); // "modern website"
    expect(res.claims.find((c) => c.dim === "constraints")?.status).toBe("unclear");
    expect(res.claims.find((c) => c.dim === "deliverables")?.status).toBe("confirmed");
    expect(res.conflicts.length).toBe(0);
  });

  it("matches exact Round 1 PDF math: Specimen A = 21/100, Specimen B = 20/100", () => {
    const specA = makeSession(JUDGE_PRESETS[0]!.text);
    expect(specA.readiness.score).toBe(21);
    expect(specA.readiness.verdict).toBe("DO_NOT_START");
    const websiteClaim = specA.claims.find((c) => c.status === "confirmed");
    expect(websiteClaim?.evidence).toMatchObject({ start: 15, end: 22, quote: "website" });

    const specB = makeSession(JUDGE_PRESETS[1]!.text);
    expect(specB.piiMap.length).toBe(2);
    expect(specB.conflicts.length).toBe(1);
    expect(specB.readiness.score).toBe(20);
    expect(specB.readiness.verdict).toBe("DO_NOT_START");
    expect(specB.audit.verifiedQuoteRate).toBe(1);
    expect(specB.dependencyTraps.map((t) => t.ruleId)).toEqual(
      expect.arrayContaining(["payments", "auth"])
    );
  });

  it("unwraps paired outer quotes cleanly without breaking embedded quotes", () => {
    const src = "Client said “build a modern website” soon.";
    const res = runOfflineHeuristicAnalysis(src);
    expect(res.claims.some((c) => c.status === "confirmed" && c.evidence?.quote === "website")).toBe(true);
    expect(res.audit.verifiedQuoteRate).toBe(1);
  });

  it("scores Clear Spec Control >= 85 READY_FOR_SIGN_OFF with zero false alarms", () => {
    const clear = makeSession(JUDGE_PRESETS[4]!.text);
    expect(clear.conflicts.length).toBe(0);
    expect(clear.dependencyTraps.length).toBe(0);
    expect(clear.vaguenessSpans.length).toBe(0);
    expect(clear.readiness.score).toBeGreaterThanOrEqual(85);
    expect(clear.readiness.verdict).toBe("READY_FOR_SIGN_OFF");
  });

  it("computes accurate +X pts What-If lifts", () => {
    const specB = makeSession(JUDGE_PRESETS[1]!.text);
    const conflictLift = computeConflictWhatIfLift(
      specB.claims,
      specB.conflicts,
      specB.conflicts[0]!.id
    );
    expect(conflictLift).toBe(15);

    const dodLift = computeClaimWhatIfLift(
      specB.claims,
      specB.conflicts,
      "definition_of_done"
    );
    expect(dodLift).toBe(15);
  });

  it("compiles Brief, Safe/Blocked Checklist, Guardrails, Client-Safe MD & 3-Channel Questions", () => {
    const specB = makeSession(JUDGE_PRESETS[1]!.text);
    const artifacts = compileBriefArtifacts(specB);

    expect(artifacts.briefFields.find((f) => f.dim === "definition_of_done")?.isLockedTbc).toBe(
      true
    );
    expect(artifacts.checklist.some((i) => i.lane === "safe")).toBe(true);
    expect(artifacts.checklist.some((i) => i.lane === "blocked")).toBe(true);
    expect(artifacts.outOfScopeClauses.length).toBeGreaterThan(0);

    const mdClient = formatBriefAsMarkdown(specB, artifacts, true);
    expect(mdClient).not.toContain("DO NOT START");
    expect(mdClient).toContain("Pending Confirmation");

    const mdCheck = formatChecklistAsMarkdown(artifacts.checklist);
    expect(mdCheck).toContain("### Safe to Scope Now");
    expect(mdCheck).toContain("### Blocked Pending Client Answer");

    const wa = formatQuestionsForChannel(specB.questions, "whatsapp", "Product Site");
    const em = formatQuestionsForChannel(specB.questions, "email", "Product Site");
    const md = formatQuestionsForChannel(specB.questions, "markdown", "Product Site");
    expect(wa).toContain("(a)");
    expect(em).toContain("Subject:");
    expect(md).toContain("**[BLOCKER]**");
  });

  it("passes all 3 interactive Firewall Proof Bench self-tests", () => {
    const results = runAllProofBenchTests();
    expect(results.length).toBe(3);
    for (const r of results) {
      expect(r.passed).toBe(true);
    }
  });
});

describe("adversarial corpus regression suite (22 fixtures)", () => {
  const fixtures = corpusData as Array<Record<string, unknown>>;

  for (const fx of fixtures) {
    it(`fixture: ${String(fx.id)}`, () => {
      const text = fx.repeatBase
        ? String(fx.repeatBase).repeat(Number(fx.repeatCount))
        : String(fx.text);
      const norm = normalizeSourceText(text);

      if (fx.expectedSignal) {
        expect(norm.signalQuality).toBe(fx.expectedSignal);
        return;
      }

      if (fx.expectTruncated) {
        expect(norm.wasTruncated).toBe(true);
        return;
      }

      const pii = maskPii(norm.text);
      if (typeof fx.expectPiiMin === "number") {
        expect(pii.totalMasked).toBeGreaterThanOrEqual(fx.expectPiiMin);
      }
      if (typeof fx.expectPiiTotal === "number") {
        expect(pii.totalMasked).toBe(fx.expectPiiTotal);
      }

      const threads = parseThreadMessages(norm.text);
      if (typeof fx.expectThreadTurns === "number") {
        expect(threads.length).toBe(fx.expectThreadTurns);
        for (const m of threads) {
          expect(norm.text.slice(m.contentStartOffset, m.contentEndOffset)).toBe(m.content);
        }
      }

      const vague = scanVagueness(norm.text);
      if (Array.isArray(fx.mustFlagVague)) {
        const lowerHits = vague.map((v) => v.term.toLowerCase());
        for (const expectedTerm of fx.mustFlagVague) {
          expect(lowerHits).toContain(String(expectedTerm).toLowerCase());
        }
      }
      if (Array.isArray(fx.mustNotFlagVague)) {
        const lowerHits = vague.map((v) => v.term.toLowerCase());
        for (const forbidden of fx.mustNotFlagVague) {
          expect(lowerHits).not.toContain(String(forbidden).toLowerCase());
        }
      }

      const analysis = runOfflineHeuristicAnalysis(norm.text, {
        piiMaskedTokens: pii.totalMasked,
      });

      if (typeof fx.expectedReadiness === "number") {
        expect(analysis.readiness.score).toBe(fx.expectedReadiness);
      }
      if (typeof fx.expectedReadinessMin === "number") {
        expect(analysis.readiness.score).toBeGreaterThanOrEqual(fx.expectedReadinessMin);
      }
      if (fx.expectedVerdict) {
        expect(analysis.readiness.verdict).toBe(fx.expectedVerdict);
      }
      if (typeof fx.expectConflictsMin === "number") {
        expect(analysis.conflicts.length).toBeGreaterThanOrEqual(fx.expectConflictsMin);
      }
      if (typeof fx.expectConflictsMax === "number") {
        expect(analysis.conflicts.length).toBeLessThanOrEqual(fx.expectConflictsMax);
      }
      if (typeof fx.expectDepsMin === "number") {
        expect(analysis.dependencyTraps.length).toBeGreaterThanOrEqual(fx.expectDepsMin);
      }
      if (Array.isArray(fx.mustConfirm)) {
        const confirmedQuotes = analysis.claims
          .filter((c) => c.status === "confirmed")
          .map((c) => c.evidence?.quote.toLowerCase() ?? "");
        for (const q of fx.mustConfirm) {
          expect(confirmedQuotes).toContain(String(q).toLowerCase());
        }
      }
      // Every confirmed quote MUST be a real slice of the source string!
      for (const claim of analysis.claims) {
        if (claim.status === "confirmed" && claim.provenance === "quote") {
          expect(norm.text.slice(claim.evidence.start, claim.evidence.end)).toBe(
            claim.evidence.quote
          );
        }
      }
      // Sanity: readiness score matches recomputation (including dependency trap penalty/cap parity)
      expect(
        computeReadiness(analysis.claims, analysis.conflicts, {
          dependencyTraps: analysis.dependencyTraps,
        }).score
      ).toBe(analysis.readiness.score);
    });
  }
});
