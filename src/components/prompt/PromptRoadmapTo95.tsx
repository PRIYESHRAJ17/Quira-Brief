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
  hasAllGuardrails: boolean;
  hasRetraction: boolean;
  vagueBlockerTerms: string[];
  vagueBlockedDimCount: number;
  openTbcDimLabels: string[];
  hasUnsyncedGrillAnswers: boolean;
  unansweredGrillCount: number;
  onTightenVagueSpecs: () => void;
  onSyncGrillNow: () => void;
  onOpenGrill: () => void;
  onOpenVars: () => void;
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
  hasAllGuardrails,
  hasRetraction,
  vagueBlockerTerms,
  vagueBlockedDimCount,
  openTbcDimLabels,
  hasUnsyncedGrillAnswers,
  unansweredGrillCount,
  onTightenVagueSpecs,
  onSyncGrillNow,
  onOpenGrill,
  onOpenVars,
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
      detail: `Flagged: ${previewTerms}${extraCount}. Swap with measurable specs to lift the ≤ 68 cap immediately.`,
      impact: "Unlocks cap",
      cta: "Auto-Tighten Vague Words →",
      onClick: onTightenVagueSpecs,
      icon: "guardrails",
    });
  } else if (isLockedStopMode || blockedDimCount > 0 || hasConflicts) {
    if (hasUnsyncedGrillAnswers && grillAnsweredCount > 0) {
      steps.push({
        id: "sync-grill",
        title: `Sync ${grillAnsweredCount} answered Grill-Me Q(s) into the brief`,
        detail: hasConflicts
          ? "Auto-resolves open conflicts, traps & vague titles — lifts the ≤ 62 conflict cap."
          : `Settles ${blockedDimCount} blocked dimension(s) — lifts the ≤ 68 STOP-AND-ASK cap.`,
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
        detail: hasConflicts
          ? "Conflicts cap prompt score ≤ 62 (GUARDED). Finish remaining Qs to auto-resolve."
          : `Covers remaining open dimension(s)${openHint} to lift the ≤ 68 STOP-AND-ASK cap.`,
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
        detail: hasConflicts
          ? "Conflicts cap prompt score ≤ 62 (GUARDED). Answer 10 fast Qs to auto-resolve cleanly."
          : "Missing/vague specs cap prompt score ≤ 68 (GUARDED). Review & save answers to unlock.",
        impact: "Unlocks cap",
        cta: `Settle ${labelList} in /grill-me →`,
        onClick: onOpenGrill,
        icon: "grill",
      });
    }
  }

  if (unresolvedVarCount > 0) {
    steps.push({
      id: "fill-vars",
      title: `Fill ${unresolvedVarCount} unresolved {{VARIABLE}} placeholder(s)`,
      detail: "Open placeholders remove clarity points and enforce a hard ≤ 86 score cap.",
      impact: "Removes ≤ 86 cap",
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

  if (!hasExpectedContract) {
    steps.push({
      id: "contract",
      title: "Add a concrete Expected Results output contract",
      detail: "Tells the target AI the exact verdict table, acceptance checks & zero-guess deliverable shape.",
      impact: "+4 pts",
      cta: "Add Pro Contract",
      onClick: onAddProContract,
      icon: "contract",
    });
  }

  if (!hasRetraction) {
    steps.push({
      id: "optimize",
      title: "Run local Meta-Optimizer (0 API quota)",
      detail: "Appends Anthropic two-step post-draft retraction & native adaptive-thinking guard.",
      impact: "+3 to +7 pts",
      cta: "Optimize Local (0 Quota)",
      onClick: onOptimizeLocal,
      icon: "optimize",
    });
  }

  if (steps.length === 0) {
    steps.push({
      id: "polish-grill",
      title: "Deepen personalization with /grill-me",
      detail: "Answer remaining Grill-Me Qs or re-optimize to clear the remaining gap to 95+ A+.",
      impact: `+${Math.max(1, 95 - quality.totalScore)} pts`,
      cta: "Open /grill-me →",
      onClick: onOpenGrill,
      icon: "grill",
    });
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
          Now {quality.totalScore}/100 · {quality.grade}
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
