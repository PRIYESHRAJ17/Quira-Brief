"use client";

import { Copy, Lock, CheckSquare, Square } from "lucide-react";
import {
  DIMENSION_LABELS,
  formatChecklistAsMarkdown,
  humanizePiiTokens,
  type CompiledArtifacts,
} from "@/lib/firewall";

interface ChecklistTabProps {
  artifacts: CompiledArtifacts;
  onToggleItem: (id: string) => void;
  onJumpToTriage: () => void;
  onNotify: (msg: string) => void;
}

export function ChecklistTab({
  artifacts,
  onToggleItem,
  onJumpToTriage,
  onNotify,
}: ChecklistTabProps) {
  const safe = artifacts.checklist.filter((i) => i.lane === "safe");
  const blocked = artifacts.checklist.filter((i) => i.lane === "blocked");

  const handleCopy = async () => {
    const md = humanizePiiTokens(formatChecklistAsMarkdown(artifacts.checklist));
    try {
      await navigator.clipboard.writeText(md);
      onNotify("Copied deliverables checklist Markdown");
    } catch {
      onNotify("Clipboard unavailable");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div className="font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--ink-2)]">
          <span className="num font-semibold text-[var(--ok)]">{safe.length} Safe</span>
          <span className="mx-2 text-[var(--ink-3)]">/</span>
          <span className="num font-semibold text-[var(--err)]">{blocked.length} Blocked</span>
        </div>

        <button
          type="button"
          onClick={() => void handleCopy()}
          className="h-9 cursor-pointer bg-[var(--ink)] px-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--paper)] inline-flex items-center gap-1.5 hover:bg-[var(--acc)]"
        >
          <Copy className="h-3.5 w-3.5" />
          <span>Copy Checklist MD</span>
        </button>
      </div>

      {/* Lane 1: Safe to Scope Now */}
      <section className="tick bg-[var(--paper-pure)]">
        <div className="flex items-center justify-between border-b border-[var(--line)] bg-[var(--ok-bg)] px-4 py-2.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--ok)]">
          <span>01 / Safe to Scope Now</span>
          <span className="num">{safe.length} item{safe.length === 1 ? "" : "s"}</span>
        </div>

        {safe.length === 0 ? (
          <div className="p-4 font-mono text-[12px] text-[var(--ink-2)]">
            No fully confirmed items yet — confirm requirements in Audit Triage first.
          </div>
        ) : (
          <div className="divide-y divide-[var(--line)]">
            {safe.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onToggleItem(item.id)}
                className="tr-row flex w-full cursor-pointer items-start gap-3 p-3.5 text-left"
              >
                {item.checked ? (
                  <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ok)]" />
                ) : (
                  <Square className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-2)]" />
                )}
                <div className="min-w-0 flex-1">
                  <div
                    className={`font-sans text-[13px] font-medium ${
                      item.checked ? "text-[var(--ink-2)] line-through" : "text-[var(--ink)]"
                    }`}
                  >
                    {humanizePiiTokens(item.label)}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[10px] text-[var(--ink-2)]">
                    <span className="uppercase">{DIMENSION_LABELS[item.dim]}</span>
                    {item.evidenceQuote && (
                      <span>· “{humanizePiiTokens(item.evidenceQuote)}”</span>
                    )}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Lane 2: Blocked Pending Client Answer */}
      <section className="tick bg-[var(--paper-pure)]">
        <div className="flex items-center justify-between border-b border-[var(--line)] bg-[var(--err-bg)] px-4 py-2.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--err)]">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3 w-3" />
            02 / Blocked Pending Client Answer
          </span>
          <span className="num">{blocked.length} item{blocked.length === 1 ? "" : "s"}</span>
        </div>

        {blocked.length === 0 ? (
          <div className="p-4 font-mono text-[12px] text-[var(--ok)]">
            All blockers cleared — checklist ready for kickoff sign-off.
          </div>
        ) : (
          <div className="divide-y divide-[var(--line)]">
            {blocked.map((item) => (
              <div key={item.id} className="flex flex-wrap items-start justify-between gap-3 p-3.5">
                <div className="min-w-0 flex-1">
                  <div className="font-sans text-[13px] font-medium text-[var(--ink)]">
                    {humanizePiiTokens(item.label)}
                  </div>
                  {item.reason && (
                    <div className="mt-0.5 text-[12px] text-[var(--ink-2)]">
                      {humanizePiiTokens(item.reason)}
                    </div>
                  )}
                  <div className="mt-1 font-mono text-[10px] uppercase text-[var(--ink-2)]">
                    {DIMENSION_LABELS[item.dim]}
                    {item.evidenceQuote ? ` · “${humanizePiiTokens(item.evidenceQuote)}”` : ""}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onJumpToTriage}
                  className="btn--ghost shrink-0"
                >
                  [ RESOLVE → ]
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
