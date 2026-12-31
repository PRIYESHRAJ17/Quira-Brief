"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, ShieldCheck } from "lucide-react";
import {
  buildNaiveVsQuiraBriefComparison,
  type BriefSession,
  type CompiledArtifacts,
  type QuiraRowStatus,
  type RevisionGateReport,
} from "@/lib/firewall";

interface NaiveVsQuiraBriefCardProps {
  session: BriefSession;
  artifacts: CompiledArtifacts;
  revisionGate: RevisionGateReport;
}

const STATUS_META: Record<QuiraRowStatus, { label: string; cls: string }> = {
  conflict_blocked: {
    label: "CONFLICT −15",
    cls: "border-[var(--err)] bg-[var(--err-bg)] text-[var(--err)]",
  },
  downgraded: {
    label: "UNCLEAR · ≤69",
    cls: "border-[var(--acc)] bg-[rgba(255,61,0,0.08)] text-[var(--acc)]",
  },
  trap_flagged: {
    label: "TRAP · −5",
    cls: "border-[#b45309] bg-[rgba(180,83,9,0.08)] text-[#92400e]",
  },
  locked_tbc: {
    label: "LOCKED TBC",
    cls: "border-[var(--line)] bg-[var(--bg)] text-[var(--ink-2)]",
  },
  verified: {
    label: "VERIFIED PASS",
    cls: "border-[var(--ok)] bg-[var(--ok-bg)] text-[var(--ok)]",
  },
};

export function NaiveVsQuiraBriefCard({
  session,
  artifacts,
  revisionGate,
}: NaiveVsQuiraBriefCardProps) {
  const comparison = useMemo(
    () => buildNaiveVsQuiraBriefComparison(session, artifacts, revisionGate),
    [session, artifacts, revisionGate]
  );

  const hasIssues =
    comparison.inventedAssumptionsCount > 0 ||
    comparison.missedConflictsCount > 0 ||
    comparison.missedTrapsCount > 0;

  const [expanded, setExpanded] = useState<boolean>(hasIssues);

  return (
    <div className="tick bg-[var(--paper-pure)]">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[var(--bg)]"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.05em]">
          <span className="inline-flex items-center gap-1 font-semibold text-[var(--ink)]">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--ok)]" />
            Generic AI vs Quira Firewall
          </span>
          {hasIssues ? (
            <span className="border border-[var(--acc)] bg-[rgba(255,61,0,0.08)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--acc)]">
              {comparison.inventedAssumptionsCount} silent inventions blocked
              {comparison.missedConflictsCount > 0
                ? ` · ${comparison.missedConflictsCount} conflict${comparison.missedConflictsCount > 1 ? "s" : ""}`
                : ""}
              {comparison.missedTrapsCount > 0
                ? ` · ${comparison.missedTrapsCount} trap${comparison.missedTrapsCount > 1 ? "s" : ""}`
                : ""}
            </span>
          ) : (
            <span className="border border-[var(--ok)] bg-[var(--ok-bg)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--ok)]">
              0 silent inventions · all 6 verified
            </span>
          )}
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[9px] uppercase text-[var(--ink-2)]">
          <span>{expanded ? "Hide Proof" : "Show Proof"}</span>
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </span>
      </button>

      {expanded && (
        <div className="border-t border-[var(--line)]">
          {/* Summary Headers */}
          <div className="grid grid-cols-1 border-b border-[var(--line)] sm:grid-cols-2">
            <div className="flex items-center justify-between gap-2 bg-[rgba(255,61,0,0.05)] px-3.5 py-2 font-mono text-[9.5px] uppercase text-[var(--acc)] sm:border-r sm:border-[var(--line)]">
              <span className="inline-flex items-center gap-1 font-semibold">
                <AlertTriangle className="h-3 w-3 shrink-0" />
                Generic AI (Unchecked)
              </span>
              <span className="num">
                {comparison.inventedAssumptionsCount + comparison.missedTrapsCount} risk(s)
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 bg-[var(--ok-bg)] px-3.5 py-2 font-mono text-[9.5px] uppercase text-[var(--ok)]">
              <span className="inline-flex items-center gap-1 font-semibold">
                <ShieldCheck className="h-3 w-3 shrink-0" />
                Quira Brief Firewall
              </span>
              <span className="num">0 invented</span>
            </div>
          </div>

          {/* 6-Dimension Comparison Rows */}
          <div className="divide-y divide-[var(--line)]">
            {comparison.rows.map((row) => {
              const meta = STATUS_META[row.quiraStatus];
              return (
                <div key={row.dim} className="grid grid-cols-1 sm:grid-cols-2">
                  <div className="px-3.5 py-2.5 sm:border-r sm:border-[var(--line)]">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="font-mono text-[9.5px] font-semibold uppercase text-[var(--ink)]">
                        {row.label}
                      </span>
                      <span className="font-mono text-[8px] uppercase text-[var(--ink-2)]">
                        No quote check
                      </span>
                    </div>
                    <p className="text-[11.5px] leading-snug text-[var(--ink-2)]">
                      {row.genericAiInvented}
                    </p>
                  </div>

                  <div className="bg-[var(--bg)] px-3.5 py-2.5 sm:bg-[var(--paper-pure)]">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className={`border px-1.5 py-0.5 font-mono text-[8px] font-semibold uppercase ${meta.cls}`}>
                        {meta.label}
                      </span>
                    </div>
                    <p className="text-[11.5px] leading-snug text-[var(--ink)]">
                      {row.quiraAction}
                    </p>
                    <p className="mt-0.5 font-mono text-[9px] text-[var(--ink-2)]">
                      → {row.riskSaved}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
