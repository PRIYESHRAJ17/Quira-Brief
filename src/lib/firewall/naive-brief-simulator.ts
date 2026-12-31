import type { CompiledArtifacts } from "./brief-compiler";
import type { RevisionGateReport } from "./revision-gate";
import {
  BRIEF_DIMENSIONS,
  DIMENSION_LABELS,
  type BriefDimension,
  type BriefSession,
} from "./schema";

export type QuiraRowStatus =
  | "locked_tbc"
  | "downgraded"
  | "conflict_blocked"
  | "trap_flagged"
  | "verified";

export interface NaiveVsQuiraRow {
  dim: BriefDimension;
  label: string;
  genericAiInvented: string;
  quiraAction: string;
  quiraStatus: QuiraRowStatus;
  riskSaved: string;
}

export interface NaiveVsQuiraBriefComparison {
  rows: NaiveVsQuiraRow[];
  inventedAssumptionsCount: number;
  missedConflictsCount: number;
  missedTrapsCount: number;
  quiraInventionsCount: 0;
}

function isNonCodingDomain(domain: string): boolean {
  return /brand|copywriting|design|content|marketing strategy|event|media|podcast|audio|pdf|video|legal|consulting|slides|presentation/i.test(
    domain
  ) && !/website|web app|saas|software|mobile|app|api|portal|dashboard|e-?commerce/i.test(domain);
}

function inventedDefaultFor(dim: BriefDimension, nonCoding: boolean): string {
  if (nonCoding) {
    switch (dim) {
      case "deliverables":
        return "Invents “20-page strategy deck, social kit & editable source files”";
      case "features":
        return "Invents “3 campaign concepts, competitor matrix & copywriting”";
      case "timeline":
        return "Invents “First draft in 5 days, final delivery in 10 business days”";
      case "ownership":
        return "Invents “Agency writes all copy & sources stock photography”";
      case "constraints":
        return "Invents “₹45,000 fixed fee, Figma + PDF format, 2 stakeholders”";
      case "definition_of_done":
        return "Invents “2 revision rounds and verbal approval on Slack”";
    }
  }
  switch (dim) {
    case "deliverables":
      return "Invents “5 pages: Home, About, Services, Blog, Contact + mobile view”";
    case "features":
      return "Invents “Contact form, CMS blog, newsletter signup & Google Analytics”";
    case "timeline":
      return "Invents “2-week sprint — staging in 7 days, launch next Friday”";
    case "ownership":
      return "Invents “Builder supplies placeholder copy, icons & hosting setup”";
    case "constraints":
      return "Invents “Next.js + Tailwind on Vercel · ₹45,000 fixed budget”";
    case "definition_of_done":
      return "Invents “3 revision rounds, responsive check & deployment”";
  }
}

/**
 * Pure-TS deterministic side-by-side comparison proving why Quira's Zero-Invention
 * Firewall beats unchecked generic LLMs on ANY client project request.
 */
export function buildNaiveVsQuiraBriefComparison(
  session: BriefSession,
  artifacts: CompiledArtifacts,
  revisionGate: RevisionGateReport
): NaiveVsQuiraBriefComparison {
  const nonCoding = isNonCodingDomain(session.detectedDomain);
  let inventedAssumptionsCount = 0;
  const missedConflictsCount = session.conflicts.filter((c) => !c.resolved).length;
  const missedTrapsCount = session.dependencyTraps.filter((t) => !t.resolved).length;

  const rows: NaiveVsQuiraRow[] = BRIEF_DIMENSIONS.map((dim) => {
    const label = DIMENSION_LABELS[dim];
    const field = artifacts.briefFields.find((f) => f.dim === dim);
    const gate = revisionGate.fields.find((f) => f.dim === dim);
    const openConflict = session.conflicts.find(
      (c) => !c.resolved && c.linkedDimensions.includes(dim)
    );
    const openTrap = session.dependencyTraps.find((t) => !t.resolved && t.dim === dim);
    const unclearClaim = session.claims.find(
      (c): c is Extract<BriefSession["claims"][number], { status: "unclear" }> =>
        c.dim === dim && c.status === "unclear"
    );
    const confirmedClaim = session.claims.find(
      (c): c is Extract<BriefSession["claims"][number], { status: "confirmed" }> =>
        c.dim === dim && c.status === "confirmed"
    );
    const hasHumanConfirmedOverride = Boolean(
      (confirmedClaim && confirmedClaim.provenance === "human") ||
        (field && field.editedByUser && gate?.status === "PASS")
    );

    // 1. Conflict takes top priority (avoid duplicating identical Timeline conflict text on secondary dims)
    if (openConflict) {
      const isPrimaryConflictDim = openConflict.linkedDimensions[0] === dim;
      if (isPrimaryConflictDim) {
        inventedAssumptionsCount++;
        return {
          dim,
          label,
          genericAiInvented: `Silently picks “${openConflict.quoteA.quote}” and ignores “${openConflict.quoteB.quote}”`,
          quiraAction: `Blocked (−15 pts): quotes [${openConflict.quoteA.start}:${openConflict.quoteA.end}] vs [${openConflict.quoteB.start}:${openConflict.quoteB.end}]`,
          quiraStatus: "conflict_blocked",
          riskSaved: "Prevents broken launch date promise & scope dispute",
        };
      }
      // Secondary linked dimension: show concise cross-dimension dependency note (no duplicate quote dump)
      return {
        dim,
        label,
        genericAiInvented: `Assumes ${label.toLowerCase()} is unaffected by open ${DIMENSION_LABELS[openConflict.linkedDimensions[0]!].toLowerCase()} conflict`,
        quiraAction: `Held pending ${DIMENSION_LABELS[openConflict.linkedDimensions[0]!]} conflict resolution`,
        quiraStatus: "conflict_blocked",
        riskSaved: `Prevents ${label.toLowerCase()} commitments against a disputed schedule`,
      };
    }

    // 2. Unclear / Vague Spec (skip if user explicitly resolved/confirmed this dimension cleanly)
    if (
      gate?.status === "BLOCKED_VAGUE" ||
      (unclearClaim && !hasHumanConfirmedOverride && gate?.status !== "PASS")
    ) {
      inventedAssumptionsCount++;
      const termNote = unclearClaim
        ? `“${unclearClaim.evidence.quote}” [${unclearClaim.evidence.start}:${unclearClaim.evidence.end}]`
        : "subjective wording";
      return {
        dim,
        label,
        genericAiInvented: `Accepts vague ${termNote} as signed-off spec & guesses exact meaning`,
        quiraAction: `Downgraded to Unclear (caps ≤ 69) — requires concrete metric or ref`,
        quiraStatus: "downgraded",
        riskSaved: unclearClaim?.mismatch?.reworkRisk ?? "Stops endless subjective rework loops",
      };
    }

    // 3. Open Hidden Dependency Trap
    if (openTrap) {
      return {
        dim,
        label,
        genericAiInvented: `Treats “${openTrap.evidence.quote}” as simple toggle (ignores ${openTrap.unsettledDecisions[0] ?? "hidden setup"})`,
        quiraAction: `Flagged Trap (−5 pts, caps ≤ 79): surfaces ${openTrap.unsettledDecisions.length} hidden decision(s)`,
        quiraStatus: "trap_flagged",
        riskSaved: openTrap.mismatch.reworkRisk,
      };
    }

    // 4. Missing / Locked TBC
    if (!field || field.isLockedTbc || gate?.status === "OPEN_TBC") {
      inventedAssumptionsCount++;
      return {
        dim,
        label,
        genericAiInvented: inventedDefaultFor(dim, nonCoding),
        quiraAction: `Locked as “To be confirmed” (0 pts invented · queued for client Q&A)`,
        quiraStatus: "locked_tbc",
        riskSaved: "Eliminates unapproved pricing, deadline & feature liability",
      };
    }

    // 5. Verified clean dimension
    const quoteRef = confirmedClaim?.evidence
      ? `[${confirmedClaim.evidence.start}:${confirmedClaim.evidence.end}]`
      : "[human confirmed]";
    return {
      dim,
      label,
      genericAiInvented: `Rewrites confirmed requirement (no exact source offset trace)`,
      quiraAction: `Verified PASS — anchored ${quoteRef} with zero buzzwords`,
      quiraStatus: "verified",
      riskSaved: "Audit-ready sign-off trail",
    };
  });

  return {
    rows,
    inventedAssumptionsCount,
    missedConflictsCount,
    missedTrapsCount,
    quiraInventionsCount: 0,
  };
}
