"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, GitCompareArrows, History, RotateCcw } from "lucide-react";
import {
  computeVersionDiff,
  type BriefVersionSnapshot,
  type FirewallAudit,
} from "@/lib/firewall";

interface PromptHistoryHealthProps {
  versions: BriefVersionSnapshot[];
  healthRows: NonNullable<FirewallAudit["providerHealth"]>;
  onRollback: (targetVersion: number) => void;
}

export function PromptHistoryHealth({
  versions,
  healthRows,
  onRollback,
}: PromptHistoryHealthProps) {
  const latestVersion = versions[versions.length - 1]!;
  const [diffFromVer, setDiffFromVer] = useState<number>(versions[0]!.version);
  const [diffToVer, setDiffToVer] = useState<number | null>(null);
  const [showHealth, setShowHealth] = useState(true);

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

  const activeCooldowns = healthRows.filter((r) => r.cooldownRemainingSec > 0).length;

  return (
    <div className="space-y-4">
      <div className="tick bg-[var(--paper-pure)] p-4">
        <div className="mb-3 flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--ink)]">
          <History className="h-3.5 w-3.5 text-[var(--acc)]" />
          <span>
            Version History (v1 → v{latestVersion.version}) · {versions.length} immutable{" "}
            {versions.length === 1 ? "snapshot" : "snapshots"}
          </span>
        </div>

        <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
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
                <div className="flex min-w-0 flex-wrap items-center gap-2">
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

      {healthRows.length > 0 && (
        <div className="tick bg-[var(--paper-pure)]">
          <button
            type="button"
            onClick={() => setShowHealth((v) => !v)}
            className="flex w-full cursor-pointer items-center justify-between px-4 py-2.5 text-left font-mono text-[10px] uppercase tracking-[0.05em] text-[var(--ink-2)]"
          >
            <span>Server 7-Tier Cooldown Ledger · {activeCooldowns} cooling down</span>
            {showHealth ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
          {showHealth && (
            <div className="overflow-x-auto border-t border-[var(--line)] p-2 sm:p-3">
              <table className="w-full table-fixed font-mono text-[9.5px] sm:min-w-[420px] sm:table-auto sm:text-[10.5px]">
                <thead>
                  <tr className="border-b border-[var(--line)] text-left text-[8.5px] uppercase text-[var(--ink-2)] sm:text-[9px]">
                    <th className="w-[30px] py-1 pr-1.5 whitespace-nowrap sm:w-auto sm:pr-2">Tier</th>
                    <th className="py-1 pr-1.5 sm:pr-2">Model</th>
                    <th className="hidden py-1 pr-2 whitespace-nowrap sm:table-cell">OK / Err</th>
                    <th className="hidden py-1 pr-2 whitespace-nowrap sm:table-cell">Avg ms</th>
                    <th className="w-[64px] py-1 text-right whitespace-nowrap sm:w-auto sm:text-left">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {healthRows.map((row) => (
                    <tr key={row.id} className="border-b border-[var(--line)] last:border-b-0">
                      <td className="num py-1.5 pr-1.5 whitespace-nowrap text-[var(--ink-2)] sm:pr-2">T{row.tier}</td>
                      <td
                        title={row.id}
                        className="max-w-[140px] truncate py-1.5 pr-1.5 text-[var(--ink)] sm:max-w-none sm:pr-2"
                      >
                        {row.id}
                      </td>
                      <td className="num hidden py-1.5 pr-2 whitespace-nowrap sm:table-cell">
                        {row.successes}/{row.errors}
                      </td>
                      <td className="num hidden py-1.5 pr-2 whitespace-nowrap text-[var(--ink-2)] sm:table-cell">
                        {row.avgLatencyMs > 0 ? `${row.avgLatencyMs}ms` : "—"}
                      </td>
                      <td
                        className={`py-1.5 text-right whitespace-nowrap uppercase sm:text-left ${
                          row.cooldownRemainingSec > 0 ? "text-[var(--acc)]" : "text-[var(--ok)]"
                        }`}
                      >
                        {row.cooldownRemainingSec > 0
                          ? `CD ${row.cooldownRemainingSec}s`
                          : "Ready"}
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t border-[var(--line)] bg-[var(--bg)]">
                    <td className="num py-1.5 pr-1.5 whitespace-nowrap text-[var(--ink-2)] sm:pr-2">T7</td>
                    <td
                      title="local:deterministic-ts"
                      className="max-w-[140px] truncate py-1.5 pr-1.5 text-[var(--ink)] sm:max-w-none sm:pr-2"
                    >
                      local:deterministic-ts
                    </td>
                    <td className="num hidden py-1.5 pr-2 whitespace-nowrap text-[var(--ink-2)] sm:table-cell">∞ / 0</td>
                    <td className="num hidden py-1.5 pr-2 whitespace-nowrap text-[var(--ink-2)] sm:table-cell">&lt;15ms</td>
                    <td className="py-1.5 text-right whitespace-nowrap uppercase text-[var(--ok)] sm:text-left">Ready</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
