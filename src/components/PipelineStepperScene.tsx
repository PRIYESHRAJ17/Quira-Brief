"use client";

import { useEffect, useRef, useState } from "react";

interface PipelineStepItem {
  id: string;
  label: string;
  desc: string;
}

const STEPS: PipelineStepItem[] = [
  {
    id: "scrub",
    label: "Scrub",
    desc: "Mask emails, phones & URLs locally before anything leaves your browser.",
  },
  {
    id: "scan",
    label: "Scan",
    desc: "Flag 118 EN + Hinglish vague words and 15 hidden traps in under 2 ms.",
  },
  {
    id: "mine",
    label: "Mine",
    desc: "Agent A extracts strictly quoted literal facts fenced inside XML tags.",
  },
  {
    id: "skeptic",
    label: "Skeptic",
    desc: "Agent B hunts Quote A vs Quote B clashes and drafts quick replies.",
  },
  {
    id: "verify",
    label: "Verify",
    desc: "Stage 3 TS Firewall blocks fake quotes, downgrades vague overlaps & locks TBC.",
  },
];

// Each dot sits at the left edge of its column in a 5-column equal grid:
// column i left edge = i * 20% of the track width
const STEP_ANCHORS = [0, 20, 40, 60, 80];

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/**
 * Exact SumsLab #sheets scroll-advancing 5-step horizontal progress rail.
 * - Horizontal line + nodes sit strictly ABOVE all text (ZERO line-to-text collision).
 * - Orange #FF3D00 progress bar glides continuously left-to-right on scroll,
 *   extending cleanly ahead of the current active 16px orange dot toward the next grey dot.
 * - Unreached columns stay muted #7F7D7B until the orange line reaches their anchor.
 */
export function PipelineStepperScene() {
  const sceneRef = useRef<HTMLElement | null>(null);
  const [fillPct, setFillPct] = useState(0);
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    let rafId = 0;

    const compute = () => {
      const el = sceneRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const avail = (window.innerHeight || 900) - 56;
      const range = Math.max(1, rect.height - avail);
      const p = clamp((-rect.top + 56) / range);

      // Map scroll progress p in [0.06, 0.92] smoothly -> [0%, 100%] bar fill
      const line = clamp((p - 0.06) / 0.86) * 100;
      setFillPct(line);

      // Active node is the furthest step whose anchor the advancing orange bar has crossed
      let idx = 0;
      for (let i = 0; i < STEP_ANCHORS.length; i++) {
        if (line >= STEP_ANCHORS[i]! - 0.5) idx = i;
      }
      setActiveIdx(idx);
      rafId = 0;
    };

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(compute);
    };

    compute();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  const handleJumpStep = (stepIdx: number) => {
    const el = sceneRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const topY = rect.top + window.scrollY - 56;
    const avail = (window.innerHeight || 900) - 56;
    const range = Math.max(1, rect.height - avail);
    // Position bar smoothly past the clicked step dot (e.g. +8% ahead like Image 2)
    const targetPct = Math.min(100, STEP_ANCHORS[stepIdx]! + (stepIdx === 4 ? 20 : 8));
    const targetP = 0.06 + (targetPct / 100) * 0.86;
    window.scrollTo({ top: topY + targetP * range, behavior: "smooth" });
  };

  return (
    <section
      id="pipeline"
      ref={sceneRef}
      className="relative border-b border-[var(--line)] bg-[var(--bg)] lg:min-h-[240vh]"
      aria-label="5-Stage Zero-Invention Pipeline"
    >
      <div className="lg:sticky lg:top-14 lg:flex lg:min-h-[calc(100vh-56px)] lg:items-center">
        <div className="mx-auto w-full max-w-[1440px] px-6 py-20 lg:px-16 lg:py-16">
          {/* Top Editorial Header */}
          <div className="mb-12 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--ink-2)]">
                03 / Five-Stage Convergence
              </div>
              <h2 className="mt-2 font-[family-name:var(--font-display)] text-[38px] font-normal leading-[0.98] tracking-[-0.022em] text-[var(--ink)] sm:text-[56px]">
                Quira starts<br />where guesswork stops<span className="text-[var(--acc)]">.</span>
              </h2>
            </div>
            <div className="lg:col-span-4 lg:col-start-9">
              <p className="lead-bar text-[14px] leading-relaxed text-[var(--ink-2)]">
                Generic LLMs summarize and invent defaults. Watch every raw message advance through
                five deterministic and dual-agent gates.
              </p>
            </div>
          </div>

          {/* Minimalist Convergence Visual (5 fragmented sources -> 1 verified core) */}
          <div className="mb-14 hidden items-center justify-center lg:flex" aria-hidden="true">
            <svg viewBox="0 0 1120 156" className="h-[156px] w-full max-w-[1120px] overflow-visible">
              {STEPS.map((s, i) => {
                const startX = 112 + i * 224;
                const lit = i <= activeIdx;
                return (
                  <g key={s.id}>
                    <path
                      d={`M ${startX} 16 C ${startX} 86, 560 54, 560 122`}
                      fill="none"
                      stroke={lit ? "#FF3D00" : "rgba(39,38,37,0.16)"}
                      strokeWidth={lit ? 1.5 : 1}
                      style={{ transition: "stroke 0.35s ease, stroke-width 0.35s ease" }}
                    />
                    <rect
                      x={startX - 5}
                      y={11}
                      width="10"
                      height="10"
                      fill={lit ? "#FF3D00" : "#EFEEEA"}
                      stroke={lit ? "#FF3D00" : "#B1AFAB"}
                      strokeWidth="1.2"
                      style={{ transition: "fill 0.3s ease, stroke 0.3s ease" }}
                    />
                    <text
                      x={startX}
                      y={4}
                      textAnchor="middle"
                      fontSize="9"
                      fill={lit ? "#272625" : "#7F7D7B"}
                      fontFamily="var(--font-jetbrains-mono), monospace"
                    >
                      0{i + 1} · {s.label.toUpperCase()}
                    </text>
                  </g>
                );
              })}

              {/* Central Verified Core Cube */}
              <polygon
                points="560,104 584,118 560,132 536,118"
                fill="#EFEEEA"
                stroke="#272625"
                strokeWidth="1.1"
              />
              <polygon
                points="536,118 560,132 560,152 536,138"
                fill="#FF3D00"
                stroke="#272625"
                strokeWidth="1.1"
              />
              <polygon
                points="584,118 560,132 560,152 584,138"
                fill="#6A6966"
                stroke="#272625"
                strokeWidth="1.1"
              />
            </svg>
          </div>

          {/* Exact SumsLab Image-2 Progress Rail (Desktop 5-col grid — line strictly ABOVE text!) */}
          <div className="hidden lg:block">
            {/* Horizontal Track + Nodes Row (gap-0 so column left edges are exact 0/20/40/60/80%) */}
            <div className="relative mb-7 grid h-5 grid-cols-5">
              {/* Full-width grey base line */}
              <div
                className="pointer-events-none absolute left-0 right-0 top-1/2 h-[1.5px] -translate-y-1/2 bg-[var(--ink-3s)]"
                aria-hidden="true"
              />
              {/* Live scroll-advancing #FF3D00 progress line */}
              <div
                className="pointer-events-none absolute left-0 top-1/2 h-[1.5px] -translate-y-1/2 bg-[var(--acc)]"
                style={{ width: `${fillPct}%` }}
                aria-hidden="true"
              />

              {/* 5 Dots seated directly on the rail, pixel-flush over column i left edge */}
              {STEPS.map((s, i) => {
                const isActive = i === activeIdx;
                const isReached = i < activeIdx;
                const dotSize = isActive ? 16 : 8;
                return (
                  <div key={s.id} className="relative flex items-center">
                    <span
                      className="relative z-10 inline-block rounded-full transition-all duration-200"
                      style={{
                        width: `${dotSize}px`,
                        height: `${dotSize}px`,
                        marginLeft: isActive ? "-8px" : "-4px",
                        backgroundColor: isActive || isReached ? "var(--acc)" : "var(--ink-3s)",
                      }}
                    />
                  </div>
                );
              })}
            </div>

            {/* 5-Column Labels Row strictly BELOW the rail (exact same 20% column math!) */}
            <div className="grid grid-cols-5">
              {STEPS.map((s, i) => {
                const isReached = i <= activeIdx;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleJumpStep(i)}
                    className={`group flex flex-col text-left focus:outline-none ${
                      i < 4 ? "pr-6" : ""
                    }`}
                  >
                    <span
                      className="font-[family-name:var(--font-display)] text-[28px] font-normal leading-[1.1] tracking-[-0.015em] transition-colors duration-300"
                      style={{ color: isReached ? "var(--ink)" : "var(--ink-off)" }}
                    >
                      {s.label}
                    </span>
                    <span
                      className="mt-3 max-w-[230px] font-sans text-[14px] font-normal leading-[1.5] transition-colors duration-300"
                      style={{ color: isReached ? "var(--ink-2)" : "var(--ink-off)" }}
                    >
                      {s.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Clean Mobile/Tablet Fallback (< lg) — zero collision */}
          <div className="space-y-4 lg:hidden">
            {STEPS.map((s, i) => (
              <div key={s.id} className="flex items-start gap-4 border-l-2 border-[var(--acc)] pl-4">
                <span className="num pt-1 font-mono text-[11px] font-semibold text-[var(--acc)]">
                  0{i + 1}
                </span>
                <div>
                  <div className="font-[family-name:var(--font-display)] text-[22px] text-[var(--ink)]">
                    {s.label}
                  </div>
                  <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--ink-2)]">{s.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
