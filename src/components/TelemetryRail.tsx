"use client";

import { Eye, Download, ShieldCheck, ArrowLeft } from "lucide-react";
import type { BriefSession } from "@/lib/firewall/schema";

interface TelemetryRailProps {
  session: BriefSession;
  onOpenPayload: () => void;
  onOpenProof: () => void;
  onExportMarkdown: () => void;
  onNewBrief: () => void;
}

/**
 * Crisp 48px SumsLab .tr-top breadcrumb & Firewall Audit telemetry strip.
 */
export function TelemetryRail({
  session,
  onOpenPayload,
  onOpenProof,
  onExportMarkdown,
  onNewBrief,
}: TelemetryRailProps) {
  const vqrPct = Math.round(session.audit.verifiedQuoteRate * 100);

  return (
    <div className="border-b border-[var(--line)] bg-[var(--paper)]">
      <div className="mx-auto flex min-h-12 max-w-[1440px] flex-wrap items-center justify-between gap-3 px-6 py-2 lg:px-16">
        {/* Left: Breadcrumb */}
        <div className="flex min-w-0 flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-[0.05em]">
          <button
            type="button"
            onClick={onNewBrief}
            className="inline-flex cursor-pointer items-center gap-1 text-[var(--ink-2)] hover:text-[var(--acc)]"
          >
            <ArrowLeft className="h-3 w-3" />
            <span>Intake</span>
          </button>
          <span className="text-[var(--ink-3)]">/</span>
          <span className="max-w-[240px] truncate font-semibold text-[var(--ink)]">
            {session.title}
          </span>
          <span className="hidden text-[var(--ink-3)] sm:inline">/</span>
          <span className="hidden text-[var(--ink-2)] sm:inline">{session.detectedDomain}</span>
          <span className="hidden text-[var(--ink-3)] md:inline">/</span>
          <span className="hidden text-[var(--acc)] md:inline">
            {session.audit.engine === "gemini+ts"
              ? session.audit.modelUsed ?? "Gemini + TS"
              : "Heuristic TS"}
          </span>
        </div>

        {/* Center/Right: Telemetry counters + Bracketed Micro-Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden items-center gap-3 pr-2 font-mono text-[10px] uppercase tracking-[0.04em] text-[var(--ink-2)] lg:flex">
            <span className="num whitespace-nowrap">
              Quote Rate <strong className="text-[var(--ok)]">{vqrPct}%</strong>
            </span>
            <span className="num whitespace-nowrap">
              Blocked <strong className="text-[var(--ink)]">{session.audit.blockedClaims.length}</strong>
            </span>
            <span className="num whitespace-nowrap">
              Downgraded <strong className="text-[var(--ink)]">{session.audit.downgradedClaims.length}</strong>
            </span>
            <span className="num whitespace-nowrap">
              PII <strong className="text-[var(--ink)]">{session.audit.piiMaskedTokens}</strong>
            </span>
          </div>

          <button type="button" onClick={onOpenPayload} className="btn--ghost">
            <Eye className="h-3 w-3" />
            <span>[ PAYLOAD ]</span>
          </button>
          <button type="button" onClick={onOpenProof} className="btn--ghost">
            <ShieldCheck className="h-3 w-3" />
            <span>[ PROOF ]</span>
          </button>
          <button type="button" onClick={onExportMarkdown} className="btn--ghost">
            <Download className="h-3 w-3" />
            <span>[ EXPORT MD ]</span>
          </button>
        </div>
      </div>
    </div>
  );
}
