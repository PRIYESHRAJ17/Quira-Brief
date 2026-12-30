"use client";

import { useState } from "react";
import { ShieldCheck, ShieldOff, Eye, CheckCircle2, XCircle, AlertTriangle } from "lucide-react";
import { JUDGE_PRESETS } from "@/data/presets";
import type { EngineMode, PipelineStageState } from "@/hooks/useBriefWorkbench";
import { runAllProofBenchTests, type ProofBenchResult } from "@/lib/firewall";

interface AtelierIntakeProps {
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

export function AtelierIntake({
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
}: AtelierIntakeProps) {
  const [proofResults, setProofResults] = useState<ProofBenchResult[] | null>(null);
  const [expandedProofId, setExpandedProofId] = useState<string | null>(null);

  const handleRunProof = () => {
    const res = runAllProofBenchTests();
    setProofResults(res);
    setExpandedProofId(res[0]?.id ?? null);
  };

  return (
    <div className="w-full">
      {/* SECTION 1: SumsLab-Exact Editorial Hero + Compiler Studio */}
      <section className="relative mx-auto max-w-[1440px] px-6 pb-20 pt-10 lg:px-16 lg:pt-14">
        {/* Top Hero Grid: Staggered Monumental Heading + Orange Lead-Bar */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-8">
            <div className="mb-4 flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--ink-2)]">
              <span className="inline-block h-1.5 w-1.5 bg-[var(--acc)]" />
              <span>BriefReady · Zero-Invention Compiler</span>
              <span className="hidden text-[var(--ink-3)] sm:inline">/</span>
              <span className="hidden sm:inline">CodePulse 48 · Team Knight Rebels</span>
            </div>

            <h1 className="font-[family-name:var(--font-display)] text-[48px] font-normal leading-[0.94] tracking-[-0.025em] text-[var(--ink)] sm:text-[68px] lg:text-[84px]">
              <span className="block">Turn vague</span>
              <span className="block lg:pl-14">requests into</span>
              <span className="relative inline-flex items-baseline lg:pl-6">
                <span>verified briefs</span>
                <span className="relative ml-0.5 inline-flex items-center justify-center">
                  <span className="text-[var(--acc)]">.</span>
                  <span
                    className="pulse-ring pointer-events-none absolute bottom-[0.14em] left-1/2 h-3 w-3 -translate-x-1/2 rounded-full border border-[var(--acc)]"
                    aria-hidden="true"
                  />
                </span>
              </span>
            </h1>
          </div>

          <div className="flex flex-col justify-between gap-6 lg:col-span-4 lg:pt-10">
            <div className="lead-bar">
              <p className="font-sans text-[15px] font-medium leading-[1.55] text-[var(--ink)]">
                Every confirmed line carries a verbatim character address{" "}
                <span className="font-mono text-[13px] text-[var(--acc)]">[start:end]</span>.
                Everything subjective stays flagged. Everything unstated locks as{" "}
                <strong>To be confirmed</strong>.
              </p>
            </div>

            <div className="flex items-center justify-between gap-2 whitespace-nowrap border-t border-[var(--line)] pt-4 font-mono text-[10px] uppercase tracking-[0.05em] text-[var(--ink-2)]">
              <span>IN / CHAT · EMAIL</span>
              <span className="text-[var(--acc)]">→</span>
              <span>OUT / QUOTED BRIEF</span>
            </div>
          </div>
        </div>

        {/* Continuous Vertical #FF3D00 Signal Thread connecting Headline -> Compiler Window */}
        <div className="relative mx-auto flex h-10 w-full items-center justify-center" aria-hidden="true">
          <div className="h-full w-[1.5px] bg-[var(--acc)]" />
          <div className="absolute -bottom-1 h-2 w-2 bg-[var(--acc)]" />
        </div>

        {/* Elevated SumsLab .tick Brief Compiler Window */}
        <div className="tick bg-[var(--paper)]">
          {/* 48px Breadcrumb Header Bar */}
          <div className="flex min-h-12 flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-2 sm:px-5">
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.05em]">
              <span className="font-semibold text-[var(--ink)]">Compiler</span>
              <span className="text-[var(--ink-3)]">/</span>
              <span className="text-[var(--ink-2)]">Raw Request Intake</span>
              <span className="text-[var(--ink-3)]">/</span>
              <span className="text-[var(--acc)]">
                {engineMode === "local" ? "Local TS Engine" : "Gemini + TS Firewall"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="num text-[var(--ink-2)]">
                <strong className="text-[var(--ink)]">{livePreview.words}</strong> words
              </span>
              <span className="text-[var(--ink-3)]">·</span>
              <span className="num text-[var(--ink-2)]">
                <strong className={livePreview.vaguenessCount > 0 ? "text-[var(--acc)]" : "text-[var(--ink)]"}>
                  {livePreview.vaguenessCount}
                </strong>{" "}
                vague
              </span>
              <span className="text-[var(--ink-3)]">·</span>
              <span className="num text-[var(--ink-2)]">
                <strong className={livePreview.trapCount > 0 ? "text-[var(--warn)]" : "text-[var(--ink)]"}>
                  {livePreview.trapCount}
                </strong>{" "}
                traps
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

          {/* Dot-Grid Framed Input Area */}
          <div className="dot-grid relative p-4 sm:p-6">
            <label htmlFor="quira-raw-input" className="sr-only">
              Paste raw client project request
            </label>
            <textarea
              id="quira-raw-input"
              value={rawInput}
              onChange={(e) => {
                onChangeInput(e.target.value);
                if (streamError) onDismissError();
              }}
              placeholder="Paste a vague client email, WhatsApp chat export, or raw message..."
              rows={6}
              className="w-full resize-y border border-[var(--line)] bg-[var(--paper-pure)] p-4 font-mono text-[13px] leading-[1.65] text-[var(--ink)] outline-none transition-colors placeholder:text-[var(--ink-off)] focus:border-[var(--acc)] sm:p-5 sm:text-[14px]"
            />

            {livePreview.normalized.wasTruncated && (
              <div className="mt-2.5 flex items-center gap-2 border border-[var(--warn)] bg-[var(--warn-bg)] px-3 py-2 font-mono text-[11px] text-[var(--warn)]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Input exceeds 15,000 chars ({livePreview.normalized.originalLength} chars) —
                  first 15,000 characters will be analyzed cleanly.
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
                  className="cursor-pointer font-mono text-[11px] uppercase underline"
                >
                  Dismiss
                </button>
              </div>
            )}
          </div>

          {/* Sharp Control Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] bg-[var(--paper)] px-4 py-3.5 sm:px-5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onTogglePiiShield}
                className={`btn--ghost ${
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
                <span>[ PII SHIELD: {piiShieldEnabled ? "ON" : "OFF"} ]</span>
              </button>

              <button type="button" onClick={onOpenPayload} className="btn--ghost">
                <Eye className="h-3.5 w-3.5" />
                <span>[ INSPECT PAYLOAD ]</span>
              </button>

              <div className="inline-flex border border-[var(--line)]">
                <button
                  type="button"
                  onClick={() => onChangeEngineMode("auto")}
                  className={`h-9 cursor-pointer px-3 font-mono text-[11px] uppercase tracking-[0.04em] transition-colors ${
                    engineMode === "auto"
                      ? "bg-[var(--ink)] text-[var(--paper)]"
                      : "bg-transparent text-[var(--ink-2)] hover:text-[var(--ink)]"
                  }`}
                >
                  Gemini Auto
                </button>
                <button
                  type="button"
                  onClick={() => onChangeEngineMode("local")}
                  className={`h-9 cursor-pointer border-l border-[var(--line)] px-3 font-mono text-[11px] uppercase tracking-[0.04em] transition-colors ${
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
              className="btn btn--acc w-full sm:w-auto"
            >
              <span>{isStreaming ? "Running 4-stage pipeline…" : "Compile Verified Brief"}</span>
              <span className="arr" aria-hidden="true">→</span>
            </button>
          </div>
        </div>

        {/* SumsLab #sheets Horizontal 4-Stage SSE Pipeline Stepper */}
        <div className="mt-8 border-t border-[var(--line)] pt-6">
          <div className="mb-4 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-2)]">
            <span>4-Stage Zero-Invention Pipeline · Live SSE Stream</span>
            <span>{isStreaming ? "STREAMING…" : "READY"}</span>
          </div>

          <div className="relative grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
            {/* Horizontal connecting line on desktop */}
            <div
              className="pointer-events-none absolute left-0 right-0 top-[9px] hidden h-[1px] bg-[var(--line)] lg:block"
              aria-hidden="true"
            />
            {pipelineStages.map((stage) => {
              const active = stage.status === "running";
              const done = stage.status === "done";
              const fallback = stage.status === "fallback";
              return (
                <div key={stage.id} className="relative flex flex-col gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`relative z-10 inline-flex h-[19px] w-[19px] shrink-0 items-center justify-center font-mono text-[10px] font-semibold transition-colors ${
                        active
                          ? "bg-[var(--acc)] text-white"
                          : done
                            ? "bg-[var(--ink)] text-[var(--paper)]"
                            : fallback
                              ? "border border-[var(--acc)] bg-[var(--bg)] text-[var(--acc)]"
                              : "border border-[var(--ink-3)] bg-[var(--bg)] text-[var(--ink-off)]"
                      }`}
                    >
                      {stage.index}
                    </span>
                    <span
                      className={`font-[family-name:var(--font-display)] text-[14px] font-medium ${
                        stage.status === "idle" ? "text-[var(--ink-off)]" : "text-[var(--ink)]"
                      }`}
                    >
                      {stage.label}
                    </span>
                    {stage.durationMs !== undefined && (
                      <span className="num ml-auto font-mono text-[10px] text-[var(--ink-2)]">
                        {stage.durationMs}ms
                      </span>
                    )}
                  </div>
                  <p className="pl-7 font-mono text-[11px] leading-snug text-[var(--ink-2)]">
                    {stage.detail}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* SECTION 2: 5 Judge Stress-Test Presets (SumsLab .in-grp.tick grid) */}
        <div className="mt-16 border-t border-[var(--line)] pt-10">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--ink-2)]">
                01 / Stress-Test Corpus
              </div>
              <h2 className="mt-1.5 font-[family-name:var(--font-display)] text-[32px] font-normal leading-none tracking-[-0.015em] text-[var(--ink)] sm:text-[40px]">
                Five honest tests<span className="text-[var(--acc)]">.</span>
              </h2>
            </div>
            <p className="lead-bar max-w-[360px] text-[13px] leading-relaxed text-[var(--ink-2)]">
              Load any preset to inspect PII masking and Stage-1 counts first, or compile straight
              into the quote-verified workbench.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {JUDGE_PRESETS.map((preset) => {
              const isLoaded = rawInput.trim() === preset.text.trim();
              return (
                <article
                  key={preset.id}
                  className={`tick flex flex-col justify-between bg-[var(--paper)] p-4 transition-colors ${
                    isLoaded ? "tick-acc tr-hl" : ""
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5 font-mono text-[10px] uppercase tracking-[0.06em]">
                      <span className="text-[var(--ink-2)]">{preset.tag}</span>
                      <span className="num font-semibold text-[var(--acc)]">{preset.index}</span>
                    </div>
                    <h3 className="mt-3 font-[family-name:var(--font-display)] text-[17px] font-medium leading-tight text-[var(--ink)]">
                      {preset.title}
                    </h3>
                    <p className="mt-2 text-[12px] leading-relaxed text-[var(--ink-2)]">
                      {preset.subtitle}
                    </p>
                    <p className="mt-3 border-t border-[var(--line)] pt-2 font-mono text-[10px] leading-relaxed text-[var(--ink-2s)]">
                      {preset.expectedNote}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => onLoadPreset(preset.id)}
                      className="btn--ghost flex-1 justify-center"
                    >
                      [ LOAD ]
                    </button>
                    <button
                      type="button"
                      disabled={isStreaming}
                      onClick={() => onAnalyze(preset.text)}
                      className="h-9 flex-1 cursor-pointer border border-[var(--ink)] bg-[var(--ink)] font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--paper)] transition-colors hover:border-[var(--acc)] hover:bg-[var(--acc)] hover:text-white disabled:opacity-40"
                    >
                      RUN →
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 3: Dark #272625 SumsLab Proof Band — Interactive Firewall Self-Test Bench */}
      <section className="dark w-full bg-[var(--dark)] text-[var(--dark-ink)]">
        <div className="mx-auto max-w-[1440px] px-6 py-20 lg:px-16">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-5">
              <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--dark-2)]">
                02 / Deterministic Verification
              </div>
              <h2 className="mt-3 font-[family-name:var(--font-display)] text-[40px] font-normal leading-[1.0] tracking-[-0.02em] text-[var(--dark-ink)] sm:text-[52px]">
                Don&apos;t trust AI<br />to grade itself<span className="text-[var(--acc)]">.</span>
              </h2>
              <p className="mt-4 max-w-[420px] text-[14px] leading-relaxed text-[var(--dark-2)]">
                Run our 3 pure-TypeScript red-team assertions directly in the browser (zero API
                calls). Prove that hallucinated quotes get blocked, vague terms get downgraded, and
                PII round-trips without leaks.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-4">
                <button type="button" onClick={handleRunProof} className="btn btn--acc">
                  <span>{proofResults ? "Re-run Firewall Proof" : "Run Firewall Proof"}</span>
                  <span className="arr" aria-hidden="true">→</span>
                </button>
                {proofResults && (
                  <span className="num font-mono text-[12px] uppercase text-[var(--acc)]">
                    {proofResults.filter((r) => r.passed).length}/{proofResults.length} PASSED
                  </span>
                )}
              </div>
            </div>

            {/* Center Node Line + Geometric 3x3x3 Cube Hub */}
            <div className="hidden items-center justify-center lg:col-span-2 lg:flex lg:pt-8">
              <div className="flex flex-col items-center">
                <div className="h-12 w-[1.5px] bg-[var(--acc)]" />
                <svg
                  width="88"
                  height="88"
                  viewBox="0 0 100 100"
                  fill="none"
                  aria-hidden="true"
                >
                  <polygon points="50,10 86,30 50,50 14,30" fill="#E0DED7" stroke="#272625" strokeWidth="1.5" />
                  <polygon points="14,30 50,50 50,90 14,70" fill="#FF3D00" stroke="#272625" strokeWidth="1.5" />
                  <polygon points="86,30 50,50 50,90 86,70" fill="#6A6966" stroke="#272625" strokeWidth="1.5" />
                  {/* Inner subdivision hairlines */}
                  <line x1="32" y1="20" x2="68" y2="40" stroke="#272625" strokeWidth="1.2" />
                  <line x1="68" y1="20" x2="32" y2="40" stroke="#272625" strokeWidth="1.2" />
                  <line x1="14" y1="50" x2="50" y2="70" stroke="#272625" strokeWidth="1.2" />
                  <line x1="86" y1="50" x2="50" y2="70" stroke="#272625" strokeWidth="1.2" />
                  <line x1="32" y1="40" x2="32" y2="80" stroke="#272625" strokeWidth="1.2" />
                  <line x1="68" y1="40" x2="68" y2="80" stroke="#272625" strokeWidth="1.2" />
                </svg>
                <div className="h-12 w-[1.5px] bg-[var(--acc)]" />
                <div className="h-2.5 w-2.5 rounded-full bg-[var(--acc)]" />
              </div>
            </div>

            {/* Right Interactive Proof Matrix & Expandable Traces */}
            <div className="lg:col-span-5">
              {!proofResults ? (
                <div className="dot-grid-dark tick p-6">
                  <div className="mb-3 font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--dark-2)]">
                    3 Adversarial Assertions · Ready
                  </div>
                  <div className="divide-y divide-[var(--dark-line)] border-t border-[var(--dark-line)]">
                    {[
                      ["01", "Fake-Quote Injection", "Blocks unanchored LLM claims"],
                      ["02", "Vague-Term Smuggling", "Auto-downgrades overlapping terms"],
                      ["03", "Local PII Roundtrip", "Zero leaks + exact restore"],
                    ].map(([idx, name, desc]) => (
                      <div key={idx} className="flex items-center justify-between py-3 font-mono text-[12px]">
                        <span className="text-[var(--dark-ink)]">
                          <span className="mr-3 text-[var(--dark-2)]">{idx}</span>
                          {name}
                        </span>
                        <span className="text-[11px] text-[var(--dark-2)]">{desc}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {proofResults.map((r, idx) => {
                    const isOpen = expandedProofId === r.id;
                    return (
                      <div key={r.id} className="tick bg-[rgba(224,222,215,0.03)]">
                        <button
                          type="button"
                          onClick={() => setExpandedProofId(isOpen ? null : r.id)}
                          className="flex w-full cursor-pointer items-center justify-between gap-3 p-4 text-left"
                        >
                          <div className="flex items-center gap-2.5">
                            {r.passed ? (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--acc)]" />
                            ) : (
                              <XCircle className="h-4 w-4 shrink-0 text-red-400" />
                            )}
                            <span className="font-mono text-[11px] text-[var(--dark-2)]">
                              0{idx + 1}
                            </span>
                            <span className="font-sans text-[14px] font-semibold text-[var(--dark-ink)]">
                              {r.title}
                            </span>
                          </div>
                          <span className="num font-mono text-[11px] uppercase text-[var(--acc)]">
                            {r.passed ? "PASS" : "FAIL"} · {r.durationMs}ms {isOpen ? "−" : "+"}
                          </span>
                        </button>
                        <div className={`trace-expand ${isOpen ? "is-open" : ""}`}>
                          <div>
                            <div className="border-t border-[var(--dark-line)] px-4 pb-4 pt-3">
                              <p className="text-[13px] text-[var(--dark-ink-2)]">{r.summary}</p>
                              <div className="mt-2.5 space-y-1 font-mono text-[11px] text-[var(--dark-2)]">
                                {r.proofDetail.map((line, i) => (
                                  <div key={i}>› {line}</div>
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 4: SumsLab-Exact 96px Dark Footer */}
      <footer className="dark border-t border-[var(--dark-line)] bg-[var(--dark)] text-[var(--dark-ink)]">
        <div className="mx-auto flex min-h-24 max-w-[1440px] flex-wrap items-center justify-between gap-4 px-6 py-6 lg:px-16">
          <div className="flex items-center gap-6">
            <span className="font-[family-name:var(--font-display)] text-[14px] font-semibold tracking-[0.06em]">
              QUIRA <span className="font-normal text-[var(--dark-2)]">|</span> BRIEF
            </span>
            <span className="font-mono text-[11px] text-[var(--dark-2)]">
              Team Knight Rebels · Priyesh Raj &amp; Shyam Swaroop N
            </span>
          </div>
          <div className="font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--dark-2)]">
            Local-first IndexedDB · Zero mandatory login · Round 2 Build
          </div>
        </div>
      </footer>
    </div>
  );
}
