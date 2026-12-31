"use client";

import { useMemo, useState } from "react";
import { computeLineDiff } from "@/lib/compiler";

interface PromptDiffViewProps {
  naivePrompt: string;
  compiledPrompt: string;
  optimizedPrompt: string | null;
  optimizedEngine?: "cloud" | "local" | null;
  naiveScore?: number;
  compiledScore: number;
  optimizedScore: number | null;
}

type DiffPair = "naive_vs_compiled" | "compiled_vs_optimized" | "naive_vs_optimized";

export function PromptDiffView({
  naivePrompt,
  compiledPrompt,
  optimizedPrompt,
  optimizedEngine,
  naiveScore,
  compiledScore,
  optimizedScore,
}: PromptDiffViewProps) {
  const [pair, setPair] = useState<DiffPair>(
    optimizedPrompt ? "compiled_vs_optimized" : "naive_vs_compiled"
  );
  const [onlyChanged, setOnlyChanged] = useState(true);

  const effectivePair: DiffPair =
    !optimizedPrompt && pair !== "naive_vs_compiled" ? "naive_vs_compiled" : pair;

  const optLabel = optimizedEngine === "cloud" ? "AI-Optimized" : "Local-Optimized";

  const { beforeText, afterText, beforeLabel, afterLabel, scoreDelta } = useMemo(() => {
    const naiveLbl =
      naiveScore !== undefined ? `Naive Request (${naiveScore}/100)` : "Naive Request";
    if (effectivePair === "compiled_vs_optimized" && optimizedPrompt) {
      const optS = optimizedScore ?? compiledScore;
      return {
        beforeText: compiledPrompt,
        afterText: optimizedPrompt,
        beforeLabel: `Compiled (${compiledScore}/100)`,
        afterLabel: `${optLabel} (${optS}/100)`,
        scoreDelta: optS - compiledScore,
      };
    }
    if (effectivePair === "naive_vs_optimized" && optimizedPrompt) {
      const optS = optimizedScore ?? compiledScore;
      return {
        beforeText: naivePrompt,
        afterText: optimizedPrompt,
        beforeLabel: naiveLbl,
        afterLabel: `${optLabel} (${optS}/100)`,
        scoreDelta: naiveScore !== undefined ? optS - naiveScore : null,
      };
    }
    return {
      beforeText: naivePrompt,
      afterText: compiledPrompt,
      beforeLabel: naiveLbl,
      afterLabel: `Compiled Verified (${compiledScore}/100)`,
      scoreDelta: naiveScore !== undefined ? compiledScore - naiveScore : null,
    };
  }, [effectivePair, naivePrompt, compiledPrompt, optimizedPrompt, optLabel, naiveScore, compiledScore, optimizedScore]);

  const diff = useMemo(() => computeLineDiff(beforeText, afterText), [beforeText, afterText]);
  const visibleLines = useMemo(
    () => (onlyChanged ? diff.lines.filter((l) => l.kind !== "same") : diff.lines),
    [diff.lines, onlyChanged]
  );

  return (
    <div className="space-y-4">
      <div className="tick bg-[var(--paper-pure)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1">
            {(
              [
                { id: "naive_vs_compiled", label: "Naive → Compiled", disabled: false },
                {
                  id: "compiled_vs_optimized",
                  label: `Compiled → ${optLabel}`,
                  disabled: !optimizedPrompt,
                },
                {
                  id: "naive_vs_optimized",
                  label: `Naive → ${optLabel}`,
                  disabled: !optimizedPrompt,
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={opt.disabled}
                onClick={() => setPair(opt.id)}
                className={`cursor-pointer border px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.04em] transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                  effectivePair === opt.id
                    ? "border-[var(--ink)] bg-[var(--ink)] font-semibold text-[var(--paper)]"
                    : "border-[var(--line)] bg-[var(--bg)] text-[var(--ink-2)] hover:text-[var(--ink)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setOnlyChanged((v) => !v)}
            className={`cursor-pointer border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.04em] ${
              onlyChanged
                ? "border-[var(--acc)] bg-[rgba(255,61,0,0.08)] text-[var(--ink)]"
                : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)]"
            }`}
          >
            {onlyChanged ? "■ Changed Only" : "□ Show Full Context"}
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-[var(--line)] pt-2.5 font-mono text-[10px]">
          <span className="text-[var(--ink-2)]">
            {beforeLabel} → {afterLabel}
          </span>
          {scoreDelta !== null && (
            <span
              className={`num font-semibold ${
                scoreDelta > 0
                  ? "text-[var(--ok)]"
                  : scoreDelta < 0
                    ? "text-[var(--acc)]"
                    : "text-[var(--ink-2)]"
              }`}
            >
              Score {scoreDelta >= 0 ? "+" : ""}
              {scoreDelta}
            </span>
          )}
          <span className="num text-[var(--ok)]">+{diff.addedCount} added</span>
          <span className="num text-[var(--acc)]">−{diff.removedCount} removed</span>
          <span className="num text-[var(--ink-2)]">
            Tokens: {diff.beforeTokens} → {diff.afterTokens} (
            {diff.tokenDelta >= 0 ? "+" : ""}
            {diff.tokenDelta})
          </span>
          {diff.truncated && (
            <span className="text-[var(--acc)]">(large prompt head summary)</span>
          )}
        </div>
      </div>

      <div className="dark tick overflow-hidden bg-[var(--dark)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a3836] px-4 py-2 font-mono text-[10px] uppercase tracking-[0.05em] text-[#a6a29a]">
          <span>Line-Level LCS Diff</span>
          <span className="num">{visibleLines.length} line(s) shown</span>
        </div>
        <div className="max-h-[420px] overflow-auto font-mono text-[11px] leading-[1.55]">
          {visibleLines.length === 0 ? (
            <div className="p-4 text-[#a6a29a]">No differences between selected prompts.</div>
          ) : (
            visibleLines.map((line, idx) => (
              <div
                key={idx}
                className={`flex min-w-0 gap-2 whitespace-pre-wrap break-words px-3 py-0.5 ${
                  line.kind === "add"
                    ? "bg-[rgba(22,163,74,0.16)] text-[#dcfce7]"
                    : line.kind === "del"
                      ? "bg-[rgba(255,61,0,0.18)] text-[#fee2e2]"
                      : "text-[#c8c4bc]"
                }`}
              >
                <span className="num w-4 shrink-0 select-none text-right opacity-70">
                  {line.kind === "add" ? "+" : line.kind === "del" ? "−" : " "}
                </span>
                <span className="min-w-0 flex-1">{line.text || " "}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
