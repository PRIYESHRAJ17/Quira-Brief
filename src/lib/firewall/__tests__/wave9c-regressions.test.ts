import { describe, expect, it } from "vitest";
import {
  appendVersionSnapshot,
  buildHeuristicDraft,
  buildNaiveVsQuiraBriefComparison,
  buildRollbackSession,
  compileBriefArtifacts,
  computeReadiness,
  createVersionSnapshot,
  maskPii,
  normalizeSourceText,
  parseThreadMessages,
  runDeterministicFirewall,
  scanVagueness,
  verifyRevisionAgainstFindings,
  type BriefSession,
} from "@/lib/firewall";

function makeSession(raw: string): BriefSession {
  const normalized = normalizeSourceText(raw);
  const pii = maskPii(normalized.text);
  const vagueness = scanVagueness(pii.maskedText);
  const draft = buildHeuristicDraft(pii.maskedText, vagueness);
  const fw = runDeterministicFirewall(pii.maskedText, draft, vagueness, {
    engine: "heuristic",
    piiMaskedTokens: pii.totalMasked,
    stageTimingsMs: {
      stage1PreScan: 1,
      stage2aMiner: 1,
      stage2bSkeptic: 1,
      stage3Firewall: 1,
      total: 4,
    },
  });
  const base: BriefSession = {
    id: "sess-w9c",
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
  base.versions = [createVersionSnapshot(base, 1, "initial", "Initial compiled brief")];
  return base;
}

describe("Wave 9C — Rollback Split-Brain & Cross-Tab Sync Regressions", () => {
  it("clears stale Grill-Me answers & cachedOptimized when rolling back to v1", () => {
    const v1 = makeSession("Build a modern website for my bakery");
    const v2Claims = [
      ...v1.claims,
      {
        id: "grill-deliv",
        status: "confirmed" as const,
        dim: "deliverables" as const,
        title: "Grill-Me · Deliverables",
        statement: "5 responsive pages: Home, Menu, About, Contact, Checkout",
        partial: false as const,
        evidence: null,
        provenance: "human" as const,
        humanNote: "5 responsive pages",
        resolvedAt: new Date().toISOString(),
      },
    ];
    const v2: BriefSession = {
      ...v1,
      claims: v2Claims,
      briefEdits: { deliverables: "5 responsive pages: Home, Menu, About, Contact, Checkout" },
      readiness: computeReadiness(v2Claims, v1.conflicts, {
        dependencyTraps: v1.dependencyTraps,
        briefEdits: { deliverables: "5 responsive pages: Home, Menu, About, Contact, Checkout" },
      }),
      promptStudioState: {
        target: "universal",
        modelFamily: "standard_chat",
        mode: "strict",
        includeQuotes: true,
        includeExclusions: true,
        includeAcceptanceChecks: true,
        includeFollowUps: true,
        rehydratePii: false,
        cursorGlobs: "*.ts",
        cursorAlwaysApply: true,
        variableBindings: {},
        wizardIds: [],
        includeExamples: false,
        expectedResults: "",
        refinementNotes: [],
        grillAnswers: {
          q1: {
            optionIndex: 0,
            value: "5 responsive pages",
            label: "Deliverables",
          },
        },
        cachedOptimized: {
          cacheKey: "k1",
          prompt: "cached prompt",
          violations: [],
          changelog: ["cached"],
          engine: "local",
          verifierStatus: "verified",
          fromCache: false,
          createdAt: new Date().toISOString(),
        },
      },
    };
    v2.versions = appendVersionSnapshot(v2, "grill_interview", "Applied Grill-Me Q&A");

    const rolled = buildRollbackSession(v2, 1);
    expect(rolled).not.toBeNull();
    expect(rolled!.promptStudioState?.grillAnswers).toEqual({});
    expect(rolled!.promptStudioState?.cachedOptimized).toBeUndefined();
    expect(rolled!.briefEdits).toEqual({});
  });

  it("preserves Grill-Me answers when rolling back to a snapshot that has Grill-Me claims", () => {
    const v1 = makeSession("Build a bakery website");
    const grillClaim = {
      id: "grill-deliv",
      status: "confirmed" as const,
      dim: "deliverables" as const,
      title: "Grill-Me · Deliverables",
      statement: "3 pages: Home, Menu, Order",
      partial: false as const,
      evidence: null,
      provenance: "human" as const,
      humanNote: "3 pages: Home, Menu, Order",
      resolvedAt: new Date().toISOString(),
    };
    const v2: BriefSession = {
      ...v1,
      claims: [...v1.claims, grillClaim],
      readiness: computeReadiness([...v1.claims, grillClaim], v1.conflicts),
      promptStudioState: {
        target: "universal",
        modelFamily: "standard_chat",
        mode: "strict",
        includeQuotes: true,
        includeExclusions: true,
        includeAcceptanceChecks: true,
        includeFollowUps: true,
        rehydratePii: false,
        cursorGlobs: "*.ts",
        cursorAlwaysApply: true,
        variableBindings: {},
        wizardIds: [],
        includeExamples: false,
        expectedResults: "",
        refinementNotes: [],
        grillAnswers: {
          q1: { optionIndex: 0, value: "3 pages", label: "Deliverables" },
        },
      },
    };
    v2.versions = appendVersionSnapshot(v2, "grill_interview", "Grill-Me v2");
    const v3: BriefSession = {
      ...v2,
      briefEdits: { timeline: "Ship by March 15, 2027" },
    };
    v3.versions = appendVersionSnapshot(v3, "edit_brief", "Edited timeline");

    const rolledToV2 = buildRollbackSession(v3, 2);
    expect(rolledToV2).not.toBeNull();
    expect(Object.keys(rolledToV2!.promptStudioState?.grillAnswers ?? {})).toEqual(["q1"]);
  });

  it("does not duplicate conflict quotes across secondary dimensions in Naive vs Quira", () => {
    const sess = makeSession("We need this done next Friday. Also we can launch in 3 weeks.");
    sess.conflicts = [
      {
        id: "cf-time-own",
        severity: "blocker",
        title: "Contradictory launch dates",
        description: "Two conflicting launch dates stated in source text.",
        resolutionHint: "Confirm single authoritative launch date.",
        mismatch: {
          builderReads: "Assumes later date (in 3 weeks)",
          clientMayExpect: "Assumes earlier date (next Friday)",
          reworkRisk: "Broken launch promise and rushed QA",
        },
        linkedDimensions: ["timeline", "ownership"],
        quoteA: {
          quote: "next Friday",
          start: 19,
          end: 30,
          turn: 1,
          matchTier: 1,
        },
        quoteB: {
          quote: "in 3 weeks",
          start: 51,
          end: 61,
          turn: 1,
          matchTier: 1,
        },
        resolved: false,
      },
    ];
    sess.readiness = computeReadiness(sess.claims, sess.conflicts);

    const artifacts = compileBriefArtifacts(sess);
    const gate = verifyRevisionAgainstFindings(sess, artifacts);
    const cmp = buildNaiveVsQuiraBriefComparison(sess, artifacts, gate);

    const timelineRow = cmp.rows.find((r) => r.dim === "timeline")!;
    const ownershipRow = cmp.rows.find((r) => r.dim === "ownership")!;

    expect(timelineRow.genericAiInvented).toContain("next Friday");
    expect(ownershipRow.genericAiInvented).not.toContain("next Friday");
    expect(ownershipRow.quiraAction).toMatch(/Held pending/i);
  });

  it("marks confirmed human-overridden dimension as verified instead of stale downgraded", () => {
    const sess = makeSession("Need a modern landing page by next Monday.");
    sess.claims = sess.claims.map((c) =>
      c.dim === "deliverables"
        ? {
            id: c.id,
            status: "confirmed" as const,
            dim: "deliverables" as const,
            title: "Confirmed · Deliverables",
            statement: "1 landing page with 5 sections verified at 1440px and 390px viewports",
            partial: false as const,
            evidence: null,
            provenance: "human" as const,
            humanNote: "1 landing page with 5 sections verified at 1440px and 390px viewports",
            resolvedAt: new Date().toISOString(),
          }
        : c
    );
    sess.briefEdits = {
      deliverables: "1 landing page with 5 sections verified at 1440px and 390px viewports",
    };
    sess.readiness = computeReadiness(sess.claims, sess.conflicts, {
      dependencyTraps: sess.dependencyTraps,
      briefEdits: sess.briefEdits,
    });

    const artifacts = compileBriefArtifacts(sess);
    const gate = verifyRevisionAgainstFindings(sess, artifacts);
    const cmp = buildNaiveVsQuiraBriefComparison(sess, artifacts, gate);

    const delivRow = cmp.rows.find((r) => r.dim === "deliverables")!;
    expect(delivRow.quiraStatus).toBe("verified");
  });
});
