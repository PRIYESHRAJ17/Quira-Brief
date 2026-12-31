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
import { PROMPT_TARGETS, compileVerifiedPrompt, type PromptTargetId } from "@/lib/compiler";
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

describe("Wave 7 · 6-Target Verified Execution Prompt Compiler", () => {
  it("compiles native format contracts for all 6 targets on Clear Spec Control (Preset 05)", () => {
    const session = buildSessionFromPreset(4); // Preset 05
    const artifacts = compileBriefArtifacts(session);
    const gate = verifyRevisionAgainstFindings(session, artifacts);
    expect(session.readiness.score).toBe(100);
    expect(gate.canRelease).toBe(true);

    const targets: PromptTargetId[] = PROMPT_TARGETS.map((t) => t.id);
    for (const target of targets) {
      const result = compileVerifiedPrompt(session, artifacts, gate, {
        target,
        mode: "strict",
        includeQuotes: true,
        includeExclusions: true,
        includeAcceptanceChecks: true,
        includeFollowUps: true,
        rehydratePii: false,
        cursorGlobs: "src/**/*.{ts,tsx}",
        cursorAlwaysApply: true,
      });

      expect(result.isLockedStopMode).toBe(false);
      expect(result.quality.grade).toBe("A+");
      expect(result.quality.totalScore).toBeGreaterThanOrEqual(95);
      expect(result.followUps.length).toBeGreaterThanOrEqual(2);
      expect(result.searchKeywords.length).toBeGreaterThanOrEqual(3);

      if (target === "universal") {
        expect(result.content).toContain("<role>");
        expect(result.content).toContain("<verified_requirements>");
      } else if (target === "perplexity") {
        expect(result.content).toContain("<task>");
        expect(result.content).toMatch(/abstention|Insufficient confirmed/i);
        expect(result.content).toContain("[1][2]");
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

  it("preserves native target wrapper when mode=discovery is selected on non-Perplexity targets", () => {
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
    expect(cursorDiscovery.content).toContain("Insufficient confirmed data");
  });

  it("locks Preset 02 (contradictory email) into STOP-AND-ASK / GUARDED mode without fake 100", () => {
    const session = buildSessionFromPreset(1); // Preset 02
    const artifacts = compileBriefArtifacts(session);
    const gate = verifyRevisionAgainstFindings(session, artifacts);
    expect(gate.canRelease).toBe(false);

    const compiled = compileVerifiedPrompt(session, artifacts, gate, {
      target: "universal",
      mode: "strict",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
    });

    expect(compiled.isLockedStopMode).toBe(true);
    expect(compiled.quality.grade).toBe("GUARDED");
    expect(compiled.quality.totalScore).toBeLessThanOrEqual(89);
    expect(compiled.content).toContain("HARD STOP");
    expect(compiled.followUps.some((f) => f.kind === "conflict-audit")).toBe(true);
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

  it("keeps PII masked by default and rehydrates only when opted in", () => {
    const session = buildSessionFromPreset(1); // Contains email/phone/URL PII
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

    // Edit deliverables to introduce a vague term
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

    // Edit timeline to introduce placeholder stub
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

    // Resolve first conflict to lift readiness by +15 pts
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

    // Roll back to v1 -> creates v3 without erasing v1 or v2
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
  it("exports full structured JSON audit bundle with version history and prompt metadata", () => {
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
      },
    });

    expect(bundle.schemaVersion).toBe("quira-brief/v1");
    expect(bundle.project.readinessScore).toBe(100);
    expect(bundle.verification.revisionGate.canRelease).toBe(true);
    expect(bundle.promptPack?.filename).toBe("CLAUDE.md");
    expect(bundle.versions.count).toBe(1);
  });
});

describe("Wave 7 · Provider Cooldown Ledger & Health Telemetry", () => {
  beforeEach(() => {
    resetProviderCooldowns();
  });

  it("classifies errors, honors Retry-After cooldowns, backs off, and clears on success", () => {
    const tier3 = CLOUD_PROVIDER_TIERS[2]!; // Groq
    const t0 = 1_700_000_000_000;

    expect(classifyProviderError(new Error("HTTP 429 rate limit exceeded"))).toBe("rate_limit");
    expect(classifyProviderError(new Error("HTTP 401 unauthorized"))).toBe("auth");
    expect(classifyProviderError(new Error("Request timed out"))).toBe("timeout");

    // 429 with Retry-After: 30s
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

    // Health telemetry snapshot shows cooldown remaining
    const snap = getProviderHealthSnapshot(t0 + 10_000);
    const row = snap.find((r) => r.id === tier3.id)!;
    expect(row.errors).toBe(1);
    expect(row.cooldownRemainingSec).toBe(20);
    expect(row.lastErrorKind).toBe("rate_limit");

    // Second consecutive failure without Retry-After applies exponential backoff
    const fail2 = recordTierFailure(tier3, new Error("HTTP 429 quota exceeded"), 250, t0 + 32_000);
    expect(fail2.cooldownMs).toBeGreaterThan(60_000);

    // Success clears cooldown and updates avg latency
    recordTierSuccess(tier3.id, 830, t0 + 150_000);
    expect(isTierInCooldown(tier3.id, t0 + 150_001)).toBe(false);
    const recovered = getProviderHealthSnapshot(t0 + 150_001).find((r) => r.id === tier3.id)!;
    expect(recovered.successes).toBe(1);
    expect(recovered.consecutiveFailures).toBe(0);
    expect(recovered.avgLatencyMs).toBe(830);
    expect(recovered.cooldownRemainingSec).toBe(0);
  });
});
