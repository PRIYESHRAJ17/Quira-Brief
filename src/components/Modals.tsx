"use client";

import { useRef, useState } from "react";
import { useFocusTrapDialog } from "@/hooks/useFocusTrapDialog";
import { X, ShieldCheck, Trash2, CheckCircle2, XCircle, ArrowRight } from "lucide-react";
import {
  runAllProofBenchTests,
  type BriefSession,
  type PiiEntry,
  type ProofBenchResult,
} from "@/lib/firewall";

interface PayloadModalProps {
  open: boolean;
  onClose: () => void;
  rawText: string;
  maskedText: string;
  piiShieldEnabled: boolean;
  piiMap: PiiEntry[];
  forceHeuristic: boolean;
}

export function PayloadInspectorModal({
  open,
  onClose,
  rawText,
  maskedText,
  piiShieldEnabled,
  piiMap,
  forceHeuristic,
}: PayloadModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrapDialog(open, onClose, dialogRef);
  if (!open) return null;

  const outgoingJson = JSON.stringify(
    {
      text: piiShieldEnabled ? maskedText : rawText,
      piiMaskedTokens: piiShieldEnabled ? piiMap.length : 0,
      forceHeuristic,
    },
    null,
    2
  );

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[rgba(39,38,37,0.72)] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qb-payload-dialog-title"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="tick w-full max-w-[980px] max-h-[88vh] flex flex-col bg-[var(--paper)] text-[var(--ink)] outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--line)] px-5">
          <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.06em]">
            <span className="inline-block h-2 w-2 bg-[var(--acc)]" />
            <span id="qb-payload-dialog-title" className="font-semibold text-[var(--ink)]">Payload Inspector</span>
            <span className="text-[var(--ink-2)]">/ POST /api/analyze</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer p-1 text-[var(--ink-2)] hover:text-[var(--ink)]"
            aria-label="Close payload inspector"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 gap-0 overflow-y-auto md:grid-cols-2">
          <div className="border-b border-[var(--line)] p-5 md:border-b-0 md:border-r">
            <div className="mb-3 flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-2)]">
                01 / Raw Local Input (Never leaves browser when shielded)
              </span>
              <span className="num shrink-0 whitespace-nowrap font-mono text-[10px] text-[var(--ink-2)]">
                {rawText.length} chars
              </span>
            </div>
            <pre className="dot-grid max-h-[360px] overflow-auto border border-[var(--line)] bg-[var(--bg)] p-4 font-mono text-[12px] leading-relaxed whitespace-pre-wrap break-words text-[var(--ink)]">
              {rawText || "(empty)"}
            </pre>

            {piiMap.length > 0 && (
              <div className="mt-4">
                <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--acc)]">
                  Local Re-hydration Map ({piiMap.length} masked token{piiMap.length > 1 ? "s" : ""})
                </div>
                <div className="divide-y divide-[var(--line)] border border-[var(--line)] bg-[var(--bg)]">
                  {piiMap.map((entry) => (
                    <div
                      key={entry.token}
                      className="flex items-center justify-between gap-2 px-3 py-2 font-mono text-[11px]"
                    >
                      <span className="font-semibold text-[var(--acc)]">{entry.token}</span>
                      <span className="truncate text-[var(--ink-2)]">{entry.original}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink)]">
                02 / Exact JSON Sent to Server
              </span>
              <span
                className={`inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase ${
                  piiShieldEnabled ? "text-[var(--ok)]" : "text-[var(--warn)]"
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {piiShieldEnabled ? "PII SCRUBBED" : "SHIELD OFF"}
              </span>
            </div>
            <pre className="max-h-[420px] overflow-auto border border-[var(--line)] bg-[var(--dark)] p-4 font-mono text-[12px] leading-relaxed whitespace-pre-wrap break-words text-[var(--dark-ink)]">
              {outgoingJson}
            </pre>
            <p className="mt-3 font-sans text-[12px] leading-relaxed text-[var(--ink-2)]">
              Zero raw emails, phone numbers, or URLs enter the outbound JSON when PII Shield is ON.
              Tokens are restored 100% locally inside your browser for Tab 4 client messages.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ProofBenchModalProps {
  open: boolean;
  onClose: () => void;
}

export function FirewallProofModal({ open, onClose }: ProofBenchModalProps) {
  const [results, setResults] = useState<ProofBenchResult[] | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrapDialog(open, onClose, dialogRef);

  if (!open) return null;

  const runProof = () => {
    setResults(runAllProofBenchTests());
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[rgba(39,38,37,0.78)] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qb-proof-dialog-title"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="dark tick w-full max-w-[780px] max-h-[88vh] flex flex-col bg-[var(--dark)] text-[var(--dark-ink)] outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--dark-line)] px-5">
          <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.06em]">
            <span className="inline-block h-2 w-2 bg-[var(--acc)]" />
            <span id="qb-proof-dialog-title" className="font-semibold">Stage 3 Firewall Proof Bench</span>
            <span className="text-[var(--dark-2)]">/ Pure TS · 0 API Calls</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer p-1 text-[var(--dark-2)] hover:text-[var(--dark-ink)]"
            aria-label="Close proof bench"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-[var(--dark-line)] pb-5">
            <div>
              <h3 className="font-[family-name:var(--font-display)] text-[28px] leading-tight tracking-[-0.01em] text-[var(--dark-ink)]">
                Prove the firewall yourself.
              </h3>
              <p className="mt-1.5 max-w-[460px] text-[13px] leading-relaxed text-[var(--dark-2)]">
                Runs 3 live deterministic red-team assertions directly in TypeScript: fake-quote
                injection blocking, vague-term smuggling downgrade, and lossless PII roundtrip.
              </p>
            </div>
            <button type="button" onClick={runProof} className="btn btn--acc">
              <span>{results ? "Re-run proofs" : "Run 3 firewall proofs"}</span>
              <span className="arr">→</span>
            </button>
          </div>

          {!results ? (
            <div className="dot-grid-dark border border-[var(--dark-line)] p-8 text-center font-mono text-[12px] text-[var(--dark-2)]">
              Press <span className="text-[var(--dark-ink)]">“Run 3 firewall proofs”</span> to
              execute live deterministic verification in &lt;10 ms.
            </div>
          ) : (
            <div className="space-y-3">
              {results.map((r, i) => (
                <div key={r.id} className="tick p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      {r.passed ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--acc)]" />
                      ) : (
                        <XCircle className="h-4 w-4 shrink-0 text-red-400" />
                      )}
                      <span className="font-mono text-[11px] text-[var(--dark-2)]">
                        0{i + 1}
                      </span>
                      <span className="font-sans text-[14px] font-semibold text-[var(--dark-ink)]">
                        {r.title}
                      </span>
                    </div>
                    <span className="num font-mono text-[11px] uppercase text-[var(--acc)]">
                      {r.passed ? "PASS" : "FAIL"} · {r.durationMs}ms
                    </span>
                  </div>
                  <p className="mt-2 text-[13px] text-[var(--dark-ink-2)]">{r.summary}</p>
                  <div className="mt-3 space-y-1 border-t border-[var(--dark-line)] pt-2.5 font-mono text-[11px] text-[var(--dark-2)]">
                    {r.proofDetail.map((line, idx) => (
                      <div key={idx}>› {line}</div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface SessionsDrawerProps {
  open: boolean;
  onClose: () => void;
  sessions: BriefSession[];
  activeId?: string;
  onLoad: (id: string) => void;
  onDelete: (id: string) => void;
  onWipeAll: () => void;
}

export function SessionsDrawer({
  open,
  onClose,
  sessions,
  activeId,
  onLoad,
  onDelete,
  onWipeAll,
}: SessionsDrawerProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrapDialog(open, onClose, dialogRef);
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex justify-end bg-[rgba(39,38,37,0.64)]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qb-sessions-dialog-title"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="flex h-full w-full max-w-[420px] flex-col border-l border-[var(--line)] bg-[var(--paper)] text-[var(--ink)] outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--line)] px-5">
          <div id="qb-sessions-dialog-title" className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em]">
            Local IndexedDB History <span className="num text-[var(--acc)]">({sessions.length})</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer p-1 text-[var(--ink-2)] hover:text-[var(--ink)]"
            aria-label="Close session drawer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {sessions.length === 0 ? (
            <div className="border border-[var(--line)] bg-[var(--bg)] p-6 text-center font-mono text-[12px] text-[var(--ink-2)]">
              No saved briefs yet. Compiled briefs persist locally in your browser via IndexedDB.
            </div>
          ) : (
            <div className="space-y-2.5">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className={`tick p-3.5 transition-colors ${
                    s.id === activeId ? "tr-hl" : "bg-[var(--bg)]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-sans text-[13px] font-semibold text-[var(--ink)]">
                        {s.title}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] uppercase text-[var(--ink-2)]">
                        {s.detectedDomain} · {s.audit.engine}
                      </div>
                      <div className="num mt-0.5 font-mono text-[9.5px] text-[var(--ink-off)]">
                        {new Date(s.updatedAt || s.createdAt).toLocaleString(undefined, {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </div>
                    </div>
                    <span className="num shrink-0 border border-[var(--line)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--ink)]">
                      {s.readiness.score}/100
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-[var(--line)] pt-2">
                    <button
                      type="button"
                      onClick={() => onLoad(s.id)}
                      className="inline-flex cursor-pointer items-center gap-1 font-mono text-[11px] font-semibold uppercase text-[var(--acc)] hover:text-[var(--ink)]"
                    >
                      Open <ArrowRight className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(s.id)}
                      className="inline-flex cursor-pointer items-center gap-1 font-mono text-[10px] uppercase text-[var(--ink-2)] hover:text-[var(--err)]"
                      aria-label={`Delete ${s.title}`}
                    >
                      <Trash2 className="h-3 w-3" /> Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="shrink-0 border-t border-[var(--line)] p-4">
          <button
            type="button"
            onClick={onWipeAll}
            disabled={sessions.length === 0}
            className="btn w-full"
          >
            <span>Privacy Wipe All Local Data</span>
          </button>
          <p className="mt-2 text-center font-mono text-[10px] uppercase text-[var(--ink-2)]">
            Zero cloud DB · 100% browser-owned storage
          </p>
        </div>
      </div>
    </div>
  );
}
