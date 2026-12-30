"use client";

import { useEffect, useRef, useState } from "react";

interface DimensionTraceItem {
  num: string;
  label: string;
  crumb: string;
  sub: string;
  weight: string;
  giant: string;
  giantUnit: string;
  headline: string;
  body: string;
  meta: Array<[string, string]>;
  cap: string;
  rows: Array<[string, string, string, boolean?]>;
}

const DIM_ITEMS: DimensionTraceItem[] = [
  {
    num: "01",
    label: "Deliverables",
    crumb: "Deliverables",
    sub: "Deliverables · 20 pts max",
    weight: "20%",
    giant: "20 pts",
    giantUnit: "WEIGHT",
    headline: "Count exact pages before you quote a day.",
    body: "Quira separates <strong>named screens and concrete outputs</strong> from vague nouns like “a modern site”. Partial mentions earn 0.5× — never full credit until count and breakpoints are written down.",
    meta: [
      ["Weight", "20 / 100"],
      ["Full Credit", "Named count"],
      ["Partial", "0.5× (10 pts)"],
      ["Example", "4 named pages"],
      ["Missing Rule", "Locked TBC"],
      ["Firewall", "Tier-1 Quote"],
    ],
    cap: "Preset 05 vs Preset 01 deliverables",
    rows: [
      ["01", "“website” (no page count)", "10 / 20 pts", true],
      ["02", "“4 named pages — Home, Services…”", "20 / 20 pts"],
      ["03", "Unstated asset list", "0 / 20 pts"],
    ],
  },
  {
    num: "02",
    label: "Features",
    crumb: "Features",
    sub: "Features · 20 pts max",
    weight: "20%",
    giant: "20 pts",
    giantUnit: "WEIGHT",
    headline: "Catch hidden scope before it explodes mid-sprint.",
    body: "Words like “login”, “payments”, or “simple” hide dozens of decisions. Our <strong>15-group dependency graph</strong> flags KYC, roles, refunds, and webhooks before kickoff.",
    meta: [
      ["Weight", "20 / 100"],
      ["Trap Rules", "15 groups"],
      ["Negation", "Respected"],
      ["Flagged Word", "“simple”"],
      ["Downgrade", "0.35× (7 pts)"],
      ["Status", "Unclear"],
    ],
    cap: "Hidden dependency checks",
    rows: [
      ["01", "“login + payments”", "2 traps", true],
      ["02", "No auth/gateway/KYC specified", "7 / 20 pts"],
      ["03", "“No CMS, no login, no payments”", "0 false flags"],
    ],
  },
  {
    num: "03",
    label: "Timeline",
    crumb: "Timeline",
    sub: "Timeline · 15 pts max",
    weight: "15%",
    giant: "−15 pts",
    giantUnit: "CONFLICT",
    headline: "One contradicting deadline stops kickoff cold.",
    body: "When a client asks to <strong>launch Friday</strong> while promising final copy <strong>next week</strong>, generic LLMs gloss over it. Quira subtracts −15 points and blocks the brief to DO NOT START.",
    meta: [
      ["Quote A", "Friday [210:216]"],
      ["Quote B", "next week [242:251]"],
      ["Severity", "Blocker"],
      ["Penalty", "−15 pts"],
      ["Verdict", "DO NOT START"],
      ["Proof", "Verbatim pair"],
    ],
    cap: "Timeline collision check (Preset 02)",
    rows: [
      ["A", "Target launch is Friday", "[210:216]", true],
      ["B", "share final copy next week", "[242:251]", true],
      ["−15", "Direct dependency conflict", "BLOCKER"],
    ],
  },
  {
    num: "04",
    label: "Ownership",
    crumb: "Ownership",
    sub: "Ownership · 15 pts max",
    weight: "15%",
    giant: "15 pts",
    giantUnit: "WEIGHT",
    headline: "Lock who brings copy, brand kits, domain & hosting.",
    body: "Missing content ownership is the #1 silent delay on client projects. Quira awards full credit only when <strong>assets, DNS, and accounts</strong> have named owners and dates.",
    meta: [
      ["Weight", "15 / 100"],
      ["Copy Owner", "Partial match"],
      ["Partial", "7.5 / 15 pts"],
      ["Missing", "Domain & DNS"],
      ["PII Shield", "[EMAIL_1]"],
      ["Restore", "Local only"],
    ],
    cap: "Ownership trace",
    rows: [
      ["01", "“we'll share final copy”", "7.5 / 15 pts", true],
      ["02", "Domain DNS / Vercel access", "TBC"],
      ["03", "Client supplies copy + kit by Jan 5", "15 / 15 pts"],
    ],
  },
  {
    num: "05",
    label: "Constraints",
    crumb: "Constraints",
    sub: "Constraints · 15 pts max",
    weight: "15%",
    giant: "15 pts",
    giantUnit: "WEIGHT",
    headline: "Replace “make it modern” with hard boundaries.",
    body: "Our <strong>118-term EN + Hinglish lexicon</strong> intercepts subjective style words (“modern”, “clean”, “like Amazon”) and forces concrete refs, stack, browser targets, and budget caps.",
    meta: [
      ["Weight", "15 / 100"],
      ["Lexicon", "118 terms"],
      ["Hinglish", "Supported"],
      ["Auto-Rule", "Overlap → Unclear"],
      ["Multiplier", "0.35× (5.25 pts)"],
      ["Zero-Guess", "Locked"],
    ],
    cap: "Subjective constraint guard",
    rows: [
      ["01", "“modern” [8:14]", "Auto-downgraded", true],
      ["02", "“like amazon simple”", "Analogy trap"],
      ["03", "Next.js + Tailwind · ₹60,000 fixed", "15 / 15 pts"],
    ],
  },
  {
    num: "06",
    label: "Def. of Done",
    crumb: "Def. of Done",
    sub: "Definition of Done · 15 pts max",
    weight: "15%",
    giant: "15 pts",
    giantUnit: "WEIGHT",
    headline: "Know the exact finish line before writing line one.",
    body: "Without acceptance criteria and revision limits, projects never end. Quira locks <strong>sign-off checks, Lighthouse targets, and revision caps</strong> — or keeps the field strictly To be confirmed.",
    meta: [
      ["Weight", "15 / 100"],
      ["Preset 01/02", "0 / 15 (TBC)"],
      ["Preset 05", "15 / 15 pts"],
      ["Example", "Lighthouse ≥ 90"],
      ["Revisions", "2 rounds cap"],
      ["Sign-off", "Written email"],
    ],
    cap: "Acceptance criteria checklist",
    rows: [
      ["01", "Production deploy on client domain", "Pass check"],
      ["02", "Lighthouse score ≥ 90 desktop", "Objective"],
      ["03", "2 revision rounds + written sign-off", "15 / 15 pts", true],
    ],
  },
];

const INS = ["WhatsApp", "Gmail", "Slack", "PDF Spec", "Raw Notes"];
const OUTS = [
  "Zero-invention brief",
  "Conflict blocker radar",
  "Safe vs blocked checklist",
  "Quick-reply questions",
];

const Z = [-280, 280, 95, -95]; // base bottom; tree top, inspector, detail
const DEPTH = [1, 2, 3, 0];
const ASM: [number, number] = [0.0, 0.22];
const STEPS: [number, number] = [0.24, 0.72];
const OUT: [number, number] = [0.74, 0.84];
const W_IN: [number, number, number] = [0.74, 0.018, 0.05];
const W_OUT: [number, number, number] = [0.78, 0.018, 0.05];
const GO: [number, number] = [0.85, 0.92];
const WIN_K = 644 / 978;
const WIN = { l: 398, r: 1042, t: 332 - 308 * WIN_K, b: 332 + 308 * WIN_K };
const IO_T = 132;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const eout = (t: number) => 1 - Math.pow(1 - t, 3);

interface ExplodedDimensionsSceneProps {
  onJumpCompiler: () => void;
}

/**
 * Exact verbatim SumsLab #trace 4-layer exploded isometric paper stack
 * adapted for Quira Brief's 6 scored dimensions, complete with orthographic
 * rotateX(60deg) rotateZ(-38deg) projection, dot-grid paper knockouts,
 * corner dashed ties + hollow circles, 6-step scroll walkthrough, finale
 * shrunk window with 5-in/4-out Bezier wiring, and circular #FF3D00 CTA.
 */
export function ExplodedDimensionsScene({ onJumpCompiler }: ExplodedDimensionsSceneProps) {
  const sceneRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const headRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<HTMLDivElement | null>(null);
  const layerRefs = useRef<Array<HTMLDivElement | null>>([null, null, null, null]);
  const hlRef = useRef<HTMLElement | null>(null);
  const rowRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const lkSvgRef = useRef<SVGSVGElement | null>(null);
  const lkGroupRef = useRef<SVGGElement | null>(null);
  const blkRefs = useRef<Array<HTMLDivElement | null>>([]);
  const sideRef = useRef<HTMLDivElement | null>(null);
  const ioSvgRef = useRef<SVGSVGElement | null>(null);
  const ioInRef = useRef<HTMLDivElement | null>(null);
  const ioOutRef = useRef<HTMLDivElement | null>(null);
  const inPathRefs = useRef<Array<SVGPathElement | null>>([]);
  const inNodeRefs = useRef<Array<SVGCircleElement | null>>([]);
  const inLblRefs = useRef<Array<HTMLDivElement | null>>([]);
  const outPathRefs = useRef<Array<SVGPathElement | null>>([]);
  const outNodeRefs = useRef<Array<SVGCircleElement | null>>([]);
  const outLblRefs = useRef<Array<HTMLDivElement | null>>([]);
  const goRef = useRef<HTMLButtonElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);

  const [activeIdx, setActiveIdx] = useState(0);
  const [desktopActive, setDesktopActive] = useState(false);
  const manualRef = useRef<{ i: number; step: number } | null>(null);
  const tposRef = useRef(0);
  const curRef = useRef(0);

  // Only run heavy desktop scroll/orthographic choreography on >= 768px
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const sync = () => setDesktopActive(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Sync sliding vermilion highlight bar whenever activeIdx changes
  useEffect(() => {
    if (!desktopActive) return;
    const row = rowRefs.current[activeIdx];
    const hl = hlRef.current;
    if (row && hl) {
      hl.style.transform = `translateY(${row.offsetTop}px)`;
      hl.style.height = `${row.offsetHeight}px`;
    }
  }, [activeIdx, desktopActive]);

  // Responsive orthographic stage scaling + verbatim SumsLab scroll choreography
  useEffect(() => {
    if (!desktopActive) return;
    const scene = sceneRef.current;
    const stage = stageRef.current;
    const rig = rigRef.current;
    const head = headRef.current;
    const lkSvg = lkSvgRef.current;
    const lkGroup = lkGroupRef.current;
    if (!scene || !stage || !rig || !head || !lkSvg || !lkGroup) return;

    const applyScale = () => {
      const vw = window.innerWidth || 1440;
      const vh = window.innerHeight || 900;
      const scale = Math.min((vw - 16) / 1440, (vh - 64) / 920, 1);
      stage.style.transform = `scale(${scale.toFixed(4)})`;
    };

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const SVG_NS = "http://www.w3.org/2000/svg";
    let tiePaths: SVGPathElement[] = [];
    let tieDots: SVGCircleElement[] = [];

    const ensureTiePool = (pathCount: number, dotCount: number) => {
      if (tiePaths.length === pathCount && tieDots.length === dotCount) return;
      lkGroup.textContent = "";
      tiePaths = Array.from({ length: pathCount }, () => {
        const el = document.createElementNS(SVG_NS, "path");
        lkGroup.appendChild(el);
        return el;
      });
      tieDots = Array.from({ length: dotCount }, () => {
        const el = document.createElementNS(SVG_NS, "circle");
        el.setAttribute("r", "2.5");
        lkGroup.appendChild(el);
        return el;
      });
    };

    const drawTies = (e: number) => {
      const k = seg(e, 0.56, 0.92);
      lkSvg.style.opacity = String(k);
      if (k <= 0.005) {
        lkGroup.style.display = "none";
        return;
      }
      lkGroup.style.display = "";

      const r = lkSvg.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      const sx = 1440 / r.width;
      const sy = 920 / r.height;

      const corners = DEPTH.map((li) => {
        const layerEl = layerRefs.current[li];
        if (!layerEl) return [];
        const marks = Array.from(layerEl.querySelectorAll<HTMLElement>(".sl-c"));
        return marks.map((m) => {
          const b = m.getBoundingClientRect();
          return [((b.left + b.right) / 2 - r.left) * sx, ((b.top + b.bottom) / 2 - r.top) * sy] as [
            number,
            number,
          ];
        });
      });

      if (corners.some((cs) => cs.length !== 4)) return;

      // Exclude far top corner (smallest y on top layer) so dashed line never crosses front planes
      const far = [0, 1, 2, 3].reduce(
        (minIdx, q) => (corners[0]![q]![1] < corners[0]![minIdx]![1] ? q : minIdx),
        0
      );
      const Q = [0, 1, 2, 3].filter((q) => q !== far);

      ensureTiePool(Q.length, corners.length * Q.length);

      Q.forEach((q, idx) => {
        const d = corners
          .map((L, li) => `${li === 0 ? "M" : "L"}${L[q]![0].toFixed(1)} ${L[q]![1].toFixed(1)}`)
          .join("");
        tiePaths[idx]!.setAttribute("d", d);
      });

      let dotIdx = 0;
      corners.forEach((L) => {
        Q.forEach((q) => {
          const dot = tieDots[dotIdx++]!;
          dot.setAttribute("cx", L[q]![0].toFixed(1));
          dot.setAttribute("cy", L[q]![1].toFixed(1));
        });
      });
    };

    let rafId = 0;
    const render = () => {
      const rect = scene.getBoundingClientRect();
      const avail = (window.innerHeight || 900) - 56;
      const range = Math.max(1, rect.height - avail);
      const p = clamp((-rect.top + 56) / range);

      // Headline reveal & upward exit before finale
      const hk = prefersReduced ? 1 : eout(seg(p, -0.05, 0.06));
      const hu = seg(p, STEPS[1], OUT[1]);
      head.style.opacity = String(hu > 0 ? Math.max(0, 1 - hu * 1.4) : hk);
      head.style.transform =
        hu > 0 ? `translateY(${-260 * hu}px)` : `translateY(${(1 - hk) * 20}px)`;

      // e: 1 (exploded isometric) -> 0 (flat live product window)
      const e = prefersReduced ? 0 : 1 - ease(seg(p, ASM[0], ASM[1]));
      // o: 0 (full left window) -> 1 (shrunk centered finale above circular CTA)
      const o = ease(seg(p, OUT[0], OUT[1]));

      rig.style.transform = `translate(${167 * (e + o)}px, ${
        -52 * e - (540 - 332) * o
      }px) rotateX(${60 * e}deg) rotateZ(${-38 * e}deg) scale(${
        1 - 0.44 * e - (1 - WIN_K) * o
      })`;

      layerRefs.current.forEach((el, i) => {
        if (!el) return;
        el.style.transform = `translateZ(${Z[i]! * e}px)`;
        el.style.setProperty("--e", e.toFixed(4));
      });

      rig.classList.toggle("is-live", e < 0.04 && o < 0.04);
      drawTies(e);

      // Walk all 6 dimensions during [STEPS[0], STEPS[1]]
      const f = seg(p, STEPS[0], STEPS[1]) * 6;
      const step = clamp(Math.floor(f), 0, 5);
      if (manualRef.current && (manualRef.current.step !== step || p > STEPS[1])) {
        manualRef.current = null;
      }

      const intro = seg(p, ASM[1] - 0.09, ASM[1]);
      const frac = step < 5 ? seg(f - step, 0.58, 1) : 0;
      const want = manualRef.current
        ? manualRef.current.i
        : intro - 1 + step + frac + seg(p, STEPS[1], OUT[0] + 0.03);
      tposRef.current = manualRef.current
        ? tposRef.current + (want - tposRef.current) * 0.25
        : want;

      blkRefs.current.forEach((b, i) => {
        if (!b) return;
        const dd = i - tposRef.current;
        const a = Math.max(0, 1 - Math.abs(dd) * 2.1);
        b.style.transform = `translateY(${dd * 116}px)`;
        b.style.opacity = String(a * a * (3 - 2 * a));
        b.style.visibility = a > 0.01 ? "visible" : "hidden";
      });

      if (sideRef.current) {
        sideRef.current.style.opacity = String(1 - seg(p, STEPS[1], OUT[0]));
      }

      const nextIdx = manualRef.current ? manualRef.current.i : clamp(Math.round(want), 0, 5);
      if (nextIdx !== curRef.current) {
        curRef.current = nextIdx;
        setActiveIdx(nextIdx);
      }

      // Finale wiring: 5 inputs wire IN, 4 outputs wire OUT
      if (ioInRef.current) ioInRef.current.style.opacity = String(seg(p, W_IN[0], W_IN[0] + 0.03));
      if (ioOutRef.current) ioOutRef.current.style.opacity = String(seg(p, W_OUT[0], W_OUT[0] + 0.03));
      if (ioSvgRef.current) ioSvgRef.current.style.opacity = "1";

      const wireIn = (
        pathEl: SVGPathElement | null,
        nodeEl: SVGCircleElement | null,
        lblEl: HTMLDivElement | null,
        t: number
      ) => {
        if (pathEl) pathEl.style.strokeDashoffset = String(1 - eout(t));
        if (nodeEl) nodeEl.style.opacity = t > 0 ? "1" : "0";
        if (lblEl) lblEl.style.opacity = String(eout(seg(t, 0, 0.5)));
      };

      inPathRefs.current.forEach((pathEl, i) => {
        wireIn(
          pathEl,
          inNodeRefs.current[i] ?? null,
          inLblRefs.current[i] ?? null,
          seg(p, W_IN[0] + i * W_IN[1], W_IN[0] + i * W_IN[1] + W_IN[2])
        );
      });

      outPathRefs.current.forEach((pathEl, i) => {
        wireIn(
          pathEl,
          outNodeRefs.current[i] ?? null,
          outLblRefs.current[i] ?? null,
          seg(p, W_OUT[0] + i * W_OUT[1], W_OUT[0] + i * W_OUT[1] + W_OUT[2])
        );
      });

      // Circular #FF3D00 CTA scales in under shrunk window (pulse ONLY when visible!)
      const g = eout(seg(p, GO[0], GO[1]));
      if (goRef.current) {
        goRef.current.style.transform = `scale(${g})`;
        goRef.current.style.visibility = g === 0 ? "hidden" : "visible";
      }
      if (ringRef.current) {
        const showRing = g > 0.45;
        ringRef.current.style.visibility = showRing ? "visible" : "hidden";
        ringRef.current.classList.toggle("is-pulsing", showRing);
      }

      rafId = 0;
    };

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(render);
    };

    const onResize = () => {
      applyScale();
      schedule();
    };

    applyScale();
    render();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", onResize);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", onResize);
    };
  }, [desktopActive]);

  const current = DIM_ITEMS[activeIdx]!;

  const handleRowClick = (idx: number) => {
    manualRef.current = { i: idx, step: curRef.current };
    curRef.current = idx;
    setActiveIdx(idx);
  };

  // Precompute finale SVG Bezier curves (left inputs -> window, window -> right outputs)
  const buildWire = (count: number, i: number, side: -1 | 1) => {
    const h = WIN.b - WIN.t;
    const y = WIN.t + 54 + (i + 0.5) * ((h - 90) / count);
    const wy = WIN.t + 72 + (i + 0.5) * ((h - 144) / count);
    const [x0, x1] = side < 0 ? [WIN.l - 48, WIN.l] : [WIN.r, WIN.r + 48];
    const [y0, y1] = side < 0 ? [y, wy] : [wy, y];
    const mx = (x0 + x1) / 2;
    return {
      d: `M${x0} ${y0} C${mx} ${y0} ${mx} ${y1} ${x1} ${y1}`,
      cx: side < 0 ? x0 : x1,
      cy: y,
      labelTop: y - IO_T,
    };
  };

  return (
    <section
      id="dimensions"
      ref={sceneRef}
      className="sl-scene border-y border-[var(--line)]"
      aria-label="Six Scored Dimensions — Interactive 4-Layer Audit Stack"
    >
      <div className="sl-pin hidden md:flex">
        <div ref={stageRef} className="sl-stage">
          {/* Top Headline */}
          <div
            ref={headRef}
            className="absolute left-[64px] top-[64px] z-10"
            style={{ width: "620px" }}
          >
            <div className="mb-2.5 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--ink-2)]">
              02 / 6 Scored Dimensions · Scroll to Assemble
            </div>
            <h2 className="font-[family-name:var(--font-display)] text-[58px] font-normal leading-[0.98] tracking-[-0.022em] text-[var(--ink)]">
              Every requirement<br />has an address<span className="text-[var(--acc)]">.</span>
            </h2>
          </div>

          {/* Right Narrative Column (steps 1/6 .. 6/6) */}
          <div ref={sideRef} className="sl-side z-10">
            {DIM_ITEMS.map((d, i) => (
              <div
                key={d.num}
                ref={(el) => {
                  blkRefs.current[i] = el;
                }}
                className="sl-blk"
                style={{ opacity: i === 0 ? 1 : 0 }}
              >
                <div className="sl-s-num num">
                  {i + 1} / 6 · {d.weight}
                </div>
                <h3 className="sl-s-t">{d.headline}</h3>
                <p
                  className="sl-s-p"
                  dangerouslySetInnerHTML={{ __html: d.body }}
                />
              </div>
            ))}
          </div>

          {/* Exact SumsLab 4-Layer Exploded Isometric Product Window */}
          <div ref={rigRef} className="sl-rig">
            {/* Layer 0: Base Window (Z = -280) */}
            <div
              ref={(el) => {
                layerRefs.current[0] = el;
              }}
              className="sl-ly sl-base tick"
            >
              <span className="sl-tag">window</span>
              <div className="sl-top">
                {DIM_ITEMS.map((d, i) => (
                  <span
                    key={d.num}
                    className={
                      i === activeIdx ? "cur" : i > activeIdx ? "off" : ""
                    }
                  >
                    {d.crumb}
                  </span>
                ))}
              </div>
              <div className="sl-split" />
              <i className="sl-c" style={{ left: 0, top: 0 }} />
              <i className="sl-c" style={{ left: "100%", top: 0 }} />
              <i className="sl-c" style={{ left: "100%", top: "100%" }} />
              <i className="sl-c" style={{ left: 0, top: "100%" }} />
            </div>

            {/* Layer 1: Topmost — 6-Dimension Tree + Sliding Highlight (Z = +280) */}
            <div
              ref={(el) => {
                layerRefs.current[1] = el;
              }}
              className="sl-ly"
            >
              <span className="sl-tag">dimensions, 6 axes</span>
              <div className="sl-tree">
                <i ref={hlRef} className="sl-hl" />
                {DIM_ITEMS.map((d, i) => (
                  <button
                    key={d.num}
                    ref={(el) => {
                      rowRefs.current[i] = el;
                    }}
                    type="button"
                    onClick={() => handleRowClick(i)}
                    className={`sl-r ${i === activeIdx ? "on" : ""}`}
                  >
                    <span className="sl-n num">{i + 1}</span>
                    <span className="sl-t">
                      {d.label}
                      <small>{d.sub.split(" · ")[1]}</small>
                    </span>
                    <span className="sl-v num">{d.weight}</span>
                  </button>
                ))}
              </div>
              <i className="sl-c" style={{ left: 0, top: 0 }} />
              <i className="sl-c" style={{ left: "100%", top: 0 }} />
              <i className="sl-c" style={{ left: "100%", top: "100%" }} />
              <i className="sl-c" style={{ left: 0, top: "100%" }} />
            </div>

            {/* Layer 2: Inspector Panel (Z = +95) */}
            <div
              ref={(el) => {
                layerRefs.current[2] = el;
              }}
              className="sl-ly"
            >
              <span className="sl-tag">inspector</span>
              <div className="sl-insp">
                <div className="sl-sub">{current.sub}</div>
                <div className="sl-giant num">
                  {current.giant}{" "}
                  <span className="font-mono text-[14px] uppercase tracking-[0.06em] text-[var(--acc)]">
                    {current.giantUnit}
                  </span>
                </div>
                <div className="sl-meta">
                  {current.meta.map(([k, v]) => (
                    <div key={k}>
                      <p>{k}</p>
                      <p className="num">{v}</p>
                    </div>
                  ))}
                </div>
              </div>
              <i className="sl-c" style={{ left: 0, top: 0 }} />
              <i className="sl-c" style={{ left: "100%", top: 0 }} />
              <i className="sl-c" style={{ left: "100%", top: "100%" }} />
              <i className="sl-c" style={{ left: 0, top: "100%" }} />
            </div>

            {/* Layer 3: Source Detail Table (Z = -95) */}
            <div
              ref={(el) => {
                layerRefs.current[3] = el;
              }}
              className="sl-ly"
            >
              <span className="sl-tag">detail</span>
              <div className="sl-src">
                <div className="sl-tab-cap">{current.cap}</div>
                <table className="sl-csv">
                  <tbody>
                    {current.rows.map(([a, b, c, on], ri) => (
                      <tr key={ri} className={on ? "on" : undefined}>
                        <th scope="row">{a}</th>
                        <td>{b}</td>
                        <td className="num">{c}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <i className="sl-c" style={{ left: 0, top: 0 }} />
              <i className="sl-c" style={{ left: "100%", top: 0 }} />
              <i className="sl-c" style={{ left: "100%", top: "100%" }} />
              <i className="sl-c" style={{ left: 0, top: "100%" }} />
            </div>
          </div>

          {/* Corner Dashed Tie Lines & Hollow Circles SVG Overlay */}
          <svg
            ref={lkSvgRef}
            className="sl-lk"
            viewBox="0 0 1440 920"
            aria-hidden="true"
          >
            <g ref={lkGroupRef} />
          </svg>

          {/* Finale Left/Right Bezier Wiring SVG */}
          <svg
            ref={ioSvgRef}
            className="sl-io-svg"
            viewBox="0 0 1440 920"
            aria-hidden="true"
          >
            {INS.map((name, i) => {
              const w = buildWire(INS.length, i, -1);
              return (
                <g key={name}>
                  <path
                    ref={(el) => {
                      inPathRefs.current[i] = el;
                    }}
                    pathLength={1}
                    d={w.d}
                  />
                  <circle
                    ref={(el) => {
                      inNodeRefs.current[i] = el;
                    }}
                    cx={w.cx}
                    cy={w.cy}
                    r={3.5}
                  />
                </g>
              );
            })}
            {OUTS.map((name, i) => {
              const w = buildWire(OUTS.length, i, 1);
              return (
                <g key={name}>
                  <path
                    ref={(el) => {
                      outPathRefs.current[i] = el;
                    }}
                    pathLength={1}
                    d={w.d}
                  />
                  <circle
                    ref={(el) => {
                      outNodeRefs.current[i] = el;
                    }}
                    cx={w.cx}
                    cy={w.cy}
                    r={3.5}
                  />
                </g>
              );
            })}
          </svg>

          {/* Finale Input Column Labels */}
          <div
            ref={ioInRef}
            className="sl-io-col text-right"
            style={{ left: "54px", top: `${IO_T}px`, opacity: 0 }}
          >
            <div className="sl-io-h mb-4">Raw Inputs</div>
            {INS.map((name, i) => {
              const w = buildWire(INS.length, i, -1);
              return (
                <div
                  key={name}
                  ref={(el) => {
                    inLblRefs.current[i] = el;
                  }}
                  className="sl-io-i"
                  style={{ top: `${w.labelTop}px`, opacity: 0 }}
                >
                  {name}
                </div>
              );
            })}
          </div>

          {/* Finale Output Column Labels */}
          <div
            ref={ioOutRef}
            className="sl-io-col text-left"
            style={{ left: "1106px", top: `${IO_T}px`, opacity: 0 }}
          >
            <div className="sl-io-h mb-4">Verified Outputs</div>
            {OUTS.map((name, i) => {
              const w = buildWire(OUTS.length, i, 1);
              return (
                <div
                  key={name}
                  ref={(el) => {
                    outLblRefs.current[i] = el;
                  }}
                  className="sl-io-i font-medium"
                  style={{ top: `${w.labelTop}px`, opacity: 0 }}
                >
                  {name}
                </div>
              );
            })}
          </div>

          {/* Finale 144x144 Circular #FF3D00 CTA Button + Gentle Pulsing Ring */}
          <div
            ref={ringRef}
            className="sl-go-pulse"
            style={{ visibility: "hidden", opacity: 0 }}
            aria-hidden="true"
          />
          <button
            ref={goRef}
            type="button"
            onClick={onJumpCompiler}
            className="sl-go"
            style={{ transform: "scale(0)", visibility: "hidden" }}
          >
            <span className="sl-go-t">
              <span className="sl-go-a">
                Run it on<br />your brief
              </span>
              <span className="sl-go-b">Try Compiler →</span>
            </span>
          </button>
        </div>
      </div>

      {/* Mobile Interactive 6-Dimension View (< 768px) — crisp & legible, zero micro-scaling */}
      <div className="px-5 py-16 md:hidden">
        <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--ink-2)]">
          02 / 6 Scored Dimensions
        </div>
        <h2 className="mt-2 font-[family-name:var(--font-display)] text-[36px] font-normal leading-[1] tracking-[-0.02em] text-[var(--ink)]">
          Every requirement<br />has an address<span className="text-[var(--acc)]">.</span>
        </h2>

        {/* Compact 2×3 Dimension Picker — all 6 visible at once, zero scrollbar */}
        <div className="mt-6 grid grid-cols-2 gap-2">
          {DIM_ITEMS.map((item, idx) => {
            const active = idx === activeIdx;
            return (
              <button
                key={item.num}
                type="button"
                onClick={() => handleRowClick(idx)}
                className={`flex items-center justify-between gap-2 border px-3 py-2.5 text-left font-mono text-[11px] uppercase tracking-[0.04em] transition-colors ${
                  active
                    ? "border-[var(--acc)] bg-[var(--ink)] text-[var(--paper)]"
                    : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)]"
                }`}
              >
                <span className="min-w-0">
                  <span className={`mr-1.5 ${active ? "text-[var(--acc)]" : "text-[var(--ink-off)]"}`}>
                    {item.num}
                  </span>
                  {item.label}
                </span>
                <span className={`shrink-0 text-[10px] ${active ? "text-[var(--paper)]/70" : "text-[var(--ink-off)]"}`}>
                  {item.weight}
                </span>
              </button>
            );
          })}
        </div>

        {/* Active Dimension .tick Card */}
        <div className="tick mt-4 bg-[var(--paper)] p-5">
          <div className="flex items-baseline justify-between gap-3 border-b border-[var(--line)] pb-3">
            <span className="font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--ink-2)]">
              {current.sub}
            </span>
            <span className="font-mono text-[11px] font-semibold text-[var(--acc)]">
              {current.num} / 06
            </span>
          </div>

          <div className="mt-4 flex items-baseline gap-2.5">
            <span className="num font-[family-name:var(--font-display)] text-[44px] font-normal leading-none tracking-[-0.02em] text-[var(--ink)]">
              {current.giant}
            </span>
            <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--acc)]">
              {current.giantUnit}
            </span>
          </div>

          <h3 className="mt-3 font-[family-name:var(--font-display)] text-[22px] font-normal leading-[1.18] tracking-[-0.015em] text-[var(--ink)]">
            {current.headline}
          </h3>
          <p
            className="mt-2.5 text-[14px] leading-relaxed text-[var(--ink-2)]"
            dangerouslySetInnerHTML={{ __html: current.body }}
          />

          <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-[var(--line)] pt-4">
            {current.meta.map(([k, v]) => (
              <div key={k}>
                <div className="font-mono text-[10px] uppercase tracking-[0.04em] text-[var(--ink-2)]">
                  {k}
                </div>
                <div className="mt-0.5 font-mono text-[12px] font-medium text-[var(--ink)]">
                  {v}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 border-t border-[var(--line)] pt-4">
            <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.05em] text-[var(--ink-2)]">
              {current.cap}
            </div>
            <div className="divide-y divide-[var(--line)] border border-[var(--line)] font-mono text-[11px]">
              {current.rows.map(([rk, rv, rs, hl]) => (
                <div
                  key={`${rk}-${rv}`}
                  className={`flex items-start justify-between gap-3 px-3 py-2.5 leading-snug ${
                    hl ? "bg-[color-mix(in_srgb,var(--acc)_8%,transparent)] font-semibold text-[var(--ink)]" : "text-[var(--ink-2)]"
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-2">
                    <span className="shrink-0 text-[var(--acc)]">{rk}</span>
                    <span className="break-words">{rv}</span>
                  </div>
                  <span className="shrink-0 text-right">{rs}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
