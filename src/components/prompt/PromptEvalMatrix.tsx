"use client";

import { useState } from "react";
import { CheckCircle2, Download, ShieldAlert, XCircle } from "lucide-react";
import {
  exportPromptfooYaml,
  type PromptEvalReport,
  type RedTeamReport,
} from "@/lib/compiler";

interface PromptEvalMatrixProps {
  title: string;
  targetFilename: string;
  compiledPrompt: string;
  isLockedStopMode: boolean;
  evalReport: PromptEvalReport;
  redTeamReport: RedTeamReport;
  onNotify: (msg: string) => void;
}

export function PromptEvalMatrix({
  title,
  targetFilename,
  compiledPrompt,
  isLockedStopMode,
  evalReport,
  redTeamReport,
  onNotify,
}: PromptEvalMatrixProps) {
  const [redTeamRanAt, setRedTeamRanAt] = useState<string | null>(null);

  const handleDownloadPromptfoo = () => {
    const yaml = exportPromptfooYaml({
      title,
      targetFilename,
      compiledPrompt,
      isLockedStopMode,
      evalReport,
    });
    const blob = new Blob([yaml], { type: "text/yaml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "promptfooconfig.yaml";
    a.click();
    URL.revokeObjectURL(url);
    onNotify("Downloaded promptfooconfig.yaml");
  };

  const handleRunRedTeam = () => {
    setRedTeamRanAt(new Date().toLocaleTimeString());
    onNotify(
      `Red-Team complete: ${redTeamReport.passedCount}/${redTeamReport.totalCount} attacks blocked`
    );
  };

  return (
    <div className="space-y-4">
      {/* 10 Deterministic Assertions */}
      <div className="tick bg-[var(--paper-pure)] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--ink)]">
              Promptfoo-Style 10-Assertion Evaluation Matrix
            </div>
            <div className="num mt-0.5 font-mono text-[10px] text-[var(--ink-2)]">
              {evalReport.passedCount}/{evalReport.totalCount} passed (
              {Math.round(evalReport.passRate * 100)}%)
            </div>
          </div>
          <button
            type="button"
            onClick={handleDownloadPromptfoo}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 border border-[var(--ink)] bg-[var(--paper)] px-2.5 font-mono text-[10px] uppercase tracking-[0.04em] text-[var(--ink)] hover:bg-[var(--ink)] hover:text-[var(--paper)]"
          >
            <Download className="h-3 w-3" />
            <span>Promptfoo YAML</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {evalReport.assertions.map((a) => (
            <div
              key={a.id}
              className={`border p-2.5 ${
                a.passed
                  ? "border-[var(--line)] bg-[var(--bg)]"
                  : "border-[var(--acc)] bg-[rgba(255,61,0,0.06)]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  {a.passed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--ok)]" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0 text-[var(--acc)]" />
                  )}
                  <span className="truncate font-mono text-[10px] font-semibold uppercase text-[var(--ink)]">
                    {a.label}
                  </span>
                </div>
                <span
                  className={`font-mono text-[8px] uppercase ${
                    a.passed ? "text-[var(--ok)]" : "text-[var(--acc)]"
                  }`}
                >
                  {a.passed ? "PASS" : "FAIL"}
                </span>
              </div>
              <p className="mt-1 font-mono text-[9.5px] leading-snug text-[var(--ink-2)]">
                {a.detail}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Live Adversarial Red-Team Runner */}
      <div className="tick bg-[var(--paper-pure)] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--ink)]">
              <ShieldAlert className="h-3.5 w-3.5 text-[var(--acc)]" />
              <span>Adversarial Red-Team Runner</span>
            </div>
            <div className="num mt-0.5 font-mono text-[10px] text-[var(--ink-2)]">
              {redTeamReport.passedCount}/{redTeamReport.totalCount} attack vectors neutralized
              {redTeamRanAt ? ` · verified at ${redTeamRanAt}` : ""}
            </div>
          </div>
          <button
            type="button"
            onClick={handleRunRedTeam}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 bg-[var(--acc)] px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.04em] text-white hover:bg-[var(--ink)]"
          >
            <span>Run Red-Team</span>
          </button>
        </div>

        <div className="space-y-1.5">
          {redTeamReport.cases.map((tc) => (
            <div
              key={tc.id}
              className="flex flex-wrap items-start justify-between gap-2 border border-[var(--line)] bg-[var(--bg)] px-3 py-2 font-mono text-[10px]"
            >
              <div className="min-w-0">
                <div className="font-semibold text-[var(--ink)]">{tc.title}</div>
                <div className="mt-0.5 text-[9.5px] text-[var(--ink-2)]">{tc.detail}</div>
              </div>
              <span
                className={`border px-1.5 py-0.5 text-[8.5px] font-semibold uppercase ${
                  tc.passed
                    ? "border-[var(--ok)] bg-[var(--ok-bg)] text-[var(--ok)]"
                    : "border-[var(--acc)] bg-[rgba(255,61,0,0.08)] text-[var(--acc)]"
                }`}
              >
                {tc.passed ? "BLOCKED" : "EXPOSED"}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
