import { describe, expect, it } from "vitest";
import { JUDGE_PRESETS } from "@/data/presets";
import {
  BRIEF_DIMENSIONS,
  buildHeuristicDraft,
  buildNaiveVsQuiraBriefComparison,
  buildPrintableBriefHtml,
  compileBriefArtifacts,
  computeReadiness,
  computeTrapWhatIfLift,
  maskPii,
  normalizeSourceText,
  parseThreadMessages,
  runDeterministicFirewall,
  scanVagueness,
  verifyRevisionAgainstFindings,
  type BriefSession,
  type DependencyTrap,
  type VerifiedClaim,
} from "@/lib/firewall";

function makeSession(presetIndex: number): BriefSession {
  const preset = JUDGE_PRESETS[presetIndex]!;
  const normalized = normalizeSourceText(preset.text);
  const pii = maskPii(normalized.text);
  const vagueness = scanVagueness(pii.maskedText);
  const draft = buildHeuristicDraft(pii.maskedText, vagueness);
  const fw = runDeterministicFirewall(pii.maskedText, draft, vagueness, {
    engine: "heuristic",
    piiMaskedTokens: pii.totalMasked,
    stageTimingsMs: { stage1PreScan: 1, stage2aMiner: 1, stage2bSkeptic: 1, stage3Firewall: 1, total: 4 },
  });
  return {
    id: `w8-preset-${presetIndex}`,
    title: fw.title,
    createdAt: "2026-12-31T09:00:00.000Z",
    updatedAt: "2026-12-31T09:00:00.000Z",
    rawSource: normalized.text,
    maskedSource: pii.maskedText,
    piiShieldEnabled: true,
    piiMap: pii.piiMap,
    detectedDomain: fw.detectedDomain,
    wasTruncated: normalized.wasTruncated,
    originalLength: normalized.originalLength,
    threadMessages: parseThreadMessages(pii.maskedText),
    vaguenessSpans: vagueness,
    claims: fw.claims,
    conflicts: fw.conflicts,
    dependencyTraps: fw.dependencyTraps,
    questions: fw.questions,
    briefEdits: {},
    checklistOverrides: {},
    readiness: computeReadiness(fw.claims, fw.conflicts, {
      dependencyTraps: fw.dependencyTraps,
      briefEdits: {},
    }),
    audit: fw.audit,
  };
}

describe("Wave 8 · Harsh Brief Readiness Caps (Vague Edits, Stubs & Open Traps)", () => {
  it("preserves exact baseline scores across Preset 01 (21), Preset 02 (20), Preset 05 (100)", () => {
    expect(makeSession(0).readiness.score).toBe(21);
    expect(makeSession(1).readiness.score).toBe(20);
    expect(makeSession(4).readiness.score).toBe(100);
  });

  it("downgrades vague briefEdits & caps Readiness <= 69 (blocks READY_FOR_SIGN_OFF)", () => {
    const p5 = makeSession(4);
    const res = computeReadiness(p5.claims, p5.conflicts, {
      dependencyTraps: [],
      briefEdits: { constraints: "Make it fast and modern" },
    });
    expect(res.vagueBlockedDims).toBe(1);
    expect(res.dimensions.find((d) => d.dim === "constraints")?.state).toBe("unclear");
    expect(res.score).toBeLessThanOrEqual(69);
    expect(res.verdict).toBe("PROCEED_WITH_CAUTION");
    expect(res.verdictLabel).toContain("VAGUE SPEC");
  });

  it("downgrades TBD/placeholder stubs in briefEdits to missing (0 pts)", () => {
    const p5 = makeSession(4);
    const res = computeReadiness(p5.claims, p5.conflicts, {
      dependencyTraps: [],
      briefEdits: { timeline: "Launch date TBD next sprint" },
    });
    const tl = res.dimensions.find((d) => d.dim === "timeline");
    expect(tl?.state).toBe("missing");
    expect(tl?.points).toBe(0);
    expect(res.score).toBeLessThanOrEqual(85);
  });

  it("deducts −5 pts per open Dependency Trap and caps Readiness <= 79 until traps resolve", () => {
    const p5 = makeSession(4);
    const traps: DependencyTrap[] = [
      {
        id: "trap-pay",
        ruleId: "payments",
        label: "Payments & KYC",
        dim: "features",
        evidence: { quote: "payments", start: 0, end: 8, turn: 1, matchTier: 1 },
        unsettledDecisions: ["Gateway KYC", "Refund policy"],
        mismatch: {
          builderReads: "One-time checkout",
          clientMayExpect: "Subscriptions + GST",
          reworkRisk: "Major billing rework",
        },
        questionPrompt: "Which payment scope?",
        quickOptions: ["One-time checkout", "Invoicing only", "Defer payments"],
        resolved: false,
      },
      {
        id: "trap-auth",
        ruleId: "auth",
        label: "Auth & Roles",
        dim: "constraints",
        evidence: { quote: "login", start: 10, end: 15, turn: 1, matchTier: 1 },
        unsettledDecisions: ["OAuth vs SSO", "Admin RBAC"],
        mismatch: {
          builderReads: "Simple email login",
          clientMayExpect: "Enterprise SSO",
          reworkRisk: "Auth overhaul",
        },
        questionPrompt: "Which auth scope?",
        quickOptions: ["Email + Google OAuth", "Magic link only", "No login in v1"],
        resolved: false,
      },
    ];

    const withTwoTraps = computeReadiness(p5.claims, p5.conflicts, {
      dependencyTraps: traps,
      briefEdits: {},
    });
    expect(withTwoTraps.unresolvedTraps).toBe(2);
    expect(withTwoTraps.trapPenalty).toBe(10);
    expect(withTwoTraps.score).toBeLessThanOrEqual(79);
    expect(withTwoTraps.verdict).toBe("PROCEED_WITH_CAUTION");
    expect(withTwoTraps.verdictLabel).toContain("2 TRAPS");

    // Lift preview for resolving one trap is positive (from 79 capped to 79 or higher after both)
    const oneResolved = traps.map((t, i) => (i === 0 ? { ...t, resolved: true } : t));
    const liftLast = computeTrapWhatIfLift(p5.claims, p5.conflicts, oneResolved, "trap-auth");
    expect(liftLast).toBe(21); // 79 -> 100!

    const allResolved = traps.map((t) => ({ ...t, resolved: true }));
    const clean = computeReadiness(p5.claims, p5.conflicts, {
      dependencyTraps: allResolved,
      briefEdits: {},
    });
    expect(clean.score).toBe(100);
    expect(clean.verdict).toBe("READY_FOR_SIGN_OFF");
  });

  it("downgrades vague human-confirmed claims even without briefEdits", () => {
    const p5 = makeSession(4);
    const claims: VerifiedClaim[] = p5.claims.map((c) =>
      c.dim === "deliverables"
        ? {
            id: c.id,
            status: "confirmed",
            dim: "deliverables",
            title: "Manual deliverables",
            statement: "Build a modern clean website asap",
            partial: false,
            evidence: null,
            provenance: "human",
            humanNote: "Build a modern clean website asap",
            resolvedAt: "2026-12-31T09:00:00.000Z",
          }
        : c
    );
    const res = computeReadiness(claims, []);
    expect(res.vagueBlockedDims).toBe(1);
    expect(res.score).toBeLessThanOrEqual(69);
  });
});

describe("Wave 8 · Generic AI vs Quira Firewall Brief Proof", () => {
  it("flags >= 5 Generic AI inventions vs 0 Quira inventions on Preset 01", () => {
    const p1 = makeSession(0);
    const art = compileBriefArtifacts(p1);
    const gate = verifyRevisionAgainstFindings(p1, art);
    const cmp = buildNaiveVsQuiraBriefComparison(p1, art, gate);
    expect(cmp.rows.length).toBe(6);
    expect(cmp.inventedAssumptionsCount).toBeGreaterThanOrEqual(5);
    expect(cmp.quiraInventionsCount).toBe(0);
  });

  it("flags missed conflict & traps on Preset 02 and zero inventions on Preset 05", () => {
    const p2 = makeSession(1);
    const c2 = buildNaiveVsQuiraBriefComparison(
      p2,
      compileBriefArtifacts(p2),
      verifyRevisionAgainstFindings(p2, compileBriefArtifacts(p2))
    );
    expect(c2.missedConflictsCount).toBeGreaterThanOrEqual(1);
    expect(c2.rows.some((r) => r.quiraStatus === "conflict_blocked")).toBe(true);

    const p5 = makeSession(4);
    const c5 = buildNaiveVsQuiraBriefComparison(
      p5,
      compileBriefArtifacts(p5),
      verifyRevisionAgainstFindings(p5, compileBriefArtifacts(p5))
    );
    expect(c5.inventedAssumptionsCount).toBe(0);
    expect(c5.missedConflictsCount).toBe(0);
    expect(c5.missedTrapsCount).toBe(0);
  });
});

describe("Wave 8 · Printable HTML / Save-as-PDF Sign-Off Brief", () => {
  it("escapes XSS payloads, masks secrets even in clientSafe mode, rehydrates emails when opted in, and renders 6 dims + Sign-Off", () => {
    const base = makeSession(4);
    const secret = "sk-proj-SUPERSECRET1234567890";
    const email = "founder@acme.example";
    const raw = `Project: <script>alert(1)</script> Brief\nContact ${email} token ${secret}`;
    const pii = maskPii(raw);
    const xssSession: BriefSession = {
      ...base,
      title: "<script>alert(1)</script> Brief",
      rawSource: raw,
      maskedSource: pii.maskedText,
      piiMap: pii.piiMap,
      briefEdits: {
        deliverables: `Deliver 4 pages to ${pii.maskedText}`,
      },
    };
    const art = compileBriefArtifacts(xssSession);
    const gate = verifyRevisionAgainstFindings(xssSession, art);

    const htmlClient = buildPrintableBriefHtml(xssSession, art, gate, { clientSafe: true });
    expect(htmlClient).not.toContain("<script>alert(1)</script>");
    expect(htmlClient).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(htmlClient).not.toContain(secret);
    expect(htmlClient).toContain(email);
    expect(htmlClient).toContain("Formal Scope Sign-Off");
    for (const dim of BRIEF_DIMENSIONS) {
      expect(htmlClient).toContain(
        art.briefFields.find((f) => f.dim === dim)!.label
      );
    }

    const htmlInternal = buildPrintableBriefHtml(xssSession, art, gate, { clientSafe: false });
    expect(htmlInternal).not.toContain(email);
    expect(htmlInternal).not.toContain(secret);
  });
});
