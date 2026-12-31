"use client";

import { useRef } from "react";
import { AlertTriangle, Eye, ShieldCheck, ShieldOff, X } from "lucide-react";
import { JUDGE_PRESETS } from "@/data/presets";
import type { EngineMode, PipelineStageState } from "@/hooks/useBriefWorkbench";
import { useFocusTrapDialog } from "@/hooks/useFocusTrapDialog";

interface CompilerStudioModalProps {
  open: boolean;
  onClose: () => void;
  rawInput: string;
  onChangeInput: (val: string) => void;
  piiShieldEnabled: boolean;
  onTogglePiiShield: () => void;
  engineMode: EngineMode;
  onChangeEngineMode: (mode: EngineMode) => void;
  livePreview: {
    words: number;
    vaguenessCount: number;
    trapCount: number;
    pii: { totalMasked: number };
    normalized: { wasTruncated: boolean; originalLength: number };
  };
  isStreaming: boolean;
  pipelineStages: PipelineStageState[];
  streamError: string | null;
  onDismissError: () => void;
  onAnalyze: (overrideText?: string, overrideEngine?: EngineMode) => void;
  onLoadPreset: (presetId: string) => void;
  onOpenPayload: () => void;
}

/**
 * Full SumsLab .tick Live Brief Compiler Studio modal opened from the #access
 * orange finale ("Try compiler →"), Masthead CTA, Hero CTA, or scene CTAs.
 * Preserves 100% of Round 2 features: live counters, PII Shield, Inspect Payload,
 * Gemini Auto / Local (0 Quota) toggle, 4-stage SSE stepper, and all 5 presets.
 */
export function CompilerStudioModal({
  open,
  onClose,
  rawInput,
  onChangeInput,
  piiShieldEnabled,
  onTogglePiiShield,
  engineMode,
  onChangeEngineMode,
  livePreview,
  isStreaming,
  pipelineStages,
  streamError,
  onDismissError,
  onAnalyze,
  onLoadPreset,
  onOpenPayload,
}: CompilerStudioModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrapDialog(open, onClose, dialogRef);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-[rgba(39,38,37,0.78)] p-3 sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qb-compiler-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="tick relative my-auto w-full max-w-[1220px] bg-[var(--bg)] p-4 shadow-2xl outline-none sm:p-5"
      >
        {/* Header Row */}
        <div className="mb-3.5 flex flex-nowrap items-start justify-between gap-3 border-b border-[var(--line)] pb-3">
          <div className="min-w-0">
            <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-2)]">
              Live Brief Compiler · Zero-Invention Firewall
            </div>
            <h2
              id="qb-compiler-dialog-title"
              className="mt-1 font-[family-name:var(--font-display)] text-[26px] font-normal leading-none tracking-[-0.02em] text-[var(--ink)] sm:text-[32px]"
            >
              Run it on your request<span className="text-[var(--acc)]">.</span>
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close compiler studio"
            className="btn--ghost h-9 w-9 shrink-0 justify-center p-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Elevated SumsLab .tick Compiler Window */}
        <div className="tick bg-[var(--paper)]">
          <div className="flex min-h-10 flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-1.5">
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.05em]">
              <span className="font-semibold text-[var(--ink)]">Compiler</span>
              <span className="text-[var(--ink-3)]">/</span>
              <span className="text-[var(--ink-2)]">Raw Intake</span>
              <span className="text-[var(--ink-3)]">/</span>
              <span className="text-[var(--acc)]">
                {engineMode === "local" ? "Local TS Engine" : "Gemini + TS Firewall"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
              <span className="num whitespace-nowrap text-[var(--ink-2)]">
                <strong className="text-[var(--ink)]">{livePreview.words}</strong>{" "}
                {livePreview.words === 1 ? "word" : "words"}
              </span>
              <span className="text-[var(--ink-3)]">·</span>
              <span className="num whitespace-nowrap text-[var(--ink-2)]">
                <strong className={livePreview.vaguenessCount > 0 ? "text-[var(--acc)]" : "text-[var(--ink)]"}>
                  {livePreview.vaguenessCount}
                </strong>{" "}
                vague
              </span>
              <span className="text-[var(--ink-3)]">·</span>
              <span className="num whitespace-nowrap text-[var(--ink-2)]">
                <strong className={livePreview.trapCount > 0 ? "text-[var(--warn)]" : "text-[var(--ink)]"}>
                  {livePreview.trapCount}
                </strong>{" "}
                {livePreview.trapCount === 1 ? "trap" : "traps"}
              </span>
              <span className="text-[var(--ink-3)]">·</span>
              <span className="num text-[var(--ink-2)]">
                <strong className={livePreview.pii.totalMasked > 0 ? "text-[var(--ok)]" : "text-[var(--ink)]"}>
                  {livePreview.pii.totalMasked}
                </strong>{" "}
                PII
              </span>
            </div>
          </div>

          <div className="dot-grid relative p-3 sm:p-4">
            <label htmlFor="quira-modal-input" className="sr-only">
              Paste raw client project request
            </label>
            <textarea
              id="quira-modal-input"
              value={rawInput}
              onChange={(e) => {
                onChangeInput(e.target.value);
                if (streamError) onDismissError();
              }}
              placeholder="Paste a vague client email, WhatsApp chat export, or raw message..."
              rows={3}
              className="w-full resize-y border border-[var(--line)] bg-[var(--paper-pure)] p-3 font-mono text-[13px] leading-[1.55] text-[var(--ink)] outline-none transition-colors placeholder:text-[var(--ink-off)] focus:border-[var(--acc)]"
            />

            {livePreview.normalized.wasTruncated && (
              <div className="mt-2.5 flex items-center gap-2 border border-[var(--warn)] bg-[var(--warn-bg)] px-3 py-2 font-mono text-[11px] text-[var(--warn)]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Input exceeds 15,000 chars ({livePreview.normalized.originalLength}) — first
                  15,000 chars analyzed cleanly.
                </span>
              </div>
            )}

            {streamError && (
              <div
                role="alert"
                className="mt-2.5 flex items-center justify-between gap-3 border border-[var(--err)] bg-[var(--err-bg)] px-3.5 py-2.5 font-mono text-[12px] text-[var(--err)]"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{streamError}</span>
                </div>
                <button
                  type="button"
                  onClick={onDismissError}
                  className="font-mono text-[11px] uppercase underline"
                >
                  Dismiss
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] bg-[var(--paper)] px-3 py-2.5 sm:px-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={piiShieldEnabled}
                onClick={onTogglePiiShield}
                className={`btn--ghost h-8 px-2.5 text-[10px] ${
                  piiShieldEnabled
                    ? "border-[var(--ok)] text-[var(--ok)]"
                    : "border-[var(--warn)] text-[var(--warn)]"
                }`}
              >
                {piiShieldEnabled ? (
                  <ShieldCheck className="h-3.5 w-3.5" />
                ) : (
                  <ShieldOff className="h-3.5 w-3.5" />
                )}
                <span>[ PII: {piiShieldEnabled ? "ON" : "OFF"} ]</span>
              </button>

              <button
                type="button"
                onClick={onOpenPayload}
                className="btn--ghost h-8 px-2.5 text-[10px]"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>[ PAYLOAD ]</span>
              </button>

              <div className="inline-flex border border-[var(--line)]">
                <button
                  type="button"
                  aria-pressed={engineMode === "auto"}
                  onClick={() => onChangeEngineMode("auto")}
                  className={`h-8 px-2.5 font-mono text-[10px] uppercase tracking-[0.04em] transition-colors ${
                    engineMode === "auto"
                      ? "bg-[var(--ink)] text-[var(--paper)]"
                      : "bg-transparent text-[var(--ink-2)] hover:text-[var(--ink)]"
                  }`}
                >
                  Gemini Auto
                </button>
                <button
                  type="button"
                  aria-pressed={engineMode === "local"}
                  onClick={() => onChangeEngineMode("local")}
                  className={`h-8 border-l border-[var(--line)] px-2.5 font-mono text-[10px] uppercase tracking-[0.04em] transition-colors ${
                    engineMode === "local"
                      ? "bg-[var(--ink)] text-[var(--paper)]"
                      : "bg-transparent text-[var(--ink-2)] hover:text-[var(--ink)]"
                  }`}
                >
                  Local (0 Quota)
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onAnalyze()}
              disabled={isStreaming}
              className="btn btn--acc h-9 w-full px-4 text-[13px] sm:w-auto"
            >
              <span>{isStreaming ? "Running 4-stage pipeline…" : "Compile Verified Brief"}</span>
              <span className="arr" aria-hidden="true">→</span>
            </button>
          </div>
        </div>

        {/* Live 4-Stage SSE Pipeline Stepper */}
        <div className="mt-3.5 grid grid-cols-1 gap-2.5 border-t border-[var(--line)] pt-3 sm:grid-cols-2 lg:grid-cols-4">
          {pipelineStages.map((stage) => {
            const active = stage.status === "running";
            const done = stage.status === "done";
            const fallback = stage.status === "fallback";
            return (
              <div key={stage.id} className="flex flex-col gap-0.5">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`inline-flex h-[16px] w-[16px] shrink-0 items-center justify-center font-mono text-[9px] font-semibold ${
                      active
                        ? "bg-[var(--acc)] text-white"
                        : done
                          ? "bg-[var(--ink)] text-[var(--paper)]"
                          : fallback
                            ? "border border-[var(--acc)] text-[var(--acc)]"
                            : "border border-[var(--ink-3)] text-[var(--ink-off)]"
                    }`}
                  >
                    {stage.index}
                  </span>
                  <span className="font-[family-name:var(--font-display)] text-[12px] font-medium">
                    {stage.label}
                  </span>
                  {stage.durationMs !== undefined && (
                    <span className="num ml-auto font-mono text-[9px] text-[var(--ink-2)]">
                      {stage.durationMs}ms
                    </span>
                  )}
                </div>
                <p className="pl-5 font-mono text-[9.5px] leading-snug text-[var(--ink-2)]">
                  {stage.detail}
                </p>
              </div>
            );
          })}
        </div>

        {/* 5 Judge Stress-Test Presets */}
        <div className="mt-4">
          <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-2)]">
            Five Honest Stress-Test Presets
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {JUDGE_PRESETS.map((preset) => {
              const isLoaded = rawInput.trim() === preset.text.trim();
              return (
                <article
                  key={preset.id}
                  className={`tick flex flex-col justify-between bg-[var(--paper)] p-3 ${
                    isLoaded ? "tick-acc tr-hl" : ""
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between border-b border-[var(--line)] pb-1 font-mono text-[9px] uppercase tracking-[0.06em]">
                      <span className="text-[var(--ink-2)]">{preset.tag}</span>
                      <span className="num font-semibold text-[var(--acc)]">{preset.index}</span>
                    </div>
                    <h3 className="mt-2 font-[family-name:var(--font-display)] text-[14px] font-medium text-[var(--ink)]">
                      {preset.title}
                    </h3>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[var(--ink-2)]">
                      {preset.subtitle}
                    </p>
                  </div>

                  <div className="mt-2.5 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onLoadPreset(preset.id)}
                      className="btn--ghost h-7 flex-1 justify-center px-1 text-[9px]"
                    >
                      [ LOAD ]
                    </button>
                    <button
                      type="button"
                      disabled={isStreaming}
                      onClick={() => onAnalyze(preset.text)}
                      className="h-7 flex-1 border border-[var(--ink)] bg-[var(--ink)] font-mono text-[9px] uppercase text-[var(--paper)] transition-colors hover:border-[var(--acc)] hover:bg-[var(--acc)] hover:text-white disabled:opacity-40"
                    >
                      RUN →
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
