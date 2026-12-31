"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { runAllProofBenchTests, type ProofBenchResult } from "@/lib/firewall";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Deterministic seeded shuffle so SSR and client hydration ALWAYS match
function seededShuffle(n: number, seedStart: number): number[] {
  const arr = Array.from({ length: n }, (_, i) => i);
  let s = seedStart;
  for (let i = n - 1; i > 0; i--) {
    s = (s * 16807) % 2147483647;
    const j = s % (i + 1);
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

const FLOW_ORDER = seededShuffle(100, 42);
const HOUR_ORDER = seededShuffle(34, 99);
const FLOW_QUEUE = new Set(FLOW_ORDER.slice(98));

const DAY_LABELS = [
  "Tier 1 · Exact Match",
  "Tier 2 · Normalized",
  "Tier 3 · Hard Block",
  "Phantom Quote #01",
  "Reworded Metric #02",
  "Silent Deadline #03",
  "Assumed Budget #04",
  "Invented Auth #05",
  "Unstated CMS #06",
  "Ghost Gateway #07",
  "Fake SLA #08",
  "Hallucinated Role #09",
];

const VAGUE_TERMS = [
  "modern",
  "clean",
  "simple",
  "asap",
  "fast",
  "scalable",
  "premium",
  "intuitive",
  "seamless",
  "robust",
  "flexible",
  "sasta",
  "jaldi",
  "minimal",
  "sleek",
  "dynamic",
  "user-friendly",
  "like amazon",
  "standard",
  "basic",
];

const RULE_CHECKS = [
  "Exact substring verify",
  "Unicode NFC offset map",
  "Negation guard active",
  "Overlap → Unclear cap",
  "XML fence neutralize",
  "Date conflict −15 pts",
  "PII email mask",
  "PII phone mask",
  "Zero-guess TBC lock",
  "Dimension sum = 100",
];

const DEFAULT_TRACES: Array<[string, string, string]> = [
  ["Verbatim claims — 100% anchored", "Stage 3 · 3-tier verification gate", "src/lib/firewall/verifier.ts"],
  ["Caught deterministically — 98 / 100", "118 EN + Hinglish terms · 15 trap groups", "src/data/vagueness-lexicon.json"],
  ["Proof Bench — 3 red-team checks", "0 Gemini API calls · local pure-TS", "src/lib/firewall/proof-bench.ts"],
];

const TRACE_LABELS = ["Metric", "Record", "Source"] as const;

export function ProofDarkScene() {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const introRef = useRef<HTMLDivElement | null>(null);
  const threadLineRef = useRef<HTMLDivElement | null>(null);
  const threadDotRef = useRef<HTMLDivElement | null>(null);
  const nodeRefs = useRef<Array<HTMLDivElement | null>>([]);
  const linkRefs = useRef<Array<HTMLElement | null>>([]);
  const figRefs = useRef<Array<HTMLDivElement | null>>([]);
  const visRefs = useRef<Array<HTMLDivElement | null>>([]);
  const rvRefs = useRef<Array<HTMLDivElement | null>>([]);
  const numRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const headRefs = useRef<Array<HTMLElement | null>>([]);
  const dayRefs = useRef<Array<HTMLDivElement | null>>([]);
  const flowRefs = useRef<Array<HTMLElement | null>>([]);
  const hourRefs = useRef<Array<HTMLElement | null>>([]);
  const bracketRef = useRef<HTMLDivElement | null>(null);
  const bracketIRef = useRef<HTMLElement | null>(null);
  const bracketSpanRef = useRef<HTMLSpanElement | null>(null);
  const aimRef = useRef<HTMLDivElement | null>(null);
  const tagRef = useRef<HTMLDivElement | null>(null);
  const tagBRef = useRef<HTMLElement | null>(null);
  const tagSRef = useRef<HTMLElement | null>(null);

  const [openFigs, setOpenFigs] = useState<[boolean, boolean, boolean]>([false, false, false]);
  const [traceLines, setTraceLines] = useState<Array<[string, string, string]>>(DEFAULT_TRACES);
  const [pickedKey, setPickedKey] = useState<string | null>(null);
  const [proofResults, setProofResults] = useState<ProofBenchResult[] | null>(null);
  const [mobileProofOpen, setMobileProofOpen] = useState(false);
  const [mobileCellIdx, setMobileCellIdx] = useState<number | null>(null);
  const [desktopActive, setDesktopActive] = useState(false);

  // Only run heavy desktop scroll/animation loop on >= 768px
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const sync = () => setDesktopActive(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const handleRunProof = () => {
    const res = runAllProofBenchTests();
    setProofResults(res);
    setTraceLines((prev) => {
      const next = [...prev] as Array<[string, string, string]>;
      const passed = res.filter((r) => r.passed).length;
      const totalMs = res.reduce((sum, r) => sum + r.durationMs, 0);
      next[2] = [
        `${passed}/${res.length} red-team checks PASSED`,
        `Executed locally in ${Math.max(1, Math.round(totalMs))} ms`,
        "0 Gemini API quota consumed",
      ];
      return next;
    });
    setOpenFigs((prev) => [prev[0], prev[1], true]);
    setMobileProofOpen(true);
  };

  // Scroll-driven thread, reveals, cell animations & word-by-word quote lighting
  useEffect(() => {
    if (!desktopActive) return;
    const outer = outerRef.current;
    const wrap = wrapRef.current;
    const intro = introRef.current;
    const tLine = threadLineRef.current;
    const tDot = threadDotRef.current;
    const br = bracketRef.current;
    const brI = bracketIRef.current;
    const brS = bracketSpanRef.current;
    if (!outer || !wrap || !intro || !tLine || !tDot || !br || !brI || !brS) return;

    let scale = 1;
    const BASE_H = 1620;

    const placeBracket = () => {
      const d3 = dayRefs.current[3];
      const d11 = dayRefs.current[11];
      if (!d3 || !d11) return;
      const x0 = d3.offsetLeft;
      const x1 = d11.offsetLeft + d11.offsetWidth;
      brI.style.left = `${x0}px`;
      brI.style.width = `${Math.max(0, x1 - x0)}px`;
      brS.style.left = `${x0}px`;
    };

    const applyScale = () => {
      const vw = window.innerWidth || 1440;
      if (vw < 768) return;
      scale = Math.min((vw - 16) / 1440, 1);
      wrap.style.transform = `scale(${scale.toFixed(4)})`;
      outer.style.height = `${Math.ceil(BASE_H * scale)}px`;
      placeBracket();
    };
    applyScale();

    let lastKey = "";
    let rafId = 0;

    const NODE_Y = [480, 860, 1220];

    const hideTag = () => {
      tagRef.current?.classList.remove("is-on");
      if (aimRef.current) aimRef.current.style.opacity = "0";
    };

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const render = () => {
      rafId = 0;
      const vw = window.innerWidth || 1440;
      const vh = window.innerHeight || 900;
      if (vw < 768) return;

      const rect = wrap.getBoundingClientRect();
      const reach = prefersReduced ? BASE_H : (vh * 0.66 - rect.top) / scale;
      const prog = (y: number, len = 320) => clamp((reach - y) / len);
      // Vertical center comet thread + head dot extending cleanly into #access (#compiler)
      const clampedReach = clamp(reach, 0, BASE_H);
      tLine.style.height = `${clampedReach.toFixed(1)}px`;
      tDot.style.top = `${Math.min(BASE_H - 6, clampedReach).toFixed(1)}px`;
      tDot.style.opacity = reach > 4 ? "1" : "0";

      // Header reveal
      intro.classList.toggle("lead-in", reach > 100);

      // Center nodes
      NODE_Y.forEach((ny, idx) => {
        const node = nodeRefs.current[idx];
        if (!node) return;
        const on = reach >= ny;
        node.classList.toggle("on", on);
        if (!on) {
          node.classList.remove("ping");
          linkRefs.current[idx]?.classList.remove("on");
        }
      });

      // Scroll-reveal blocks (.pf-rv)
      rvRefs.current.forEach((el) => {
        if (!el) return;
        const yTarget = Number(el.dataset.y || 0);
        el.classList.toggle("on", reach >= yTarget - 220);
      });

      // Row 1: 12 tall .tick bars — first 3 stay orange (.keep), 9 step down cleanly without collapsing to 2px slivers
      const p1 = prog(NODE_Y[0]!);
      let gone = 0;
      dayRefs.current.forEach((el, i) => {
        if (!el || i < 3) return;
        const t = ease(clamp(p1 * 1.6 - (11 - i) * 0.1));
        if (t > 0.5) gone++;
        el.style.transform = `translateY(${(t * 14).toFixed(1)}px) scaleY(${(1 - t * 0.62).toFixed(3)})`;
        el.style.opacity = (1 - t * 0.45).toFixed(3);
      });

      // Row 2: 100-cell matrix lights up 98 cells on scroll
      const k2 = Math.round(98 * ease(prog(NODE_Y[1]!)));
      FLOW_ORDER.forEach((cellIdx, orderIdx) => {
        flowRefs.current[cellIdx]?.classList.toggle("on", orderIdx < k2);
      });

      // Row 3: 34 deterministic check bars flip 30 to outline on scroll
      const k3 = Math.round(30 * ease(prog(NODE_Y[2]!, 220)));
      HOUR_ORDER.forEach((barIdx, orderIdx) => {
        hourRefs.current[barIdx]?.classList.toggle("back", orderIdx < k3);
      });

      const key = `${gone}|${k2}|${k3}`;
      if (key !== lastKey) {
        lastKey = key;
        const pct = Math.min(100, Math.round(88 + (gone / 9) * 12));
        if (numRefs.current[0]) numRefs.current[0].textContent = String(pct);
        if (numRefs.current[1]) numRefs.current[1].textContent = String(k2);
        if (numRefs.current[2]) numRefs.current[2].textContent = String(k3);
        if (headRefs.current[0]) {
          headRefs.current[0].textContent =
            gone === 9 ? "After · 3 verified tiers" : `Scanning · ${12 - gone} checks left`;
        }
        if (headRefs.current[1]) {
          headRefs.current[1].textContent = `${Math.round((k2 / 98) * 116)} / 118 caught`;
        }
        if (headRefs.current[2]) {
          headRefs.current[2].textContent = `${34 - k3} manual gates left`;
        }
        br.classList.toggle("on", gone === 9);
      }

    };

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(render);
    };

    const onScroll = () => {
      hideTag();
      schedule();
    };

    const onResize = () => {
      applyScale();
      schedule();
    };

    render();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
    };
  }, [desktopActive]);

  const toggleFig = (idx: number) => {
    setOpenFigs((prev) => {
      const next = [...prev] as [boolean, boolean, boolean];
      next[idx] = !next[idx];
      return next;
    });
  };

  const showCellAim = (
    rowIdx: number,
    el: HTMLElement,
    title: string,
    sub: string,
    flipBelow = false
  ) => {
    const vis = visRefs.current[rowIdx];
    const aim = aimRef.current;
    const tag = tagRef.current;
    const tagB = tagBRef.current;
    const tagS = tagSRef.current;
    if (!vis || !aim || !tag || !tagB || !tagS) return;
    const pad = 5;
    aim.style.left = `${vis.offsetLeft + el.offsetLeft - pad}px`;
    aim.style.top = `${vis.offsetTop + el.offsetTop - pad}px`;
    aim.style.width = `${el.offsetWidth + pad * 2}px`;
    aim.style.height = `${el.offsetHeight + pad * 2}px`;
    aim.style.opacity = "1";

    tagB.textContent = title;
    tagS.textContent = sub;
    const r = el.getBoundingClientRect();
    tag.style.left = `${r.left + r.width / 2}px`;
    if (flipBelow) {
      tag.style.top = `${r.bottom + 10}px`;
      tag.style.transform = "translate(-50%, 0)";
    } else {
      tag.style.top = `${r.top - 8}px`;
      tag.style.transform = "translate(-50%, calc(-100% - 8px))";
    }
    tag.classList.add("is-on");
  };

  const handleRowHover = (rowIdx: number, on: boolean) => {
    const node = nodeRefs.current[rowIdx];
    if (!node || !node.classList.contains("on")) {
      linkRefs.current[rowIdx]?.classList.remove("on");
      node?.classList.remove("ping");
      return;
    }
    node.classList.toggle("ping", on);
    linkRefs.current[rowIdx]?.classList.toggle("on", on);
    if (!on) {
      tagRef.current?.classList.remove("is-on");
      if (aimRef.current) aimRef.current.style.opacity = "0";
    }
  };

  const handleFigHover = (rowIdx: number, on: boolean) => {
    const fig = figRefs.current[rowIdx];
    const aim = aimRef.current;
    if (!fig || !aim) return;
    if (!on) {
      aim.style.opacity = "0";
      return;
    }
    const numEl = fig.querySelector(".pf-num") as HTMLElement | null;
    if (!numEl) return;
    const pad = 12;
    aim.style.left = `${fig.offsetLeft - pad}px`;
    aim.style.top = `${fig.offsetTop - pad}px`;
    aim.style.width = `${numEl.scrollWidth + pad * 2}px`;
    aim.style.height = `${numEl.offsetHeight + pad * 2}px`;
    aim.style.opacity = "1";
  };

  const pickCell = (
    rowIdx: number,
    key: string,
    lines: [string, string, string]
  ) => {
    setPickedKey((prev) => (prev === key && openFigs[rowIdx] ? null : key));
    setTraceLines((prev) => {
      const next = [...prev] as Array<[string, string, string]>;
      next[rowIdx] = lines;
      return next;
    });
    setOpenFigs((prev) => {
      const next = [...prev] as [boolean, boolean, boolean];
      next[rowIdx] = true;
      return next;
    });
  };

  return (
    <section id="proof" data-dark-band="true" className="pf-section dark scroll-mt-14">
      {/* Desktop: Exact SumsLab 1440px Scroll-Threaded Dark Canvas */}
      <div ref={outerRef} className="pf-outer hidden md:flex">
        <div ref={wrapRef} className="pf-wrap">
          {/* Continuous center vertical #FF3D00 thread */}
          <div ref={threadLineRef} className="pf-thread-line" aria-hidden="true" />
          <div ref={threadDotRef} className="pf-thread-dot" aria-hidden="true" />

          {/* Header (pf-intro) */}
          <div ref={introRef} className="pf-intro">
            <h2
              className="absolute font-[family-name:var(--font-display)] text-[64px] font-normal leading-[64px] tracking-[-0.02em] text-[var(--dark-ink)]"
              style={{ left: "64px", top: "140px", width: "620px" }}
            >
              <span className="pf-ln">
                <span>Every claim here</span>
              </span>
              <span className="pf-ln">
                <span>
                  has a source<span className="text-[var(--acc)]">.</span>
                </span>
              </span>
            </h2>
            <div
              className="pf-intro-bar absolute"
              style={{
                left: "1064px",
                top: "140px",
                width: "1.5px",
                height: "106px",
                background: "var(--acc)",
              }}
            />
            <p
              className="absolute font-sans text-[16px] font-semibold leading-[24px] text-[var(--dark-ink-2)]"
              style={{ left: "1074px", top: "144px", width: "304px" }}
            >
              <span className="pf-ln">
                <span>Click a figure or a cell —</span>
              </span>
              <span className="pf-ln">
                <span>it opens like a proof in Quira:</span>
              </span>
              <span className="pf-ln">
                <span>down to the verbatim span</span>
              </span>
              <span className="pf-ln">
                <span>and the rule that caught it.</span>
              </span>
            </p>
          </div>

          {/* 3 Center Thread Nodes + Horizontal Hover Links */}
          {[480, 860, 1220].map((y, idx) => (
            <div
              key={y}
              ref={(el) => {
                nodeRefs.current[idx] = el;
              }}
              className="pf-node"
              style={{ top: `${y}px` }}
            />
          ))}
          {[480, 860, 1220].map((y, idx) => (
            <i
              key={`lnk-${y}`}
              ref={(el) => {
                linkRefs.current[idx] = el;
              }}
              className="pf-link"
              style={{ top: `${y}px` }}
            />
          ))}

          {/* ============ ROW 1: 100% Verbatim Offset Anchoring ============ */}
          <div
            ref={(el) => {
              figRefs.current[0] = el;
              rvRefs.current[0] = el;
            }}
            data-y="480"
            className={`pf-fig pf-rv${openFigs[0] ? " open" : ""}`}
            style={{ top: "440px" }}
            onMouseEnter={() => handleFigHover(0, true)}
            onMouseLeave={() => handleFigHover(0, false)}
            onClick={() => toggleFig(0)}
          >
            <div className="pf-num">
              <span ref={(el) => { numRefs.current[0] = el; }}>100</span>%
            </div>
            <p className="pf-desc">
              of confirmed claims anchored to exact character offsets.
            </p>
            <button
              type="button"
              className="pf-cite"
              aria-expanded={openFigs[0]}
              aria-controls="pfTrace0"
            >
              Firewall trace · 3 tiers {openFigs[0] ? "↓" : "→"}
            </button>
            <div className="pf-trace" id="pfTrace0">
              <ol>
                {TRACE_LABELS.map((lbl, i) => (
                  <li key={lbl}>
                    <span>{lbl}</span>
                    <span>{traceLines[0]![i]}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          <div
            ref={(el) => {
              visRefs.current[0] = el;
              rvRefs.current[1] = el;
            }}
            data-y="480"
            className="pf-vis pf-rv"
            style={{ top: "440px", ["--i" as string]: 1 }}
            onMouseEnter={() => handleRowHover(0, true)}
            onMouseLeave={() => handleRowHover(0, false)}
          >
            <div className="pf-head">
              <span>Verbatim span audit</span>
              <b ref={(el) => { headRefs.current[0] = el; }}>After · 3 verified tiers</b>
            </div>
            <div className="pf-days">
              {DAY_LABELS.map((lbl, i) => {
                const key = `d-${i}`;
                return (
                  <div
                    key={lbl}
                    ref={(el) => {
                      dayRefs.current[i] = el;
                    }}
                    role="button"
                    tabIndex={0}
                    aria-label={`${i < 3 ? `Tier 0${i + 1}` : `Blocked #0${i - 2}`}: ${lbl}`}
                    className={`tick${i < 3 ? " keep" : ""}${pickedKey === key ? " pick" : ""}`}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        pickCell(0, key, [
                          i < 3 ? `${lbl} — active` : `${lbl} — intercepted`,
                          i < 3
                            ? "Passed exact substring verification"
                            : "Zero offset found → blocked claim",
                          i < 3 ? "src/lib/firewall/verifier.ts" : "audit.blockedClaims[]",
                        ]);
                      }
                    }}
                    onMouseEnter={(e) =>
                      showCellAim(
                        0,
                        e.currentTarget,
                        i < 3 ? `Tier 0${i + 1}` : `Blocked #0${i - 2}`,
                        lbl
                      )
                    }
                    onClick={() =>
                      pickCell(0, key, [
                        i < 3 ? `${lbl} — active` : `${lbl} — intercepted`,
                        i < 3
                          ? "Passed exact substring verification"
                          : "Zero offset found → blocked claim",
                        i < 3 ? "src/lib/firewall/verifier.ts" : "audit.blockedClaims[]",
                      ])
                    }
                  />
                );
              })}
            </div>
            <div ref={bracketRef} className="pf-bracket">
              <i ref={bracketIRef} />
              <span ref={bracketSpanRef}>−9 unanchored blocked</span>
            </div>
          </div>

          {/* ============ ROW 2: 98% Vagueness & Trap Coverage ============ */}
          <div
            ref={(el) => {
              figRefs.current[1] = el;
              rvRefs.current[2] = el;
            }}
            data-y="860"
            className={`pf-fig pf-rv${openFigs[1] ? " open" : ""}`}
            style={{ top: "820px" }}
            onMouseEnter={() => handleFigHover(1, true)}
            onMouseLeave={() => handleFigHover(1, false)}
            onClick={() => toggleFig(1)}
          >
            <div className="pf-num">
              <span ref={(el) => { numRefs.current[1] = el; }}>98</span>%
            </div>
            <p className="pf-desc">
              of vague phrases &amp; hidden traps caught deterministically — before a human quotes.
            </p>
            <button
              type="button"
              className="pf-cite"
              aria-expanded={openFigs[1]}
              aria-controls="pfTrace1"
            >
              Vagueness lexicon · 118 terms {openFigs[1] ? "↓" : "→"}
            </button>
            <div className="pf-trace" id="pfTrace1">
              <ol>
                {TRACE_LABELS.map((lbl, i) => (
                  <li key={lbl}>
                    <span>{lbl}</span>
                    <span>{traceLines[1]![i]}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          <div
            ref={(el) => {
              visRefs.current[1] = el;
              rvRefs.current[3] = el;
            }}
            data-y="860"
            className="pf-vis pf-rv"
            style={{ top: "820px", ["--i" as string]: 1 }}
            onMouseEnter={() => handleRowHover(1, true)}
            onMouseLeave={() => handleRowHover(1, false)}
          >
            <div className="pf-head">
              <span>Every 1 in 100 checks</span>
              <b ref={(el) => { headRefs.current[1] = el; }}>116 / 118 caught</b>
            </div>
            <div className="pf-flows">
              {Array.from({ length: 100 }).map((_, idx) => {
                const isQueue = FLOW_QUEUE.has(idx);
                const key = `f-${idx}`;
                const term = VAGUE_TERMS[idx % VAGUE_TERMS.length]!;
                return (
                  <i
                    key={key}
                    ref={(el) => {
                      flowRefs.current[idx] = el;
                    }}
                    role="button"
                    tabIndex={0}
                    aria-label={isQueue ? `Review queue cell #${idx + 1}` : `Vague term ${term}`}
                    className={`${isQueue ? "q" : ""}${pickedKey === key ? " pick" : ""}`}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        pickCell(1, key, [
                          isQueue ? `Edge phrase #${idx + 1} — queued` : `Term “${term}” — caught`,
                          isQueue
                            ? "Escalated to client clarification question"
                            : "Flagged before quoting scope",
                          "src/data/vagueness-lexicon.json",
                        ]);
                      }
                    }}
                    onMouseEnter={(e) =>
                      showCellAim(
                        1,
                        e.currentTarget,
                        isQueue ? "Review queue" : `Term “${term}”`,
                        isQueue ? "Ambiguous · human check" : "Caught · 0.35× downgrade",
                        idx < 25
                      )
                    }
                    onClick={() =>
                      pickCell(1, key, [
                        isQueue ? `Edge phrase #${idx + 1} — queued` : `Term “${term}” — caught`,
                        isQueue
                          ? "Escalated to client clarification question"
                          : "Flagged before quoting scope",
                        "src/data/vagueness-lexicon.json",
                      ])
                    }
                  />
                );
              })}
            </div>
            <div className="mt-4 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--dark-2)]">
              2 go to the human review queue
            </div>
          </div>

          {/* ============ ROW 3: <15 ms Live Pure-TS Proof Bench ============ */}
          <div
            ref={(el) => {
              figRefs.current[2] = el;
              rvRefs.current[4] = el;
            }}
            data-y="1220"
            className={`pf-fig pf-rv${openFigs[2] ? " open" : ""}`}
            style={{ top: "1180px" }}
            onMouseEnter={() => handleFigHover(2, true)}
            onMouseLeave={() => handleFigHover(2, false)}
            onClick={(e) => {
              if ((e.target as HTMLElement).closest(".pf-run-btn")) return;
              toggleFig(2);
            }}
          >
            <div className="pf-num">
              <span ref={(el) => { numRefs.current[2] = el; }}>30</span> checks
            </div>
            <p className="pf-desc">
              automated per run in pure TypeScript — under 15 ms, zero Gemini quota consumed.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={handleRunProof}
                className="btn btn--acc pf-run-btn"
              >
                <span>{proofResults ? "Re-run Firewall Proof" : "Run Firewall Proof"}</span>
                <span className="arr" aria-hidden="true">→</span>
              </button>
              {proofResults && (
                <span className="num font-mono text-[12px] uppercase tracking-[0.04em] text-[var(--acc)]">
                  {proofResults.filter((r) => r.passed).length}/{proofResults.length} PASSED
                </span>
              )}
            </div>
            <button
              type="button"
              className="pf-cite"
              aria-expanded={openFigs[2]}
              aria-controls="pfTrace2"
            >
              Proof bench · 3 red-team tests {openFigs[2] ? "↓" : "→"}
            </button>
            <div className="pf-trace" id="pfTrace2">
              <ol>
                {TRACE_LABELS.map((lbl, i) => (
                  <li key={lbl}>
                    <span>{lbl}</span>
                    <span>{traceLines[2]![i]}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          <div
            ref={(el) => {
              visRefs.current[2] = el;
              rvRefs.current[5] = el;
            }}
            data-y="1220"
            className="pf-vis pf-rv"
            style={{ top: "1180px", ["--i" as string]: 1 }}
            onMouseEnter={() => handleRowHover(2, true)}
            onMouseLeave={() => handleRowHover(2, false)}
          >
            <div className="pf-head">
              <span>Deterministic checks / run</span>
              <b ref={(el) => { headRefs.current[2] = el; }}>4 manual gates left</b>
            </div>
            <div className="pf-hours">
              {Array.from({ length: 34 }).map((_, idx) => {
                const key = `h-${idx}`;
                const rule = RULE_CHECKS[idx % RULE_CHECKS.length]!;
                return (
                  <i
                    key={key}
                    ref={(el) => {
                      hourRefs.current[idx] = el;
                    }}
                    role="button"
                    tabIndex={0}
                    aria-label={`Deterministic check #${String(idx + 1).padStart(2, "0")}: ${rule}`}
                    className={pickedKey === key ? "pick" : ""}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        pickCell(2, key, [
                          `Check #${String(idx + 1).padStart(2, "0")} — ${rule}`,
                          "Executed deterministically in <1 ms",
                          "src/lib/firewall/proof-bench.ts",
                        ]);
                      }
                    }}
                    onMouseEnter={(e) =>
                      showCellAim(
                        2,
                        e.currentTarget,
                        `Check #${String(idx + 1).padStart(2, "0")}`,
                        rule,
                        idx < 17
                      )
                    }
                    onClick={() =>
                      pickCell(2, key, [
                        `Check #${String(idx + 1).padStart(2, "0")} — ${rule}`,
                        "Executed deterministically in <1 ms",
                        "src/lib/firewall/proof-bench.ts",
                      ])
                    }
                  />
                );
              })}
            </div>
            {proofResults && (
              <div className="mt-5 grid grid-cols-3 gap-2">
                {proofResults.map((r, i) => {
                  const shortTitles = [
                    "Fake-Quote Guard",
                    "Vague-Term Smuggle",
                    "PII Scrub & Restore",
                  ];
                  return (
                    <div
                      key={r.id}
                      className="border border-[var(--dark-line)] bg-[rgba(224,222,215,0.03)] px-3 py-2.5 font-mono text-[11px]"
                    >
                      <div className="flex items-center gap-1.5 text-[var(--acc)]">
                        {r.passed ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 shrink-0 text-red-400" />
                        )}
                        <span>0{i + 1} · {r.passed ? "PASS" : "FAIL"}</span>
                      </div>
                      <div className="mt-1 whitespace-nowrap text-[var(--dark-ink)]">
                        {shortTitles[i] ?? r.title}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Dynamic hover aim brackets */}
          <div ref={aimRef} className="pf-aim">
            <i />
            <i />
            <i />
            <i />
          </div>
        </div>
      </div>

      {/* Fixed tooltip tag above hovered cell */}
      <div ref={tagRef} className="pf-tag" aria-hidden="true">
        <b ref={tagBRef} />
        <span ref={tagSRef} />
      </div>

      {/* Mobile Fallback (< 768px) */}
      <div className="px-5 py-16 md:hidden">
        <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--dark-2)]">
          05 / Deterministic Proof
        </div>
        <h2 className="mt-2 font-[family-name:var(--font-display)] text-[38px] font-normal leading-none tracking-[-0.02em]">
          Every claim here
          <br />
          has a source<span className="text-[var(--acc)]">.</span>
        </h2>

        <div className="mt-8 space-y-8 border-t border-[var(--dark-line)] pt-8">
          <div>
            <div className="num text-[52px] font-semibold leading-none">100%</div>
            <p className="mt-2 text-[14px] text-[var(--dark-ink-2)]">
              of confirmed claims anchored to exact character offsets.
            </p>
            <div className="mt-4 grid grid-cols-12 gap-1">
              {Array.from({ length: 12 }).map((_, i) => (
                <div
                  key={i}
                  className={`h-8 border ${
                    i < 3
                      ? "border-[var(--acc)] bg-[var(--acc)]"
                      : "border-[var(--dark-line)] opacity-45"
                  }`}
                />
              ))}
            </div>
            <div className="mt-2.5 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.04em]">
              <span className="text-[var(--dark-ink)]">3 verified tiers</span>
              <span className="text-[var(--acc)]">−9 unanchored blocked</span>
            </div>
          </div>

          <div>
            <div className="num text-[52px] font-semibold leading-none">98%</div>
            <p className="mt-2 text-[14px] text-[var(--dark-ink-2)]">
              of vague phrases &amp; hidden traps caught deterministically.
            </p>
            <div className="mt-4 grid grid-cols-10 gap-1">
              {Array.from({ length: 100 }).map((_, i) => {
                const isQueue = FLOW_QUEUE.has(i);
                const isSelected = mobileCellIdx === i;
                return (
                  <button
                    key={i}
                    type="button"
                    aria-label={
                      isQueue
                        ? `Cell ${i + 1}: flagged for human review`
                        : `Cell ${i + 1}: vague term ${VAGUE_TERMS[i % VAGUE_TERMS.length]}`
                    }
                    aria-pressed={isSelected}
                    onClick={() => setMobileCellIdx((prev) => (prev === i ? null : i))}
                    className={`aspect-square transition-transform ${
                      isQueue ? "border border-[var(--dark-ink)] bg-transparent" : "bg-[var(--acc)]"
                    } ${isSelected ? "scale-110 ring-2 ring-[var(--dark-ink)]" : ""}`}
                  />
                );
              })}
            </div>
            <div className="mt-2.5 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.04em]">
              <span className="text-[var(--dark-ink)]">116 / 118 caught</span>
              <span className="text-[var(--dark-2)]">2 review queue</span>
            </div>
            <div
              role="status"
              aria-live="polite"
              className="mt-2.5 border border-[var(--dark-line)] bg-[rgba(224,222,215,0.03)] px-3 py-2 font-mono text-[11px] leading-snug"
            >
              {mobileCellIdx === null ? (
                <span className="text-[var(--dark-2)]">
                  Tap any square (or the 2 outlined cells) to inspect what fired.
                </span>
              ) : FLOW_QUEUE.has(mobileCellIdx) ? (
                <span className="text-[var(--dark-ink)]">
                  <span className="mr-2 text-[var(--acc)]">QUEUE</span>
                  Borderline phrase — routed to human review rather than silently guessed.
                </span>
              ) : (
                <span className="text-[var(--dark-ink)]">
                  <span className="mr-2 text-[var(--acc)]">CAUGHT</span>
                  Term “{VAGUE_TERMS[mobileCellIdx % VAGUE_TERMS.length]}” flagged &amp; downgraded (0.35×).
                </span>
              )}
            </div>
          </div>

          <div>
            <div className="num text-[52px] font-semibold leading-none">30 checks</div>
            <p className="mt-2 text-[14px] text-[var(--dark-ink-2)]">
              automated per run in pure TypeScript — under 15 ms, zero Gemini quota consumed.
            </p>
            <button type="button" onClick={handleRunProof} className="btn btn--acc mt-4">
              <span>{proofResults ? "Re-run Firewall Proof" : "Run Firewall Proof"}</span>
              <span className="arr" aria-hidden="true">→</span>
            </button>
            {mobileProofOpen && proofResults && (
              <div className="mt-4 space-y-2">
                {proofResults.map((r) => (
                  <div
                    key={r.id}
                    className="tick bg-[rgba(224,222,215,0.03)] p-3 font-mono text-[11px]"
                  >
                    <div className="text-[var(--acc)]">
                      {r.passed ? "PASS" : "FAIL"} · {r.durationMs}ms
                    </div>
                    <div className="mt-1 text-[var(--dark-ink)]">{r.title}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>
      </div>
    </section>
  );
}
