import { beforeEach, describe, expect, it } from "vitest";
import { JUDGE_PRESETS } from "@/data/presets";
import {
  CLOUD_PROVIDER_TIERS,
  classifyProviderError,
  getProviderHealthSnapshot,
  isTierInCooldown,
  recordTierFailure,
  recordTierSuccess,
  resetProviderCooldowns,
} from "@/lib/ai/providers";
import {
  DEFAULT_CURSOR_GLOBS,
  PROMPT_TARGETS,
  WIZARD_OPTIONS,
  compileVerifiedPrompt,
  runLocalMetaOptimizer,
  type PromptTargetId,
} from "@/lib/compiler";
import {
  MAX_BRIEF_VERSIONS,
  appendVersionSnapshot,
  buildHeuristicDraft,
  buildProjectAuditBundle,
  buildRollbackSession,
  compileBriefArtifacts,
  computeReadiness,
  computeVersionDiff,
  createVersionSnapshot,
  maskPii,
  normalizeSourceText,
  parseThreadMessages,
  runDeterministicFirewall,
  scanVagueness,
  verifyRevisionAgainstFindings,
  type BriefSession,
} from "@/lib/firewall";

function buildSessionFromPreset(presetIndex: number): BriefSession {
  const preset = JUDGE_PRESETS[presetIndex]!;
  const normalized = normalizeSourceText(preset.text);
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
  const readiness = computeReadiness(fw.claims, fw.conflicts);
  const now = "2026-12-31T07:00:00.000Z";
  const session: BriefSession = {
    id: `test-preset-${presetIndex}`,
    title: fw.title,
    createdAt: now,
    updatedAt: now,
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
    readiness,
    audit: fw.audit,
  };
  session.versions = [createVersionSnapshot(session, 1, "initial", "Initial compiled brief")];
  return session;
}

describe("Wave 7 v2 · 6-Target Verified Execution Prompt Compiler", () => {
  it("scores bare Preset 05 harshly (< 76), defaults <= 84, and hits >= 95 A+ only after all 6 pillars", () => {
    const session = buildSessionFromPreset(4); // Preset 05
    const artifacts = compileBriefArtifacts(session);
    const gate = verifyRevisionAgainstFindings(session, artifacts);
    expect(session.readiness.score).toBe(100);
    expect(gate.canRelease).toBe(true);

    // 1. Bare compilation (no wizard, no audience, no contract, no examples, no refine, no optimize) -> harsh < 76
    const bare = compileVerifiedPrompt(session, artifacts, gate, {
      target: "universal",
      mode: "strict",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: false,
      rehydratePii: false,
    });
    expect(bare.quality.totalScore).toBeLessThan(76);

    // 1b. Default wizard ON out-of-the-box -> <= 84 (NEVER 89+!)
    const wizardIds = WIZARD_OPTIONS.filter((o) => o.defaultOn).map((o) => o.id);
    const defaultOnly = compileVerifiedPrompt(session, artifacts, gate, {
      target: "universal",
      mode: "strict",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
      wizardIds,
    });
    expect(defaultOnly.quality.totalScore).toBeLessThanOrEqual(84);

    // 2. Earned compilation with ALL 6 pillars -> >= 95 A+ across all 6 targets
    const expectedResults =
      "Start with a 2-sentence executive verdict, include a Markdown trade-off table, and end with a verification checklist.";
    const refinementInstruction =
      "Format output around a verdict-first executive summary and Markdown decision trade-off table.";
    const targets: PromptTargetId[] = PROMPT_TARGETS.map((t) => t.id);
    for (const target of targets) {
      const modelFamily =
        target === "perplexity"
          ? "deep_research"
          : target === "universal"
            ? "standard_chat"
            : "coding_agent";
      const baseRes = compileVerifiedPrompt(session, artifacts, gate, {
        target,
        modelFamily,
        mode: "strict",
        includeQuotes: true,
        includeExclusions: true,
        includeAcceptanceChecks: true,
        includeFollowUps: true,
        rehydratePii: false,
        cursorGlobs: DEFAULT_CURSOR_GLOBS,
        cursorAlwaysApply: true,
        wizardIds,
        includeExamples: true,
        variableBindings: { TARGET_AUDIENCE: "B2B SaaS engineering & product leads" },
        expectedResults,
        refinementNotes: [refinementInstruction],
      });
      const opt = runLocalMetaOptimizer({
        compiledPrompt: baseRes.content,
        rawSource: session.maskedSource,
        verifiedQuotes: session.claims
          .filter((c) => c.status === "confirmed" && c.evidence?.quote)
          .map((c) => (c.status === "confirmed" && c.evidence ? c.evidence.quote : "")),
        targetId: target,
        modelFamily,
        mode: "strict",
        isLockedStopMode: false,
        expectedResults,
        refinementInstruction,
      });
      const result = compileVerifiedPrompt(session, artifacts, gate, {
        target,
        modelFamily,
        mode: "strict",
        includeQuotes: true,
        includeExclusions: true,
        includeAcceptanceChecks: true,
        includeFollowUps: true,
        rehydratePii: false,
        cursorGlobs: DEFAULT_CURSOR_GLOBS,
        cursorAlwaysApply: true,
        wizardIds,
        includeExamples: true,
        variableBindings: { TARGET_AUDIENCE: "B2B SaaS engineering & product leads" },
        expectedResults,
        refinementNotes: [refinementInstruction],
        isMetaOptimized: true,
        overrideContent: opt.optimizedPrompt,
      });

      expect(result.isLockedStopMode, `target ${target}`).toBe(false);
      expect(result.quality.totalScore, `target ${target}: ${JSON.stringify(result.quality.axes)}`).toBeGreaterThanOrEqual(95);
      expect(result.quality.grade, `target ${target}`).toBe("A+");
      expect(result.evalReport.passedCount).toBe(10);
      expect(result.redTeamReport.passedCount).toBe(result.redTeamReport.totalCount);
      expect(result.content).toMatch(/^Today is \d{4}-\d{2}-\d{2}\./m);
      if (target === "universal" || target === "perplexity") {
        expect(result.content).toContain("## Chain & Drill Follow-Up Prompts");
      } else {
        expect(result.content).not.toContain("## Chain & Drill Follow-Up Prompts");
      }

      // ZERO invented hardcoded tech versions!
      expect(result.content).not.toMatch(/Next\.js 15 App Router/i);
      expect(result.content).not.toMatch(/Tailwind CSS v4/i);

      if (target === "universal") {
        expect(result.content).toContain("<role>");
        expect(result.content).toContain("<verified_requirements>");
      } else if (target === "perplexity") {
        expect(result.content).toContain("<instructions>");
        expect(result.content).toContain("<input>");
        expect(result.content).toContain("<query_decomposition>");
        expect(result.content).toMatch(/\[1\]/);
        expect(result.content).not.toContain("[web:1][file:2]");
      } else if (target === "antigravity") {
        expect(result.filename).toBe("antigravity-task.md");
        expect(result.content).toMatch(/Verification|Acceptance Checks/i);
      } else if (target === "claude-code") {
        expect(result.filename).toBe("CLAUDE.md");
        expect(result.quality.lineCount).toBeLessThanOrEqual(200);
      } else if (target === "cursor") {
        expect(result.filename).toBe("brief.mdc");
        expect(result.content).toMatch(/^---\n[\s\S]*globs:[\s\S]*alwaysApply: true\n---/m);
      } else if (target === "codex-gemini") {
        expect(result.filename).toBe("AGENTS.md");
        expect(result.content).toContain("Always (without asking)");
        expect(result.content).toContain("Ask First");
        expect(result.content).toContain("Never:");
      }
    }
  });

  it("wires mode=discovery meaningfully on BOTH Cursor and Perplexity (including API filters JSON)", () => {
    const session = buildSessionFromPreset(4);
    const artifacts = compileBriefArtifacts(session);
    const gate = verifyRevisionAgainstFindings(session, artifacts);

    const cursorDiscovery = compileVerifiedPrompt(session, artifacts, gate, {
      target: "cursor",
      mode: "discovery",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
      cursorAlwaysApply: false,
    });
    expect(cursorDiscovery.content).toMatch(/^---\n[\s\S]*alwaysApply: false\n---/m);
    expect(cursorDiscovery.content).toContain("## Discovery & Evidence Protocol");
    expect(cursorDiscovery.content).toContain("<api_filters>");
    expect(cursorDiscovery.content).toContain("Insufficient confirmed data");

    const pplxStrict = compileVerifiedPrompt(session, artifacts, gate, {
      target: "perplexity",
      modelFamily: "standard_chat",
      mode: "strict",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
    });
    const pplxDiscovery = compileVerifiedPrompt(session, artifacts, gate, {
      target: "perplexity",
      modelFamily: "standard_chat",
      mode: "discovery",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
    });
    expect(pplxDiscovery.content).not.toBe(pplxStrict.content);
    expect(pplxDiscovery.content).toContain("<api_filters>");
    expect(pplxDiscovery.content).toContain("Cross-Source Synthesis Across All 4 Research Angles");
  });

  it("locks Preset 02 (contradictory email) into GUARDED mode capped <= 38, emits questions on ALL 6 targets, keeps AGENTS Confirmed Spec", () => {
    const session = buildSessionFromPreset(1); // Preset 02
    const artifacts = compileBriefArtifacts(session);
    const gate = verifyRevisionAgainstFindings(session, artifacts);
    expect(gate.canRelease).toBe(false);

    for (const target of PROMPT_TARGETS.map((t) => t.id)) {
      const compiled = compileVerifiedPrompt(session, artifacts, gate, {
        target,
        mode: "strict",
        includeQuotes: true,
        includeExclusions: true,
        includeAcceptanceChecks: true,
        includeFollowUps: true,
        rehydratePii: false,
      });

      expect(compiled.isLockedStopMode).toBe(true);
      expect(compiled.quality.grade).toBe("GUARDED");
      expect(compiled.quality.totalScore).toBeLessThanOrEqual(38);
      expect(compiled.content).toMatch(/HARD STOP|STOP — Do Not Code|BLOCKED/);
      if (session.questions.some((q) => q.included && !q.answered)) {
        expect(compiled.content).toMatch(/\[BLOCKER\]|\[HIGH\]|\[MEDIUM\]/);
      }
      if (target === "codex-gemini") {
        expect(compiled.content).toContain("## Confirmed Specification");
      }
      if (target === "claude-code") {
        expect(compiled.content).toContain("## Checkable Definition of Done");
        expect(compiled.quality.lineCount).toBeLessThanOrEqual(200);
      }
    }
  });

  it("wires Tab 02 briefEdits into compiled prompts (masked by default) and gates npm run for non-coding domains", () => {
    const base = buildSessionFromPreset(4);
    const edited: BriefSession = {
      ...base,
      detectedDomain: "Brand Identity & Copywriting",
      briefEdits: {
        constraints: "Reach sponsor at secret.boss@brand.io before final print proof.",
      },
    };
    const artifacts = compileBriefArtifacts(edited);
    const gate = verifyRevisionAgainstFindings(edited, artifacts);

    const compiled = compileVerifiedPrompt(edited, artifacts, gate, {
      target: "claude-code",
      mode: "strict",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: false,
      rehydratePii: false,
    });
    expect(compiled.content).toContain("[HUMAN EDITED]");
    expect(compiled.content).not.toContain("secret.boss@brand.io");
    expect(compiled.content).toContain("[EMAIL_1]");
    expect(compiled.content).not.toContain("npm run typecheck");
    expect(compiled.content).toContain("Stakeholder Sign-Off");
  });

  it("deducts quality axes honestly when quotes and exclusions are turned off", () => {
    const session = buildSessionFromPreset(4);
    const artifacts = compileBriefArtifacts(session);
    const gate = verifyRevisionAgainstFindings(session, artifacts);

    const full = compileVerifiedPrompt(session, artifacts, gate, {
      target: "universal",
      mode: "strict",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
    });
    const stripped = compileVerifiedPrompt(session, artifacts, gate, {
      target: "universal",
      mode: "strict",
      includeQuotes: false,
      includeExclusions: false,
      includeAcceptanceChecks: false,
      includeFollowUps: false,
      rehydratePii: false,
    });

    expect(stripped.quality.totalScore).toBeLessThan(full.quality.totalScore);
    expect(stripped.quality.warnings.length).toBeGreaterThan(0);
  });

  it("keeps PII masked by default and rehydrates followUps & content only when opted in", () => {
    const session = buildSessionFromPreset(1);
    expect(session.piiMap.length).toBeGreaterThan(0);
    const firstEmail = session.piiMap.find((p) => p.kind === "EMAIL") ?? session.piiMap[0]!;
    const artifacts = compileBriefArtifacts(session);
    const gate = verifyRevisionAgainstFindings(session, artifacts);

    const maskedPrompt = compileVerifiedPrompt(session, artifacts, gate, {
      target: "universal",
      mode: "strict",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
    });
    expect(maskedPrompt.content).not.toContain(firstEmail.original);

    const maskedBundle = buildProjectAuditBundle(session, artifacts, gate, {
      rehydratePii: false,
    });
    expect(maskedBundle.piiMode).toBe("masked");
    expect(JSON.stringify(maskedBundle.source.text)).not.toContain(firstEmail.original);

    const rawBundle = buildProjectAuditBundle(session, artifacts, gate, {
      rehydratePii: true,
    });
    expect(rawBundle.piiMode).toBe("rehydrated");
    expect(rawBundle.source.text).toContain(firstEmail.original);
  });
});

describe("Wave 7 · Revision Verification Gate", () => {
  it("passes cleanly on Preset 05 and blocks vague edits or placeholder stubs", () => {
    const clean = buildSessionFromPreset(4);
    const cleanArtifacts = compileBriefArtifacts(clean);
    const cleanGate = verifyRevisionAgainstFindings(clean, cleanArtifacts);
    expect(cleanGate.canRelease).toBe(true);
    expect(cleanGate.blockerCount).toBe(0);

    const vagueSession: BriefSession = {
      ...clean,
      briefEdits: { deliverables: "Build a modern fast dashboard" },
    };
    const vagueGate = verifyRevisionAgainstFindings(
      vagueSession,
      compileBriefArtifacts(vagueSession)
    );
    expect(vagueGate.canRelease).toBe(false);
    expect(vagueGate.fields.find((f) => f.dim === "deliverables")?.status).toBe("BLOCKED_VAGUE");

    const stubSession: BriefSession = {
      ...clean,
      briefEdits: { timeline: "Launch date TBD — we'll see next sprint" },
    };
    const stubGate = verifyRevisionAgainstFindings(
      stubSession,
      compileBriefArtifacts(stubSession)
    );
    expect(stubGate.canRelease).toBe(false);
    expect(stubGate.fields.find((f) => f.dim === "timeline")?.status).toBe("OPEN_TBC");
  });

  it("flags unresolved conflicts as BLOCKED_CONFLICT on Preset 02", () => {
    const session = buildSessionFromPreset(1);
    const gate = verifyRevisionAgainstFindings(session, compileBriefArtifacts(session));
    expect(gate.canRelease).toBe(false);
    expect(gate.fields.some((f) => f.status === "BLOCKED_CONFLICT")).toBe(true);
  });
});

describe("Wave 7 · Immutable Versioning, Diff & Non-Destructive Rollback", () => {
  it("creates v1 -> v2, computes exact diff, and rolls back forward to v3 keeping history", () => {
    const base = buildSessionFromPreset(1);
    const v1 = base.versions![0]!;
    expect(v1.version).toBe(1);

    const targetConflict = base.conflicts[0]!;
    const resolvedConflicts = base.conflicts.map((cf) =>
      cf.id === targetConflict.id ? { ...cf, resolved: true, resolutionNote: "Client approved" } : cf
    );
    const nextReadiness = computeReadiness(base.claims, resolvedConflicts);
    const updated: BriefSession = {
      ...base,
      conflicts: resolvedConflicts,
      readiness: nextReadiness,
      briefEdits: { timeline: "Launch moved to 2 weeks after final copy sign-off" },
    };
    updated.versions = appendVersionSnapshot(updated, "resolve_conflict", "Resolved conflict");

    expect(updated.versions.length).toBe(2);
    const diff = computeVersionDiff(updated.versions[0]!, updated.versions[1]!);
    expect(diff.scoreDelta).toBe(15);
    expect(diff.conflictsDelta).toBe(-1);
    expect(diff.fieldDiffs.some((fd) => fd.dim === "timeline")).toBe(true);

    const rolledBack = buildRollbackSession(updated, 1)!;
    expect(rolledBack.versions!.length).toBe(3);
    expect(rolledBack.versions![2]!.version).toBe(3);
    expect(rolledBack.versions![2]!.reason).toBe("rollback");
    expect(rolledBack.readiness.score).toBe(v1.readinessScore);
    expect(rolledBack.conflicts[0]!.resolved).toBe(false);
    expect(rolledBack.versions![1]!.readinessScore).toBe(nextReadiness.score);
  });

  it("caps snapshots at MAX_BRIEF_VERSIONS while always keeping v1 baseline", () => {
    const base = buildSessionFromPreset(4);
    let current: BriefSession = base;
    for (let i = 2; i <= MAX_BRIEF_VERSIONS + 10; i++) {
      current = {
        ...current,
        versions: appendVersionSnapshot(current, "edit_brief", `Edit ${i}`),
      };
    }
    expect(current.versions!.length).toBe(MAX_BRIEF_VERSIONS);
    expect(current.versions![0]!.version).toBe(1);
    expect(current.versions![current.versions!.length - 1]!.version).toBe(MAX_BRIEF_VERSIONS + 10);
  });
});

describe("Wave 7 · Project Audit Bundle (quira-brief/v1)", () => {
  it("exports full structured JSON audit bundle with version history and extended prompt metadata", () => {
    const session = buildSessionFromPreset(4);
    const artifacts = compileBriefArtifacts(session);
    const gate = verifyRevisionAgainstFindings(session, artifacts);
    const compiled = compileVerifiedPrompt(session, artifacts, gate, {
      target: "claude-code",
      mode: "strict",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
    });

    const bundle = buildProjectAuditBundle(session, artifacts, gate, {
      promptPack: {
        target: compiled.target.id,
        mode: compiled.mode,
        filename: compiled.filename,
        qualityScore: compiled.quality.totalScore,
        estimatedTokens: compiled.quality.estimatedTokens,
        lineCount: compiled.quality.lineCount,
        isLockedStopMode: compiled.isLockedStopMode,
        modelFamily: compiled.modelFamily,
        assertionsPassed: compiled.evalReport.passedCount,
        assertionsTotal: compiled.evalReport.totalCount,
        redTeamPassed: compiled.redTeamReport.passedCount,
        redTeamTotal: compiled.redTeamReport.totalCount,
      },
    });

    expect(bundle.schemaVersion).toBe("quira-brief/v1");
    expect(bundle.project.readinessScore).toBe(100);
    expect(bundle.verification.revisionGate.canRelease).toBe(true);
    expect(bundle.promptPack?.filename).toBe("CLAUDE.md");
    expect(bundle.promptPack?.assertionsTotal).toBe(10);
    expect(bundle.versions.count).toBe(1);
  });
});

describe("Wave 7 · Provider Cooldown Ledger & Health Telemetry", () => {
  beforeEach(() => {
    resetProviderCooldowns();
  });

  it("classifies errors, honors Retry-After cooldowns, backs off, and clears on success", () => {
    const tier3 = CLOUD_PROVIDER_TIERS[2]!;
    const t0 = 1_700_000_000_000;

    expect(classifyProviderError(new Error("HTTP 429 rate limit exceeded"))).toBe("rate_limit");
    expect(classifyProviderError(new Error("HTTP 401 unauthorized"))).toBe("auth");
    expect(classifyProviderError(new Error("Request timed out"))).toBe("timeout");

    const fail1 = recordTierFailure(
      tier3,
      new Error("HTTP 429 rate limit (retry-after: 30)"),
      420,
      t0
    );
    expect(fail1.kind).toBe("rate_limit");
    expect(fail1.cooldownMs).toBe(30_000);
    expect(isTierInCooldown(tier3.id, t0 + 10_000)).toBe(true);
    expect(isTierInCooldown(tier3.id, t0 + 31_000)).toBe(false);

    const snap = getProviderHealthSnapshot(t0 + 10_000);
    const row = snap.find((r) => r.id === tier3.id)!;
    expect(row.errors).toBe(1);
    expect(row.cooldownRemainingSec).toBe(20);
    expect(row.lastErrorKind).toBe("rate_limit");

    const fail2 = recordTierFailure(tier3, new Error("HTTP 429 quota exceeded"), 250, t0 + 32_000);
    expect(fail2.cooldownMs).toBeGreaterThan(60_000);

    recordTierSuccess(tier3.id, 830, t0 + 150_000);
    expect(isTierInCooldown(tier3.id, t0 + 150_001)).toBe(false);
    const recovered = getProviderHealthSnapshot(t0 + 150_001).find((r) => r.id === tier3.id)!;
    expect(recovered.successes).toBe(1);
    expect(recovered.consecutiveFailures).toBe(0);
    expect(recovered.avgLatencyMs).toBe(830);
    expect(recovered.cooldownRemainingSec).toBe(0);
  });
});
