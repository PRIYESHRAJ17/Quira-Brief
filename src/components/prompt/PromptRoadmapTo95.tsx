"use client";

import { ArrowRight, CheckCircle2, ShieldAlert, Sparkles, Wand2, Zap } from "lucide-react";
import type { PromptQualityReport } from "@/lib/compiler";

interface PromptRoadmapTo95Props {
  quality: PromptQualityReport;
  isLockedStopMode: boolean;
  hasConflicts: boolean;
  blockedDimCount: number;
  grillAnsweredCount: number;
  grillTotalCount: number;
  unresolvedVarCount: number;
  hasExpectedContract: boolean;
  hasTargetAudience: boolean;
  needsExamples: boolean;
  hasRefinementPass: boolean;
  hasAllGuardrails: boolean;
  hasRetraction: boolean;
  vagueBlockerTerms: string[];
  vagueBlockedDimCount: number;
  openTbcDimLabels: string[];
  hasUnsyncedGrillAnswers: boolean;
  unansweredGrillCount: number;
  failedCriticalEvals?: Array<{ id: string; label: string; detail: string }>;
  onOpenEval?: () => void;
  onTightenVagueSpecs: () => void;
  onSyncGrillNow: () => void;
  onOpenGrill: () => void;
  onOpenVars: () => void;
  onOpenVarsForAudience: () => void;
  onEnableExamples: () => void;
  onApplyRefinementPass: () => void;
  onAddProContract: () => void;
  onEnableAllGuardrails: () => void;
  onOptimizeLocal: () => void;
}

interface RoadmapStep {
  id: string;
  title: string;
  detail: string;
  impact: string;
  cta: string;
  onClick: () => void;
  icon: "grill" | "vars" | "contract" | "guardrails" | "optimize";
}

function hasConflictOrCapText(hasConflicts: boolean, blockedDimCount: number): string {
  if (hasConflicts) return "brutal ≤ 38";
  const cap = Math.max(25, 58 - blockedDimCount * 5);
  return `brutal ≤ ${cap}`;
}

/**
 * Actionable, zero-confusion step-by-step checklist explaining EXACTLY
 * why a prompt scored below 95 and giving 1-click buttons to earn 95+ A+.
 */
export function PromptRoadmapTo95({
  quality,
  isLockedStopMode,
  hasConflicts,
  blockedDimCount,
  grillAnsweredCount,
  grillTotalCount,
  unresolvedVarCount,
  hasExpectedContract,
  hasTargetAudience,
  needsExamples,
  hasRefinementPass,
  hasAllGuardrails,
  hasRetraction,
  vagueBlockerTerms,
  vagueBlockedDimCount,
  openTbcDimLabels,
  hasUnsyncedGrillAnswers,
  unansweredGrillCount,
  failedCriticalEvals = [],
  onOpenEval,
  onTightenVagueSpecs,
  onSyncGrillNow,
  onOpenGrill,
  onOpenVars,
  onOpenVarsForAudience,
  onEnableExamples,
  onApplyRefinementPass,
  onAddProContract,
  onEnableAllGuardrails,
  onOptimizeLocal,
}: PromptRoadmapTo95Props) {
  if (quality.totalScore >= 95 && !isLockedStopMode) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 border border-[var(--ok)] bg-[var(--ok-bg)] px-3.5 py-2.5 font-mono text-[10px] uppercase tracking-[0.04em] text-[var(--ok)]">
        <div className="flex items-center gap-2 font-semibold">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>
            95+ Elite Bar Cleared ({quality.totalScore}/100 · {quality.grade})
          </span>
        </div>
        <span className="text-[9px] text-[var(--ink-2)]">
          {hasRetraction
            ? "Verified grounding · zero blockers · pro contract · retraction active"
            : "Verified grounding · zero blockers · optional: Optimize Local for 100/100"}
        </span>
      </div>
    );
  }

  const steps: RoadmapStep[] = [];

  if (vagueBlockerTerms.length > 0) {
    const previewTerms = vagueBlockerTerms.slice(0, 6).map((t) => `"${t}"`).join(", ");
    const extraCount = vagueBlockerTerms.length > 6 ? ` +${vagueBlockerTerms.length - 6} more` : "";
    steps.push({
      id: "tighten-vague",
      title: `Replace ${vagueBlockerTerms.length} vague term(s) blocking ${vagueBlockedDimCount} dim(s)`,
      detail: `Flagged: ${previewTerms}${extraCount}. Swap with measurable specs to lift the brutal ≤ 55/GUARDED cap.`,
      impact: "Unlocks cap",
      cta: "Auto-Tighten Vague Words →",
      onClick: onTightenVagueSpecs,
      icon: "guardrails",
    });
  } else if (isLockedStopMode || blockedDimCount > 0 || hasConflicts) {
    const capText = hasConflictOrCapText(hasConflicts, blockedDimCount);
    if (hasUnsyncedGrillAnswers && grillAnsweredCount > 0) {
      steps.push({
        id: "sync-grill",
        title: `Sync ${grillAnsweredCount} answered Grill-Me Q(s) into the brief`,
        detail: `Auto-resolves open conflicts, traps & vague titles — lifts the ${capText} cap.`,
        impact: "Unlocks cap",
        cta: `Sync ${grillAnsweredCount} Answers Now →`,
        onClick: onSyncGrillNow,
        icon: "grill",
      });
    } else if (unansweredGrillCount > 0) {
      const openHint =
        openTbcDimLabels.length > 0 ? ` (${openTbcDimLabels.join(", ")})` : "";
      steps.push({
        id: "answer-remaining",
        title: `Answer ${unansweredGrillCount} remaining Grill-Me Q(s)${openHint}`,
        detail: `Covers remaining open dimension(s)${openHint} to lift the ${capText} cap.`,
        impact: "Unlocks cap",
        cta: `Answer ${unansweredGrillCount} Remaining Q(s) →`,
        onClick: onOpenGrill,
        icon: "grill",
      });
    } else {
      const labelList = openTbcDimLabels.join(", ") || "Blocked Dims";
      steps.push({
        id: "start-grill",
        title: `Settle ${labelList} in /grill-me`,
        detail: `Review & save answers for ${labelList} to lift the ${capText} cap.`,
        impact: "Unlocks cap",
        cta: `Settle ${labelList} in /grill-me →`,
        onClick: onOpenGrill,
        icon: "grill",
      });
    }
  }

  if (failedCriticalEvals.length > 0 && onOpenEval) {
    const labels = failedCriticalEvals.map((e) => e.label).join(", ");
    steps.push({
      id: "critical-eval",
      title: `Fix ${failedCriticalEvals.length} critical eval failure(s): ${labels}`,
      detail: `${failedCriticalEvals[0]!.detail} Any failing critical assertion caps score brutally at ≤ 64.`,
      impact: "Removes ≤ 64 cap",
      cta: "Inspect Eval & Fix →",
      onClick: onOpenEval,
      icon: "guardrails",
    });
  }

  if (unresolvedVarCount > 0) {
    steps.push({
      id: "fill-vars",
      title: `Fill ${unresolvedVarCount} unresolved {{VARIABLE}} placeholder(s)`,
      detail: "Open placeholders destroy clarity points and enforce a hard ≤ 74 score cap.",
      impact: "Removes ≤ 74 cap",
      cta: `Fill ${unresolvedVarCount} Var(s) →`,
      onClick: onOpenVars,
      icon: "vars",
    });
  }

  if (!hasAllGuardrails) {
    steps.push({
      id: "guardrails",
      title: "Enable all safety & grounding toggles",
      detail: "Turns on Quotes, Exclusions, Checks, Follow-Ups, and the 5 default Wizard axes.",
      impact: "Up to +15 pts",
      cta: "Enable All Guardrails",
      onClick: onEnableAllGuardrails,
      icon: "guardrails",
    });
  }

  if (!hasTargetAudience) {
    steps.push({
      id: "audience",
      title: "Define Target Audience (TARGET_AUDIENCE)",
      detail: "Prompts without a concrete audience cap brutally at ≤ 89. Set who this output is for in Vars & Wizard.",
      impact: "Removes ≤ 89 cap · +3 pts",
      cta: "Set Target Audience →",
      onClick: onOpenVarsForAudience,
      icon: "vars",
    });
  }

  if (!hasExpectedContract) {
    steps.push({
      id: "contract",
      title: "Add ≥40-char structured Expected Results contract",
      detail: "Locks verdict table, checklist, or JSON schema so the AI cannot drift.",
      impact: "Removes ≤ 89 cap · +4 pts",
      cta: "Add Output Contract",
      onClick: onAddProContract,
      icon: "contract",
    });
  }

  if (needsExamples) {
    steps.push({
      id: "examples",
      title: "Enable Few-Shot Good/Bad <examples>",
      detail: "Shows concrete passing vs rejected rows to stop AI guessing formats.",
      impact: "+4 pts",
      cta: "Enable Good/Bad Examples",
      onClick: onEnableExamples,
      icon: "guardrails",
    });
  }

  if (!hasRefinementPass) {
    steps.push({
      id: "refine",
      title: "Apply at least 1 adversarial refinement pass",
      detail: "Tightens executive verdict framing and trade-off rigor via a Quick Refine directive.",
      impact: "+3 pts",
      cta: "Apply Executive Table",
      onClick: onApplyRefinementPass,
      icon: "contract",
    });
  }

  if (!hasRetraction) {
    steps.push({
      id: "optimize",
      title: "Run post-draft retraction optimization (0 API quota)",
      detail: "Appends Anthropic two-step post-draft retraction & native adaptive-thinking guard.",
      impact: "Removes ≤ 84 cap · +4 pts",
      cta: "Optimize Local (0 Quota)",
      onClick: onOptimizeLocal,
      icon: "optimize",
    });
  }

  if (steps.length === 0) {
    const needed = Math.max(1, 95 - quality.totalScore);
    if (unansweredGrillCount > 0) {
      steps.push({
        id: "polish-grill",
        title: `Answer ${unansweredGrillCount} remaining Grill-Me Q(s)`,
        detail: "Complete remaining interview questions to unlock full grounding & craft credit.",
        impact: `+${needed} pts`,
        cta: "Open /grill-me →",
        onClick: onOpenGrill,
        icon: "grill",
      });
    } else {
      const lowestAxis = [...quality.axes]
        .filter((a) => a.score < a.maxScore)
        .sort((a, b) => a.score / a.maxScore - b.score / b.maxScore)[0];
      const isClarityLow = lowestAxis?.id === "clarity";
      steps.push({
        id: "polish-metrics",
        title: isClarityLow
          ? "Add concrete quantified metrics / SLAs to clear 95+"
          : `Strengthen ${lowestAxis?.label ?? "spec precision"} (${lowestAxis ? `${lowestAxis.score}/${lowestAxis.maxScore}` : "remaining gap"})`,
        detail: isClarityLow
          ? "All Grill-Me questions are already answered. Add ≥4 measurable targets (e.g. 390px, 60fps, >= 90, 7 days, 2 rounds) inside Expected Results or Brief edits."
          : `All Grill-Me questions are already answered. Tighten line budget or refine ${lowestAxis?.label ?? "your specification"} to clear the final +${needed} pts.`,
        impact: `+${needed} pts`,
        cta: "Review Vars & Contract →",
        onClick: onOpenVars,
        icon: "vars",
      });
    }
  }

  const ptsNeeded = Math.max(0, 95 - quality.totalScore);

  return (
    <div className="tick border border-[var(--acc)] bg-[rgba(255,61,0,0.03)] p-3.5 sm:p-4">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--ink)]">
          <ShieldAlert className="h-3.5 w-3.5 text-[var(--acc)]" />
          <span>How to Reach 95+ (Step-by-Step)</span>
        </div>
        <span className="num border border-[var(--acc)] bg-[rgba(255,61,0,0.08)] px-2 py-0.5 font-mono text-[9px] font-semibold uppercase text-[var(--acc)]">
          HARSH AUDIT · NOW {quality.totalScore}/100 · {quality.grade}
          {ptsNeeded > 0 ? ` · Need +${ptsNeeded}` : ""}
        </span>
      </div>

      <div className="space-y-2">
        {steps.map((step, idx) => (
          <div
            key={step.id}
            className="flex flex-col justify-between gap-2 border border-[var(--line)] bg-[var(--paper-pure)] p-2.5 sm:flex-row sm:items-center"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="num inline-flex h-4 w-4 shrink-0 items-center justify-center bg-[var(--ink)] font-mono text-[9px] font-semibold text-[var(--paper)]">
                  {idx + 1}
                </span>
                <span className="font-mono text-[10px] font-semibold text-[var(--ink)]">
                  {step.title}
                </span>
                <span className="border border-[var(--ok)] bg-[var(--ok-bg)] px-1.5 py-0.5 font-mono text-[8px] font-semibold uppercase text-[var(--ok)]">
                  {step.impact}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-[var(--ink-2)]">{step.detail}</p>
            </div>

            <button
              type="button"
              onClick={step.onClick}
              className={`inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1 px-2.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.03em] transition-colors ${
                idx === 0
                  ? "bg-[var(--acc)] text-white hover:bg-[var(--ink)]"
                  : "border border-[var(--ink)] bg-[var(--paper)] text-[var(--ink)] hover:bg-[var(--ink)] hover:text-[var(--paper)]"
              }`}
            >
              {step.icon === "optimize" && <Zap className="h-3 w-3" />}
              {step.icon === "contract" && <Sparkles className="h-3 w-3" />}
              {step.icon === "guardrails" && <Wand2 className="h-3 w-3" />}
              <span>{step.cta}</span>
              {step.icon === "grill" && !step.cta.includes("→") && <ArrowRight className="h-3 w-3" />}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
