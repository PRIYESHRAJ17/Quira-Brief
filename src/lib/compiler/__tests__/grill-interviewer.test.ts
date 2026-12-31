import { describe, expect, it } from "vitest";
import { JUDGE_PRESETS } from "@/data/presets";
import {
  buildGrillAnswersBlock,
  collectBriefSyncUpdates,
  compileVerifiedPrompt,
  generateGrillQuestions,
  type GrillAnswerMap,
} from "@/lib/compiler";
import {
  buildHeuristicDraft,
  compileBriefArtifacts,
  computeReadiness,
  maskPii,
  normalizeSourceText,
  parseThreadMessages,
  runDeterministicFirewall,
  scanVagueness,
  verifyRevisionAgainstFindings,
  type BriefSession,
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
    expect(antiAxis?.score).toBe(20);
  });
});
