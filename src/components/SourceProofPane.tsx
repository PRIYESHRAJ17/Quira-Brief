"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ShieldAlert, ChevronDown, ChevronUp, Plus, HelpCircle } from "lucide-react";
import {
  BRIEF_DIMENSIONS,
  DIMENSION_LABELS,
  rehydrateText,
  type BriefDimension,
  type BriefSession,
  type ExpectationMismatch,
} from "@/lib/firewall";
import { MAX_INPUT_CHARS } from "@/lib/firewall/normalizer";
import type { ActiveCitation } from "@/hooks/useBriefWorkbench";

interface SourceProofPaneProps {
  session: BriefSession;
  activeCitation: ActiveCitation | null;
  onSelectCitation: (citation: ActiveCitation | null) => void;
  onAddTaggedSpan: (
    dim: BriefDimension,
    status: "confirmed" | "unclear",
    quote: string,
    start: number,
    end: number
  ) => void;
}

interface HighlightSegment {
  start: number;
  end: number;
  text: string;
  kind: "plain" | "confirmed" | "vague" | "conflict";
  chipNumber?: number;
  label?: string;
  mismatch?: ExpectationMismatch;
  isActiveCitation?: boolean;
}

function buildSegments(
  source: string,
  session: BriefSession,
  activeCitation: ActiveCitation | null
): HighlightSegment[] {
  if (!source) return [];

  // Collect candidate spans with priority: conflict (3) > active (4) > confirmed (2) > vague (1)
  interface Candidate {
    start: number;
    end: number;
    kind: "confirmed" | "vague" | "conflict";
    priority: number;
    chipNumber?: number;
    label?: string;
    mismatch?: ExpectationMismatch;
    isActive?: boolean;
  }

  const cands: Candidate[] = [];

  // Numbered confirmed quote chips
  let chipCounter = 0;
  for (const c of session.claims) {
    if (c.status === "confirmed" && c.evidence) {
      chipCounter++;
      cands.push({
        start: Math.max(0, Math.min(source.length, c.evidence.start)),
        end: Math.max(0, Math.min(source.length, c.evidence.end)),
        kind: "confirmed",
        priority: 2,
        chipNumber: chipCounter,
        label: `Confirmed · ${DIMENSION_LABELS[c.dim]}`,
      });
    }
  }

  // Vague spans
  for (const v of session.vaguenessSpans) {
    cands.push({
      start: Math.max(0, Math.min(source.length, v.start)),
      end: Math.max(0, Math.min(source.length, v.end)),
      kind: "vague",
      priority: 1,
      label: `Vague (${v.category.replace("_", " ")})`,
      mismatch: v.mismatch,
    });
  }

  // Conflict pairs (only unresolved conflicts keep red double-underline)
  for (const cf of session.conflicts) {
    if (cf.resolved) {
      cands.push({
        start: Math.max(0, Math.min(source.length, cf.quoteA.start)),
        end: Math.max(0, Math.min(source.length, cf.quoteA.end)),
        kind: "confirmed",
        priority: 1,
        label: `Resolved conflict: ${cf.title}`,
      });
      cands.push({
        start: Math.max(0, Math.min(source.length, cf.quoteB.start)),
        end: Math.max(0, Math.min(source.length, cf.quoteB.end)),
        kind: "confirmed",
        priority: 1,
        label: `Resolved conflict: ${cf.title}`,
      });
    } else {
      cands.push({
        start: Math.max(0, Math.min(source.length, cf.quoteA.start)),
        end: Math.max(0, Math.min(source.length, cf.quoteA.end)),
        kind: "conflict",
        priority: 3,
        label: `Blocker conflict: ${cf.title}`,
        mismatch: cf.mismatch,
      });
      cands.push({
        start: Math.max(0, Math.min(source.length, cf.quoteB.start)),
        end: Math.max(0, Math.min(source.length, cf.quoteB.end)),
        kind: "conflict",
        priority: 3,
        label: `Blocker conflict: ${cf.title}`,
        mismatch: cf.mismatch,
      });
    }
  }

  // Build sweep-line non-overlapping intervals
  const points = new Set<number>([0, source.length]);
  for (const c of cands) {
    if (c.end > c.start) {
      points.add(c.start);
      points.add(c.end);
    }
  }
  if (activeCitation && activeCitation.end > activeCitation.start) {
    points.add(Math.max(0, Math.min(source.length, activeCitation.start)));
    points.add(Math.max(0, Math.min(source.length, activeCitation.end)));
  }

  const sorted = Array.from(points).sort((a, b) => a - b);
  const segments: HighlightSegment[] = [];

  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i]!;
    const end = sorted[i + 1]!;
    if (end <= start) continue;

    let best: Candidate | null = null;
    for (const c of cands) {
      if (c.start <= start && c.end >= end) {
        if (!best || c.priority > best.priority) best = c;
      }
    }

    const isAct = Boolean(
      activeCitation &&
        activeCitation.start <= start &&
        activeCitation.end >= end
    );

    const chipAtEnd = best && best.end === end ? best.chipNumber : undefined;

    segments.push({
      start,
      end,
      text: source.slice(start, end),
      kind: best ? best.kind : "plain",
      chipNumber: chipAtEnd,
      label: best?.label,
      mismatch: best?.mismatch,
      isActiveCitation: isAct,
    });
  }

  return segments;
}

export function SourceProofPane({
  session,
  activeCitation,
  onSelectCitation,
  onAddTaggedSpan,
}: SourceProofPaneProps) {
  const [viewMode, setViewMode] = useState<"raw" | "thread">("raw");
  const [showRehydrated, setShowRehydrated] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [hoveredMismatch, setHoveredMismatch] = useState<{
    label: string;
    quote: string;
    mismatch: ExpectationMismatch;
  } | null>(null);

  const [pendingTag, setPendingTag] = useState<{
    quote: string;
    start: number;
    end: number;
  } | null>(null);
  const [tagDim, setTagDim] = useState<BriefDimension>("features");

  const activeSpanRef = useRef<HTMLSpanElement | null>(null);

  // Auto-switch to thread if user loads WhatsApp preset with multiple turns, else raw
  useEffect(() => {
    setViewMode(session.threadMessages.length > 1 ? "thread" : "raw");
    setShowRehydrated(false);
    setPendingTag(null);
    setHoveredMismatch(null);
  }, [session.id, session.threadMessages.length]);

  useEffect(() => {
    if (activeCitation && activeSpanRef.current) {
      activeSpanRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [activeCitation, viewMode]);

  const segments = useMemo(
    () => buildSegments(session.maskedSource, session, activeCitation),
    [session, activeCitation]
  );

  const handleMouseUpRaw = () => {
    if (showRehydrated) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
      setPendingTag(null);
      return;
    }
    const text = sel.toString().trim();
    if (text.length < 2) {
      setPendingTag(null);
      return;
    }
    const idx = session.maskedSource.indexOf(text);
    if (idx === -1) {
      setPendingTag(null);
      return;
    }
    setPendingTag({
      quote: text,
      start: idx,
      end: idx + text.length,
    });
  };

  const renderSegmentSlice = (startOffset: number, endOffset: number) => {
    const sliceSegs = segments.filter(
      (s) => s.end > startOffset && s.start < endOffset
    );
    return sliceSegs.map((seg) => {
      const clampedStart = Math.max(seg.start, startOffset);
      const clampedEnd = Math.min(seg.end, endOffset);
      const rawSlice = session.maskedSource.slice(clampedStart, clampedEnd);
      const displayText =
        showRehydrated && session.piiMap.length > 0
          ? rehydrateText(rawSlice, session.piiMap)
          : rawSlice;

      if (seg.kind === "plain" && !seg.isActiveCitation) {
        return <span key={`${clampedStart}-${clampedEnd}`}>{displayText}</span>;
      }

      const cls =
        seg.kind === "conflict"
          ? "border-b-2 border-double border-[var(--err)] bg-[var(--err-bg)] text-[var(--ink)] cursor-pointer"
          : seg.kind === "confirmed"
            ? "bg-[var(--ok-bg)] border-b border-[var(--ok)] text-[var(--ink)] cursor-pointer"
            : seg.kind === "vague"
              ? "border-b border-dashed border-[var(--acc)] bg-[rgba(255,61,0,0.08)] text-[var(--ink)] cursor-help"
              : "";

      return (
        <span
          key={`${clampedStart}-${clampedEnd}`}
          ref={seg.isActiveCitation ? activeSpanRef : undefined}
          onClick={() =>
            onSelectCitation({
              id: `span-${clampedStart}-${clampedEnd}`,
              start: clampedStart,
              end: clampedEnd,
              quote: displayText,
              kind: seg.kind === "vague" ? "unclear" : seg.kind === "plain" ? "confirmed" : seg.kind,
              label: seg.label,
            })
          }
          onMouseEnter={() => {
            if (seg.mismatch) {
              setHoveredMismatch({
                label: seg.label ?? "Ambiguity Risk",
                quote: displayText,
                mismatch: seg.mismatch,
              });
            }
          }}
          onMouseLeave={() => {
            if (seg.mismatch) setHoveredMismatch(null);
          }}
          className={`${cls} ${seg.isActiveCitation ? "span-flash ring-1 ring-[var(--acc)]" : ""}`}
        >
          {seg.chipNumber && seg.end === clampedEnd ? (() => {
            const m = /^(.*?)(\S+)$/s.exec(displayText);
            if (!m) {
              return (
                <span className="whitespace-nowrap">
                  {displayText}
                  <span className="ask-c ml-1" title={`Verified quote #${seg.chipNumber}`}>
                    {seg.chipNumber}
                  </span>
                </span>
              );
            }
            return (
              <>
                {m[1]}
                <span className="whitespace-nowrap">
                  {m[2]}
                  <span className="ask-c ml-1" title={`Verified quote #${seg.chipNumber}`}>
                    {seg.chipNumber}
                  </span>
                </span>
              </>
            );
          })() : (
            displayText
          )}
        </span>
      );
    });
  };

  return (
    <aside className="tick flex flex-col bg-[var(--paper)]">
      {/* 48px Header Bar */}
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-2">
        <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.05em]">
          <span className="inline-block h-1.5 w-1.5 bg-[var(--acc)]" />
          <span className="font-semibold text-[var(--ink)]">Source Proof</span>
          {activeCitation && (
            <span className="num text-[var(--acc)]">
              [{activeCitation.start}:{activeCitation.end}]
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {session.piiMap.length > 0 && (
            <button
              type="button"
              onClick={() => setShowRehydrated((v) => !v)}
              className="cursor-pointer border border-[var(--line)] px-2 py-1 font-mono text-[10px] uppercase tracking-[0.04em] text-[var(--ink-2)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
              title="Toggle between masked AI payload and locally re-hydrated PII"
            >
              {showRehydrated ? "PII: Restored" : "PII: Masked"}
            </button>
          )}
          <div className="inline-flex border border-[var(--line)]">
            <button
              type="button"
              onClick={() => setViewMode("raw")}
              className={`cursor-pointer px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.04em] ${
                viewMode === "raw"
                  ? "bg-[var(--ink)] text-[var(--paper)]"
                  : "text-[var(--ink-2)] hover:text-[var(--ink)]"
              }`}
            >
              Raw
            </button>
            <button
              type="button"
              onClick={() => setViewMode("thread")}
              className={`cursor-pointer border-l border-[var(--line)] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.04em] ${
                viewMode === "thread"
                  ? "bg-[var(--ink)] text-[var(--paper)]"
                  : "text-[var(--ink-2)] hover:text-[var(--ink)]"
              }`}
            >
              Thread ({session.threadMessages.length})
            </button>
          </div>
        </div>
      </div>

      {/* Legend Bar */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[var(--line)] bg-[var(--bg)] px-4 py-2 font-mono text-[10px] uppercase tracking-[0.04em] text-[var(--ink-2)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 border border-[var(--ok)] bg-[var(--ok-bg)]" />
          Verified quote
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 border-b border-dashed border-[var(--acc)] bg-[rgba(255,61,0,0.12)]" />
          Vague risk
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 border-b-2 border-double border-[var(--err)] bg-[var(--err-bg)]" />
          Conflict
        </span>
        <span className="ml-auto hidden text-[var(--ink-off)] sm:inline">
          Select text to tag
        </span>
      </div>

      {/* Persistent Post-Compile Truncation Warning Banner */}
      {session.wasTruncated && (
        <div
          role="alert"
          className="flex items-start gap-2 border-b border-[var(--warn)] bg-[var(--warn-bg)] px-4 py-2.5 font-mono text-[10.5px] leading-snug text-[var(--warn)]"
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            <strong>Input truncated:</strong>{" "}
            {Math.min(session.originalLength, MAX_INPUT_CHARS).toLocaleString()} chars analyzed ·{" "}
            {Math.max(0, session.originalLength - MAX_INPUT_CHARS).toLocaleString()}{" "}
            chars dropped (limit {MAX_INPUT_CHARS.toLocaleString()} chars). Split long briefs into
            sections for full coverage.
          </span>
        </div>
      )}

      {/* Main Annotated Source Body */}
      <div className="relative max-h-[540px] flex-1 overflow-y-auto p-4 sm:p-5">
        {showRehydrated && session.piiMap.length > 0 && (
          <div className="mb-2 border border-[var(--ok)] bg-[var(--ok-bg)] px-3 py-1.5 font-mono text-[10px] uppercase text-[var(--ok)]">
            Locally Re-hydrated View — highlights &amp; [1]/[2] quote anchors preserved (never sent to Gemini)
          </div>
        )}
        {viewMode === "raw" ? (
          <div
            onMouseUp={handleMouseUpRaw}
            className="dot-grid border border-[var(--line)] bg-[var(--paper-pure)] p-4 font-mono text-[13px] leading-[1.85] whitespace-pre-wrap break-words text-[var(--ink)] select-text"
          >
            {renderSegmentSlice(0, session.maskedSource.length)}
          </div>
        ) : (
          <div className="space-y-3">
            {session.threadMessages.map((msg, i) => (
              <div
                key={msg.id}
                className="border border-[var(--line)] bg-[var(--paper-pure)] p-3.5"
              >
                <div className="mb-1.5 flex items-center justify-between gap-2 border-b border-[var(--line)] pb-1.5 font-mono text-[10px]">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[var(--acc)]">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="font-semibold uppercase text-[var(--ink)]">
                      {msg.sender}
                    </span>
                  </div>
                  <div className="num text-[var(--ink-2)]">
                    {msg.timestamp ? `${msg.timestamp} · ` : ""}[{msg.contentStartOffset}:
                    {msg.contentEndOffset}]
                  </div>
                </div>
                {msg.headerMeta && (
                  <div className="mb-1.5 font-mono text-[10px] text-[var(--ink-2)]">
                    {msg.headerMeta}
                  </div>
                )}
                <div className="font-mono text-[13px] leading-[1.7] whitespace-pre-wrap break-words text-[var(--ink)]">
                  {renderSegmentSlice(msg.contentStartOffset, msg.contentEndOffset)}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Drag-to-Tag Direct Manipulation Bar */}
        {pendingTag && (
          <div className="tick tick-acc mt-3 flex flex-wrap items-center justify-between gap-2 bg-[var(--paper)] p-3">
            <div className="min-w-0 flex-1 font-mono text-[11px]">
              <span className="text-[var(--ink-2)]">Tag span </span>
              <strong className="text-[var(--ink)]">
                “{pendingTag.quote.slice(0, 32)}
                {pendingTag.quote.length > 32 ? "…" : ""}”
              </strong>
              <span className="num ml-1 text-[var(--acc)]">
                [{pendingTag.start}:{pendingTag.end}]
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={tagDim}
                onChange={(e) => setTagDim(e.target.value as BriefDimension)}
                className="h-8 border border-[var(--line)] bg-[var(--paper-pure)] px-2 font-mono text-[10px] uppercase text-[var(--ink)] outline-none"
                aria-label="Dimension for tagged span"
              >
                {BRIEF_DIMENSIONS.map((d) => (
                  <option key={d} value={d}>
                    {DIMENSION_LABELS[d]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  onAddTaggedSpan(tagDim, "confirmed", pendingTag.quote, pendingTag.start, pendingTag.end);
                  setPendingTag(null);
                  window.getSelection()?.removeAllRanges();
                }}
                className="inline-flex h-8 cursor-pointer items-center gap-1 border border-[var(--ok)] bg-[var(--ok-bg)] px-2.5 font-mono text-[10px] font-semibold uppercase text-[var(--ok)] hover:bg-[var(--ok)] hover:text-white"
              >
                <Plus className="h-3 w-3" /> Confirm
              </button>
              <button
                type="button"
                onClick={() => {
                  onAddTaggedSpan(tagDim, "unclear", pendingTag.quote, pendingTag.start, pendingTag.end);
                  setPendingTag(null);
                  window.getSelection()?.removeAllRanges();
                }}
                className="inline-flex h-8 cursor-pointer items-center gap-1 border border-[var(--acc)] bg-[rgba(255,61,0,0.08)] px-2.5 font-mono text-[10px] font-semibold uppercase text-[var(--acc)] hover:bg-[var(--acc)] hover:text-white"
              >
                <HelpCircle className="h-3 w-3" /> Unclear
              </button>
            </div>
          </div>
        )}

        {/* Hover Expectation Microscope Popover */}
        {hoveredMismatch && (
          <div className="tick tick-acc mt-3 bg-[var(--dark)] p-3.5 text-[var(--dark-ink)]">
            <div className="mb-2 flex items-center justify-between border-b border-[var(--dark-line)] pb-1.5 font-mono text-[10px] uppercase tracking-[0.05em]">
              <span className="text-[var(--acc)]">Expectation Microscope · {hoveredMismatch.label}</span>
              <span className="truncate pl-2 text-[var(--dark-2)]">“{hoveredMismatch.quote}”</span>
            </div>
            <div className="grid grid-cols-1 gap-2 text-[12px] sm:grid-cols-2">
              <div>
                <div className="font-mono text-[9px] uppercase text-[var(--dark-2)]">Builder reads</div>
                <div className="mt-0.5 text-[var(--dark-ink)]">{hoveredMismatch.mismatch.builderReads}</div>
              </div>
              <div>
                <div className="font-mono text-[9px] uppercase text-[var(--acc)]">Client may expect</div>
                <div className="mt-0.5 text-[var(--dark-ink)]">{hoveredMismatch.mismatch.clientMayExpect}</div>
              </div>
            </div>
            <div className="mt-2 border-t border-[var(--dark-line)] pt-1.5 font-mono text-[10px] text-[var(--dark-2)]">
              Rework risk: {hoveredMismatch.mismatch.reworkRisk}
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Firewall Intercept Log */}
      <div className="border-t border-[var(--line)] bg-[var(--bg)]">
        <button
          type="button"
          onClick={() => setAuditOpen((v) => !v)}
          className="flex w-full cursor-pointer items-center justify-between px-4 py-2.5 font-mono text-[10px] uppercase tracking-[0.05em] text-[var(--ink)] hover:bg-[rgba(39,38,37,0.04)]"
        >
          <span className="inline-flex items-center gap-2">
            <ShieldAlert className="h-3.5 w-3.5 text-[var(--acc)]" />
            <span>
              Firewall Intercept Log · {session.audit.blockedClaims.length} blocked ·{" "}
              {session.audit.downgradedClaims.length} downgraded ·{" "}
              {Math.round(
                session.audit.stageTimingsMs.stage1PreScan +
                  session.audit.stageTimingsMs.stage2aMiner +
                  session.audit.stageTimingsMs.stage2bSkeptic +
                  session.audit.stageTimingsMs.stage3Firewall
              )}
              ms
            </span>
          </span>
          {auditOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>

        <div className={`trace-expand ${auditOpen ? "is-open" : ""}`}>
          <div>
            <div className="space-y-2 border-t border-[var(--line)] p-4 font-mono text-[11px]">
              {session.audit.fallbackReason && (
                <div className="border border-[var(--line)] bg-[var(--paper)] px-3 py-2 text-[var(--ink-2)]">
                  Engine note: {session.audit.fallbackReason}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  ["S1 Pre-scan", session.audit.stageTimingsMs.stage1PreScan],
                  ["S2a Miner", session.audit.stageTimingsMs.stage2aMiner],
                  ["S2b Skeptic", session.audit.stageTimingsMs.stage2bSkeptic],
                  ["S3 Firewall", session.audit.stageTimingsMs.stage3Firewall],
                ].map(([label, ms]) => (
                  <div key={String(label)} className="border border-[var(--line)] bg-[var(--paper)] px-2.5 py-1.5">
                    <div className="text-[9px] uppercase text-[var(--ink-2)]">{label}</div>
                    <div className="num font-semibold text-[var(--ink)]">{ms} ms</div>
                  </div>
                ))}
              </div>

              {session.audit.blockedClaims.length === 0 &&
              session.audit.downgradedClaims.length === 0 ? (
                <div className="text-[var(--ok)]">
                  0 hallucinated quotes blocked · 0 vague claims downgraded on this run.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {session.audit.blockedClaims.map((b) => (
                    <div key={b.id} className="border border-[var(--err)] bg-[var(--err-bg)] px-2.5 py-1.5 text-[var(--err)]">
                      BLOCKED [{b.dim}]: “{b.attemptedQuote}” — {b.reason}
                    </div>
                  ))}
                  {session.audit.downgradedClaims.map((d) => (
                    <div key={d.id} className="border border-[var(--warn)] bg-[var(--warn-bg)] px-2.5 py-1.5 text-[var(--warn)]">
                      DOWNGRADED [{d.dim}]: “{d.quote}” — {d.reason}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
