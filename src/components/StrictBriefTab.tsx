"use client";

import { useState } from "react";
import { Copy, AlertTriangle, Lock, ShieldCheck } from "lucide-react";
import {
  formatBriefAsMarkdown,
  lintBriefText,
  rehydrateText,
  type BriefDimension,
  type BriefSession,
  type CompiledArtifacts,
} from "@/lib/firewall";

interface StrictBriefTabProps {
  session: BriefSession;
  artifacts: CompiledArtifacts;
  onEditField: (dim: BriefDimension, value: string) => void;
  onNotify: (msg: string) => void;
}

export function StrictBriefTab({
  session,
  artifacts,
  onEditField,
  onNotify,
}: StrictBriefTabProps) {
  const [clientSafe, setClientSafe] = useState(false);

  const handleCopy = async () => {
    let md = formatBriefAsMarkdown(session, artifacts, clientSafe);
    if (clientSafe && session.piiMap.length > 0) {
      md = rehydrateText(md, session.piiMap);
    }
    try {
      await navigator.clipboard.writeText(md);
      onNotify(clientSafe ? "Copied client-safe brief Markdown" : "Copied strict brief Markdown");
    } catch {
      onNotify("Clipboard blocked — copy manually from preview");
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-2)]">
            Live Silent-Assumption Linter Active
          </div>
          <p className="mt-0.5 text-[12px] text-[var(--ink-2)]">
            Unstated dimensions stay locked as <strong>To be confirmed</strong>. Typing vague words
            triggers instant inline warnings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setClientSafe((v) => !v)}
            className={`btn--ghost ${
              clientSafe ? "border-[var(--ok)] text-[var(--ok)]" : ""
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>[ CLIENT-SAFE: {clientSafe ? "ON" : "OFF"} ]</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="h-9 cursor-pointer bg-[var(--ink)] px-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--paper)] inline-flex items-center gap-1.5 hover:bg-[var(--acc)]"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>Copy Markdown</span>
          </button>
        </div>
      </div>

      {/* 6 Canonical Editable Strict Brief Fields */}
      <div className="space-y-4">
        {artifacts.briefFields.map((field) => {
          const lintWarnings = lintBriefText(field.value);
          return (
            <div key={field.dim} className="tick bg-[var(--paper-pure)] p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-[family-name:var(--font-display)] text-[15px] font-medium text-[var(--ink)]">
                    {field.label}
                  </span>
                  {field.isLockedTbc ? (
                    <span className="inline-flex items-center gap-1 border border-[var(--line)] bg-[var(--bg)] px-2 py-0.5 font-mono text-[9px] uppercase text-[var(--ink-2)]">
                      <Lock className="h-2.5 w-2.5" /> To be confirmed
                    </span>
                  ) : (
                    <span className="border border-[var(--ok)] bg-[var(--ok-bg)] px-2 py-0.5 font-mono text-[9px] uppercase text-[var(--ok)]">
                      {field.editedByUser
                        ? "Human Edited"
                        : field.provenance === "quote"
                          ? "Quote Anchored"
                          : "Human Confirmed"}
                    </span>
                  )}
                </div>

                {field.evidenceQuote && !clientSafe && (
                  <span className="max-w-[260px] truncate font-mono text-[10px] text-[var(--ink-2)]">
                    ref: “{field.evidenceQuote}”
                  </span>
                )}
              </div>

              <textarea
                rows={2}
                value={field.value}
                onChange={(e) => onEditField(field.dim, e.target.value)}
                aria-label={`${field.label} brief field`}
                className={`w-full resize-y border p-3 font-sans text-[13px] leading-relaxed outline-none transition-colors ${
                  lintWarnings.length > 0
                    ? "border-[var(--acc)] bg-[rgba(255,61,0,0.03)] text-[var(--ink)]"
                    : field.isLockedTbc
                      ? "border-[var(--line)] bg-[var(--bg)] text-[var(--ink-2)]"
                      : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink)] focus:border-[var(--ink)]"
                }`}
              />

              {/* Live Silent-Assumption Linter Warnings */}
              {lintWarnings.length > 0 && (
                <div className="mt-2 space-y-1">
                  {lintWarnings.map((w, idx) => (
                    <div
                      key={`${field.dim}-${w.term}-${idx}`}
                      className="flex items-start gap-2 border border-[var(--acc)] bg-[rgba(255,61,0,0.06)] px-3 py-1.5 font-mono text-[11px] text-[var(--acc)]"
                    >
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        Vague word detected: <strong>“{w.term}”</strong> — {w.suggestion}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Auto-Synced Out-of-Scope / Pending Confirmation Guardrails */}
      <div className="tick bg-[var(--bg)] p-4">
        <div className="mb-3 flex items-center justify-between border-b border-[var(--line)] pb-2 font-mono text-[10px] font-semibold uppercase tracking-[0.06em]">
          <span className="text-[var(--ink)]">
            {clientSafe
              ? "Pending Confirmation Before Kickoff"
              : "Auto-Synced Out-of-Scope Guardrails"}
          </span>
          <span className="num text-[var(--acc)]">{artifacts.outOfScopeClauses.length} clauses</span>
        </div>

        {artifacts.outOfScopeClauses.length === 0 ? (
          <div className="font-mono text-[12px] text-[var(--ok)]">
            Zero unresolved guardrails — all 6 dimensions are settled.
          </div>
        ) : (
          <ul className="space-y-1.5">
            {artifacts.outOfScopeClauses.map((clause) => (
              <li
                key={clause.id}
                className="flex items-start gap-2.5 text-[12px] leading-relaxed text-[var(--ink)]"
              >
                <span className="mt-1.5 inline-block h-1.5 w-1.5 shrink-0 bg-[var(--acc)]" />
                <span>{clause.text}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
