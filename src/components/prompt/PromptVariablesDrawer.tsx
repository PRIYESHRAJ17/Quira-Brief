"use client";

import { ArrowUpRight, Variable } from "lucide-react";
import type { PromptVariable } from "@/lib/compiler";

interface PromptVariablesDrawerProps {
  variables: PromptVariable[];
  bindings: Record<string, string>;
  unresolvedVariables: string[];
  liveScore?: number;
  liveGrade?: string;
  onChangeBinding: (key: string, value: string) => void;
  onResetBindings: () => void;
  onJumpToDimension?: (dim: string) => void;
}

export function PromptVariablesDrawer({
  variables,
  bindings,
  unresolvedVariables,
  liveScore,
  liveGrade,
  onChangeBinding,
  onResetBindings,
  onJumpToDimension,
}: PromptVariablesDrawerProps) {
  const requiredVars = variables.filter((v) => v.required);
  const optionalVars = variables.filter((v) => !v.required);
  const filledRequired = requiredVars.filter((v) => (bindings[v.key] ?? "").trim().length > 0).length;
  const filledCount = variables.filter((v) => (bindings[v.key] ?? "").trim().length > 0).length;
  const badgeText =
    unresolvedVariables.length > 0
      ? `${unresolvedVariables.length} TBC Open`
      : requiredVars.length > 0
        ? `${filledRequired}/${requiredVars.length} Bound`
        : optionalVars.length > 0
          ? `${filledCount}/${optionalVars.length} Bound`
          : `0/0 Bound`;

  return (
    <div className="tick bg-[var(--paper-pure)] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--ink)]">
          <Variable className="h-3.5 w-3.5 text-[var(--acc)]" />
          <span>Interactive Template Variables ({`{{KEY}}`})</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {typeof liveScore === "number" && (
            <span className="num border border-[var(--line)] bg-[var(--bg)] px-2 py-0.5 font-mono text-[9px] font-semibold uppercase text-[var(--ink)]">
              Score {liveScore}/100{liveGrade ? ` · ${liveGrade}` : ""}
            </span>
          )}
          <span
            className={`num border px-2 py-0.5 font-mono text-[9px] uppercase ${
              unresolvedVariables.length > 0
                ? "border-[var(--acc)] bg-[rgba(255,61,0,0.08)] text-[var(--acc)]"
                : "border-[var(--ok)] bg-[var(--ok-bg)] text-[var(--ok)]"
            }`}
          >
            {badgeText}
          </span>
          {filledCount > 0 && (
            <button
              type="button"
              onClick={onResetBindings}
              className="cursor-pointer border border-[var(--line)] bg-[var(--bg)] px-2 py-0.5 font-mono text-[9px] uppercase text-[var(--ink-2)] hover:text-[var(--ink)]"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <p className="mb-3 text-[11px] text-[var(--ink-2)]">
        Required open-gap variables emit directly as <code>{`{{KEY}} /* TBC */`}</code> inside the
        prompt until bound. Optional context fields (such as <code>{`TARGET_AUDIENCE`}</code>) are
        inserted cleanly only when filled in.
      </p>

      <div className="space-y-2.5">
        {variables.map((v) => {
          const val = bindings[v.key] ?? "";
          const isUnresolved = unresolvedVariables.includes(v.key);
          return (
            <div key={v.key} className="border border-[var(--line)] bg-[var(--bg)] p-2.5">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[10px] font-semibold text-[var(--ink)]">
                    {`{{${v.key}}}`}
                  </span>
                  <span className="truncate text-[11px] text-[var(--ink-2)]">{v.label}</span>
                  {isUnresolved && (
                    <span className="border border-[var(--acc)] px-1 py-0.5 font-mono text-[8px] uppercase text-[var(--acc)]">
                      TBC
                    </span>
                  )}
                </div>
                {v.dim && onJumpToDimension && (
                  <button
                    type="button"
                    onClick={() => onJumpToDimension(v.dim!)}
                    className="inline-flex cursor-pointer items-center gap-0.5 font-mono text-[9px] uppercase text-[var(--acc)] hover:underline"
                  >
                    <span>02 Brief</span>
                    <ArrowUpRight className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>

              <input
                type="text"
                value={val}
                onChange={(e) => onChangeBinding(v.key, e.target.value)}
                placeholder={v.placeholder}
                aria-label={`Variable ${v.key}`}
                className="w-full border border-[var(--line)] bg-[var(--paper-pure)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--ink)] outline-none focus:border-[var(--ink)]"
              />

              {v.options && v.options.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {v.options.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => onChangeBinding(v.key, opt)}
                      className="cursor-pointer border border-[var(--line)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[9px] text-[var(--ink-2)] hover:border-[var(--acc)] hover:text-[var(--ink)]"
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
