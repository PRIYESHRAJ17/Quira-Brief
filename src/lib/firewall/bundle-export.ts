import type { CompiledArtifacts } from "./brief-compiler";
import { rehydrateDeep, rehydrateText } from "./pii-shield";
import type { RevisionGateReport } from "./revision-gate";
import type { BriefSession } from "./schema";
import { computeVersionDiff, ensureVersions } from "./versioning";

export interface PromptPackMetadata {
  target: string;
  mode: string;
  filename: string;
  qualityScore: number;
  estimatedTokens: number;
  lineCount: number;
  isLockedStopMode: boolean;
  modelFamily?: string;
  optimizerEngine?: "cloud" | "local" | "none";
  verifierStatus?: "verified" | "repaired" | "rejected_hallucination" | "none";
  variablesCount?: number;
  assertionsPassed?: number;
  assertionsTotal?: number;
  redTeamPassed?: number;
  redTeamTotal?: number;
  naiveVsOptimizedDelta?: number;
  grillAnsweredCount?: number;
  grillTotalCount?: number;
}

export interface ProjectAuditBundle {
  schemaVersion: "quira-brief/v1";
  exportedAt: string;
  piiMode: "masked" | "rehydrated";
  project: {
    id: string;
    title: string;
    detectedDomain: string;
    createdAt: string;
    updatedAt: string;
    readinessScore: number;
    verdict: string;
    verdictLabel: string;
    formulaText: string;
    dimensionScores: BriefSession["readiness"]["dimensions"];
  };
  source: {
    text: string;
    originalLength: number;
    wasTruncated: boolean;
    threadMessages: BriefSession["threadMessages"];
    vaguenessSpans: BriefSession["vaguenessSpans"];
  };
  verification: {
    claims: BriefSession["claims"];
    conflicts: BriefSession["conflicts"];
    dependencyTraps: BriefSession["dependencyTraps"];
    questions: BriefSession["questions"];
    revisionGate: RevisionGateReport;
  };
  artifacts: {
    briefFields: CompiledArtifacts["briefFields"];
    checklist: CompiledArtifacts["checklist"];
    outOfScopeClauses: CompiledArtifacts["outOfScopeClauses"];
  };
  versions: {
    count: number;
    latestVersion: number;
    baselineToLatestDiff: ReturnType<typeof computeVersionDiff> | null;
    history: Array<{
      version: number;
      createdAt: string;
      reason: string;
      label: string;
      readinessScore: number;
      verdict: string;
      unresolvedConflicts: number;
      confirmedCount: number;
    }>;
  };
  promptPack?: PromptPackMetadata;
  audit: BriefSession["audit"];
}

export function buildProjectAuditBundle(
  session: BriefSession,
  artifacts: CompiledArtifacts,
  revisionGate: RevisionGateReport,
  options: {
    rehydratePii?: boolean;
    promptPack?: PromptPackMetadata;
  } = {}
): ProjectAuditBundle {
  const shouldRehydrate = Boolean(options.rehydratePii && session.piiMap.length > 0);
  const versions = ensureVersions(session);
  const latest = versions[versions.length - 1];
  const first = versions[0];

  const baseBundle: ProjectAuditBundle = {
    schemaVersion: "quira-brief/v1",
    exportedAt: new Date().toISOString(),
    piiMode: shouldRehydrate ? "rehydrated" : "masked",
    project: {
      id: session.id,
      title: session.title,
      detectedDomain: session.detectedDomain,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      readinessScore: session.readiness.score,
      verdict: session.readiness.verdict,
      verdictLabel: session.readiness.verdictLabel,
      formulaText: session.readiness.formulaText,
      dimensionScores: session.readiness.dimensions,
    },
    source: {
      text: shouldRehydrate
        ? rehydrateText(session.maskedSource, session.piiMap)
        : session.maskedSource,
      originalLength: session.originalLength,
      wasTruncated: session.wasTruncated,
      threadMessages: session.threadMessages,
      vaguenessSpans: session.vaguenessSpans,
    },
    verification: {
      claims: session.claims,
      conflicts: session.conflicts,
      dependencyTraps: session.dependencyTraps,
      questions: session.questions,
      revisionGate,
    },
    artifacts: {
      briefFields: artifacts.briefFields,
      checklist: artifacts.checklist,
      outOfScopeClauses: artifacts.outOfScopeClauses,
    },
    versions: {
      count: versions.length,
      latestVersion: latest?.version ?? 1,
      baselineToLatestDiff:
        first && latest && latest.version !== first.version
          ? computeVersionDiff(first, latest)
          : null,
      history: versions.map((v) => ({
        version: v.version,
        createdAt: v.createdAt,
        reason: v.reason,
        label: v.label,
        readinessScore: v.readinessScore,
        verdict: v.verdict,
        unresolvedConflicts: v.unresolvedConflicts,
        confirmedCount: v.confirmedCount,
      })),
    },
    promptPack: options.promptPack,
    audit: session.audit,
  };

  return shouldRehydrate ? rehydrateDeep(baseBundle, session.piiMap) : baseBundle;
}
