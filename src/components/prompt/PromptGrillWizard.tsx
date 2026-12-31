"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  ListChecks,
  MessageSquareText,
  RotateCcw,
  Sparkles,
  Swords,
} from "lucide-react";
import type { GrillAnswerMap, GrillQuestion } from "@/lib/compiler";
import { lintBriefText } from "@/lib/firewall";

interface PromptGrillWizardProps {
  questions: GrillQuestion[];
  answers: GrillAnswerMap;
  customGoal: string;
  isGeneratingAi: boolean;
  onChangeCustomGoal: (goal: string) => void;
  onSelectAnswer: (
    q: GrillQuestion,
    optionIndex: number | "custom" | "skip",
    value: string
  ) => void;
  onResetAnswers: () => void;
  onGenerateAiQuestions: () => void;
  onSyncToBrief: () => void;
  onOpenStudio: () => void;
  onOpenArena: () => void;
}

const APPLE_EXAMPLE_GOAL = "I want good website of apple level";

export function PromptGrillWizard({
  questions,
  answers,
  customGoal,
  isGeneratingAi,
  onChangeCustomGoal,
  onSelectAnswer,
  onResetAnswers,
  onGenerateAiQuestions,
  onSyncToBrief,
  onOpenStudio,
  onOpenArena,
}: PromptGrillWizardProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [viewMode, setViewMode] = useState<"stepper" | "list">("stepper");
  const [customDrafts, setCustomDrafts] = useState<Record<string, string>>({});
  const [customOpenIds, setCustomOpenIds] = useState<Record<string, boolean>>({});

  const safeIdx = Math.min(Math.max(0, activeIdx), Math.max(0, questions.length - 1));
  const currentQ = questions[safeIdx];

  const answeredCount = questions.filter(
    (q) => answers[q.id] && answers[q.id]!.optionIndex !== "skip"
  ).length;
  const skippedCount = questions.filter((q) => answers[q.id]?.optionIndex === "skip").length;
  const progressPct = questions.length > 0 ? Math.round(((answeredCount + skippedCount) / questions.length) * 100) : 0;

  const openCustomFor = (q: GrillQuestion) => {
    setCustomOpenIds((prev) => ({ ...prev, [q.id]: true }));
    if (answers[q.id]?.optionIndex === "custom" && !customDrafts[q.id]) {
      setCustomDrafts((prev) => ({ ...prev, [q.id]: answers[q.id]!.value }));
    }
  };

  const commitCustom = (q: GrillQuestion, advance: boolean) => {
    const text = (customDrafts[q.id] ?? "").trim();
    if (!text) return;
    onSelectAnswer(q, "custom", text);
    if (advance && safeIdx < questions.length - 1) {
      setActiveIdx(safeIdx + 1);
    }
  };

  const compileAndSync = () => {
    if (answeredCount > 0) {
      onSyncToBrief();
    }
    onOpenStudio();
  };

  const pickOption = (q: GrillQuestion, idx: number, optText: string, advance: boolean) => {
    setCustomOpenIds((prev) => ({ ...prev, [q.id]: false }));
    onSelectAnswer(q, idx, optText);
    if (advance && safeIdx < questions.length - 1) {
      setActiveIdx(safeIdx + 1);
    }
  };

  const skipQuestion = (q: GrillQuestion, advance: boolean) => {
    setCustomOpenIds((prev) => ({ ...prev, [q.id]: false }));
    onSelectAnswer(q, "skip", "");
    if (advance && safeIdx < questions.length - 1) {
      setActiveIdx(safeIdx + 1);
    }
  };

  const renderQuestionCard = (q: GrillQuestion, isStepper: boolean) => {
    const ans = answers[q.id];
    const isCustomOpen = Boolean(customOpenIds[q.id]) || ans?.optionIndex === "custom";
    const draftText = customDrafts[q.id] ?? (ans?.optionIndex === "custom" ? ans.value : "");
    const customVagueTerms = Array.from(
      new Set(lintBriefText(draftText).map((h) => h.term))
    );

    return (
      <div key={q.id} className="tick bg-[var(--paper-pure)] p-3.5 sm:p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[9.5px] uppercase">
            <span className="num font-semibold text-[var(--acc)]">
              Q{String(q.index).padStart(2, "0")} / {questions.length}
            </span>
            <span className="border border-[var(--line)] bg-[var(--bg)] px-1.5 py-0.5 text-[var(--ink)]">
              {q.category}
            </span>
            <span className="text-[var(--ink-2)]">{q.dim.replace(/_/g, " ")}</span>
            {q.branchTag && (
              <span className="border border-[var(--acc)] bg-[rgba(255,61,0,0.06)] px-1.5 py-0.5 text-[8.5px] text-[var(--acc)]">
                {q.branchTag}
              </span>
            )}
          </div>
          {ans && (
            <span
              className={`border px-1.5 py-0.5 font-mono text-[8.5px] uppercase ${
                ans.optionIndex === "skip"
                  ? "border-[var(--line)] bg-[var(--bg)] text-[var(--ink-2)]"
                  : "border-[var(--ok)] bg-[var(--ok-bg)] text-[var(--ok)]"
              }`}
            >
              {ans.optionIndex === "skip"
                ? "Skipped · TBC"
                : ans.optionIndex === "custom"
                  ? "Custom Answer"
                  : "Answered"}
            </span>
          )}
        </div>

        <h3 className="font-[family-name:var(--font-display)] text-[17px] font-medium leading-snug text-[var(--ink)] sm:text-[19px]">
          {q.question}
        </h3>
        <p className="mt-1 text-[11.5px] text-[var(--ink-2)]">
          <strong className="font-mono text-[9.5px] uppercase tracking-[0.04em] text-[var(--ink)]">
            Why it matters:
          </strong>{" "}
          {q.whyItMatters}
        </p>

        <div className="mt-3 space-y-1.5">
          {q.options.map((opt, idx) => {
            const selected = ans?.optionIndex === idx;
            const isRec = idx === q.recommendedIndex;
            return (
              <button
                key={`${q.id}-opt-${idx}`}
                type="button"
                onClick={() => pickOption(q, idx, opt, isStepper)}
                className={`flex w-full cursor-pointer items-start justify-between gap-2 border px-3 py-2 text-left transition-colors ${
                  selected
                    ? "border-[var(--acc)] bg-[rgba(255,61,0,0.08)] text-[var(--ink)]"
                    : "border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--ink)]"
                }`}
              >
                <div className="flex min-w-0 items-start gap-2">
                  <span
                    className={`num mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center border font-mono text-[9px] font-semibold ${
                      selected
                        ? "border-[var(--acc)] bg-[var(--acc)] text-white"
                        : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)]"
                    }`}
                  >
                    {selected ? <Check className="h-2.5 w-2.5" /> : idx + 1}
                  </span>
                  <span className="text-[12px] leading-snug">{opt}</span>
                </div>
                {isRec && (
                  <span className="shrink-0 border border-[var(--ok)] bg-[var(--ok-bg)] px-1.5 py-0.5 font-mono text-[8px] font-semibold uppercase text-[var(--ok)]">
                    Recommended
                  </span>
                )}
              </button>
            );
          })}

          {/* Final Option ALWAYS: Other — Type your own answer... */}
          <div
            className={`border transition-colors ${
              isCustomOpen
                ? "border-[var(--acc)] bg-[rgba(255,61,0,0.05)]"
                : "border-[var(--line)] bg-[var(--paper)] hover:border-[var(--ink)]"
            }`}
          >
            <button
              type="button"
              onClick={() => openCustomFor(q)}
              className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left"
            >
              <span
                className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center border font-mono text-[9px] font-semibold ${
                  ans?.optionIndex === "custom"
                    ? "border-[var(--acc)] bg-[var(--acc)] text-white"
                    : "border-[var(--line)] bg-[var(--bg)] text-[var(--ink-2)]"
                }`}
              >
                {q.options.length + 1}
              </span>
              <span className="font-mono text-[11px] font-semibold text-[var(--ink)]">
                Other — Type your own answer…
              </span>
            </button>

            {isCustomOpen && (
              <div className="border-t border-[var(--line)] p-2.5">
                <div className="flex flex-col gap-1.5 sm:flex-row">
                  <input
                    type="text"
                    value={draftText}
                    onChange={(e) =>
                      setCustomDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && draftText.trim()) {
                        e.preventDefault();
                        commitCustom(q, isStepper);
                      }
                    }}
                    placeholder="Type exact requirement, reference URL, pages, date, or custom spec..."
                    aria-label={`Custom answer for ${q.category}`}
                    className="min-w-0 flex-1 border border-[var(--line)] bg-[var(--paper-pure)] px-2.5 py-1.5 font-sans text-[12px] text-[var(--ink)] outline-none focus:border-[var(--ink)]"
                  />
                  <button
                    type="button"
                    disabled={!draftText.trim()}
                    onClick={() => commitCustom(q, isStepper)}
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1 bg-[var(--ink)] px-3 font-mono text-[9.5px] font-semibold uppercase text-[var(--paper)] hover:bg-[var(--acc)] disabled:opacity-40"
                  >
                    <Check className="h-3 w-3" />
                    <span>Save Answer</span>
                  </button>
                </div>
                {customVagueTerms.length > 0 && (
                  <div className="mt-1.5 flex items-start gap-1.5 font-mono text-[9.5px] text-[var(--acc)]">
                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                    <span>
                      Vague word(s) detected:{" "}
                      {customVagueTerms
                        .slice(0, 6)
                        .map((t) => `"${t}"`)
                        .join(", ")}
                      {customVagueTerms.length > 6 ? ` +${customVagueTerms.length - 6} more` : ""} —
                      Revision Gate will block these; use concrete metrics (or Auto-Tighten in
                      Studio).
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Stepper Footer Navigation */}
        {isStepper && (
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3">
            <button
              type="button"
              disabled={safeIdx === 0}
              onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
              className="inline-flex h-8 cursor-pointer items-center gap-1 border border-[var(--line)] bg-[var(--bg)] px-2.5 font-mono text-[9.5px] uppercase text-[var(--ink)] hover:border-[var(--ink)] disabled:opacity-40"
            >
              <ArrowLeft className="h-3 w-3" />
              <span>Back</span>
            </button>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => skipQuestion(q, true)}
                className="inline-flex h-8 cursor-pointer items-center border border-[var(--line)] bg-[var(--paper)] px-2.5 font-mono text-[9.5px] uppercase text-[var(--ink-2)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
              >
                Skip (Keep TBC)
              </button>
              {safeIdx < questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setActiveIdx((i) => Math.min(questions.length - 1, i + 1))}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 bg-[var(--ink)] px-3 font-mono text-[9.5px] font-semibold uppercase text-[var(--paper)] hover:bg-[var(--acc)]"
                >
                  <span>Next</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={compileAndSync}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 bg-[var(--acc)] px-3 font-mono text-[9.5px] font-semibold uppercase text-white hover:bg-[var(--ink)]"
                >
                  <span>
                    {answeredCount > 0
                      ? `Sync (${answeredCount}) & Compile Prompt`
                      : "Compile Master Prompt"}
                  </span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Header + Goal Bar */}
      <div className="tick bg-[var(--paper-pure)] p-3.5 sm:p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--ink)]">
              <MessageSquareText className="h-3.5 w-3.5 text-[var(--acc)]" />
              <span>Interactive /grill-me Prompt Interviewer (10 Adaptive Qs)</span>
            </div>
            <p className="mt-0.5 text-[11.5px] text-[var(--ink-2)]">
              Pick crisp options or choose <strong>Other — Type your own answer…</strong> to turn
              any vague request into a hyper-personalized, zero-assumption prompt.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onGenerateAiQuestions}
              disabled={isGeneratingAi}
              className="inline-flex h-7 cursor-pointer items-center gap-1 bg-[var(--ink)] px-2.5 font-mono text-[9px] font-semibold uppercase text-[var(--paper)] hover:bg-[var(--acc)] disabled:opacity-50"
            >
              <Sparkles className="h-3 w-3" />
              <span>{isGeneratingAi ? "Generating…" : "AI Custom 10 Qs"}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode((v) => (v === "stepper" ? "list" : "stepper"))}
              className="inline-flex h-7 cursor-pointer items-center gap-1 border border-[var(--line)] bg-[var(--bg)] px-2 font-mono text-[9px] uppercase text-[var(--ink)] hover:border-[var(--ink)]"
            >
              <ListChecks className="h-3 w-3" />
              <span>{viewMode === "stepper" ? "All 10 List" : "1-by-1 Stepper"}</span>
            </button>
            {(answeredCount > 0 || skippedCount > 0) && (
              <button
                type="button"
                onClick={() => {
                  setActiveIdx(0);
                  onResetAnswers();
                }}
                className="inline-flex h-7 cursor-pointer items-center gap-1 border border-[var(--line)] bg-[var(--paper)] px-2 font-mono text-[9px] uppercase text-[var(--ink-2)] hover:text-[var(--ink)]"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Custom Goal Input */}
        <div className="mt-3 border-t border-[var(--line)] pt-3">
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
            <input
              type="text"
              value={customGoal}
              onChange={(e) => onChangeCustomGoal(e.target.value)}
              placeholder='Try any vague goal, e.g. "I want good website of apple level" (blank = grill active brief)'
              aria-label="Custom goal to interview"
              className="min-w-0 flex-1 border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1.5 font-sans text-[12px] text-[var(--ink)] outline-none focus:border-[var(--ink)]"
            />
            <button
              type="button"
              onClick={() => {
                onChangeCustomGoal(APPLE_EXAMPLE_GOAL);
                setActiveIdx(0);
              }}
              className="shrink-0 cursor-pointer border border-[var(--acc)] bg-[rgba(255,61,0,0.06)] px-2.5 py-1.5 font-mono text-[9px] font-semibold uppercase text-[var(--acc)] hover:bg-[var(--acc)] hover:text-white"
            >
              + Test “{APPLE_EXAMPLE_GOAL}”
            </button>
          </div>
        </div>

        {/* Progress Bar + Jump Pills */}
        <div className="mt-3">
          <div className="mb-1.5 flex items-center justify-between font-mono text-[9.5px] uppercase">
            <span className="num text-[var(--ink)]">
              Answered <strong>{answeredCount}/{questions.length}</strong>
              {skippedCount > 0 ? ` · Skipped ${skippedCount} TBC` : ""}
            </span>
            <span className="num text-[var(--ink-2)]">{progressPct}% complete</span>
          </div>
          <div className="h-1.5 w-full bg-[var(--bg)]">
            <div
              className="h-full bg-[var(--acc)] transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="mt-2.5 flex flex-wrap gap-1">
            {questions.map((q, idx) => {
              const ans = answers[q.id];
              const isCurrent = viewMode === "stepper" && idx === safeIdx;
              const isAnswered = Boolean(ans && ans.optionIndex !== "skip");
              const isSkipped = ans?.optionIndex === "skip";
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    setViewMode("stepper");
                    setActiveIdx(idx);
                  }}
                  title={`Q${q.index}: ${q.category}`}
                  className={`num inline-flex h-6 cursor-pointer items-center gap-1 border px-2 font-mono text-[9px] uppercase transition-colors ${
                    isCurrent
                      ? "border-[var(--acc)] bg-[var(--acc)] font-semibold text-white"
                      : isAnswered
                        ? "border-[var(--ok)] bg-[var(--ok-bg)] text-[var(--ok)]"
                        : isSkipped
                          ? "border-dashed border-[var(--line)] bg-[var(--bg)] text-[var(--ink-2)]"
                          : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--ink)]"
                  }`}
                >
                  <span>Q{q.index}</span>
                  {isAnswered && <Check className="h-2.5 w-2.5" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Active Stepper Card OR All 10 List */}
      {viewMode === "stepper" && currentQ ? (
        renderQuestionCard(currentQ, true)
      ) : (
        <div className="space-y-3">{questions.map((q) => renderQuestionCard(q, false))}</div>
      )}

      {/* Bottom Action Strip */}
      <div className="tick flex flex-wrap items-center justify-between gap-2 bg-[var(--bg)] p-3">
        <button
          type="button"
          disabled={answeredCount === 0}
          onClick={onSyncToBrief}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 border border-[var(--ok)] bg-[var(--ok-bg)] px-3 font-mono text-[9.5px] font-semibold uppercase text-[var(--ok)] hover:bg-[var(--ok)] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Check className="h-3 w-3" />
          <span>Sync to Brief &amp; Lift Readiness</span>
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenArena}
            className="inline-flex h-8 cursor-pointer items-center gap-1 border border-[var(--ink)] bg-[var(--paper)] px-2.5 font-mono text-[9.5px] uppercase text-[var(--ink)] hover:bg-[var(--ink)] hover:text-[var(--paper)]"
          >
            <Swords className="h-3 w-3" />
            <span>Battle Before vs After</span>
          </button>
          <button
            type="button"
            onClick={compileAndSync}
            className="inline-flex h-8 cursor-pointer items-center gap-1 bg-[var(--acc)] px-3 font-mono text-[9.5px] font-semibold uppercase text-white hover:bg-[var(--ink)]"
          >
            <span>
              {answeredCount > 0
                ? `Sync (${answeredCount}) & Open Studio`
                : "Compile & Open Studio"}
            </span>
            <ArrowRight className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
}
