"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileJson,
  GitCompareArrows,
  History,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  PROMPT_TARGETS,
  compileVerifiedPrompt,
  type PromptCompileMode,
  type PromptTargetId,
} from "@/lib/compiler";
import {
  buildProjectAuditBundle,
  computeVersionDiff,
  ensureVersions,
  type BriefSession,
  type CompiledArtifacts,
  type RevisionGateReport,
} from "@/lib/firewall";

interface PromptPackTabProps {
  session: BriefSession;
  artifacts: CompiledArtifacts;
  revisionGate: RevisionGateReport;
  onRollback: (targetVersion: number) => void;
  onNotify: (msg: string) => void;
}

const MODE_OPTIONS: Array<{ id: PromptCompileMode; label: string; hint: string }> = [
  { id: "strict", label: "Strict", hint: "Zero-invention native target format" },
  { id: "discovery", label: "Discovery", hint: "Perplexity-style RAG, citations & abstention" },
  { id: "compact", label: "Compact", hint: "Token-tight single-screen prompt" },
];

export function PromptPackTab({
  session,
  artifacts,
  revisionGate,
  onRollback,
  onNotify,
}: PromptPackTabProps) {
  const [target, setTarget] = useState<PromptTargetId>("universal");
  const [mode, setMode] = useState<PromptCompileMode>("strict");
  const [includeQuotes, setIncludeQuotes] = useState(true);
  const [includeExclusions, setIncludeExclusions] = useState(true);
  const [includeAcceptanceChecks, setIncludeAcceptanceChecks] = useState(true);
  const [includeFollowUps, setIncludeFollowUps] = useState(true);
  const [rehydratePii, setRehydratePii] = useState(false);
  const [cursorGlobs, setCursorGlobs] = useState("**/*.{ts,tsx,md}");
  const [cursorAlwaysApply, setCursorAlwaysApply] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [showVersions, setShowVersions] = useState(true);
  const [showHealth, setShowHealth] = useState(false);
  const [diffFromVer, setDiffFromVer] = useState<number>(1);
  const [diffToVer, setDiffToVer] = useState<number | null>(null);

  const compiled = useMemo(
    () =>
      compileVerifiedPrompt(session, artifacts, revisionGate, {
        target,
        mode,
        includeQuotes,
        includeExclusions,
        includeAcceptanceChecks,
        includeFollowUps,
        rehydratePii,
        cursorGlobs,
        cursorAlwaysApply,
      }),
    [
      session,
      artifacts,
      revisionGate,
      target,
      mode,
      includeQuotes,
      includeExclusions,
      includeAcceptanceChecks,
      includeFollowUps,
      rehydratePii,
      cursorGlobs,
      cursorAlwaysApply,
    ]
  );

  const versions = useMemo(() => ensureVersions(session), [session]);
  const latestVersion = versions[versions.length - 1]!;
  const effectiveFromVer = versions.some((v) => v.version === diffFromVer)
    ? diffFromVer
    : versions[0]!.version;
  const effectiveToVer =
    diffToVer !== null && versions.some((v) => v.version === diffToVer)
      ? diffToVer
      : latestVersion.version;

  const versionDiff = useMemo(() => {
    const fromSnap = versions.find((v) => v.version === effectiveFromVer) ?? versions[0]!;
    const toSnap = versions.find((v) => v.version === effectiveToVer) ?? latestVersion;
    if (fromSnap.version === toSnap.version) return null;
    return computeVersionDiff(fromSnap, toSnap);
  }, [versions, effectiveFromVer, effectiveToVer, latestVersion]);

  const markCopied = (id: string, msg: string) => {
    setCopiedId(id);
    onNotify(msg);
    window.setTimeout(() => {
      setCopiedId((cur) => (cur === id ? null : cur));
    }, 1500);
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(compiled.content);
      markCopied("main-prompt", `Copied ${compiled.filename} to clipboard`);
    } catch {
      onNotify("Clipboard blocked — use Download button");
    }
  };

  const handleDownloadPrompt = () => {
    const blob = new Blob([compiled.content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = compiled.filename;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Downloaded ${compiled.filename}`);
  };

  const handleExportJsonBundle = () => {
    const bundle = buildProjectAuditBundle(session, artifacts, revisionGate, {
      rehydratePii,
      promptPack: {
        target: compiled.target.id,
        mode: compiled.mode,
        filename: compiled.filename,
        qualityScore: compiled.quality.totalScore,
        estimatedTokens: compiled.quality.estimatedTokens,
        lineCount: compiled.quality.lineCount,
        isLockedStopMode: compiled.isLockedStopMode,
      },
    });
    const jsonText = JSON.stringify(bundle, null, 2);
    const slug = session.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "quira-brief";
    const filename = `${slug}-audit-v${latestVersion.version}.json`;
    const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Exported ${filename} (quira-brief/v1)`);
  };

  const handleCopyFollowUp = async (chipId: string, prompt: string, label: string) => {
    try {
      await navigator.clipboard.writeText(prompt);
      markCopied(chipId, `Copied follow-up: ${label}`);
    } catch {
      onNotify("Clipboard blocked — select text manually");
    }
  };

  const healthRows = session.audit.providerHealth ?? [];
  const activeCooldowns = healthRows.filter((r) => r.cooldownRemainingSec > 0).length;

  return (
    <div className="space-y-5">
      {/* 1. Target Harness Selector Strip */}
      <div className="tick bg-[var(--paper-pure)] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-2)]">
              Verified Execution Prompt Compiler · 0 API Quota
            </div>
            <p className="mt-0.5 text-[12px] text-[var(--ink-2)]">
              Compiles your audited brief into native 2026 agent-harness specs with hard stop-and-ask
              gates when blockers remain.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1 border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.05em] ${
              compiled.isLockedStopMode
                ? "border-[var(--acc)] bg-[rgba(255,61,0,0.08)] text-[var(--acc)]"
                : "border-[var(--ok)] bg-[var(--ok-bg)] text-[var(--ok)]"
            }`}
          >
            {compiled.isLockedStopMode ? (
              <>
                <Lock className="h-2.5 w-2.5" />
                <span>Stop-and-Ask Locked</span>
              </>
            ) : (
              <>
                <ShieldCheck className="h-2.5 w-2.5" />
                <span>Ready to Execute</span>
              </>
            )}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {PROMPT_TARGETS.map((spec) => {
            const active = target === spec.id;
            return (
              <button
                key={spec.id}
                type="button"
                onClick={() => setTarget(spec.id)}
                className={`cursor-pointer border p-2.5 text-left transition-colors ${
                  active
                    ? "border-[var(--acc)] bg-[var(--dark)] text-[var(--dark-ink)]"
                    : "border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--ink)]"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.03em]">
                    {spec.shortLabel}
                  </span>
                  <span
                    className={`font-mono text-[8px] uppercase ${
                      active ? "text-[var(--acc)]" : "text-[var(--ink-2)]"
                    }`}
                  >
                    {spec.badge}
                  </span>
                </div>
                <div
                  className={`mt-1 truncate font-mono text-[8.5px] sm:text-[9px] ${
                    active ? "text-[#b8b5ad]" : "text-[var(--ink-2)]"
                  }`}
                >
                  {spec.filename}
                </div>
              </button>
            );
          })}
        </div>

        {/* Mode + Granular Toggles */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3">
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Prompt mode">
            {MODE_OPTIONS.map((m) => (
              <button
                key={m.id}
                type="button"
                title={m.hint}
                onClick={() => setMode(m.id)}
                className={`cursor-pointer border px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.04em] transition-colors ${
                  mode === m.id
                    ? "border-[var(--ink)] bg-[var(--ink)] font-semibold text-[var(--paper)]"
                    : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)] hover:text-[var(--ink)]"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "quotes", label: "Quotes", on: includeQuotes, toggle: () => setIncludeQuotes((v) => !v) },
              { id: "exclusions", label: "Exclusions", on: includeExclusions, toggle: () => setIncludeExclusions((v) => !v) },
              { id: "checks", label: "Checks", on: includeAcceptanceChecks, toggle: () => setIncludeAcceptanceChecks((v) => !v) },
              { id: "followups", label: "Follow-Ups", on: includeFollowUps, toggle: () => setIncludeFollowUps((v) => !v) },
              {
                id: "pii",
                label: rehydratePii ? "PII: Raw" : "PII: Masked",
                on: rehydratePii,
                toggle: () => setRehydratePii((v) => !v),
              },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={t.toggle}
                aria-pressed={t.on}
                className={`cursor-pointer border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.04em] transition-colors ${
                  t.on
                    ? "border-[var(--acc)] bg-[rgba(255,61,0,0.08)] font-semibold text-[var(--ink)]"
                    : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)]"
                }`}
              >
                {t.on ? "■ " : "□ "}
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Cursor .mdc Frontmatter Controls */}
        {target === "cursor" && (
          <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-[var(--line)] pt-3 font-mono text-[10px]">
            <label className="flex items-center gap-2 text-[var(--ink-2)]">
              <span className="uppercase">globs:</span>
              <input
                type="text"
                value={cursorGlobs}
                onChange={(e) => setCursorGlobs(e.target.value)}
                className="w-44 border border-[var(--line)] bg-[var(--bg)] px-2 py-1 text-[10px] text-[var(--ink)] outline-none focus:border-[var(--ink)]"
              />
            </label>
            <button
              type="button"
              onClick={() => setCursorAlwaysApply((v) => !v)}
              className="cursor-pointer border border-[var(--line)] bg-[var(--bg)] px-2 py-1 text-[10px] uppercase text-[var(--ink)]"
            >
              alwaysApply: {cursorAlwaysApply ? "true" : "false"}
            </button>
          </div>
        )}
      </div>

      {/* 2. Prompt Quality Autopsy (6-Axis Honest Scoring) */}
      <div className="tick bg-[var(--paper-pure)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <span className="num font-[family-name:var(--font-display)] text-[32px] font-medium leading-none text-[var(--ink)]">
              {compiled.quality.totalScore}
              <span className="text-[16px] text-[var(--ink-2)]">/100</span>
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span
                  className={`border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase ${
                    compiled.quality.grade === "GUARDED"
                      ? "border-[var(--acc)] bg-[rgba(255,61,0,0.08)] text-[var(--acc)]"
                      : compiled.quality.totalScore >= 90
                        ? "border-[var(--ok)] bg-[var(--ok-bg)] text-[var(--ok)]"
                        : "border-[var(--ink)] bg-[var(--bg)] text-[var(--ink)]"
                  }`}
                >
                  {compiled.quality.grade}
                </span>
                <span className="font-mono text-[10px] uppercase text-[var(--ink-2)]">
                  Prompt Quality Autopsy
                </span>
              </div>
              <div className="num mt-0.5 font-mono text-[10px] text-[var(--ink-2)]">
                {compiled.quality.lineCount} lines · ~{compiled.quality.estimatedTokens} tokens ·
                budget ≤ {compiled.target.lineBudget}L
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyPrompt()}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 bg-[var(--acc)] px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.04em] text-white hover:bg-[var(--ink)]"
            >
              {copiedId === "main-prompt" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedId === "main-prompt" ? "Copied" : "Copy Prompt"}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPrompt}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 border border-[var(--ink)] bg-[var(--paper)] px-2.5 font-mono text-[10px] uppercase tracking-[0.04em] text-[var(--ink)] hover:bg-[var(--ink)] hover:text-[var(--paper)]"
            >
              <Download className="h-3 w-3" />
              <span>{compiled.filename}</span>
            </button>
            <button
              type="button"
              onClick={handleExportJsonBundle}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 border border-[var(--line)] bg-[var(--bg)] px-2.5 font-mono text-[10px] uppercase tracking-[0.04em] text-[var(--ink)] hover:border-[var(--ink)]"
            >
              <FileJson className="h-3 w-3" />
              <span>JSON Bundle</span>
            </button>
          </div>
        </div>

        {/* 6-Axis Score Bars */}
        <div className="mt-4 grid grid-cols-2 gap-x-5 gap-y-2.5 sm:grid-cols-3">
          {compiled.quality.axes.map((axis) => {
            const pct = Math.round((axis.score / axis.maxScore) * 100);
            const low = pct < 70;
            return (
              <div key={axis.id}>
                <div className="mb-1 flex items-center justify-between font-mono text-[9px] uppercase">
                  <span className="text-[var(--ink)]">{axis.label}</span>
                  <span className={`num ${low ? "text-[var(--acc)]" : "text-[var(--ink-2)]"}`}>
                    {axis.score}/{axis.maxScore}
                  </span>
                </div>
                <div className="h-1.5 w-full bg-[var(--bg)]">
                  <div
                    className={`h-full transition-all ${low ? "bg-[var(--acc)]" : "bg-[var(--ink)]"}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="mt-0.5 truncate font-mono text-[8px] text-[var(--ink-2)]">
                  {axis.note}
                </div>
              </div>
            );
          })}
        </div>

        {compiled.quality.warnings.length > 0 && (
          <div className="mt-3 space-y-1 border-t border-[var(--line)] pt-2.5">
            {compiled.quality.warnings.map((w, i) => (
              <div
                key={i}
                className="flex items-start gap-2 font-mono text-[10px] text-[var(--acc)]"
              >
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Monospace Dark Output Viewer */}
      <div className="dark tick bg-[var(--dark)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a3836] px-4 py-2 font-mono text-[10px] uppercase tracking-[0.05em] text-[#a6a29a]">
          <div className="flex items-center gap-2">
            <span className="inline-block h-1.5 w-1.5 bg-[var(--acc)]" />
            <span className="text-[var(--dark-ink)]">{compiled.filename}</span>
            <span>·</span>
            <span>{compiled.target.label}</span>
          </div>
          <span className="num">
            {compiled.quality.lineCount}L · ~{compiled.quality.estimatedTokens} TOK ·{" "}
            {rehydratePii ? "PII RAW" : "PII MASKED"}
          </span>
        </div>
        <pre
          aria-label={`Compiled prompt for ${compiled.target.label}`}
          className="max-h-[420px] overflow-auto whitespace-pre-wrap break-words p-4 font-mono text-[11px] leading-[1.6] text-[#ebe9e4]"
        >
          {compiled.content}
        </pre>
      </div>

      {/* 4. Perplexity-Style Chain & Drill Follow-Ups + Search Vocabulary */}
      <div className="tick bg-[var(--paper-pure)] p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--ink)]">
            <Sparkles className="h-3.5 w-3.5 text-[var(--acc)]" />
            <span>Chain &amp; Drill Follow-Up Prompts</span>
          </div>
          <span className="font-mono text-[9px] uppercase text-[var(--ink-2)]">
            1-click copy
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {compiled.followUps.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => void handleCopyFollowUp(chip.id, chip.prompt, chip.label)}
              className="group cursor-pointer border border-[var(--line)] bg-[var(--bg)] p-2.5 text-left transition-colors hover:border-[var(--acc)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-semibold text-[var(--ink)]">
                  {chip.label}
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[8px] uppercase text-[var(--acc)]">
                  {copiedId === chip.id ? (
                    <>
                      <Check className="h-2.5 w-2.5" /> Copied
                    </>
                  ) : (
                    chip.kind
                  )}
                </span>
              </div>
              <p className="mt-1 line-clamp-2 font-sans text-[11px] leading-snug text-[var(--ink-2)]">
                {chip.prompt}
              </p>
            </button>
          ))}
        </div>

        {(target === "perplexity" || mode === "discovery") && (
          <div className="mt-3 border-t border-[var(--line)] pt-2.5">
            <div className="mb-1.5 font-mono text-[9px] uppercase tracking-[0.05em] text-[var(--ink-2)]">
              Search-Ready Vocabulary (RAG Retrieval)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {compiled.searchKeywords.map((kw) => (
                <span
                  key={kw}
                  className="border border-[var(--line)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[9px] text-[var(--ink)]"
                >
                  {kw}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 5. Immutable Version History & Granular Field Diff + Safe Rollback */}
      <div className="tick bg-[var(--paper-pure)]">
        <button
          type="button"
          onClick={() => setShowVersions((v) => !v)}
          className="flex w-full cursor-pointer items-center justify-between px-4 py-3 text-left"
        >
          <div className="flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--ink)]">
            <History className="h-3.5 w-3.5 text-[var(--acc)]" />
            <span>
              Version History (v1 → v{latestVersion.version}) · {versions.length} immutable{" "}
              {versions.length === 1 ? "snapshot" : "snapshots"}
            </span>
          </div>
          {showVersions ? (
            <ChevronUp className="h-4 w-4 text-[var(--ink-2)]" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[var(--ink-2)]" />
          )}
        </button>

        {showVersions && (
          <div className="border-t border-[var(--line)] p-4">
            {/* Version Timeline Rows */}
            <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
              {[...versions].reverse().map((snap) => {
                const isLatest = snap.version === latestVersion.version;
                return (
                  <div
                    key={snap.version}
                    className={`flex flex-wrap items-center justify-between gap-2 border px-3 py-2 font-mono text-[10px] ${
                      isLatest
                        ? "border-[var(--ink)] bg-[var(--paper)]"
                        : "border-[var(--line)] bg-[var(--bg)]"
                    }`}
                  >
                    <div className="min-w-0 flex flex-wrap items-center gap-2">
                      <span className="num font-semibold text-[var(--acc)]">v{snap.version}</span>
                      <span className="truncate font-sans text-[12px] text-[var(--ink)]">
                        {snap.label}
                      </span>
                      <span className="border border-[var(--line)] px-1.5 py-0.5 text-[9px] uppercase text-[var(--ink-2)]">
                        {snap.reason.replace(/_/g, " ")}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="num text-[10px] font-semibold text-[var(--ink)]">
                        {snap.readinessScore}/100
                      </span>
                      {!isLatest && (
                        <button
                          type="button"
                          onClick={() => onRollback(snap.version)}
                          className="inline-flex cursor-pointer items-center gap-1 border border-[var(--line)] bg-[var(--paper)] px-2 py-0.5 text-[9px] uppercase text-[var(--ink)] hover:border-[var(--acc)] hover:text-[var(--acc)]"
                        >
                          <RotateCcw className="h-2.5 w-2.5" />
                          <span>Rollback</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Arbitrary Version Diff Selector (vA -> vB) */}
            {versions.length >= 2 && (
              <div className="mt-4 border-t border-[var(--line)] pt-3">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase text-[var(--ink)]">
                    <GitCompareArrows className="h-3.5 w-3.5 text-[var(--acc)]" />
                    <span>Field Diff</span>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-[10px]">
                    <select
                      aria-label="Diff from version"
                      value={effectiveFromVer}
                      onChange={(e) => setDiffFromVer(Number(e.target.value))}
                      className="border border-[var(--line)] bg-[var(--bg)] px-2 py-1 text-[10px] text-[var(--ink)]"
                    >
                      {versions.map((v) => (
                        <option key={v.version} value={v.version}>
                          v{v.version} ({v.readinessScore})
                        </option>
                      ))}
                    </select>
                    <span className="text-[var(--ink-2)]">→</span>
                    <select
                      aria-label="Diff to version"
                      value={effectiveToVer}
                      onChange={(e) => setDiffToVer(Number(e.target.value))}
                      className="border border-[var(--line)] bg-[var(--bg)] px-2 py-1 text-[10px] text-[var(--ink)]"
                    >
                      {versions.map((v) => (
                        <option key={v.version} value={v.version}>
                          v{v.version} ({v.readinessScore})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {versionDiff ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-3 font-mono text-[10px]">
                      <span
                        className={`num font-semibold ${
                          versionDiff.scoreDelta > 0
                            ? "text-[var(--ok)]"
                            : versionDiff.scoreDelta < 0
                              ? "text-[var(--acc)]"
                              : "text-[var(--ink-2)]"
                        }`}
                      >
                        Score: {versionDiff.fromScore} → {versionDiff.toScore} (
                        {versionDiff.scoreDelta >= 0 ? "+" : ""}
                        {versionDiff.scoreDelta})
                      </span>
                      <span className="num text-[var(--ink-2)]">
                        Confirmed: {versionDiff.confirmedDelta >= 0 ? "+" : ""}
                        {versionDiff.confirmedDelta}
                      </span>
                      <span className="num text-[var(--ink-2)]">
                        Conflicts: {versionDiff.conflictsDelta >= 0 ? "+" : ""}
                        {versionDiff.conflictsDelta}
                      </span>
                    </div>

                    {versionDiff.fieldDiffs.length === 0 ? (
                      <div className="font-mono text-[10px] text-[var(--ink-2)]">
                        No dimension field text changed between v{versionDiff.fromVersion} and v
                        {versionDiff.toVersion}.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {versionDiff.fieldDiffs.map((fd) => (
                          <div
                            key={fd.dim}
                            className="border border-[var(--line)] bg-[var(--bg)] p-2 font-mono text-[10px]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold uppercase text-[var(--ink)]">
                                {fd.label}
                              </span>
                              <span
                                className={`num text-[9px] uppercase ${
                                  fd.pointsDelta > 0
                                    ? "text-[var(--ok)]"
                                    : fd.pointsDelta < 0
                                      ? "text-[var(--acc)]"
                                      : "text-[var(--ink-2)]"
                                }`}
                              >
                                {fd.kind} ({fd.pointsDelta >= 0 ? "+" : ""}
                                {fd.pointsDelta} pts)
                              </span>
                            </div>
                            <div className="mt-1 line-clamp-2 text-[var(--ink-2)]">
                              <span className="text-[var(--acc)]">−</span> {fd.from}
                            </div>
                            <div className="mt-0.5 line-clamp-2 text-[var(--ink)]">
                              <span className="text-[var(--ok)]">+</span> {fd.to}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="font-mono text-[10px] text-[var(--ink-2)]">
                    Select two different versions to compare field-level deltas.
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 6. Collapsible Provider Cooldown & Health Telemetry */}
      {healthRows.length > 0 && (
        <div className="tick bg-[var(--paper-pure)]">
          <button
            type="button"
            onClick={() => setShowHealth((v) => !v)}
            className="flex w-full cursor-pointer items-center justify-between px-4 py-2.5 text-left font-mono text-[10px] uppercase tracking-[0.05em] text-[var(--ink-2)]"
          >
            <span>
              Server 7-Tier Cooldown Ledger · {activeCooldowns} cooling down
            </span>
            {showHealth ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
          {showHealth && (
            <div className="overflow-x-auto border-t border-[var(--line)] p-3">
              <table className="w-full min-w-[440px] font-mono text-[10px]">
                <thead>
                  <tr className="border-b border-[var(--line)] text-left text-[9px] uppercase text-[var(--ink-2)]">
                    <th className="py-1 pr-2">Tier</th>
                    <th className="py-1 pr-2">Model</th>
                    <th className="py-1 pr-2">OK / Err</th>
                    <th className="py-1 pr-2">Avg ms</th>
                    <th className="py-1">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {healthRows.map((row) => (
                    <tr key={row.id} className="border-b border-[var(--line)] last:border-b-0">
                      <td className="num py-1 pr-2 text-[var(--ink-2)]">T{row.tier}</td>
                      <td className="py-1 pr-2 text-[var(--ink)]">{row.id}</td>
                      <td className="num py-1 pr-2">
                        {row.successes}/{row.errors}
                      </td>
                      <td className="num py-1 pr-2 text-[var(--ink-2)]">
                        {row.avgLatencyMs > 0 ? `${row.avgLatencyMs}ms` : "—"}
                      </td>
                      <td
                        className={`py-1 uppercase ${
                          row.cooldownRemainingSec > 0 ? "text-[var(--acc)]" : "text-[var(--ok)]"
                        }`}
                      >
                        {row.cooldownRemainingSec > 0
                          ? `Cooldown ${row.cooldownRemainingSec}s (${row.lastErrorKind ?? "err"})`
                          : "Ready"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
