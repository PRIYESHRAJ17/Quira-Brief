"use client";

import { useState } from "react";
import { AlertTriangle, Copy, Lock, Printer, ShieldCheck, Wand2 } from "lucide-react";
import {
  formatBriefAsMarkdown,
  humanizePiiTokens,
  lintBriefText,
  maskPii,
  openPrintableBrief,
  rehydrateText,
  type BriefDimension,
  type BriefSession,
  type CompiledArtifacts,
  type FieldGateStatus,
  type RevisionGateReport,
} from "@/lib/firewall";

interface StrictBriefTabProps {
  session: BriefSession;
  artifacts: CompiledArtifacts;
  revisionGate: RevisionGateReport;
  clientSafe?: boolean;
  onToggleClientSafe?: () => void;
  onEditField: (dim: BriefDimension, value: string) => void;
  onTightenVagueSpecs?: () => void;
  onJumpToTriageDim?: (dim: BriefDimension) => void;
  onJumpToQuestions?: () => void;
  onJumpToGrill?: () => void;
  onNotify: (msg: string) => void;
}

const GATE_BADGE_MAP: Record<FieldGateStatus, { label: string; cls: string }> = {
  PASS: {
    label: "PASS",
    cls: "border-[var(--ok)] bg-[var(--ok-bg)] text-[var(--ok)]",
  },
  WARNING_TRAP: {
    label: "TRAP WARN",
    cls: "border-[#b45309] bg-[rgba(180,83,9,0.08)] text-[#92400e]",
  },
  OPEN_TBC: {
    label: "OPEN TBC",
    cls: "border-[var(--line)] bg-[var(--bg)] text-[var(--ink-2)]",
  },
  BLOCKED_VAGUE: {
    label: "BLOCKED · VAGUE",
    cls: "border-[var(--acc)] bg-[rgba(255,61,0,0.08)] text-[var(--acc)]",
  },
  BLOCKED_CONFLICT: {
    label: "BLOCKED · CONFLICT",
    cls: "border-[var(--acc)] bg-[var(--acc)] text-white",
  },
};

export function StrictBriefTab({
  session,
  artifacts,
  revisionGate,
  clientSafe: controlledClientSafe,
  onToggleClientSafe,
  onEditField,
  onTightenVagueSpecs,
  onJumpToTriageDim,
  onJumpToQuestions,
  onJumpToGrill,
  onNotify,
}: StrictBriefTabProps) {
  const [internalClientSafe, setInternalClientSafe] = useState(false);
  const clientSafe = controlledClientSafe ?? internalClientSafe;
  const toggleClientSafe = () => {
    if (onToggleClientSafe) onToggleClientSafe();
    else setInternalClientSafe((v) => !v);
  };

  const handlePrintPdf = () => {
    const mode = openPrintableBrief(session, artifacts, revisionGate, { clientSafe });
    onNotify(
      mode === "printed"
        ? "Opened print preview — choose Save as PDF"
        : "Popup blocked — downloaded printable HTML sign-off brief"
    );
  };

  const scrollToDim = (dim: BriefDimension) => {
    const el = document.getElementById(`brief-dim-${dim}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const firstVagueField = revisionGate.fields.find(
    (f) =>
      f.status === "BLOCKED_VAGUE" ||
      f.findings.some((x) => x.code === "VAGUE_TERM" || x.code === "PLACEHOLDER_STUB")
  );
  const firstConflictOrTrapField = revisionGate.fields.find(
    (f) => f.status === "BLOCKED_CONFLICT" || f.status === "WARNING_TRAP"
  );
  const hasOpenTbc = revisionGate.fields.some((f) => f.status === "OPEN_TBC");

  const formatFieldText = (raw: string): string =>
    clientSafe && session.piiMap.length > 0
      ? rehydrateText(raw, session.piiMap, { includeSecrets: false })
      : humanizePiiTokens(raw);

  // Preserve original internal tokens ([EMAIL_1], [PHONE_1], ...) when user edits a humanized
  // or client-safe rehydrated textarea so editing never corrupts piiMap references or leaks raw emails.
  const normalizeEditedFieldText = (nextVal: string): string => {
    let normalized = nextVal;
    for (const entry of session.piiMap) {
      if (entry.kind === "SECRET") continue;
      if (entry.original && normalized.includes(entry.original)) {
        normalized = normalized.split(entry.original).join(entry.token);
      }
    }
    const kindLabels: Array<[RegExp, "EMAIL" | "PHONE" | "URL" | "SECRET"]> = [
      [/\[Client Contact\]/g, "EMAIL"],
      [/\[Client Phone\]/g, "PHONE"],
      [/\[Client Link\]/g, "URL"],
      [/\[REDACTED SECRET\]/g, "SECRET"],
    ];
    for (const [rx, kind] of kindLabels) {
      const entriesOfKind = session.piiMap.filter((e) => e.kind === kind);
      if (entriesOfKind.length === 1) {
        normalized = normalized.replace(rx, entriesOfKind[0]!.token);
      }
    }
    // Always re-mask any newly typed raw secrets or PII before storing into briefEdits
    return maskPii(normalized).maskedText;
  };

  const handleCopy = async () => {
    let md = formatBriefAsMarkdown(session, artifacts, clientSafe);
    if (clientSafe && session.piiMap.length > 0) {
      md = rehydrateText(md, session.piiMap, { includeSecrets: false });
    } else {
      md = humanizePiiTokens(md);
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
            {clientSafe ? "Client Sign-Off Preview" : "Live Silent-Assumption Linter Active"}
          </div>
          <p className="mt-0.5 text-[12px] text-[var(--ink-2)]">
            {clientSafe
              ? "Clean client-facing view — internal audit tags, source quotes, and secrets are hidden."
              : <>Unstated dimensions stay locked as <strong>To be confirmed</strong>. Typing vague words triggers instant inline warnings.</>}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleClientSafe}
            className={`btn--ghost ${
              clientSafe ? "border-[var(--ok)] text-[var(--ok)]" : ""
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>[ CLIENT-SAFE: {clientSafe ? "ON" : "OFF"} ]</span>
          </button>

          <button
            type="button"
            onClick={handlePrintPdf}
            className="btn--ghost"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print / Save PDF</span>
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

      {/* Revision Verification Gate Strip (internal audit view only — stripped in CLIENT-SAFE mode) */}
      {!clientSafe && <div
        className={`tick p-3.5 ${
          revisionGate.canRelease
            ? "bg-[var(--ok-bg)]"
            : "bg-[rgba(255,61,0,0.04)]"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.05em]">
            <span
              className={`inline-block h-2 w-2 ${
                revisionGate.canRelease ? "bg-[var(--ok)]" : "bg-[var(--acc)]"
              }`}
            />
            <span className={revisionGate.canRelease ? "text-[var(--ok)]" : "text-[var(--acc)]"}>
              Revision Gate · {revisionGate.verdictLabel}
            </span>
          </div>
          <span className="num font-mono text-[10px] text-[var(--ink-2)]">
            {revisionGate.passCount}/6 pass · {revisionGate.warningCount} warn ·{" "}
            {revisionGate.blockerCount} blocked
          </span>
        </div>
        <p className="mt-1 text-[11px] text-[var(--ink-2)]">{revisionGate.summary}</p>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {revisionGate.fields.map((fg) => {
            const badge = GATE_BADGE_MAP[fg.status];
            return (
              <button
                key={fg.dim}
                type="button"
                onClick={() => scrollToDim(fg.dim)}
                className={`cursor-pointer border px-2 py-0.5 font-mono text-[9px] uppercase transition-opacity hover:opacity-80 ${badge.cls}`}
              >
                {fg.label}: {badge.label}
              </button>
            );
          })}
        </div>

        {/* Guided Harsh Gate Action Strip */}
        {(!revisionGate.canRelease || revisionGate.warningCount > 0) && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-2.5">
            {firstVagueField && onTightenVagueSpecs && (
              <button
                type="button"
                onClick={onTightenVagueSpecs}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 bg-[var(--acc)] px-3 font-mono text-[9.5px] font-semibold uppercase text-white hover:bg-[var(--ink)]"
              >
                <Wand2 className="h-3 w-3" />
                <span>Auto-Tighten Vague Words →</span>
              </button>
            )}
            {firstConflictOrTrapField && onJumpToTriageDim && (
              <button
                type="button"
                onClick={() => onJumpToTriageDim(firstConflictOrTrapField.dim)}
                className="inline-flex h-8 cursor-pointer items-center gap-1 border border-[var(--ink)] bg-[var(--paper-pure)] px-2.5 font-mono text-[9.5px] font-semibold uppercase text-[var(--ink)] hover:bg-[var(--ink)] hover:text-[var(--paper)]"
              >
                <span>Resolve in 01 Triage →</span>
              </button>
            )}
            {hasOpenTbc && onJumpToGrill && (
              <button
                type="button"
                onClick={onJumpToGrill}
                className="inline-flex h-8 cursor-pointer items-center gap-1 border border-[var(--ink)] bg-[var(--paper-pure)] px-2.5 font-mono text-[9.5px] uppercase text-[var(--ink)] hover:bg-[var(--ink)] hover:text-[var(--paper)]"
              >
                <span>Answer via /grill-me →</span>
              </button>
            )}
            {hasOpenTbc && onJumpToQuestions && (
              <button
                type="button"
                onClick={onJumpToQuestions}
                className="inline-flex h-8 cursor-pointer items-center gap-1 border border-[var(--line)] bg-[var(--paper-pure)] px-2.5 font-mono text-[9.5px] uppercase text-[var(--ink-2)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
              >
                <span>Send Client Reply →</span>
              </button>
            )}
          </div>
        )}
      </div>}

      {/* 6 Canonical Editable Strict Brief Fields */}
      <div className="space-y-4">
        {artifacts.briefFields.map((field) => {
          const lintWarnings = lintBriefText(field.value);
          const gateField = revisionGate.fields.find((f) => f.dim === field.dim);
          const gateBadge = gateField ? GATE_BADGE_MAP[gateField.status] : null;
          return (
            <div
              key={field.dim}
              id={`brief-dim-${field.dim}`}
              className="tick scroll-mt-24 bg-[var(--paper-pure)] p-4"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-[family-name:var(--font-display)] text-[15px] font-medium text-[var(--ink)]">
                    {field.label}
                  </span>
                  {gateBadge && (
                    <span className={`border px-1.5 py-0.5 font-mono text-[8px] font-semibold uppercase ${gateBadge.cls}`}>
                      {gateBadge.label}
                    </span>
                  )}
                  {field.isLockedTbc ? (
                    <span className="inline-flex items-center gap-1 border border-[var(--line)] bg-[var(--bg)] px-2 py-0.5 font-mono text-[9px] uppercase text-[var(--ink-2)]">
                      <Lock className="h-2.5 w-2.5" /> To be confirmed
                    </span>
                  ) : (
                    <span className="border border-[var(--ok)] bg-[var(--ok-bg)] px-2 py-0.5 font-mono text-[9px] uppercase text-[var(--ok)]">
                      {clientSafe
                        ? "Confirmed"
                        : field.editedByUser
                          ? "Human Edited"
                          : field.provenance === "quote"
                            ? "Quote Anchored"
                            : "Human Confirmed"}
                    </span>
                  )}
                </div>

                {field.evidenceQuote && !clientSafe && (
                  <span className="max-w-[260px] truncate font-mono text-[10px] text-[var(--ink-2)]">
                    ref: “{humanizePiiTokens(field.evidenceQuote)}”
                  </span>
                )}
              </div>

              <textarea
                rows={2}
                value={formatFieldText(field.value)}
                onChange={(e) => onEditField(field.dim, normalizeEditedFieldText(e.target.value))}
                aria-label={`${field.label} brief field`}
                className={`w-full resize-y border p-3 font-sans text-[13px] leading-relaxed outline-none transition-colors ${
                  lintWarnings.length > 0
                    ? "border-[var(--acc)] bg-[rgba(255,61,0,0.03)] text-[var(--ink)]"
                    : field.isLockedTbc
                      ? "border-[var(--line)] bg-[var(--bg)] text-[var(--ink-2)]"
                      : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink)] focus:border-[var(--ink)]"
                }`}
              />

              {/* Live Silent-Assumption Linter & Revision Gate Findings */}
              {(lintWarnings.length > 0 ||
                (gateField &&
                  gateField.findings.some(
                    (f) => f.code === "PLACEHOLDER_STUB" || f.code === "CONFLICT"
                  ))) && (
                <div className="mt-2 space-y-1">
                  {gateField?.findings
                    .filter((f) => f.code === "PLACEHOLDER_STUB" || f.code === "CONFLICT")
                    .map((f, idx) => (
                      <div
                        key={`${field.dim}-gate-${f.code}-${idx}`}
                        className="flex items-start gap-2 border border-[var(--acc)] bg-[rgba(255,61,0,0.06)] px-3 py-1.5 font-mono text-[11px] text-[var(--acc)]"
                      >
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          <strong>[{f.code === "CONFLICT" ? "CONFLICT" : "OPEN STUB"}]</strong>{" "}
                          {f.message} — {f.remediation}
                        </span>
                      </div>
                    ))}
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
          {(!clientSafe || artifacts.outOfScopeClauses.length > 0) && (
            <span className="num text-[var(--acc)]">
              {artifacts.outOfScopeClauses.length}{" "}
              {artifacts.outOfScopeClauses.length === 1 ? "item" : "items"}
            </span>
          )}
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
                <span>{formatFieldText(clause.text)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
