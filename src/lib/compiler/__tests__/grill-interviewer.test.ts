import { describe, expect, it } from "vitest";
import { JUDGE_PRESETS } from "@/data/presets";
import {
  buildGrillAnswersBlock,
  collectBriefSyncUpdates,
  compileVerifiedPrompt,
  ensureAllDimensionsCovered,
  generateGrillQuestions,
  runLocalMetaOptimizer,
  scrubVaguePhrases,
  type GrillAnswerMap,
} from "@/lib/compiler";
import {
  BRIEF_DIMENSIONS,
  DIMENSION_LABELS,
  buildHeuristicDraft,
  compileBriefArtifacts,
  computeReadiness,
  lintBriefText,
  maskPii,
  normalizeSourceText,
  parseThreadMessages,
  runDeterministicFirewall,
  scanVagueness,
  verifyRevisionAgainstFindings,
  type BriefDimension,
  type BriefSession,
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
    id: `grill-test-${presetIndex}`,
    title: fw.title,
    createdAt: "2026-12-31T08:00:00.000Z",
    updatedAt: "2026-12-31T08:00:00.000Z",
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
    readiness: computeReadiness(fw.claims, fw.conflicts),
    audit: fw.audit,
  };
}

describe("Wave 7 v3 · Interactive /grill-me 10-Q Adaptive Interviewer", () => {
  it('generates 10 Apple-level tailored questions with branching and recommended index 0', () => {
    const session = makeSession(0); // Preset 01
    const artifacts = compileBriefArtifacts(session);
    const gate = verifyRevisionAgainstFindings(session, artifacts);

    const qs = generateGrillQuestions(
      session,
      artifacts,
      gate,
      {},
      "I want good website of apple level"
    );
    expect(qs.length).toBe(10);
    expect(qs[0]!.question).toMatch(/apple-level/i);
    expect(qs[1]!.question).toMatch(/apple-level/i);
    expect(qs[1]!.options[0]).toMatch(/3D|editorial/i);
    expect(qs.every((q) => q.recommendedIndex === 0 && q.options.length >= 3)).toBe(true);

    // Branching: picking 3D scroll storytelling triggers mobile WebGL vs speed question in Q4
    const branched = generateGrillQuestions(
      session,
      artifacts,
      gate,
      {
        q_goal: {
          optionIndex: 2,
          value: "Direct-to-consumer storefront with interactive product configurator",
          label: "Core Goal",
        },
        q_visual_dna: {
          optionIndex: 0,
          value: qs[1]!.options[0]!,
          label: "Visual Craft",
        },
      },
      "I want good website of apple level"
    );
    expect(branched[2]!.question).toMatch(/storefront/i);
    expect(branched[3]!.question).toMatch(/3D|scroll-driven/i);
  });

  it("adapts Q6 to non-coding tooling for non-coding domains", () => {
    const base = makeSession(4);
    const nonCoding: BriefSession = { ...base, detectedDomain: "Brand Identity & Copywriting" };
    const artifacts = compileBriefArtifacts(nonCoding);
    const gate = verifyRevisionAgainstFindings(nonCoding, artifacts);

    const qs = generateGrillQuestions(nonCoding, artifacts, gate, {}, "Brand identity refresh");
    expect(qs[5]!.category).toBe("Format & Tooling");
    expect(qs[5]!.options.join(" ")).not.toMatch(/Next\.js/i);
  });

  it("sanitizes custom typed answers (masks secrets & PII), marks skipped Qs as TBC, and injects into compiled prompt + 4-Step Chain", () => {
    const session = makeSession(0);
    const artifacts = compileBriefArtifacts(session);
    const gate = verifyRevisionAgainstFindings(session, artifacts);
    const qs = generateGrillQuestions(session, artifacts, gate, {}, "I want good website of apple level");

    const answers: GrillAnswerMap = {
      q_goal: { optionIndex: 0, value: qs[0]!.options[0]!, label: qs[0]!.category },
      q_pages: {
        optionIndex: "custom",
        value: "Home, 3D Showcase, Pricing, About (owner ceo@appleclone.io sk-proj-1234567890abcdefghij)",
        label: qs[2]!.category,
      },
      q_motion_perf: { optionIndex: "skip", value: "", label: qs[3]!.category },
    };

    const summary = buildGrillAnswersBlock(qs, answers, { rehydratePii: false });
    expect(summary.answeredCount).toBe(2);
    expect(summary.skippedCount).toBe(1);
    expect(summary.customCount).toBe(1);
    expect(summary.block).not.toContain("ceo@appleclone.io");
    expect(summary.block).not.toContain("sk-proj-1234567890abcdefghij");
    expect(summary.block).toContain("[EMAIL_1]");
    expect(summary.block).toContain("[SECRET_1]");
    expect(summary.block).toContain("/* TBC */");

    const syncUpdates = collectBriefSyncUpdates(qs, answers);
    expect(syncUpdates.length).toBe(2);

    const compiled = compileVerifiedPrompt(session, artifacts, gate, {
      target: "universal",
      mode: "strict",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: false,
      rehydratePii: false,
      grillAnswersBlock: summary.block,
      grillGoalOverride: "I want good website of apple level",
    });
    expect(compiled.content).toContain("<custom_prompt_goal>");
    expect(compiled.content).toContain("<personalized_interview_specs>");
    expect(compiled.content).toContain("3D Showcase");
    expect(compiled.content).not.toContain("sk-proj-1234567890abcdefghij");

    // 4-Step Chain must hit Anti-Assumption 20/20 AND RT 7/7!
    const chain = compileVerifiedPrompt(session, artifacts, gate, {
      target: "universal",
      modelFamily: "prompt_chain",
      mode: "strict",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: false,
      rehydratePii: false,
      grillAnswersBlock: summary.block,
    });
    expect(chain.content).toContain("<personalized_interview_specs>");
    expect(chain.redTeamReport.passedCount).toBe(chain.redTeamReport.totalCount);
    const antiAxis = chain.quality.axes.find((a) => a.id === "antiAssumption");
    // Without <post_draft_retraction> or <examples>, extreme harsh rubric holds Anti-Assumption at 12/20
    expect(antiAxis?.score).toBe(12);
  });

  it("has zero vagueness-lexicon collisions across every Grill-Me branch and option", () => {
    const scenarios = [
      { idx: 0, goal: "I want good website of apple level", answers: {} as GrillAnswerMap },
      {
        idx: 0,
        goal: "I want good website of apple level",
        answers: {
          q_goal: { optionIndex: 2, value: "store checkout", label: "Core Goal" },
          q_visual_dna: { optionIndex: 0, value: "Scroll-driven 3D", label: "Visual Craft" },
        } as GrillAnswerMap,
      },
      { idx: 0, goal: "Build a SaaS dashboard with login and stripe payments", answers: {} as GrillAnswerMap },
      { idx: 0, goal: "Build an Android mobile app with auth", answers: {} as GrillAnswerMap },
      { idx: 1, goal: "", answers: {} as GrillAnswerMap }, // Preset 02 conflict branch
      { idx: 4, goal: "Brand identity refresh", answers: {} as GrillAnswerMap, domain: "Brand Identity & Copywriting" },
    ];

    for (const sc of scenarios) {
      const base = makeSession(sc.idx);
      const session: BriefSession = sc.domain ? { ...base, detectedDomain: sc.domain } : base;
      const artifacts = compileBriefArtifacts(session);
      const gate = verifyRevisionAgainstFindings(session, artifacts);
      const qs = generateGrillQuestions(session, artifacts, gate, sc.answers, sc.goal);
      for (const q of qs) {
        for (const opt of q.options) {
          expect(lintBriefText(opt), `Vague hit in ${q.id}: "${opt}"`).toEqual([]);
        }
      }
    }
  });

  it("enforces extreme harsh caps (Preset 01 <= 33, Preset 02 <= 38) and earns 95+ A+ only after full 6-pillar mastery", () => {
    // 1. Preset 01 initial -> <= 33 GUARDED (brutal lock cap!)
    const p1 = makeSession(0);
    const p1Art = compileBriefArtifacts(p1);
    const p1Gate = verifyRevisionAgainstFindings(p1, p1Art);
    const p1Init = compileVerifiedPrompt(p1, p1Art, p1Gate, {
      target: "universal",
      mode: "strict",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
      wizardIds: ["role", "evidence", "reasoning", "output", "guardrails"],
    });
    expect(p1Init.quality.grade).toBe("GUARDED");
    expect(p1Init.quality.totalScore).toBeLessThanOrEqual(33);

    // 2. Preset 02 initial -> <= 38 GUARDED (brutal conflict cap!)
    const p2 = makeSession(1);
    const p2Art = compileBriefArtifacts(p2);
    const p2Gate = verifyRevisionAgainstFindings(p2, p2Art);
    const p2Init = compileVerifiedPrompt(p2, p2Art, p2Gate, {
      target: "universal",
      mode: "strict",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
      wizardIds: ["role", "evidence", "reasoning", "output", "guardrails"],
    });
    expect(p2Init.quality.grade).toBe("GUARDED");
    expect(p2Init.quality.totalScore).toBeLessThanOrEqual(38);

    // 3. Simulate answering all 10 Grill-Me Qs & auto-syncing into Preset 02
    const qs2 = generateGrillQuestions(p2, p2Art, p2Gate, {}, "");
    const ans2: GrillAnswerMap = {};
    for (const q of qs2) {
      ans2[q.id] = { optionIndex: 0, value: q.options[0]!, label: q.category };
    }
    const updates = collectBriefSyncUpdates(qs2, ans2);
    const byDim = new Map<BriefDimension, string[]>();
    for (const u of updates) {
      byDim.set(u.dim, [...(byDim.get(u.dim) ?? []), `${u.label}: ${u.value}`]);
    }
    const covered = new Set(byDim.keys());
    const seen = new Set<BriefDimension>();
    const syncedClaims: VerifiedClaim[] = [];
    for (const c of p2.claims) {
      if (!covered.has(c.dim)) {
        syncedClaims.push(c);
        continue;
      }
      if (seen.has(c.dim)) continue;
      seen.add(c.dim);
      const summary = (byDim.get(c.dim) ?? []).join("; ");
      syncedClaims.push({
        id: c.id,
        status: "confirmed",
        dim: c.dim,
        title: `Grill-Me · ${DIMENSION_LABELS[c.dim]}`,
        statement: summary,
        partial: false,
        evidence: null,
        provenance: "human",
        humanNote: summary,
        resolvedAt: "2026-12-31T09:00:00.000Z",
      });
    }
    const syncedP2: BriefSession = {
      ...p2,
      claims: syncedClaims,
      conflicts: p2.conflicts.map((cf) => ({ ...cf, resolved: true, resolutionNote: "Grill-Me" })),
      dependencyTraps: p2.dependencyTraps.map((t) => ({ ...t, resolved: true, resolutionNote: "Grill-Me" })),
      questions: p2.questions.map((q) => ({ ...q, answered: true })),
      briefEdits: Object.fromEntries(Array.from(byDim.entries()).map(([d, l]) => [d, l.join("; ")])),
      readiness: computeReadiness(syncedClaims, p2.conflicts.map((cf) => ({ ...cf, resolved: true }))),
    };
    const sArt = compileBriefArtifacts(syncedP2);
    const sGate = verifyRevisionAgainstFindings(syncedP2, sArt);
    expect(sGate.blockerCount).toBe(0);
    expect(syncedP2.readiness.score).toBe(100);

    const grillSummary = buildGrillAnswersBlock(qs2, ans2, { rehydratePii: false });
    const afterSync = compileVerifiedPrompt(syncedP2, sArt, sGate, {
      target: "universal",
      mode: "strict",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
      wizardIds: ["role", "evidence", "reasoning", "output", "guardrails"],
      grillAnswersBlock: grillSummary.block,
      grillAnsweredCount: grillSummary.answeredCount,
    });
    // Brutal: right after Grill-Me sync (before Audience/Contract/Examples/Refinement/Optimize) <= 84!
    expect(afterSync.quality.totalScore).toBeLessThanOrEqual(84);

    // Earned 95+ A+ ONLY after ALL 6 pillars: Audience + >=40-char Contract + Examples + Refinement + Optimize
    const expectedResults =
      "Start with a 2-sentence executive verdict, include a Markdown trade-off table, and end with measurable acceptance checks.";
    const refinementInstruction =
      "Format output around a verdict-first executive summary and Markdown decision trade-off table.";
    const withAll = compileVerifiedPrompt(syncedP2, sArt, sGate, {
      target: "universal",
      mode: "strict",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
      wizardIds: ["role", "evidence", "reasoning", "output", "guardrails"],
      includeExamples: true,
      variableBindings: { TARGET_AUDIENCE: "B2B SaaS founders & product leads" },
      expectedResults,
      refinementNotes: [refinementInstruction],
      grillAnswersBlock: grillSummary.block,
      grillAnsweredCount: grillSummary.answeredCount,
    });
    const opt = runLocalMetaOptimizer({
      compiledPrompt: withAll.content,
      rawSource: syncedP2.maskedSource,
      verifiedQuotes: [],
      targetId: "universal",
      modelFamily: "standard_chat",
      mode: "strict",
      isLockedStopMode: false,
      expectedResults,
      refinementInstruction,
    });
    const finalEarned = compileVerifiedPrompt(syncedP2, sArt, sGate, {
      target: "universal",
      mode: "strict",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
      wizardIds: ["role", "evidence", "reasoning", "output", "guardrails"],
      includeExamples: true,
      variableBindings: { TARGET_AUDIENCE: "B2B SaaS founders & product leads" },
      expectedResults,
      refinementNotes: [refinementInstruction],
      grillAnswersBlock: grillSummary.block,
      grillAnsweredCount: grillSummary.answeredCount,
      isMetaOptimized: true,
      overrideContent: opt.optimizedPrompt,
    });
    expect(finalEarned.quality.totalScore).toBeGreaterThanOrEqual(95);
    expect(finalEarned.quality.grade).toBe("A+");

    // Answering 9/9 AI-generated questions receives full 5/5 interview credit (identical to 10/10!)
    const nineOfNine = compileVerifiedPrompt(syncedP2, sArt, sGate, {
      target: "universal",
      mode: "strict",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
      wizardIds: ["role", "evidence", "reasoning", "output", "guardrails"],
      includeExamples: true,
      variableBindings: { TARGET_AUDIENCE: "B2B SaaS founders & product leads" },
      expectedResults,
      refinementNotes: [refinementInstruction],
      grillAnswersBlock: grillSummary.block,
      grillAnsweredCount: 9,
      grillTotalCount: 9,
      isMetaOptimized: true,
      overrideContent: opt.optimizedPrompt,
    });
    const tenGrounding = finalEarned.quality.axes.find((a) => a.id === "grounding")?.score;
    const nineGrounding = nineOfNine.quality.axes.find((a) => a.id === "grounding")?.score;
    expect(nineGrounding).toBe(20);
    expect(nineGrounding).toBe(tenGrounding);
    expect(nineOfNine.quality.totalScore).toBeGreaterThanOrEqual(95);
    expect(nineOfNine.quality.grade).toBe("A+");
  });

  it("scrubVaguePhrases removes 100% of vagueness-lexicon hits and placeholder stubs", () => {
    const dirty =
      "Build a modern, clean, minimalist, fast, responsive, smooth, scalable, premium, secure, flexible, end-to-end site ASAP with TBD launch date.";
    const res = scrubVaguePhrases(dirty);
    expect(res.replacedTerms.length).toBeGreaterThanOrEqual(12);
    expect(lintBriefText(res.cleaned)).toEqual([]);
    expect(res.cleaned).not.toMatch(/\bTBD\b/i);
    expect(res.cleaned).not.toMatch(/\bASAP\b/i);
  });

  it("ensureAllDimensionsCovered pads a partial 4-dim list to cover all 6 BriefDimensions cleanly", () => {
    const partial = [
      {
        id: "q1",
        index: 1,
        dim: "deliverables" as const,
        category: "Deliverables",
        question: "Which exact pages are in scope?",
        whyItMatters: "Prevents scope drift.",
        options: ["Home + Pricing", "Home + Contact", "Single page"],
        recommendedIndex: 0,
      },
      {
        id: "q2",
        index: 2,
        dim: "features" as const,
        category: "Features",
        question: "Which features are in v1?",
        whyItMatters: "Locks MVP boundary.",
        options: ["Lead form only", "CMS + lead form", "Calculator + lead form"],
        recommendedIndex: 0,
      },
      {
        id: "q3",
        index: 3,
        dim: "timeline" as const,
        category: "Timeline",
        question: "What launch milestone applies?",
        whyItMatters: "Sets verifiable target.",
        options: ["Day 7 launch", "Day 14 launch", "Day 28 launch"],
        recommendedIndex: 0,
      },
      {
        id: "q4",
        index: 4,
        dim: "constraints" as const,
        category: "Constraints",
        question: "Which stack applies?",
        whyItMatters: "Prevents unapproved packages.",
        options: ["Next.js on Vercel", "Vite on Cloudflare", "Webflow"],
        recommendedIndex: 0,
      },
    ];

    const covered = ensureAllDimensionsCovered(partial);
    const dims = new Set(covered.map((q) => q.dim));
    expect(covered.length).toBe(6);
    for (const dim of BRIEF_DIMENSIONS) {
      expect(dims.has(dim), `Missing dim ${dim}`).toBe(true);
    }
    for (const q of covered) {
      for (const opt of q.options) {
        expect(lintBriefText(opt)).toEqual([]);
      }
    }
  });
});
