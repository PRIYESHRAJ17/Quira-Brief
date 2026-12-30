import {
  BRIEF_DIMENSIONS,
  DIMENSION_LABELS,
  DIMENSION_WEIGHTS,
  type BriefDimension,
  type ConflictPair,
  type DimensionScore,
  type KickoffVerdict,
  type ReadinessBreakdown,
  type VerifiedClaim,
} from "./schema";

const CONFLICT_PENALTY = 15;

/**
 * Exact deterministic Readiness formula:
 *   R = max(0, round(Σ w_d * s_d - 15 * C_conflict))
 * Weights: Deliverables 20, Features 20, Timeline 15, Ownership 15, Constraints 15, Def. of Done 15.
 * Multipliers: confirmed=1.0, partial=0.5, unclear=0.35, missing=0.0.
 */
export function computeReadiness(
  claims: VerifiedClaim[],
  conflicts: ConflictPair[]
): ReadinessBreakdown {
  const dimensions: DimensionScore[] = BRIEF_DIMENSIONS.map((dim) => {
    const dimClaims = claims.filter((c) => c.dim === dim);
    const weight = DIMENSION_WEIGHTS[dim];

    const hasFullConfirmed = dimClaims.some(
      (c) => c.status === "confirmed" && !c.partial
    );
    const hasPartialConfirmed = dimClaims.some(
      (c) => c.status === "confirmed" && c.partial
    );
    const hasUnclear = dimClaims.some((c) => c.status === "unclear");

    let state: DimensionScore["state"] = "missing";
    let multiplier = 0;

    if (hasFullConfirmed) {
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
  const score = Math.max(0, Math.min(100, Math.round(rawSubtotal - conflictPenalty)));

  let verdict: KickoffVerdict = "DO_NOT_START";
  let verdictLabel = "DO NOT START";
  if (unresolvedConflicts >= 1 || score < 50) {
    verdict = "DO_NOT_START";
    verdictLabel =
      unresolvedConflicts >= 1
        ? `DO NOT START · ${unresolvedConflicts} CONFLICT${unresolvedConflicts > 1 ? "S" : ""}`
        : "DO NOT START";
  } else if (score < 80) {
    verdict = "PROCEED_WITH_CAUTION";
    verdictLabel = "PROCEED WITH CAUTION";
  } else {
    verdict = "READY_FOR_SIGN_OFF";
    verdictLabel = "READY FOR SIGN-OFF";
  }

  const parts = dimensions.map((d) => `${d.points}`);
  const formulaText = `max(0, round(${parts.join(" + ")}${conflictPenalty > 0 ? ` − ${conflictPenalty}` : ""})) = ${score}/100`;

  return {
    score,
    rawSubtotal,
    conflictPenalty,
    unresolvedConflicts,
    verdict,
    verdictLabel,
    dimensions,
    formulaText,
  };
}

/**
 * Computes exact "+X pts" What-If Readiness lift if the user resolves
 * a specific claim (upgrading its dimension to confirmed = 1.0) or conflict.
 */
export function computeClaimWhatIfLift(
  claims: VerifiedClaim[],
  conflicts: ConflictPair[],
  dim: BriefDimension
): number {
  const before = computeReadiness(claims, conflicts).score;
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
  const after = computeReadiness(simulatedClaims, conflicts).score;
  return Math.max(0, after - before);
}

export function computeConflictWhatIfLift(
  claims: VerifiedClaim[],
  conflicts: ConflictPair[],
  conflictId: string
): number {
  const before = computeReadiness(claims, conflicts).score;
  const simulatedConflicts = conflicts.map((c) =>
    c.id === conflictId ? { ...c, resolved: true } : c
  );
  const after = computeReadiness(claims, simulatedConflicts).score;
  return Math.max(0, after - before);
}
