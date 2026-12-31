import { compileBriefArtifacts } from "./brief-compiler";
import { computeReadiness } from "./readiness";
import {
  BRIEF_DIMENSIONS,
  DIMENSION_LABELS,
  type BriefDimension,
  type BriefSession,
  type BriefVersionSnapshot,
  type KickoffVerdict,
} from "./schema";

export const MAX_BRIEF_VERSIONS = 25;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Captures an immutable version snapshot of the current brief state.
 * Mirrors versioned constitution semantics: snapshots are append-only and never mutated.
 */
export function createVersionSnapshot(
  session: BriefSession,
  version: number,
  reason: BriefVersionSnapshot["reason"],
  label: string
): BriefVersionSnapshot {
  const artifacts = compileBriefArtifacts(session);
  const dimensionScores = {} as Record<BriefDimension, number>;
  const briefValues = {} as Record<BriefDimension, string>;

  for (const dim of BRIEF_DIMENSIONS) {
    const ds = session.readiness.dimensions.find((d) => d.dim === dim);
    dimensionScores[dim] = ds?.points ?? 0;
    const bf = artifacts.briefFields.find((f) => f.dim === dim);
    briefValues[dim] = bf?.value ?? "To be confirmed";
  }

  return {
    version,
    createdAt: new Date().toISOString(),
    label,
    reason,
    readinessScore: session.readiness.score,
    verdict: session.readiness.verdict,
    dimensionScores,
    briefValues,
    unresolvedConflicts: session.conflicts.filter((c) => !c.resolved).length,
    confirmedCount: session.claims.filter((c) => c.status === "confirmed").length,
    unclearCount: session.claims.filter((c) => c.status === "unclear").length,
    missingCount: session.claims.filter((c) => c.status === "missing").length,
    claims: clone(session.claims),
    conflicts: clone(session.conflicts),
    dependencyTraps: clone(session.dependencyTraps),
    questions: clone(session.questions),
    briefEdits: clone(session.briefEdits),
  };
}

/**
 * Ensures any session (including legacy IndexedDB rows) has at least v1 baseline.
 */
export function ensureVersions(session: BriefSession): BriefVersionSnapshot[] {
  if (session.versions && session.versions.length > 0) {
    return session.versions;
  }
  return [createVersionSnapshot(session, 1, "initial", "Initial compiled brief")];
}

/**
 * Appends a new immutable snapshot while always preserving v1 baseline.
 */
export function appendVersionSnapshot(
  session: BriefSession,
  reason: BriefVersionSnapshot["reason"],
  label: string
): BriefVersionSnapshot[] {
  const current = ensureVersions(session);
  const nextVer = (current[current.length - 1]?.version ?? 0) + 1;
  const snap = createVersionSnapshot(session, nextVer, reason, label);
  const combined = [...current, snap];

  if (combined.length <= MAX_BRIEF_VERSIONS) {
    return combined;
  }
  // Always retain v1 baseline + newest (MAX_BRIEF_VERSIONS - 1) entries
  return [combined[0]!, ...combined.slice(-(MAX_BRIEF_VERSIONS - 1))];
}

export interface BriefFieldDiffEntry {
  dim: BriefDimension;
  label: string;
  kind: "added" | "modified" | "removed";
  from: string;
  to: string;
  pointsDelta: number;
}

export interface VersionDiffReport {
  fromVersion: number;
  toVersion: number;
  scoreDelta: number;
  fromScore: number;
  toScore: number;
  verdictChanged: boolean;
  fromVerdict: KickoffVerdict;
  toVerdict: KickoffVerdict;
  conflictsDelta: number;
  confirmedDelta: number;
  fieldDiffs: BriefFieldDiffEntry[];
}

/**
 * Computes field-level diff between any two immutable brief snapshots (vA -> vB).
 */
export function computeVersionDiff(
  from: BriefVersionSnapshot,
  to: BriefVersionSnapshot
): VersionDiffReport {
  const fieldDiffs: BriefFieldDiffEntry[] = [];

  for (const dim of BRIEF_DIMENSIONS) {
    const a = from.briefValues[dim] ?? "To be confirmed";
    const b = to.briefValues[dim] ?? "To be confirmed";
    const pointsDelta = Number(
      ((to.dimensionScores[dim] ?? 0) - (from.dimensionScores[dim] ?? 0)).toFixed(2)
    );
    if (a === b && pointsDelta === 0) continue;

    const aIsTbc = a.toLowerCase().startsWith("to be confirmed");
    const bIsTbc = b.toLowerCase().startsWith("to be confirmed");
    const kind: BriefFieldDiffEntry["kind"] =
      aIsTbc && !bIsTbc ? "added" : !aIsTbc && bIsTbc ? "removed" : "modified";

    fieldDiffs.push({
      dim,
      label: DIMENSION_LABELS[dim],
      kind,
      from: a,
      to: b,
      pointsDelta,
    });
  }

  return {
    fromVersion: from.version,
    toVersion: to.version,
    scoreDelta: to.readinessScore - from.readinessScore,
    fromScore: from.readinessScore,
    toScore: to.readinessScore,
    verdictChanged: from.verdict !== to.verdict,
    fromVerdict: from.verdict,
    toVerdict: to.verdict,
    conflictsDelta: to.unresolvedConflicts - from.unresolvedConflicts,
    confirmedDelta: to.confirmedCount - from.confirmedCount,
    fieldDiffs,
  };
}

/**
 * Non-destructive rollback: restores target version's exact state by appending
 * a new forward version (vN+1) so full audit history is never erased.
 */
export function buildRollbackSession(
  session: BriefSession,
  targetVersion: number
): BriefSession | null {
  const existing = ensureVersions(session);
  const target = existing.find((v) => v.version === targetVersion);
  if (!target) return null;

  const claims = clone(target.claims);
  const conflicts = clone(target.conflicts);
  const dependencyTraps = clone(target.dependencyTraps);
  const questions = clone(target.questions);
  const briefEdits = clone(target.briefEdits);
  const readiness = computeReadiness(claims, conflicts, {
    dependencyTraps,
    briefEdits,
  });

  // Reconcile Prompt Studio state so rolling back to an earlier snapshot
  // never leaves stale Grill-Me answers or cached optimized prompts behind
  // (prevents split-brain between HARD STOP and <personalized_interview_specs>).
  const targetHasGrillClaims = claims.some(
    (c) =>
      c.status === "confirmed" &&
      c.provenance === "human" &&
      /^Grill-Me\b/i.test(c.title)
  );
  const reconciledStudioState = session.promptStudioState
    ? {
        ...session.promptStudioState,
        grillAnswers: targetHasGrillClaims ? session.promptStudioState.grillAnswers : {},
        cachedOptimized: undefined,
      }
    : undefined;

  const restoredBase: BriefSession = {
    ...session,
    claims,
    conflicts,
    dependencyTraps,
    questions,
    briefEdits,
    promptStudioState: reconciledStudioState,
    readiness,
    updatedAt: new Date().toISOString(),
  };

  const versions = appendVersionSnapshot(
    { ...restoredBase, versions: existing },
    "rollback",
    `Rolled back to v${target.version}`
  );

  return {
    ...restoredBase,
    versions,
  };
}
