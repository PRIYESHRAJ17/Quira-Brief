"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, CheckSquare, Clock, Copy, Square } from "lucide-react";
import {
  DIMENSION_LABELS,
  computeClaimWhatIfLift,
  computeConflictWhatIfLift,
  computeTrapWhatIfLift,
  extractClientNameFromSession,
  formatQuestionsForChannel,
  lintBriefText,
  rehydrateText,
  type BriefSession,
  type CompiledArtifacts,
  type QuestionChannel,
} from "@/lib/firewall";

const STUB_RE =
  /\b(?:tbd|tba|todo|xxx|coming\s+soon|will\s+decide\s+later|we'?ll\s+see|not\s+sure\s+yet|figure\s+out\s+later|to\s+be\s+decided)\b|\?{2,}/i;

function getReplyLintTerms(text: string): string[] {
  const out = new Set<string>(lintBriefText(text).map((h) => h.term));
  const stub = STUB_RE.exec(text);
  if (stub?.[0]) out.add(stub[0]);
  return Array.from(out);
}

interface QuestionsTabProps {
  session: BriefSession;
  artifacts: CompiledArtifacts;
  onToggleIncluded: (questionId: string) => void;
  onMarkAnswered: (questionId: string, optionText: string) => void;
  onNotify: (msg: string) => void;
}

export function QuestionsTab({
  session,
  artifacts,
  onToggleIncluded,
  onMarkAnswered,
  onNotify,
}: QuestionsTabProps) {
  const [channel, setChannel] = useState<QuestionChannel>("whatsapp");
  const [rehydratePreview, setRehydratePreview] = useState<boolean>(true);
  const [customReplies, setCustomReplies] = useState<Record<string, string>>({});

  const strictOpts = {
    dependencyTraps: session.dependencyTraps,
    briefEdits: session.briefEdits,
  };

  const clientName = useMemo(() => extractClientNameFromSession(session), [session]);

  const composedMessage = useMemo(() => {
    const rawMsg = formatQuestionsForChannel(
      session.questions,
      channel,
      session.title,
      clientName,
      artifacts.briefFields
    );
    if (rehydratePreview && session.piiMap.length > 0) {
      return rehydrateText(rawMsg, session.piiMap);
    }
    return rawMsg;
  }, [session.questions, session.title, session.piiMap, channel, rehydratePreview, clientName, artifacts.briefFields]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(composedMessage);
      onNotify(`Copied ${channel.toUpperCase()} message to clipboard`);
    } catch {
      onNotify("Clipboard unavailable — select text inside preview");
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Question Cards */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-2)]">
          <span>
            {(() => {
              const openCount = session.questions.filter((q) => q.included && !q.answered).length;
              const excludedCount = session.questions.filter((q) => !q.included && !q.answered).length;
              return excludedCount > 0
                ? `Prioritised Client Questions (${openCount} open · ${excludedCount} excluded)`
                : `Prioritised Client Questions (${openCount} open)`;
            })()}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3 text-[var(--acc)]" />
            ~{artifacts.readTimeSeconds}s client read
          </span>
        </div>

        {session.questions.map((q, idx) => {
          const prioBadge =
            q.priority === "blocker"
              ? "border-[var(--err)] bg-[var(--err-bg)] text-[var(--err)]"
              : q.priority === "high"
                ? "border-[var(--acc)] bg-[rgba(255,61,0,0.08)] text-[var(--acc)]"
                : "border-[var(--line)] bg-[var(--bg)] text-[var(--ink-2)]";

          return (
            <div
              key={q.id}
              className={`tick p-4 ${q.answered ? "bg-[var(--bg)] opacity-75" : "bg-[var(--paper-pure)]"}`}
            >
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => onToggleIncluded(q.id)}
                  className="-ml-1.5 -mt-1.5 inline-flex min-h-[36px] min-w-[36px] shrink-0 cursor-pointer items-center justify-center text-[var(--ink-2)] hover:text-[var(--ink)]"
                  aria-pressed={q.included}
                  aria-label={`${q.included ? "Exclude" : "Include"} question ${idx + 1}`}
                >
                  {q.included ? (
                    <CheckSquare className="h-4 w-4 text-[var(--ink)]" />
                  ) : (
                    <Square className="h-4 w-4" />
                  )}
                </button>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`border px-1.5 py-0.5 font-semibold ${prioBadge}`}>
                        {q.priority}
                      </span>
                      <span className="text-[var(--ink-2)]">{DIMENSION_LABELS[q.dim]}</span>
                      {q.answered && (
                        <span className="inline-flex items-center gap-1 text-[var(--ok)]">
                          <CheckCircle2 className="h-3 w-3" /> Answered
                        </span>
                      )}
                    </div>
                    {!q.answered && (() => {
                      const qLift = q.linkedConflictId
                        ? computeConflictWhatIfLift(
                            session.claims,
                            session.conflicts,
                            q.linkedConflictId,
                            strictOpts
                          )
                        : q.linkedTrapId
                          ? computeTrapWhatIfLift(
                              session.claims,
                              session.conflicts,
                              session.dependencyTraps,
                              q.linkedTrapId,
                              session.briefEdits
                            )
                          : computeClaimWhatIfLift(
                              session.claims,
                              session.conflicts,
                              q.dim,
                              strictOpts
                            );
                      return qLift > 0 ? (
                        <span className="num border border-[var(--acc)] bg-[rgba(255,61,0,0.08)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--acc)]">
                          +{qLift} pts
                        </span>
                      ) : null;
                    })()}
                  </div>

                  <h4 className="mt-1.5 font-sans text-[14px] font-semibold text-[var(--ink)]">
                    {idx + 1}. {q.question}
                  </h4>
                  <p className="mt-0.5 text-[12px] text-[var(--ink-2)]">{q.whyItMatters}</p>

                  {/* 3 Quick-Reply Options (Clicking applies reply live!) */}
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {q.options.map((opt, optIdx) => {
                      const letter = ["a", "b", "c"][optIdx];
                      return (
                        <button
                          key={opt}
                          type="button"
                          disabled={q.answered}
                          onClick={() => onMarkAnswered(q.id, opt)}
                          className="cursor-pointer border border-[var(--line)] bg-[var(--paper)] px-2.5 py-1.5 font-mono text-[10px] text-[var(--ink)] transition-colors hover:border-[var(--acc)] hover:bg-[var(--acc)] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                          title="Click to simulate client selecting this quick reply"
                        >
                          ({letter}) {opt}
                        </button>
                      );
                    })}
                  </div>

                  {/* Custom Client Reply Input with live vagueness warning */}
                  {!q.answered && (() => {
                    const draft = customReplies[q.id] ?? "";
                    const replyLint = getReplyLintTerms(draft);
                    return (
                      <div className="mt-2.5">
                        <div className="flex flex-col gap-1.5 sm:flex-row">
                          <input
                            type="text"
                            value={draft}
                            onChange={(e) =>
                              setCustomReplies((prev) => ({ ...prev, [q.id]: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && draft.trim()) {
                                e.preventDefault();
                                onMarkAnswered(q.id, draft.trim());
                                setCustomReplies((prev) => ({ ...prev, [q.id]: "" }));
                              }
                            }}
                            placeholder="Custom client reply… (e.g. Jan 20, 2027 · ₹60,000 fixed)"
                            aria-label={`Custom reply for question ${idx + 1}`}
                            className="h-8 min-w-0 flex-1 border border-[var(--line)] bg-[var(--paper)] px-2.5 font-sans text-[12px] text-[var(--ink)] outline-none focus:border-[var(--acc)]"
                          />
                          <button
                            type="button"
                            disabled={!draft.trim()}
                            onClick={() => {
                              onMarkAnswered(q.id, draft.trim());
                              setCustomReplies((prev) => ({ ...prev, [q.id]: "" }));
                            }}
                            className="min-h-[36px] shrink-0 cursor-pointer bg-[var(--ink)] px-3.5 font-mono text-[9.5px] font-semibold uppercase text-[var(--paper)] hover:bg-[var(--acc)] disabled:opacity-40"
                          >
                            Apply
                          </button>
                        </div>
                        {replyLint.length > 0 && (
                          <div className="mt-1 flex items-start gap-1.5 font-mono text-[9.5px] text-[var(--acc)]">
                            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                            <span>
                              Vague/open wording detected:{" "}
                              {replyLint
                                .slice(0, 6)
                                .map((t) => `"${t}"`)
                                .join(", ")}{" "}
                              — applying keeps Readiness capped ≤ 69 (BLOCKED_VAGUE).
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Channel Composer Preview */}
      <div className="tick bg-[var(--paper)]">
        <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-2">
          <div className="inline-flex border border-[var(--line)]">
            {(["whatsapp", "email", "markdown"] as const).map((ch, idx) => (
              <button
                key={ch}
                type="button"
                onClick={() => setChannel(ch)}
                className={`cursor-pointer px-3 py-1 font-mono text-[10px] uppercase tracking-[0.05em] ${
                  idx > 0 ? "border-l border-[var(--line)]" : ""
                } ${
                  channel === ch
                    ? "bg-[var(--ink)] text-[var(--paper)]"
                    : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                }`}
              >
                {ch}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {session.piiMap.length > 0 && (
              <button
                type="button"
                onClick={() => setRehydratePreview((v) => !v)}
                className="btn--ghost"
              >
                [ PII: {rehydratePreview ? "RESTORED" : "MASKED"} ]
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="h-9 cursor-pointer bg-[var(--acc)] px-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.04em] text-white inline-flex items-center gap-1.5 hover:bg-[var(--ink)]"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Copy Message</span>
            </button>
          </div>
        </div>

        <pre className="max-h-[340px] overflow-auto bg-[var(--paper-pure)] p-4 font-mono text-[12px] leading-[1.65] whitespace-pre-wrap break-words text-[var(--ink)]">
          {composedMessage}
        </pre>
      </div>
    </div>
  );
}
