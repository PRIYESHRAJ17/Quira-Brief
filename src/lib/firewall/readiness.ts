import {
  BRIEF_DIMENSIONS,
  DIMENSION_LABELS,
  DIMENSION_WEIGHTS,
  type BriefDimension,
  type ConflictPair,
  type DependencyTrap,
  type DimensionScore,
  type KickoffVerdict,
  type ReadinessBreakdown,
  type VerifiedClaim,
} from "./schema";
import { lintBriefText } from "./vagueness-scanner";

const CONFLICT_PENALTY = 15;
const TRAP_PENALTY = 5;
const MAX_TRAP_PENALTY = 20;

const PLACEHOLDER_STUB_RE =
  /\b(?:tbd|tba|todo|xxx|coming\s+soon|will\s+decide\s+later|we'?ll\s+see|not\s+sure\s+yet|figure\s+out\s+later|to\s+be\s+decided)\b|\?{2,}/i;

export interface ReadinessStrictOptions {
  dependencyTraps?: readonly DependencyTrap[];
  briefEdits?: Partial<Record<BriefDimension, string>>;
}

/**
 * Harsh deterministic Readiness formula:
 *   R = max(0, round(Σ w_d * s_d - 15 * C_conflict - min(20, 5 * C_trap_when_no_conflict)))
 * Weights: Deliverables 20, Features 20, Timeline 15, Ownership 15, Constraints 15, Def. of Done 15.
 * Multipliers: confirmed=1.0, partial=0.5, unclear/vague=0.35, missing/TBC=0.0.
 *
 * Hard brutal caps:
 * - Any vague/stub text in briefEdits or human-confirmed claim → score ≤ 69 (blocks READY_FOR_SIGN_OFF)
 * - Any unresolved Dependency Trap (when no conflicts) → −5 pts each (max −20) & score ≤ 79
 */
export function computeReadiness(
  claims: VerifiedClaim[],
  conflicts: ConflictPair[],
  options?: ReadinessStrictOptions
): ReadinessBreakdown {
  const briefEdits = options?.briefEdits;
  let vagueBlockedDims = 0;

  const dimensions: DimensionScore[] = BRIEF_DIMENSIONS.map((dim) => {
    const dimClaims = claims.filter((c) => c.dim === dim);
    const weight = DIMENSION_WEIGHTS[dim];
    const hasConflictOnDim = conflicts.some(
      (c) => !c.resolved && c.linkedDimensions.includes(dim)
    );

    const hasFullConfirmed = dimClaims.some(
      (c) => c.status === "confirmed" && !c.partial
    );
    const hasPartialConfirmed = dimClaims.some(
      (c) => c.status === "confirmed" && c.partial
    );
    const hasUnclear = dimClaims.some((c) => c.status === "unclear");
    const hasHumanVagueOrStub = dimClaims.some(
      (c) =>
        c.status === "confirmed" &&
        c.provenance === "human" &&
        (lintBriefText(c.statement).length > 0 || PLACEHOLDER_STUB_RE.test(c.statement))
    );

    let state: DimensionScore["state"] = "missing";
    let multiplier = 0;

    const rawEdit = briefEdits?.[dim];
    const editText = rawEdit !== undefined ? rawEdit.trim() : "";

    if (editText.length > 0) {
      if (
        editText.toLowerCase().startsWith("to be confirmed") ||
        PLACEHOLDER_STUB_RE.test(editText)
      ) {
        state = "missing";
        multiplier = 0;
      } else if (lintBriefText(editText).length > 0) {
        state = "unclear";
        multiplier = 0.35;
        vagueBlockedDims++;
      } else if (!hasConflictOnDim) {
        state = "confirmed";
        multiplier = 1.0;
      } else if (hasFullConfirmed) {
        state = "confirmed";
        multiplier = 1.0;
      } else if (hasPartialConfirmed) {
        state = "partial";
        multiplier = 0.5;
      } else if (hasUnclear) {
        state = "unclear";
        multiplier = 0.35;
      }
    } else if (hasHumanVagueOrStub) {
      state = "unclear";
      multiplier = 0.35;
      vagueBlockedDims++;
    } else if (hasFullConfirmed) {
      state = "confirmed";
      multiplier = 1.0;
    } else if (hasPartialConfirmed) {
      state = "partial";
      multiplier = 0.5;
    } else if (hasUnclear) {
      state = "unclear";
      multiplier = 0.35;
    }

    const points = Number((weight * multiplier).toFixed(2));
    return {
      dim,
      label: DIMENSION_LABELS[dim],
      weight,
      multiplier,
      points,
      maxPoints: weight,
      state,
    };
  });

  const rawSubtotal = Number(
    dimensions.reduce((sum, d) => sum + d.points, 0).toFixed(2)
  );
  const unresolvedConflicts = conflicts.filter((c) => !c.resolved).length;
  const conflictPenalty = unresolvedConflicts * CONFLICT_PENALTY;
  const unresolvedTraps = (options?.dependencyTraps ?? []).filter((t) => !t.resolved).length;
  const trapPenalty =
    unresolvedConflicts === 0 && unresolvedTraps > 0
      ? Math.min(MAX_TRAP_PENALTY, unresolvedTraps * TRAP_PENALTY)
      : 0;

  let score = Math.max(
    0,
    Math.min(100, Math.round(rawSubtotal - conflictPenalty - trapPenalty))
  );

  let capNote = "";
  if (vagueBlockedDims > 0 && score > 69) {
    score = 69;
    capNote = " (capped ≤ 69 vague)";
  } else if (vagueBlockedDims === 0 && unresolvedTraps > 0 && score > 79) {
    score = 79;
    capNote = " (capped ≤ 79 traps)";
  }

  const hasMissingDim = dimensions.some((d) => d.state === "missing");

  let verdict: KickoffVerdict = "DO_NOT_START";
  let verdictLabel = "DO NOT START";
  if (unresolvedConflicts >= 1 || score < 50) {
    verdict = "DO_NOT_START";
    const tags: string[] = [];
    if (unresolvedConflicts >= 1) {
      tags.push(`${unresolvedConflicts} CONFLICT${unresolvedConflicts > 1 ? "S" : ""}`);
    }
    if (unresolvedTraps >= 1 && unresolvedConflicts === 0) {
      tags.push(`${unresolvedTraps} TRAP${unresolvedTraps > 1 ? "S" : ""}`);
    }
    verdictLabel = tags.length > 0 ? `DO NOT START · ${tags.join(" · ")}` : "DO NOT START";
  } else if (vagueBlockedDims > 0) {
    verdict = "PROCEED_WITH_CAUTION";
    verdictLabel = "PROCEED WITH CAUTION · VAGUE SPEC";
  } else if (unresolvedTraps > 0) {
    verdict = "PROCEED_WITH_CAUTION";
    verdictLabel = `PROCEED WITH CAUTION · ${unresolvedTraps} TRAP${unresolvedTraps > 1 ? "S" : ""}`;
  } else if (hasMissingDim) {
    const missingCount = dimensions.filter((d) => d.state === "missing").length;
    verdict = "PROCEED_WITH_CAUTION";
    verdictLabel = `PENDING TBC · ${missingCount} OPEN`;
  } else if (score < 80) {
    verdict = "PROCEED_WITH_CAUTION";
    verdictLabel = "PROCEED WITH CAUTION";
  } else {
    verdict = "READY_FOR_SIGN_OFF";
    verdictLabel = "READY FOR SIGN-OFF";
  }

  const parts = dimensions.map((d) => `${d.points}`);
  const formulaText = `max(0, round(${parts.join(" + ")}${conflictPenalty > 0 ? ` − ${conflictPenalty}` : ""}${trapPenalty > 0 ? ` − ${trapPenalty} traps` : ""})) = ${score}/100${capNote}`;

  return {
    score,
    rawSubtotal,
    conflictPenalty,
    unresolvedConflicts,
    trapPenalty,
    unresolvedTraps,
    vagueBlockedDims,
    verdict,
    verdictLabel,
    dimensions,
    formulaText,
  };
}

/**
 * Computes exact "+X pts" What-If Readiness lift if the user resolves
 * a specific claim (upgrading its dimension to confirmed = 1.0) or conflict or trap.
 */
export function computeClaimWhatIfLift(
  claims: VerifiedClaim[],
  conflicts: ConflictPair[],
  dim: BriefDimension,
  options?: ReadinessStrictOptions
): number {
  const before = computeReadiness(claims, conflicts, options).score;
  const simulatedClaims: VerifiedClaim[] = [
    ...claims.filter((c) => c.dim !== dim),
    {
      id: `sim-${dim}`,
      status: "confirmed",
      dim,
      title: "Simulated",
      statement: "Simulated resolution",
      partial: false,
      evidence: null,
      provenance: "human",
      humanNote: "sim",
      resolvedAt: "",
    },
  ];
  const nextEdits = options?.briefEdits ? { ...options.briefEdits } : undefined;
  if (nextEdits && dim in nextEdits) delete nextEdits[dim];
  const after = computeReadiness(simulatedClaims, conflicts, {
    dependencyTraps: options?.dependencyTraps,
    briefEdits: nextEdits,
  }).score;
  return Math.max(0, after - before);
}

export function computeConflictWhatIfLift(
  claims: VerifiedClaim[],
  conflicts: ConflictPair[],
  conflictId: string,
  options?: ReadinessStrictOptions
): number {
  const before = computeReadiness(claims, conflicts, options).score;
  const simulatedConflicts = conflicts.map((c) =>
    c.id === conflictId ? { ...c, resolved: true } : c
  );
  const after = computeReadiness(claims, simulatedConflicts, options).score;
  return Math.max(0, after - before);
}

export function computeTrapWhatIfLift(
  claims: VerifiedClaim[],
  conflicts: ConflictPair[],
  dependencyTraps: readonly DependencyTrap[],
  trapId: string,
  briefEdits?: Partial<Record<BriefDimension, string>>
): number {
  const before = computeReadiness(claims, conflicts, { dependencyTraps, briefEdits }).score;
  const simulatedTraps = dependencyTraps.map((t) =>
    t.id === trapId ? { ...t, resolved: true } : t
  );
  const after = computeReadiness(claims, conflicts, {
    dependencyTraps: simulatedTraps,
    briefEdits,
  }).score;
  return Math.max(0, after - before);
}
