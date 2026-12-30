"use client";

import { useState } from "react";
import type { BriefDimension, ReadinessBreakdown } from "@/lib/firewall/schema";

interface DarkMatrixBandProps {
  readiness: ReadinessBreakdown;
  hoveredLiftPoints: number;
  selectedDimension: BriefDimension | null;
  onSelectDimension: (dim: BriefDimension | null) => void;
}

/**
 * SumsLab #proof-exact dark #272625 architectural Readiness Matrix Band.
 * Features giant tabular score + What-If lift preview, expandable exact formula trace,
 * center #FF3D00 connecting node, 20-cell matrix (each cell = 5 pts), and 6-dim filter strip.
 */
export function DarkMatrixBand({
  readiness,
  hoveredLiftPoints,
  selectedDimension,
  onSelectDimension,
}: DarkMatrixBandProps) {
  const [traceOpen, setTraceOpen] = useState(false);
  const [hoveredCellIdx, setHoveredCellIdx] = useState<number | null>(null);

  const totalCells = 20;
  const filledCells = Math.round(readiness.score / 5);
  const previewScore = Math.min(100, readiness.score + hoveredLiftPoints);
  const previewCells = Math.round(previewScore / 5);
  const penaltyCells = Math.min(totalCells - filledCells, Math.round(readiness.conflictPenalty / 5));

  const verdictColor =
    readiness.verdict === "READY_FOR_SIGN_OFF"
      ? "border-[#4ADE80] text-[#4ADE80]"
      : readiness.verdict === "PROCEED_WITH_CAUTION"
        ? "border-[#FBBF24] text-[#FBBF24]"
        : "border-[var(--acc)] text-[var(--acc)]";

  return (
    <section className="dark w-full border-b border-[var(--dark-line)] bg-[var(--dark)] text-[var(--dark-ink)]">
      <div className="mx-auto max-w-[1440px] px-6 py-7 lg:px-16">
        <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
          {/* Left: Giant Tabular Readiness Score + Verdict + Expandable Formula Trace */}
          <div className="lg:col-span-5">
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="num font-[family-name:var(--font-display)] text-[56px] font-normal leading-none tracking-[-0.03em] text-[var(--dark-ink)] sm:text-[64px]">
                {readiness.score}
              </span>
              <span className="num font-mono text-[16px] text-[var(--dark-2)]">/ 100</span>

              {hoveredLiftPoints > 0 && (
                <span className="num inline-flex items-center gap-1.5 border border-[var(--acc)] bg-[rgba(255,61,0,0.12)] px-2.5 py-1 font-mono text-[13px] font-semibold text-[var(--acc)]">
                  <span>→ {previewScore}</span>
                  <span className="text-[11px]">(+{hoveredLiftPoints})</span>
                </span>
              )}

              <span
                className={`border px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] ${verdictColor}`}
              >
                {readiness.verdictLabel}
              </span>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => setTraceOpen((v) => !v)}
                className="cursor-pointer font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--dark-2)] transition-colors hover:text-[var(--acc)]"
              >
                Readiness formula · exact math {traceOpen ? "↓" : "→"}
              </button>
              {readiness.conflictPenalty > 0 && (
                <span className="num font-mono text-[11px] uppercase text-[var(--acc)]">
                  −{readiness.conflictPenalty} pts conflict penalty
                </span>
              )}
            </div>

            <div className={`trace-expand ${traceOpen ? "is-open" : ""}`}>
              <div>
                <div className="mt-3 border border-[var(--dark-line)] bg-[rgba(224,222,215,0.03)] p-3 font-mono text-[11px]">
                  <div className="flex justify-between border-b border-[var(--dark-line)] pb-1.5 text-[var(--dark-2)]">
                    <span>FORMULA</span>
                    <span>R = max(0, round(Σ w·s − 15·C))</span>
                  </div>
                  <div className="flex justify-between border-b border-[var(--dark-line)] py-1.5 text-[var(--dark-ink-2)]">
                    <span>SUBTOTAL</span>
                    <span className="num">{readiness.rawSubtotal} / 100</span>
                  </div>
                  <div className="flex items-start justify-between gap-4 pt-1.5 text-[var(--acc)]">
                    <span className="shrink-0">EVALUATED</span>
                    <span className="num text-right">{readiness.formulaText}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Center: SumsLab Orange Node + Horizontal Link */}
          <div className="hidden items-center justify-center lg:col-span-1 lg:flex" aria-hidden="true">
            <div className="flex w-full items-center">
              <span className="h-[1px] flex-1 bg-[var(--dark-line)]" />
              <span className="relative h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--acc)]">
                <span className="pulse-ring absolute inset-0 rounded-full border border-[var(--acc)]" />
              </span>
              <span className="h-[1px] flex-1 bg-[var(--acc)]" />
            </div>
          </div>

          {/* Right: 20-Cell SumsLab .pf-flows Matrix + Interactive 6-Dimension Filter Strip */}
          <div className="lg:col-span-6">
            <div className="mb-2 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--dark-2)]">
              <span>20-Cell Readiness Matrix (5 pts / cell)</span>
              <span>
                {hoveredCellIdx !== null
                  ? `Cell ${hoveredCellIdx + 1}: ${(hoveredCellIdx + 1) * 5} pts threshold`
                  : `${filledCells}/20 earned${penaltyCells > 0 ? ` · ${penaltyCells} penalized` : ""}`}
              </span>
            </div>

            <div className="grid grid-cols-10 gap-1 sm:grid-cols-20">
              {Array.from({ length: totalCells }).map((_, idx) => {
                const isEarned = idx < filledCells;
                const isPreviewGain = !isEarned && hoveredLiftPoints > 0 && idx < previewCells;
                const isPenaltySlot =
                  !isEarned && !isPreviewGain && idx < filledCells + penaltyCells;

                return (
                  <div
                    key={idx}
                    onMouseEnter={() => setHoveredCellIdx(idx)}
                    onMouseLeave={() => setHoveredCellIdx(null)}
                    className={`h-5 transition-colors duration-200 ${
                      isEarned
                        ? "bg-[var(--acc)]"
                        : isPreviewGain
                          ? "border border-[var(--acc)] bg-[rgba(255,61,0,0.35)]"
                          : isPenaltySlot
                            ? "border border-[var(--dark-ink)] bg-transparent"
                            : "border border-[var(--dark-line)] bg-[rgba(224,222,215,0.03)]"
                    }`}
                    title={`${(idx + 1) * 5} pts — ${
                      isEarned
                        ? "Earned"
                        : isPreviewGain
                          ? "Preview lift on resolve"
                          : isPenaltySlot
                            ? "Blocked by conflict penalty"
                            : "Unresolved"
                    }`}
                  />
                );
              })}
            </div>

            {/* Interactive 6-Dimension Filter Strip (zero ellipsis truncation) */}
            <div className="mt-4 grid grid-cols-3 gap-1.5 xl:grid-cols-6">
              {readiness.dimensions.map((d) => {
                const isSelected = selectedDimension === d.dim;
                const shortLabel =
                  d.dim === "deliverables"
                    ? "Deliv"
                    : d.dim === "features"
                      ? "Feats"
                      : d.dim === "timeline"
                        ? "Time"
                        : d.dim === "ownership"
                          ? "Owner"
                          : d.dim === "constraints"
                            ? "Const"
                            : "D.O.D.";
                const dotColor =
                  d.state === "confirmed"
                    ? "bg-[#4ADE80]"
                    : d.state === "partial"
                      ? "bg-[#FBBF24]"
                      : d.state === "unclear"
                        ? "bg-[var(--acc)]"
                        : "bg-[var(--dark-2)]";

                return (
                  <button
                    key={d.dim}
                    type="button"
                    onClick={() => onSelectDimension(isSelected ? null : d.dim)}
                    className={`flex cursor-pointer flex-col border px-2.5 py-1.5 text-left transition-colors ${
                      isSelected
                        ? "border-[var(--acc)] bg-[rgba(255,61,0,0.14)]"
                        : "border-[var(--dark-line)] hover:border-[var(--dark-2)]"
                    }`}
                    title={`Filter triage by ${d.label} (${d.state})`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[10px] uppercase tracking-[0.04em] text-[var(--dark-2)]">
                        {shortLabel}
                      </span>
                      <span className={`h-1.5 w-1.5 shrink-0 ${dotColor}`} />
                    </div>
                    <div className="num mt-0.5 font-mono text-[11px] font-semibold text-[var(--dark-ink)]">
                      {d.points}
                      <span className="text-[var(--dark-2)] font-normal">/{d.maxPoints}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
