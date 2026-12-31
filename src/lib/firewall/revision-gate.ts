import type { CompiledArtifacts } from "./brief-compiler";
import {
  DIMENSION_LABELS,
  type BriefDimension,
  type BriefSession,
} from "./schema";
import { lintBriefText } from "./vagueness-scanner";

export type FieldGateStatus =
  | "PASS"
  | "WARNING_TRAP"
  | "OPEN_TBC"
  | "BLOCKED_VAGUE"
  | "BLOCKED_CONFLICT";

export interface FieldGateFinding {
  code: "CONFLICT" | "TBC_LOCKED" | "PLACEHOLDER_STUB" | "VAGUE_TERM" | "DEPENDENCY_TRAP";
  severity: "blocker" | "warning";
  message: string;
  term?: string;
  remediation: string;
}

export interface DimensionGateResult {
  dim: BriefDimension;
  label: string;
  status: FieldGateStatus;
  blocksRelease: boolean;
  findings: FieldGateFinding[];
}

export interface RevisionGateReport {
  canRelease: boolean;
  verdictLabel: string;
  passCount: number;
  warningCount: number;
  blockerCount: number;
  fields: DimensionGateResult[];
  summary: string;
}

const PLACEHOLDER_STUB_REGEX =
  /\b(?:tbd|tba|todo|xxx|coming\s+soon|will\s+decide\s+later|we'?ll\s+see|not\s+sure\s+yet|figure\s+out\s+later|to\s+be\s+decided)\b|\?{2,}/i;

/**
 * Deterministic Revision Verification Gate (inspired by PromptIQ verify_findings_against_artifact).
 * Re-checks EVERY compiled/edited brief field before allowing release to AI execution prompts:
 * - Unresolved conflict linked to dimension -> BLOCKED_CONFLICT
 * - Locked "To be confirmed" or placeholder stub (TBD/TODO/later/???) -> OPEN_TBC
 * - Subjective/vague language surviving an edit ("modern", "asap", "simple") -> BLOCKED_VAGUE
 * - Unresolved hidden dependency trap -> WARNING_TRAP
 */
export function verifyRevisionAgainstFindings(
  session: BriefSession,
  artifacts: CompiledArtifacts
): RevisionGateReport {
  const fields: DimensionGateResult[] = artifacts.briefFields.map((field) => {
    const findings: FieldGateFinding[] = [];

    // 1. Unresolved conflicts touching this dimension
    const linkedConflicts = session.conflicts.filter(
      (c) => !c.resolved && c.linkedDimensions.includes(field.dim)
    );
    for (const cf of linkedConflicts) {
      findings.push({
        code: "CONFLICT",
        severity: "blocker",
        message: `Unresolved conflict: ${cf.title} (“${cf.quoteA.quote}” vs “${cf.quoteB.quote}”).`,
        remediation: cf.resolutionHint,
      });
    }

    // 2. Locked TBC or placeholder stub inside edited field
    if (field.isLockedTbc) {
      findings.push({
        code: "TBC_LOCKED",
        severity: "blocker",
        message: `${DIMENSION_LABELS[field.dim]} is locked as “To be confirmed”.`,
        remediation: "Obtain written client confirmation before execution.",
      });
    } else {
      const stub = PLACEHOLDER_STUB_REGEX.exec(field.value);
      if (stub) {
        findings.push({
          code: "PLACEHOLDER_STUB",
          severity: "blocker",
          message: `Placeholder phrase “${stub[0]}” leaves this requirement open.`,
          term: stub[0],
          remediation: "Replace placeholder with a concrete decision or lock as To be confirmed.",
        });
      }

      // 3. Re-lint edited/confirmed value for vague terms
      const vagueHits = lintBriefText(field.value);
      for (const hit of vagueHits) {
        findings.push({
          code: "VAGUE_TERM",
          severity: "blocker",
          message: `Vague term “${hit.term}” remains in ${DIMENSION_LABELS[field.dim]}.`,
          term: hit.term,
          remediation: hit.suggestion,
        });
      }
    }

    // 4. Unresolved dependency traps linked to this dimension
    const openTraps = session.dependencyTraps.filter(
      (t) => !t.resolved && t.dim === field.dim
    );
    for (const trap of openTraps) {
      findings.push({
        code: "DEPENDENCY_TRAP",
        severity: "warning",
        message: `Open dependency trap: ${trap.label} (${trap.unsettledDecisions[0] ?? "details TBC"}).`,
        remediation: trap.questionPrompt,
      });
    }

    const hasConflict = findings.some((f) => f.code === "CONFLICT");
    const hasVague = findings.some((f) => f.code === "VAGUE_TERM");
    const hasTbc = findings.some(
      (f) => f.code === "TBC_LOCKED" || f.code === "PLACEHOLDER_STUB"
    );
    const hasTrap = findings.some((f) => f.code === "DEPENDENCY_TRAP");

    let status: FieldGateStatus = "PASS";
    if (hasConflict) status = "BLOCKED_CONFLICT";
    else if (hasVague) status = "BLOCKED_VAGUE";
    else if (hasTbc) status = "OPEN_TBC";
    else if (hasTrap) status = "WARNING_TRAP";

    const blocksRelease = findings.some((f) => f.severity === "blocker");
    return {
      dim: field.dim,
      label: field.label,
      status,
      blocksRelease,
      findings,
    };
  });

  const blockerCount = fields.filter((f) => f.blocksRelease).length;
  const warningCount = fields.filter(
    (f) => !f.blocksRelease && f.status === "WARNING_TRAP"
  ).length;
  const passCount = fields.filter((f) => f.status === "PASS").length;
  const canRelease = blockerCount === 0 && session.conflicts.every((c) => c.resolved);

  const verdictLabel = canRelease
    ? warningCount > 0
      ? `READY WITH ${warningCount} WARNING${warningCount > 1 ? "S" : ""}`
      : "VERIFIED · RELEASE CLEARED"
    : `RELEASE BLOCKED · ${blockerCount} DIMENSION${blockerCount > 1 ? "S" : ""}`;

  const summary = canRelease
    ? warningCount > 0
      ? `${passCount}/6 dimensions passed clean; ${warningCount} open dependency warning(s) noted.`
      : "All 6 dimensions verified quote-safe with zero vague terms or conflicts."
    : `${blockerCount}/6 dimensions still hold blockers (conflicts, TBC locks, or vague terms). Execution prompts lock into STOP-AND-ASK mode.`;

  return {
    canRelease,
    verdictLabel,
    passCount,
    warningCount,
    blockerCount,
    fields,
    summary,
  };
}
