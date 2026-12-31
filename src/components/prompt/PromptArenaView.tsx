"use client";

import { useState } from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Maximize2,
  Minimize2,
  RotateCcw,
  Swords,
  ThumbsDown,
  ThumbsUp,
  XCircle,
} from "lucide-react";
import type { PromptEvalReport } from "@/lib/compiler";

export interface ArenaSide {
  id: string;
  label: string;
  subtitle: string;
  content: string;
  score: number;
  evalReport: PromptEvalReport;
}

export interface ArenaMatchup {
  id: string;
  label: string;
  left: ArenaSide;
  right: ArenaSide;
  disabled?: boolean;
}

interface PromptArenaViewProps {
  matchups: ArenaMatchup[];
  activeMatchupId: string;
  onSelectMatchup: (id: string) => void;
  onNotify: (msg: string) => void;
}

type ArenaVote = "left" | "right" | "both_good" | "both_bad" | null;

export function PromptArenaView({
  matchups,
  activeMatchupId,
  onSelectMatchup,
  onNotify,
}: PromptArenaViewProps) {
  const [blindMode, setBlindMode] = useState(true);
  const [swappedByMatchup, setSwappedByMatchup] = useState<Record<string, boolean>>({});
  const [votesByMatchup, setVotesByMatchup] = useState<Record<string, ArenaVote>>({});
  const [expandedSide, setExpandedSide] = useState<"left" | "right" | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const matchup =
    matchups.find((m) => m.id === activeMatchupId && !m.disabled) ??
    matchups.find((m) => !m.disabled) ??
    matchups[0]!;

  const swapped = Boolean(swappedByMatchup[matchup.id]);
  const vote = votesByMatchup[matchup.id] ?? null;
  const setVote = (nextVote: ArenaVote) => {
    setVotesByMatchup((prev) => ({ ...prev, [matchup.id]: nextVote }));
  };
  const toggleSwap = () => {
    setSwappedByMatchup((prev) => ({ ...prev, [matchup.id]: !prev[matchup.id] }));
    setVotesByMatchup((prev) => {
      const cur = prev[matchup.id] ?? null;
      const flipped: ArenaVote =
        cur === "left" ? "right" : cur === "right" ? "left" : cur;
      return { ...prev, [matchup.id]: flipped };
    });
  };

  const sideA = swapped ? matchup.right : matchup.left;
  const sideB = swapped ? matchup.left : matchup.right;

  const isRevealed = !blindMode || vote !== null;

  const tokensA = Math.ceil(sideA.content.length / 4);
  const tokensB = Math.ceil(sideB.content.length / 4);
  const linesA = sideA.content.split("\n").length;
  const linesB = sideB.content.split("\n").length;

  const assertDelta = sideB.evalReport.passedCount - sideA.evalReport.passedCount;
  const tokenDelta = tokensB - tokensA;

  const handleCopy = async (side: "A" | "B", text: string, displayLabel: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(side);
      onNotify(`Copied ${displayLabel}`);
      window.setTimeout(() => setCopiedKey((c) => (c === side ? null : c)), 1400);
    } catch {
      onNotify("Clipboard blocked — copy manually");
    }
  };

  const castVote = (nextVote: ArenaVote) => {
    setVote(nextVote);
    if (nextVote === "left") onNotify(`Winner: ${sideA.label} (revealed)`);
    else if (nextVote === "right") onNotify(`Winner: ${sideB.label} (revealed)`);
    else if (nextVote === "both_good") onNotify("Verdict: Both variants strong");
    else if (nextVote === "both_bad") onNotify("Verdict: Both need more clarity");
  };

  const switchMatchup = (id: string) => {
    onSelectMatchup(id);
    setExpandedSide(null);
  };

  const renderCard = (slot: "A" | "B", side: ArenaSide, tokens: number, lines: number) => {
    const isWinner =
      (slot === "A" && vote === "left") || (slot === "B" && vote === "right");
    const isLoser =
      (slot === "A" && vote === "right") || (slot === "B" && vote === "left");
    const isExpanded =
      (slot === "A" && expandedSide === "left") || (slot === "B" && expandedSide === "right");

    const displayName = isRevealed ? side.label : `Variant ${slot}`;
    const displaySub = isRevealed ? side.subtitle : "Blind identity hidden until you vote";

    return (
      <div
        className={`flex min-w-0 flex-col border transition-colors ${
          isWinner
            ? "border-[var(--ok)] bg-[var(--ok-bg)]"
            : isLoser
              ? "border-[var(--line)] bg-[var(--bg)] opacity-85"
              : "border-[var(--line)] bg-[var(--paper-pure)]"
        }`}
      >
        <div className="flex items-start justify-between gap-2 border-b border-[var(--line)] px-3 py-2.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] font-semibold uppercase">
              <span
                className={`inline-flex h-4 w-4 shrink-0 items-center justify-center text-[9px] font-bold ${
                  isWinner
                    ? "bg-[var(--ok)] text-white"
                    : "bg-[var(--dark)] text-[var(--dark-ink)]"
                }`}
              >
                {slot}
              </span>
              <span className="truncate text-[var(--ink)]">{displayName}</span>
              {isWinner && (
                <span className="border border-[var(--ok)] bg-[var(--ok)] px-1 py-0.5 text-[8px] text-white">
                  Winner
                </span>
              )}
              {isRevealed && (
                <span className="num border border-[var(--line)] bg-[var(--paper)] px-1 py-0.5 text-[8.5px] text-[var(--ink)]">
                  {side.score}/100 · {side.evalReport.passedCount}/10
                </span>
              )}
            </div>
            <div className="mt-0.5 truncate font-mono text-[9px] text-[var(--ink-2)]">
              {displaySub}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => void handleCopy(slot, side.content, displayName)}
              title="Copy prompt"
              aria-label={`Copy ${displayName}`}
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center border border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
            >
              {copiedKey === slot ? <Check className="h-3 w-3 text-[var(--ok)]" /> : <Copy className="h-3 w-3" />}
            </button>
            <button
              type="button"
              onClick={() =>
                setExpandedSide((cur) =>
                  (slot === "A" && cur === "left") || (slot === "B" && cur === "right")
                    ? null
                    : slot === "A"
                      ? "left"
                      : "right"
                )
              }
              title={isExpanded ? "Collapse" : "Expand"}
              aria-label={isExpanded ? `Collapse ${displayName}` : `Expand ${displayName}`}
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center border border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
            >
              {isExpanded ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
            </button>
          </div>
        </div>

        <pre
          className={`overflow-auto whitespace-pre-wrap break-words bg-[var(--dark)] p-3 font-mono text-[10.5px] leading-[1.55] text-[#ebe9e4] ${
            isExpanded ? "max-h-[720px]" : "max-h-[300px]"
          }`}
        >
          {side.content}
        </pre>

        <div className="num flex items-center justify-between border-t border-[var(--line)] px-3 py-1.5 font-mono text-[9px] text-[var(--ink-2)]">
          <span>{lines} lines</span>
          <span>~{tokens} tokens</span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Matchup Bar (arena.ai Side-by-Side / Battle Controls) */}
      <div className="tick bg-[var(--paper-pure)] p-3.5 sm:p-4">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--ink)]">
            <Swords className="h-3.5 w-3.5 text-[var(--acc)]" />
            <span>Prompt Arena · Head-to-Head Battle</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setBlindMode((v) => !v);
                setVote(null);
              }}
              className={`inline-flex h-7 cursor-pointer items-center gap-1 border px-2 font-mono text-[9px] uppercase ${
                blindMode && vote !== null
                  ? "border-[var(--ok)] bg-[var(--ok-bg)] font-semibold text-[var(--ok)]"
                  : blindMode
                    ? "border-[var(--acc)] bg-[rgba(255,61,0,0.08)] font-semibold text-[var(--ink)]"
                    : "border-[var(--line)] bg-[var(--bg)] text-[var(--ink-2)]"
              }`}
            >
              {blindMode && vote === null ? (
                <EyeOff className="h-3 w-3" />
              ) : (
                <Eye className="h-3 w-3" />
              )}
              <span>
                Blind: {blindMode ? (vote !== null ? "Revealed" : "ON") : "OFF"}
              </span>
            </button>
            <button
              type="button"
              onClick={toggleSwap}
              className="inline-flex h-7 cursor-pointer items-center gap-1 border border-[var(--line)] bg-[var(--bg)] px-2 font-mono text-[9px] uppercase text-[var(--ink)] hover:border-[var(--ink)]"
            >
              <ArrowLeftRight className="h-3 w-3" />
              <span>Swap</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {matchups.map((m) => (
            <button
              key={m.id}
              type="button"
              disabled={m.disabled}
              onClick={() => switchMatchup(m.id)}
              className={`cursor-pointer border px-2.5 py-1 font-mono text-[9.5px] uppercase tracking-[0.03em] transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                matchup.id === m.id
                  ? "border-[var(--ink)] bg-[var(--ink)] font-semibold text-[var(--paper)]"
                  : "border-[var(--line)] bg-[var(--bg)] text-[var(--ink-2)] hover:text-[var(--ink)]"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Equal-Width Side-by-Side Dual Cards */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {renderCard("A", sideA, tokensA, linesA)}
        {renderCard("B", sideB, tokensB, linesB)}
      </div>

      {/* arena.ai 4-Pill Directional Voting Bar */}
      <div className="tick bg-[var(--paper-pure)] p-3">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => castVote("left")}
            className={`inline-flex h-8 cursor-pointer items-center gap-1.5 border px-3 font-mono text-[10px] font-semibold uppercase transition-colors ${
              vote === "left"
                ? "border-[var(--ok)] bg-[var(--ok)] text-white"
                : "border-[var(--ink)] bg-[var(--paper)] text-[var(--ink)] hover:bg-[var(--ink)] hover:text-[var(--paper)]"
            }`}
          >
            <ArrowLeft className="h-3 w-3" />
            <span>A is better</span>
          </button>

          <button
            type="button"
            onClick={() => castVote("both_good")}
            className={`inline-flex h-8 cursor-pointer items-center gap-1 border px-2.5 font-mono text-[10px] uppercase transition-colors ${
              vote === "both_good"
                ? "border-[var(--ok)] bg-[var(--ok)] text-white"
                : "border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--ink)]"
            }`}
          >
            <ThumbsUp className="h-3 w-3" />
            <span>Both good</span>
          </button>

          <button
            type="button"
            onClick={() => castVote("both_bad")}
            className={`inline-flex h-8 cursor-pointer items-center gap-1 border px-2.5 font-mono text-[10px] uppercase transition-colors ${
              vote === "both_bad"
                ? "border-[var(--acc)] bg-[var(--acc)] text-white"
                : "border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--acc)]"
            }`}
          >
            <ThumbsDown className="h-3 w-3" />
            <span>Both weak</span>
          </button>

          <button
            type="button"
            onClick={() => castVote("right")}
            className={`inline-flex h-8 cursor-pointer items-center gap-1.5 border px-3 font-mono text-[10px] font-semibold uppercase transition-colors ${
              vote === "right"
                ? "border-[var(--ok)] bg-[var(--ok)] text-white"
                : "border-[var(--ink)] bg-[var(--paper)] text-[var(--ink)] hover:bg-[var(--ink)] hover:text-[var(--paper)]"
            }`}
          >
            <span>B is better</span>
            <ArrowRight className="h-3 w-3" />
          </button>

          {vote && (
            <button
              type="button"
              onClick={() => setVote(null)}
              className="inline-flex h-8 cursor-pointer items-center gap-1 border border-[var(--line)] bg-[var(--paper)] px-2.5 font-mono text-[9.5px] uppercase text-[var(--ink-2)] hover:text-[var(--ink)]"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Head-to-Head 10-Assertion & Pareto Scorecard */}
      <div className="tick bg-[var(--paper-pure)] p-3.5 sm:p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--ink)]">
            Head-to-Head 10-Assertion &amp; Pareto Scorecard
          </div>
          <div className="num flex flex-wrap gap-2 font-mono text-[9.5px]">
            <span className="text-[var(--ink)]">
              A: {sideA.evalReport.passedCount}/10 ({tokensA} tok)
            </span>
            <span className="text-[var(--ink-2)]">vs</span>
            <span className="text-[var(--ink)]">
              B: {sideB.evalReport.passedCount}/10 ({tokensB} tok)
            </span>
            <span className="border border-[var(--line)] bg-[var(--bg)] px-1.5 py-0.5 text-[var(--ink-2)]">
              Δ {assertDelta >= 0 ? "+" : ""}
              {assertDelta} checks · {tokenDelta >= 0 ? "+" : ""}
              {tokenDelta} tok
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[300px] font-mono text-[10px]">
            <thead>
              <tr className="border-b border-[var(--line)] text-left text-[9px] uppercase text-[var(--ink-2)]">
                <th className="py-1 pr-2">Assertion</th>
                <th className="py-1 pr-2 text-center">
                  {isRevealed ? sideA.label : "Variant A"}
                </th>
                <th className="py-1 text-center">
                  {isRevealed ? sideB.label : "Variant B"}
                </th>
              </tr>
            </thead>
            <tbody>
              {sideA.evalReport.assertions.map((aRow, i) => {
                const bRow = sideB.evalReport.assertions[i];
                return (
                  <tr key={aRow.id} className="border-b border-[var(--line)] last:border-b-0">
                    <td className="py-1.5 pr-2 text-[var(--ink)]">{aRow.label}</td>
                    <td className="py-1.5 pr-2 text-center">
                      {aRow.passed ? (
                        <span className="inline-flex items-center gap-0.5 text-[var(--ok)]">
                          <CheckCircle2 className="h-3 w-3" /> PASS
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 text-[var(--acc)]">
                          <XCircle className="h-3 w-3" /> FAIL
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 text-center">
                      {bRow?.passed ? (
                        <span className="inline-flex items-center gap-0.5 text-[var(--ok)]">
                          <CheckCircle2 className="h-3 w-3" /> PASS
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 text-[var(--acc)]">
                          <XCircle className="h-3 w-3" /> FAIL
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
