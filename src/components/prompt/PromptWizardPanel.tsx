"use client";

import { AlertTriangle, Wand2 } from "lucide-react";
import { WIZARD_OPTIONS, getModelFamilySpec, type PromptModelFamily } from "@/lib/compiler";

interface PromptWizardPanelProps {
  modelFamily: PromptModelFamily;
  wizardIds: string[];
  includeExamples: boolean;
  warnings: string[];
  onToggleWizardId: (id: string) => void;
  onToggleExamples: () => void;
}

export function PromptWizardPanel({
  modelFamily,
  wizardIds,
  includeExamples,
  warnings,
  onToggleWizardId,
  onToggleExamples,
}: PromptWizardPanelProps) {
  const familySpec = getModelFamilySpec(modelFamily);

  return (
    <div className="tick bg-[var(--paper-pure)] p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--ink)]">
          <Wand2 className="h-3.5 w-3.5 text-[var(--acc)]" />
          <span>6-Axis Prompt Improver Wizard</span>
        </div>
        <span className="border border-[var(--line)] bg-[var(--bg)] px-2 py-0.5 font-mono text-[9px] uppercase text-[var(--ink-2)]">
          {familySpec.label}
        </span>
      </div>

      <p className="mb-3 text-[11px] text-[var(--ink-2)]">{familySpec.note}</p>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {WIZARD_OPTIONS.map((opt) => {
          const isExamples = opt.id === "examples";
          const suppressed = Boolean(opt.suppressedOn?.includes(modelFamily));
          const active = isExamples ? includeExamples : wizardIds.includes(opt.id);

          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => (isExamples ? onToggleExamples() : onToggleWizardId(opt.id))}
              aria-pressed={active && !suppressed}
              className={`cursor-pointer border p-2.5 text-left transition-colors ${
                suppressed
                  ? "border-[var(--line)] bg-[var(--bg)] opacity-60"
                  : active
                    ? "border-[var(--acc)] bg-[rgba(255,61,0,0.06)] text-[var(--ink)]"
                    : "border-[var(--line)] bg-[var(--bg)] text-[var(--ink-2)] hover:border-[var(--ink)]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-semibold uppercase text-[var(--ink)]">
                  {active && !suppressed ? "■ " : "□ "}
                  {opt.label}
                </span>
                {suppressed && (
                  <span className="font-mono text-[8px] uppercase text-[var(--acc)]">
                    Suppressed
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] leading-snug text-[var(--ink-2)]">{opt.why}</p>
            </button>
          );
        })}
      </div>

      {warnings.length > 0 && (
        <div className="mt-3 space-y-1 border-t border-[var(--line)] pt-2.5">
          {warnings.map((w, idx) => (
            <div key={idx} className="flex items-start gap-2 font-mono text-[10px] text-[var(--acc)]">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
