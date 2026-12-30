"use client";

import { useMemo, useState } from "react";
import { Copy, CheckSquare, Square, Clock, CheckCircle2 } from "lucide-react";
import {
  DIMENSION_LABELS,
  formatQuestionsForChannel,
  rehydrateText,
  type BriefSession,
  type CompiledArtifacts,
  type QuestionChannel,
} from "@/lib/firewall";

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

  const composedMessage = useMemo(() => {
    const rawMsg = formatQuestionsForChannel(session.questions, channel, session.title);
    if (rehydratePreview && session.piiMap.length > 0) {
      return rehydrateText(rawMsg, session.piiMap);
    }
    return rawMsg;
  }, [session.questions, session.title, session.piiMap, channel, rehydratePreview]);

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
            Prioritised Client Questions ({session.questions.filter((q) => !q.answered).length} open)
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
                  className="mt-0.5 cursor-pointer text-[var(--ink-2)] hover:text-[var(--ink)]"
                  aria-label={`${q.included ? "Exclude" : "Include"} question ${idx + 1}`}
                >
                  {q.included ? (
                    <CheckSquare className="h-4 w-4 text-[var(--ink)]" />
                  ) : (
                    <Square className="h-4 w-4" />
                  )}
                </button>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase">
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
