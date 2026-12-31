"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, HelpCircle, Lock, ArrowUpRight, Layers } from "lucide-react";
import {
  DIMENSION_LABELS,
  computeClaimWhatIfLift,
  computeConflictWhatIfLift,
  computeTrapWhatIfLift,
  lintBriefText,
  type BriefDimension,
  type BriefSession,
  type CompiledArtifacts,
  type RevisionGateReport,
  type VerifiedClaim,
} from "@/lib/firewall";
import type { ActiveCitation } from "@/hooks/useBriefWorkbench";
import { NaiveVsQuiraBriefCard } from "./NaiveVsQuiraBriefCard";

const STUB_RE =
  /\b(?:tbd|tba|todo|xxx|coming\s+soon|will\s+decide\s+later|we'?ll\s+see|not\s+sure\s+yet|figure\s+out\s+later|to\s+be\s+decided)\b|\?{2,}/i;

function getNoteLintTerms(text: string): string[] {
  const out = new Set<string>(lintBriefText(text).map((h) => h.term));
  const stub = STUB_RE.exec(text);
  if (stub?.[0]) out.add(stub[0]);
  return Array.from(out);
}

interface AuditTriageTabProps {
  session: BriefSession;
  artifacts?: CompiledArtifacts | null;
  revisionGate?: RevisionGateReport | null;
  selectedDimension: BriefDimension | null;
  onClearFilter: () => void;
  onSelectCitation: (citation: ActiveCitation) => void;
  onHoverLift: (pts: number) => void;
  onResolveClaim: (claimId: string, note: string) => void;
  onResolveConflict: (conflictId: string, note: string) => void;
  onResolveTrap: (trapId: string, note: string) => void;
}

export function AuditTriageTab({
  session,
  artifacts,
  revisionGate,
  selectedDimension,
  onClearFilter,
  onSelectCitation,
  onHoverLift,
  onResolveClaim,
  onResolveConflict,
  onResolveTrap,
}: AuditTriageTabProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [noteText, setNoteText] = useState<string>("");

  const strictOpts = {
    dependencyTraps: session.dependencyTraps,
    briefEdits: session.briefEdits,
  };
  const noteLintTerms = getNoteLintTerms(noteText);
  const renderNoteLintWarning = () =>
    noteLintTerms.length > 0 ? (
      <div className="mt-1.5 flex items-start gap-1.5 font-mono text-[10px] text-[var(--acc)]">
        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
        <span>
          Vague/open wording detected:{" "}
          {noteLintTerms
            .slice(0, 6)
            .map((t) => `"${t}"`)
            .join(", ")}{" "}
          — saving keeps Readiness capped ≤ 69 (BLOCKED_VAGUE). Use concrete dates/metrics.
        </span>
      </div>
    ) : null;

  const filterDim = <T extends { dim?: BriefDimension; linkedDimensions?: BriefDimension[] }>(
    item: T
  ) => {
    if (!selectedDimension) return true;
    if (item.dim) return item.dim === selectedDimension;
    if (item.linkedDimensions) return item.linkedDimensions.includes(selectedDimension);
    return true;
  };

  const conflicts = session.conflicts.filter(filterDim);
  const traps = session.dependencyTraps.filter(filterDim);
  const confirmed = session.claims.filter(
    (c): c is Extract<VerifiedClaim, { status: "confirmed" }> =>
      c.status === "confirmed" && filterDim(c)
  );
  const unclear = session.claims.filter(
    (c): c is Extract<VerifiedClaim, { status: "unclear" }> =>
      c.status === "unclear" && filterDim(c)
  );
  const missing = session.claims.filter(
    (c): c is Extract<VerifiedClaim, { status: "missing" }> =>
      c.status === "missing" && filterDim(c)
  );

  const openEditor = (id: string, defaultText = "") => {
    setEditingId(id);
    setNoteText(defaultText);
  };

  return (
    <div className="space-y-6">
      {artifacts && revisionGate && !selectedDimension && (
        <NaiveVsQuiraBriefCard
          session={session}
          artifacts={artifacts}
          revisionGate={revisionGate}
        />
      )}

      {selectedDimension && (
        <div className="flex items-center justify-between border border-[var(--acc)] bg-[rgba(255,61,0,0.06)] px-3.5 py-2 font-mono text-[11px]">
          <span>
            Filtered to <strong className="uppercase text-[var(--acc)]">{DIMENSION_LABELS[selectedDimension]}</strong>
          </span>
          <button
            type="button"
            onClick={onClearFilter}
            className="cursor-pointer uppercase underline hover:text-[var(--acc)]"
          >
            Show all 6 dimensions
          </button>
        </div>
      )}

      {/* 1. BLOCKER CONFLICTS */}
      {conflicts.length > 0 && (
        <section>
          <div className="mb-2.5 flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--err)]">
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5" />
              Blocker Conflicts ({conflicts.filter((c) => !c.resolved).length} active)
            </span>
            <span>−15 pts each until resolved</span>
          </div>

          <div className="space-y-3">
            {conflicts.map((cf) => {
              const lift = cf.resolved
                ? 0
                : computeConflictWhatIfLift(session.claims, session.conflicts, cf.id, strictOpts);
              const isEditing = editingId === cf.id;

              return (
                <div
                  key={cf.id}
                  onMouseEnter={() => onHoverLift(lift)}
                  onMouseLeave={() => onHoverLift(0)}
                  className={`tick p-4 ${
                    cf.resolved ? "bg-[var(--bg)] opacity-75" : "border-[var(--err)] bg-[var(--paper-pure)]"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="font-[family-name:var(--font-display)] text-[16px] font-medium text-[var(--ink)]">
                        {cf.title}
                      </h4>
                      <p className="mt-1 text-[13px] text-[var(--ink-2)]">{cf.description}</p>
                    </div>
                    {cf.resolved ? (
                      <span className="border border-[var(--ok)] bg-[var(--ok-bg)] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[var(--ok)]">
                        Resolved
                      </span>
                    ) : (
                      <span className="num border border-[var(--acc)] bg-[rgba(255,61,0,0.08)] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[var(--acc)]">
                        +{lift} pts if resolved
                      </span>
                    )}
                  </div>

                  {/* Quote A vs Quote B Jump Chips */}
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() =>
                        onSelectCitation({
                          id: `${cf.id}-a`,
                          start: cf.quoteA.start,
                          end: cf.quoteA.end,
                          quote: cf.quoteA.quote,
                          kind: "conflict",
                          label: `Quote A · ${cf.title}`,
                        })
                      }
                      className="flex cursor-pointer items-center justify-between border border-[var(--line)] bg-[var(--err-bg)] px-3 py-2 text-left font-mono text-[11px] hover:border-[var(--err)]"
                    >
                      <span className="truncate">
                        <strong className="text-[var(--err)]">A:</strong> “{cf.quoteA.quote}”
                      </span>
                      <span className="num ml-2 shrink-0 text-[10px] text-[var(--ink-2)]">
                        [{cf.quoteA.start}:{cf.quoteA.end}]
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onSelectCitation({
                          id: `${cf.id}-b`,
                          start: cf.quoteB.start,
                          end: cf.quoteB.end,
                          quote: cf.quoteB.quote,
                          kind: "conflict",
                          label: `Quote B · ${cf.title}`,
                        })
                      }
                      className="flex cursor-pointer items-center justify-between border border-[var(--line)] bg-[var(--err-bg)] px-3 py-2 text-left font-mono text-[11px] hover:border-[var(--err)]"
                    >
                      <span className="truncate">
                        <strong className="text-[var(--err)]">B:</strong> “{cf.quoteB.quote}”
                      </span>
                      <span className="num ml-2 shrink-0 text-[10px] text-[var(--ink-2)]">
                        [{cf.quoteB.start}:{cf.quoteB.end}]
                      </span>
                    </button>
                  </div>

                  {!cf.resolved ? (
                    isEditing ? (
                      <div className="mt-3 border-t border-[var(--line)] pt-3">
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <input
                            type="text"
                            value={noteText}
                            onChange={(e) => setNoteText(e.target.value)}
                            placeholder="e.g. Shift live launch until copy arrives next week"
                            className="h-9 flex-1 border border-[var(--line)] bg-[var(--paper)] px-3 font-sans text-[12px] text-[var(--ink)] outline-none focus:border-[var(--acc)]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              onResolveConflict(cf.id, noteText || "Launch date aligned after copy delivery");
                              setEditingId(null);
                            }}
                            className="h-9 cursor-pointer bg-[var(--acc)] px-4 font-mono text-[11px] font-semibold uppercase text-white hover:bg-[var(--ink)]"
                          >
                            Resolve Conflict
                          </button>
                        </div>
                        {renderNoteLintWarning()}
                      </div>
                    ) : (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-2.5">
                        <span className="text-[12px] text-[var(--ink-2)]">{cf.resolutionHint}</span>
                        <button
                          type="button"
                          onClick={() => openEditor(cf.id, "Launch date aligned after copy delivery")}
                          className="btn--ghost border-[var(--acc)] text-[var(--acc)]"
                        >
                          [ RESOLVE CONFLICT ]
                        </button>
                      </div>
                    )
                  ) : (
                    <div className="mt-2.5 border-t border-[var(--line)] pt-2 font-mono text-[11px] text-[var(--ok)]">
                      Resolution: {cf.resolutionNote}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. CONFIRMED REQUIREMENTS */}
      <section>
        <div className="mb-2.5 flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--ok)]">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Confirmed Requirements ({confirmed.length})
          </span>
          <span>100% quote-anchored or human verified</span>
        </div>

        {confirmed.length === 0 ? (
          <div className="border border-[var(--line)] bg-[var(--paper)] p-4 font-mono text-[12px] text-[var(--ink-2)]">
            No fully confirmed requirements yet. Select source text or resolve unclear items below.
          </div>
        ) : (
          <div className="divide-y divide-[var(--line)] border border-[var(--line)] bg-[var(--paper-pure)]">
            {confirmed.map((c) => (
              <div key={c.id} className="tr-row p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-[0.05em] text-[var(--ink-2)]">
                        {DIMENSION_LABELS[c.dim]}
                      </span>
                      {c.partial && (
                        <span className="border border-[var(--warn)] bg-[var(--warn-bg)] px-1.5 py-0.5 font-mono text-[9px] uppercase text-[var(--warn)]">
                          Partial
                        </span>
                      )}
                      {c.provenance === "human" && (
                        <span className="border border-[var(--ok)] bg-[var(--ok-bg)] px-1.5 py-0.5 font-mono text-[9px] uppercase text-[var(--ok)]">
                          Human Confirmed
                        </span>
                      )}
                    </div>
                    <h4 className="mt-1 font-sans text-[14px] font-semibold text-[var(--ink)]">
                      {c.title}
                    </h4>
                    <p className="mt-0.5 text-[13px] text-[var(--ink-2)]">{c.statement}</p>
                  </div>

                  {c.evidence && (
                    <button
                      type="button"
                      onClick={() =>
                        onSelectCitation({
                          id: c.id,
                          start: c.evidence!.start,
                          end: c.evidence!.end,
                          quote: c.evidence!.quote,
                          kind: "confirmed",
                          label: c.title,
                        })
                      }
                      className="inline-flex max-w-[230px] shrink-0 cursor-pointer items-center gap-1 border border-[var(--ok)] bg-[var(--ok-bg)] px-2.5 py-1 font-mono text-[10px] text-[var(--ok)] hover:bg-[var(--ok)] hover:text-white"
                      title="Jump to exact source span"
                    >
                      <span className="truncate">“{c.evidence.quote}”</span>
                      <ArrowUpRight className="h-3 w-3 shrink-0" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. UNCLEAR / AUTO-DOWNGRADED */}
      {unclear.length > 0 && (
        <section>
          <div className="mb-2.5 flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--acc)]">
            <span className="inline-flex items-center gap-1.5">
              <HelpCircle className="h-3.5 w-3.5" />
              Unclear / Vague Wording ({unclear.length})
            </span>
            <span>Hover card to preview score lift</span>
          </div>

          <div className="space-y-2.5">
            {unclear.map((c) => {
              const lift = computeClaimWhatIfLift(session.claims, session.conflicts, c.dim, strictOpts);
              const isEditing = editingId === c.id;
              return (
                <div
                  key={c.id}
                  onMouseEnter={() => onHoverLift(lift)}
                  onMouseLeave={() => onHoverLift(0)}
                  className="tick bg-[var(--paper-pure)] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase">
                        <span className="text-[var(--ink-2)]">{DIMENSION_LABELS[c.dim]}</span>
                        {c.downgradedByRule && (
                          <span className="border border-[var(--acc)] bg-[rgba(255,61,0,0.08)] px-1.5 py-0.5 text-[var(--acc)]">
                            Auto-Downgraded
                          </span>
                        )}
                      </div>
                      <h4 className="mt-1 font-sans text-[14px] font-semibold text-[var(--ink)]">
                        {c.title}
                      </h4>
                      <p className="mt-0.5 text-[12px] text-[var(--ink-2)]">{c.statement}</p>
                    </div>
                    <span className="num shrink-0 font-mono text-[10px] font-semibold uppercase text-[var(--acc)]">
                      +{lift} pts
                    </span>
                  </div>

                  {c.mismatch && (
                    <div className="mt-3 grid grid-cols-1 gap-2 border-t border-[var(--line)] pt-2.5 text-[12px] sm:grid-cols-2">
                      <div>
                        <span className="font-mono text-[9px] uppercase text-[var(--ink-2)]">
                          Builder reads:{" "}
                        </span>
                        <span className="text-[var(--ink)]">{c.mismatch.builderReads}</span>
                      </div>
                      <div>
                        <span className="font-mono text-[9px] uppercase text-[var(--acc)]">
                          Client expects:{" "}
                        </span>
                        <span className="text-[var(--ink)]">{c.mismatch.clientMayExpect}</span>
                      </div>
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        onSelectCitation({
                          id: c.id,
                          start: c.evidence.start,
                          end: c.evidence.end,
                          quote: c.evidence.quote,
                          kind: "unclear",
                          label: c.title,
                        })
                      }
                      className="cursor-pointer font-mono text-[10px] text-[var(--acc)] underline"
                    >
                      “{c.evidence.quote}” [{c.evidence.start}:{c.evidence.end}]
                    </button>

                    {!isEditing && (
                      <button
                        type="button"
                        onClick={() => openEditor(c.id)}
                        className="btn--ghost"
                      >
                        [ CLARIFY → CONFIRM ]
                      </button>
                    )}
                  </div>

                  {isEditing && (
                    <div className="mt-2.5">
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          value={noteText}
                          onChange={(e) => setNoteText(e.target.value)}
                          placeholder="Enter concrete confirmed requirement (e.g. Target launch Jan 20)"
                          className="h-9 flex-1 border border-[var(--line)] bg-[var(--paper)] px-3 font-sans text-[12px] text-[var(--ink)] outline-none focus:border-[var(--acc)]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (noteText.trim()) {
                              onResolveClaim(c.id, noteText);
                              setEditingId(null);
                            }
                          }}
                          className="h-9 cursor-pointer bg-[var(--ink)] px-3.5 font-mono text-[10px] font-semibold uppercase text-[var(--paper)] hover:bg-[var(--acc)]"
                        >
                          Save Confirmed
                        </button>
                      </div>
                      {renderNoteLintWarning()}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. HIDDEN DEPENDENCY TRAPS */}
      {traps.length > 0 && (
        <section>
          <div className="mb-2.5 flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--warn)]">
            <span className="inline-flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5" />
              Hidden Dependency Traps ({traps.filter((t) => !t.resolved).length} open)
            </span>
            <span>Click a quick-reply to resolve</span>
          </div>

          <div className="space-y-2.5">
            {traps.map((trap) => {
              const trapLift = trap.resolved
                ? 0
                : computeTrapWhatIfLift(
                    session.claims,
                    session.conflicts,
                    session.dependencyTraps,
                    trap.id,
                    session.briefEdits
                  );
              return (
              <div
                key={trap.id}
                onMouseEnter={() => onHoverLift(trapLift)}
                onMouseLeave={() => onHoverLift(0)}
                className={`border border-[var(--line)] p-4 ${
                  trap.resolved ? "bg-[var(--bg)] opacity-75" : "bg-[var(--warn-bg)]"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-[10px] uppercase text-[var(--warn)]">
                      {DIMENSION_LABELS[trap.dim]} · Triggered by “{trap.evidence.quote}”
                    </div>
                    <h4 className="mt-0.5 font-sans text-[14px] font-semibold text-[var(--ink)]">
                      {trap.label}
                    </h4>
                  </div>
                  {trap.resolved ? (
                    <span className="border border-[var(--ok)] bg-[var(--ok-bg)] px-2 py-0.5 font-mono text-[10px] uppercase text-[var(--ok)]">
                      Resolved
                    </span>
                  ) : (
                    <span className="num border border-[#b45309] bg-[var(--paper-pure)] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#92400e]">
                      {trapLift > 0 ? `+${trapLift} pts` : "−5 pts / cap ≤79"}
                    </span>
                  )}
                </div>

                <p className="mt-1.5 text-[12px] text-[var(--ink-2)]">{trap.questionPrompt}</p>

                {!trap.resolved ? (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {trap.quickOptions.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => onResolveTrap(trap.id, opt)}
                        className="cursor-pointer border border-[var(--ink)] bg-[var(--paper-pure)] px-2.5 py-1.5 font-mono text-[10px] text-[var(--ink)] transition-colors hover:border-[var(--acc)] hover:bg-[var(--acc)] hover:text-white"
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="mt-2 font-mono text-[11px] text-[var(--ok)]">
                    Settled: {trap.resolutionNote}
                  </div>
                )}
              </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 5. MISSING DETAILS */}
      {missing.length > 0 && (
        <section>
          <div className="mb-2.5 flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-2)]">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5" />
              Missing Details — Locked as TBC ({missing.length})
            </span>
          </div>

          <div className="divide-y divide-[var(--line)] border border-[var(--line)] bg-[var(--paper)]">
            {missing.map((m) => {
              const lift = computeClaimWhatIfLift(session.claims, session.conflicts, m.dim, strictOpts);
              const isEditing = editingId === m.id;
              return (
                <div
                  key={m.id}
                  onMouseEnter={() => onHoverLift(lift)}
                  onMouseLeave={() => onHoverLift(0)}
                  className="p-3.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-[10px] uppercase text-[var(--ink-2)]">
                        {DIMENSION_LABELS[m.dim]} · Locked “To be confirmed”
                      </div>
                      <h4 className="mt-0.5 font-sans text-[13px] font-semibold text-[var(--ink)]">
                        {m.title}
                      </h4>
                      <p className="mt-0.5 text-[12px] text-[var(--ink-2)]">{m.statement}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="num font-mono text-[10px] text-[var(--acc)]">+{lift} pts</span>
                      {!isEditing && (
                        <button
                          type="button"
                          onClick={() => openEditor(m.id)}
                          className="btn--ghost"
                        >
                          [ ADD ]
                        </button>
                      )}
                    </div>
                  </div>

                  {isEditing && (
                    <div className="mt-2.5">
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          value={noteText}
                          onChange={(e) => setNoteText(e.target.value)}
                          placeholder={m.promptHint}
                          className="h-9 flex-1 border border-[var(--line)] bg-[var(--paper-pure)] px-3 font-sans text-[12px] text-[var(--ink)] outline-none focus:border-[var(--acc)]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (noteText.trim()) {
                              onResolveClaim(m.id, noteText);
                              setEditingId(null);
                            }
                          }}
                          className="h-9 cursor-pointer bg-[var(--ink)] px-3.5 font-mono text-[10px] font-semibold uppercase text-[var(--paper)] hover:bg-[var(--acc)]"
                        >
                          Confirm
                        </button>
                      </div>
                      {renderNoteLintWarning()}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
