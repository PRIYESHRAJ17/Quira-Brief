"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  ShieldCheck,
  ShieldOff,
  XCircle,
} from "lucide-react";
import { JUDGE_PRESETS } from "@/data/presets";
import type { EngineMode, PipelineStageState } from "@/hooks/useBriefWorkbench";
import { runAllProofBenchTests, type ProofBenchResult } from "@/lib/firewall";
import { HeroCubesCanvas } from "@/components/three/HeroCubesCanvas";
import {
  DimensionExplosionCanvas,
  type DimensionClusterSpec,
} from "@/components/three/DimensionExplosionCanvas";

const SCRAMBLE_CHARS = "=÷×~:-+/<>";

function useScrambleText(target: string, active: boolean) {
  const [text, setText] = useState(target);

  useEffect(() => {
    if (!active) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      setText(target);
      return;
    }

    let frame = 0;
    const totalFrames = Math.max(18, target.length * 2 + 8);
    const id = window.setInterval(() => {
      frame++;
      const locked = Math.floor((frame / totalFrames) * target.length);
      let out = "";
      for (let i = 0; i < target.length; i++) {
        const ch = target[i]!;
        if (ch === " " || i < locked) {
          out += ch;
        } else {
          out += SCRAMBLE_CHARS[(frame + i * 3) % SCRAMBLE_CHARS.length];
        }
      }
      setText(out);
      if (frame >= totalFrames) {
        setText(target);
        window.clearInterval(id);
      }
    }, 28);

    return () => window.clearInterval(id);
  }, [target, active]);

  return text;
}

const DIMENSIONS: DimensionClusterSpec[] = [
  {
    id: "deliverables",
    label: "Deliverables",
    weight: "20%",
    desc: "Named pages, screens, or concrete output count.",
  },
  {
    id: "features",
    label: "Features",
    weight: "20%",
    desc: "Exact actions, integrations & explicit v1 exclusions.",
  },
  {
    id: "timeline",
    label: "Timeline",
    weight: "15%",
    desc: "Calendar staging & launch dates vs vague urgency.",
  },
  {
    id: "ownership",
    label: "Ownership",
    weight: "15%",
    desc: "Who supplies copy, logos, domain & hosting access.",
  },
  {
    id: "constraints",
    label: "Constraints",
    weight: "15%",
    desc: "Stack, platform, budget cap & visual style refs.",
  },
  {
    id: "definition_of_done",
    label: "Def. of Done",
    weight: "15%",
    desc: "Acceptance criteria, Lighthouse target & revision cap.",
  },
];

const TRACE_LEVELS = [
  {
    step: "01",
    label: "Raw Client Email",
    value: "273 chars",
    giant: "273",
    giantUnit: "CHARS",
    crumb: "Contradictory Email",
    meta: [
      ["SOURCE", "Email Dump"],
      ["PII DETECTED", "2 items"],
      ["WORDS", "45"],
      ["VAGUE TERMS", "4 flagged"],
      ["CONFLICTS", "1 blocker"],
      ["ENGINE", "TS + Gemini"],
    ],
    previewTitle: "Incoming raw request (Preset 02)",
    previewLine: "Target launch is Friday — we'll share final copy next week.",
    highlight: "Friday",
  },
  {
    step: "02",
    label: "Local PII Shield",
    value: "2 masked",
    giant: "02",
    giantUnit: "SCRUBBED",
    crumb: "PII Shield [EMAIL_1]",
    meta: [
      ["EMAIL", "[EMAIL_1]"],
      ["PHONE", "[PHONE_1]"],
      ["RAW LEAKED", "0 bytes"],
      ["LOCATION", "Browser Local"],
      ["RESTORE", "Byte-exact"],
      ["NETWORK", "Sanitized"],
    ],
    previewTitle: "Outbound payload scrubbed locally",
    previewLine: "From: [EMAIL_1] · Phone: [PHONE_1]",
    highlight: "[EMAIL_1]",
  },
  {
    step: "03",
    label: "Conflict Penalty",
    value: "−15 pts",
    giant: "−15",
    giantUnit: "PENALTY",
    crumb: "Friday vs next week",
    meta: [
      ["QUOTE A", "Friday [210:216]"],
      ["QUOTE B", "next week [242:251]"],
      ["SEVERITY", "BLOCKER"],
      ["DIMENSIONS", "Time + Owner"],
      ["AUTO VERDICT", "DO NOT START"],
      ["PENALTY", "−15 pts"],
    ],
    previewTitle: "Direct contradiction caught verbatim",
    previewLine: "Launch “Friday” clashes directly with copy promised “next week”.",
    highlight: "next week",
  },
  {
    step: "04",
    label: "Vague Auto-Downgrade",
    value: "4 caught",
    giant: "04",
    giantUnit: "FLAGGED",
    crumb: "Lexicon Guard",
    meta: [
      ["TERMS", "modern, quickly, simple"],
      ["RULE", "Overlap → Unclear"],
      ["MULTIPLIER", "0.35 (not 1.0)"],
      ["LEXICON", "118 EN + Hinglish"],
      ["BYPASS", "Impossible"],
      ["STAGE", "Stage 3 TS"],
    ],
    previewTitle: "Subjective wording blocked from Confirmed",
    previewLine: "Claims touching “modern” or “simple” auto-downgrade to Unclear.",
    highlight: "modern",
  },
  {
    step: "05",
    label: "Readiness Verdict",
    value: "20 / 100",
    giant: "20",
    giantUnit: "/ 100",
    crumb: "DO_NOT_START",
    meta: [
      ["RAW SUBTOTAL", "35 / 100"],
      ["CONFLICT", "−15 pts"],
      ["VERIFIED RATE", "100%"],
      ["DELIV / FEATS", "10 / 7 pts"],
      ["TIME / OWNER", "5.25 / 7.5 pts"],
      ["VERDICT", "DO NOT START"],
    ],
    previewTitle: "Exact deterministic brief score",
    previewLine: "max(0, round(10 + 7 + 5.25 + 7.5 + 5.25 + 0 − 15)) = 20/100",
    highlight: "20/100",
  },
];

const GRAPH_MODES = {
  baseline: {
    id: "baseline",
    label: "01 Baseline",
    walkText: "walked 4 nodes · 3 edges · 1 source",
    prompt: "Build a modern website quickly",
    prose:
      "Only “website” anchors verbatim as a partial deliverable. “modern” and “quickly” are downgraded to Unclear because subjective style and urgency cannot lock scope.",
    citations: [
      { n: 1, text: "website [15:22]" },
      { n: 2, text: "modern [8:14] · quickly [23:30]" },
    ],
    activeNodes: new Set(["s1", "c1", "c2", "f1", "v1"]),
    activeEdges: new Set(["e1", "e2", "e5", "e6", "e8"]),
    verdictLabel: "21 / 100",
  },
  conflict: {
    id: "conflict",
    label: "02 Conflict",
    walkText: "walked 6 nodes · 6 edges · 2 quotes",
    prompt: "Launch Friday — share final copy next week",
    prose:
      "Two verified quotes collide directly: “Friday” [210:216] vs “next week” [242:251]. Stage 3 subtracts −15 pts automatically and locks the verdict to DO NOT START.",
    citations: [
      { n: 1, text: "Friday [210:216]" },
      { n: 2, text: "next week [242:251]" },
    ],
    activeNodes: new Set(["s1", "s2", "c1", "c3", "f1", "f2", "v2"]),
    activeEdges: new Set(["e1", "e3", "e4", "e5", "e7", "e9"]),
    verdictLabel: "20 / 100",
  },
};

interface SumsLabLandingProps {
  rawInput: string;
  onChangeInput: (val: string) => void;
  piiShieldEnabled: boolean;
  onTogglePiiShield: () => void;
  engineMode: EngineMode;
  onChangeEngineMode: (mode: EngineMode) => void;
  livePreview: {
    words: number;
    vaguenessCount: number;
    trapCount: number;
    pii: { totalMasked: number };
    normalized: { wasTruncated: boolean; originalLength: number };
  };
  isStreaming: boolean;
  pipelineStages: PipelineStageState[];
  streamError: string | null;
  onDismissError: () => void;
  onAnalyze: (overrideText?: string, overrideEngine?: EngineMode) => void;
  onLoadPreset: (presetId: string) => void;
  onOpenPayload: () => void;
}

export function SumsLabLanding({
  rawInput,
  onChangeInput,
  piiShieldEnabled,
  onTogglePiiShield,
  engineMode,
  onChangeEngineMode,
  livePreview,
  isStreaming,
  pipelineStages,
  streamError,
  onDismissError,
  onAnalyze,
  onLoadPreset,
  onOpenPayload,
}: SumsLabLandingProps) {
  // Scroll progress tracking for 3D morphs, manifesto illumination, 3D-to-flat trace, and stepper
  const heroRef = useRef<HTMLElement | null>(null);
  const manifestRef = useRef<HTMLElement | null>(null);
  const dimRef = useRef<HTMLElement | null>(null);
  const traceRef = useRef<HTMLElement | null>(null);
  const pipeRef = useRef<HTMLElement | null>(null);

  const [heroProgress, setHeroProgress] = useState(0);
  const [manifestProgress, setManifestProgress] = useState(0);
  const [dimExplosion, setDimExplosion] = useState(0.7);
  const [traceFlatProgress, setTraceFlatProgress] = useState(0);
  const [pipeActiveIdx, setPipeActiveIdx] = useState(3);

  const [activeDimId, setActiveDimId] = useState<string | null>(null);
  const [traceIdx, setTraceIdx] = useState(2); // Default highlights the killer −15 pt conflict!
  const [graphMode, setGraphMode] = useState<"baseline" | "conflict">("conflict");
  const [traceMetricOpen, setTraceMetricOpen] = useState(false);
  const [hoveredCell, setHoveredCell] = useState<number | null>(null);

  const [proofResults, setProofResults] = useState<ProofBenchResult[] | null>(null);
  const [expandedProofId, setExpandedProofId] = useState<string | null>(null);

  const scrambledLine = useScrambleText("verified briefs", true);

  useEffect(() => {
    const computeProgress = (el: HTMLElement | null, startFrac = 0.85, endFrac = 0.25) => {
      if (!el) return 0;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      const start = vh * startFrac;
      const end = vh * endFrac;
      return Math.max(0, Math.min(1, (start - r.top) / Math.max(1, start - end)));
    };

    const onScroll = () => {
      if (heroRef.current) {
        const hr = heroRef.current.getBoundingClientRect();
        const hp = Math.max(0, Math.min(1, -hr.top / Math.max(1, hr.height * 0.8)));
        setHeroProgress(hp);
      }
      setManifestProgress(computeProgress(manifestRef.current, 0.9, 0.25));
      setDimExplosion(0.32 + computeProgress(dimRef.current, 0.95, 0.25) * 0.68);
      setTraceFlatProgress(computeProgress(traceRef.current, 0.92, 0.25));

      const pp = computeProgress(pipeRef.current, 0.92, 0.3);
      setPipeActiveIdx(Math.min(3, Math.floor(pp * 4.2)));
    };

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const currentTrace = TRACE_LEVELS[traceIdx]!;
  const currentGraph = GRAPH_MODES[graphMode];

  const handleRunProof = () => {
    const res = runAllProofBenchTests();
    setProofResults(res);
    setExpandedProofId(res[0]?.id ?? null);
  };

  const scrollToCompiler = () => {
    document.getElementById("compiler")?.scrollIntoView({ behavior: "smooth" });
  };

  // 3D tilt angle untangles smoothly to 0deg flat as user scrolls past #trace
  const tiltX = (1 - traceFlatProgress) * 11;
  const tiltY = (1 - traceFlatProgress) * -6;
  const tiltScale = 0.96 + traceFlatProgress * 0.04;

  const manifestWords = [
    "Quira Brief is building the",
    "zero-invention firewall",
    "for turning vague client requests",
    "into quote-verified briefs.",
  ];

  return (
    <div className="w-full pt-14">
      {/* ============================================================
          SECTION 1: #hero — Full-Viewport 3D SumsLab Cubes Hero
          ============================================================ */}
      <section
        id="hero"
        ref={heroRef}
        className="relative flex min-h-[calc(100vh-56px)] flex-col justify-between overflow-hidden border-b border-[var(--line)] bg-[var(--bg)]"
      >
        {/* Real Three.js 3D WebGL Polycube Canvas behind headline */}
        <div className="absolute inset-0 z-0 opacity-95">
          <HeroCubesCanvas scrollProgress={heroProgress} />
        </div>

        {/* Hero Foreground Grid */}
        <div className="pointer-events-none relative z-10 mx-auto flex w-full max-w-[1440px] flex-1 flex-col justify-between px-6 py-12 lg:px-16 lg:py-16">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-8">
              <div className="mb-5 flex items-center gap-2.5 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--ink-2)]">
                <span className="inline-block h-1.5 w-1.5 bg-[var(--acc)]" />
                <span>BriefReady · Zero-Invention Compiler</span>
                <span className="hidden text-[var(--ink-3)] sm:inline">/</span>
                <span className="hidden sm:inline">CodePulse 48 · Team Knight Rebels</span>
              </div>

              <h1 className="font-[family-name:var(--font-display)] text-[52px] font-normal leading-[0.92] tracking-[-0.028em] text-[var(--ink)] sm:text-[74px] lg:text-[96px]">
                <span className="block">Turn vague</span>
                <span className="block sm:pl-12 lg:pl-20">requests</span>
                <span className="block sm:pl-4 lg:pl-10">into</span>
                <span className="relative inline-flex items-baseline whitespace-nowrap sm:pl-10 lg:pl-16">
                  <span>{scrambledLine}</span>
                  <span className="relative ml-0.5 inline-flex items-center justify-center">
                    <span className="text-[var(--acc)]">.</span>
                    <span
                      className="pulse-ring absolute bottom-[0.14em] left-1/2 h-3.5 w-3.5 -translate-x-1/2 rounded-full border border-[var(--acc)]"
                      aria-hidden="true"
                    />
                  </span>
                </span>
              </h1>
            </div>

            <div className="pointer-events-auto flex flex-col gap-5 lg:col-span-4 lg:pt-8">
              <div className="lead-bar bg-[rgba(230,228,223,0.92)] py-2.5 pr-3">
                <p className="font-sans text-[15px] font-medium leading-[1.58] text-[var(--ink)]">
                  Every confirmed requirement carries a verbatim character address{" "}
                  <span className="font-mono text-[13px] text-[var(--acc)]">[start:end]</span>.
                  Everything vague stays flagged. Everything unstated locks as{" "}
                  <strong>To be confirmed</strong>.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={scrollToCompiler}
                  className="btn btn--acc"
                >
                  <span>Try Live Compiler</span>
                  <span className="arr" aria-hidden="true">→</span>
                </button>
                <a
                  href="#trace"
                  className="btn bg-[var(--bg)]"
                >
                  <span>See Audit Trail</span>
                </a>
              </div>
            </div>
          </div>

          {/* Bottom edge micro-labels */}
          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--line)] pt-5 font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-2)]">
            <span>IN / WHATSAPP · EMAIL · RAW NOTES</span>
            <span className="hidden items-center gap-2 text-[var(--ink)] md:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--acc)]" />
              SCROLL TO TRACE THE ARCHITECTURE ↓
            </span>
            <span>OUT / QUOTE-VERIFIED BRIEF</span>
          </div>
        </div>
      </section>

      {/* ============================================================
          SECTION 2: #manifest — Scroll-Illuminated Manifesto
          ============================================================ */}
      <section
        id="manifest"
        ref={manifestRef}
        className="mx-auto max-w-[1440px] px-6 py-24 lg:px-16 lg:py-32"
      >
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-2">
            <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--ink-2)]">
              01 / Thesis
            </div>
            <div className="mt-4 hidden h-28 w-[1.5px] bg-[var(--acc)] lg:block" />
          </div>
          <div className="lg:col-span-9">
            <p className="font-[family-name:var(--font-sans)] text-[32px] font-semibold leading-[1.12] tracking-[-0.02em] sm:text-[46px] lg:text-[58px]">
              {manifestWords.map((line, i) => {
                const threshold = (i + 1) / (manifestWords.length + 0.5);
                const lit = manifestProgress >= threshold * 0.72;
                const isAccent = i === 1;
                return (
                  <span
                    key={line}
                    className="block transition-colors duration-500"
                    style={{
                      color: isAccent
                        ? lit
                          ? "var(--acc)"
                          : "var(--ink-off)"
                        : lit
                          ? "var(--ink)"
                          : "rgba(39, 38, 37, 0.34)",
                    }}
                  >
                    {line}
                  </span>
                );
              })}
            </p>
          </div>
        </div>
      </section>

      {/* ============================================================
          SECTION 3: #dimensions — 3D 6-Dimension Explosion Scene
          ============================================================ */}
      <section
        id="dimensions"
        ref={dimRef}
        className="border-y border-[var(--line)] bg-[var(--paper)]"
      >
        <div className="mx-auto max-w-[1440px] px-6 py-20 lg:px-16 lg:py-24">
          <div className="mb-10 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-6">
              <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--ink-2)]">
                02 / 3D Scope Decomposition
              </div>
              <h2 className="mt-2 font-[family-name:var(--font-display)] text-[36px] font-normal leading-[1.02] tracking-[-0.02em] sm:text-[52px]">
                One vague message.<br />Six scored dimensions<span className="text-[var(--acc)]">.</span>
              </h2>
            </div>
            <div className="lg:col-span-4 lg:col-start-9">
              <p className="lead-bar text-[14px] leading-relaxed text-[var(--ink-2)]">
                Every request explodes into six weighted axes totaling exactly 100 points. Hover any
                dimension below to isolate its cluster inside the 3D scene.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            {/* Left 3 dimensions */}
            <div className="space-y-3 lg:col-span-3">
              {DIMENSIONS.slice(0, 3).map((d) => {
                const isOn = activeDimId === d.id;
                return (
                  <div
                    key={d.id}
                    onMouseEnter={() => setActiveDimId(d.id)}
                    onMouseLeave={() => setActiveDimId(null)}
                    className={`tick bg-[var(--bg)] p-4 transition-colors ${
                      isOn ? "tick-acc tr-hl" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.05em]">
                      <span className={isOn ? "font-semibold text-[var(--acc)]" : "text-[var(--ink-2)]"}>
                        {d.label}
                      </span>
                      <span className="num font-semibold text-[var(--ink)]">{d.weight}</span>
                    </div>
                    <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--ink-2)]">{d.desc}</p>
                  </div>
                );
              })}
            </div>

            {/* Center real Three.js exploding polycube */}
            <div className="dot-grid h-[340px] border border-[var(--line)] bg-[var(--bg)] lg:col-span-6 lg:h-[420px]">
              <DimensionExplosionCanvas
                explosionProgress={dimExplosion}
                activeDimId={activeDimId}
              />
            </div>

            {/* Right 3 dimensions */}
            <div className="space-y-3 lg:col-span-3">
              {DIMENSIONS.slice(3, 6).map((d) => {
                const isOn = activeDimId === d.id;
                return (
                  <div
                    key={d.id}
                    onMouseEnter={() => setActiveDimId(d.id)}
                    onMouseLeave={() => setActiveDimId(null)}
                    className={`tick bg-[var(--bg)] p-4 transition-colors ${
                      isOn ? "tick-acc tr-hl" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.05em]">
                      <span className={isOn ? "font-semibold text-[var(--acc)]" : "text-[var(--ink-2)]"}>
                        {d.label}
                      </span>
                      <span className="num font-semibold text-[var(--ink)]">{d.weight}</span>
                    </div>
                    <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--ink-2)]">{d.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          SECTION 4: #trace — 3D-Tilted-to-Flat Interactive Audit Trail
          ============================================================ */}
      <section
        id="trace"
        ref={traceRef}
        className="mx-auto max-w-[1440px] px-6 py-24 lg:px-16"
      >
        <div className="mb-10 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-7">
            <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--ink-2)]">
              03 / Interactive Audit Trail
            </div>
            <h2 className="mt-2 font-[family-name:var(--font-display)] text-[38px] font-normal leading-[1.0] tracking-[-0.02em] sm:text-[56px]">
              Every requirement has an address<span className="text-[var(--acc)]">.</span>
            </h2>
          </div>
          <div className="lg:col-span-4 lg:col-start-9">
            <p className="lead-bar text-[14px] leading-relaxed text-[var(--ink-2)]">
              Click any of the 5 trace levels below to inspect how Preset 02 moves from raw email
              to deterministic DO NOT START verdict.
            </p>
          </div>
        </div>

        {/* 3D CSS Rig that flattens smoothly as you scroll into view */}
        <div style={{ perspective: "1400px" }}>
          <div
            className="tr-rig-3d tick bg-[var(--paper)]"
            style={{
              transform: `rotateX(${tiltX}deg) rotateY(${tiltY}deg) scale(${tiltScale})`,
            }}
          >
            {/* 48px Breadcrumb Bar */}
            <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] px-5 py-2 font-mono text-[11px]">
              <div className="flex flex-wrap items-center gap-2 uppercase">
                {TRACE_LEVELS.map((lvl, idx) => (
                  <button
                    key={lvl.step}
                    type="button"
                    onClick={() => setTraceIdx(idx)}
                    className={`transition-opacity ${
                      idx === traceIdx
                        ? "font-semibold text-[var(--acc)] opacity-100"
                        : "text-[var(--ink-2)] opacity-45 hover:opacity-100"
                    }`}
                  >
                    {lvl.crumb}
                    {idx < TRACE_LEVELS.length - 1 && (
                      <span className="ml-2 text-[var(--ink-3)]">/</span>
                    )}
                  </button>
                ))}
              </div>
              <span className="num text-[10px] uppercase text-[var(--ink-2)]">
                LEVEL {currentTrace.step} / 05
              </span>
            </div>

            {/* Split Tree + Inspector */}
            <div className="grid grid-cols-1 lg:grid-cols-12">
              {/* Left 5-row sliding indicator tree */}
              <div className="divide-y divide-[var(--line)] border-b border-[var(--line)] lg:col-span-5 lg:border-b-0 lg:border-r">
                {TRACE_LEVELS.map((lvl, idx) => {
                  const active = idx === traceIdx;
                  return (
                    <button
                      key={lvl.step}
                      type="button"
                      onClick={() => setTraceIdx(idx)}
                      className={`tr-row flex w-full items-center justify-between px-5 py-5 text-left ${
                        active ? "tr-hl" : ""
                      }`}
                    >
                      <div className="flex items-center gap-3.5">
                        <span
                          className={`font-mono text-[11px] font-semibold ${
                            active ? "text-[var(--acc)]" : "text-[var(--ink-off)]"
                          }`}
                        >
                          {lvl.step}
                        </span>
                        <span className="font-[family-name:var(--font-display)] text-[17px] font-medium text-[var(--ink)]">
                          {lvl.label}
                        </span>
                      </div>
                      <span className="num font-mono text-[12px] font-semibold text-[var(--ink-2)]">
                        {lvl.value}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Right giant metric + 6-cell hairline metadata + source row */}
              <div className="flex flex-col justify-between p-6 lg:col-span-7">
                <div>
                  <div className="flex flex-wrap items-baseline gap-3">
                    <span className="num font-[family-name:var(--font-display)] text-[56px] font-normal leading-none tracking-[-0.03em] text-[var(--ink)] sm:text-[68px]">
                      {currentTrace.giant}
                    </span>
                    <span className="font-mono text-[14px] uppercase text-[var(--acc)]">
                      {currentTrace.giantUnit}
                    </span>
                  </div>

                  {/* 3x2 Hairline Metadata Grid */}
                  <div className="mt-6 grid grid-cols-2 gap-px border border-[var(--line)] bg-[var(--line)] sm:grid-cols-3">
                    {currentTrace.meta.map(([k, v]) => (
                      <div key={k} className="bg-[var(--paper-pure)] px-3.5 py-2.5">
                        <div className="font-mono text-[9px] uppercase tracking-[0.06em] text-[var(--ink-2)]">
                          {k}
                        </div>
                        <div className="num mt-0.5 truncate font-mono text-[12px] font-semibold text-[var(--ink)]">
                          {v}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Traced Source Row */}
                  <div className="dot-grid mt-5 border border-[var(--line)] bg-[var(--paper-pure)] p-4">
                    <div className="mb-1.5 font-mono text-[10px] uppercase text-[var(--ink-2)]">
                      {currentTrace.previewTitle}
                    </div>
                    <div className="tr-hl px-3 py-2 font-mono text-[13px] text-[var(--ink)]">
                      {currentTrace.previewLine}
                    </div>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-4">
                  <span className="font-mono text-[10px] uppercase text-[var(--ink-2)]">
                    Preset 02 · Contradictory Email
                  </span>
                  <button
                    type="button"
                    disabled={isStreaming}
                    onClick={() => onAnalyze(JUDGE_PRESETS[1]!.text)}
                    className="btn btn--acc"
                  >
                    <span>Open in Live Workbench</span>
                    <span className="arr" aria-hidden="true">→</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          SECTION 5: #pipeline — 4-Stage Convergence Stepper
          ============================================================ */}
      <section
        id="pipeline"
        ref={pipeRef}
        className="border-y border-[var(--line)] bg-[var(--paper)]"
      >
        <div className="mx-auto max-w-[1440px] px-6 py-20 lg:px-16">
          <div className="mb-12 flex flex-wrap items-end justify-between gap-6">
            <h2 className="font-[family-name:var(--font-display)] text-[38px] font-normal leading-[0.98] tracking-[-0.02em] sm:text-[56px]">
              Quira starts<br />where guesswork stops<span className="text-[var(--acc)]">.</span>
            </h2>
            <p className="lead-bar max-w-[360px] text-[14px] leading-relaxed text-[var(--ink-2)]">
              Generic LLMs summarize and invent defaults. Our 4-stage pipeline forces dual-agent
              skepticism through a pure-TypeScript quote firewall.
            </p>
          </div>

          <div className="relative grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            <div
              className="pointer-events-none absolute left-0 right-0 top-[9px] hidden h-[1px] bg-[var(--line)] lg:block"
              aria-hidden="true"
            />
            {[
              ["01", "Pre-Scan & PII Scrub", "Tokenizes emails, phones & URLs locally before running 118-term vagueness scan (<2 ms)."],
              ["02", "Agent A · Fact Miner", "Strict XML-fenced Gemini extractor allowed to output only quoted literal facts."],
              ["03", "Agent B · Scope Skeptic", "Hunts Quote A vs Quote B contradictions, missing gaps & quick-reply client questions."],
              ["04", "Stage 3 · TS Firewall", "Blocks unquoted claims, auto-downgrades vague overlaps & computes exact readiness math."],
            ].map(([idx, title, desc], i) => {
              const lit = i <= pipeActiveIdx;
              return (
                <div key={idx} className="relative flex flex-col gap-3">
                  <div className="flex items-center gap-3">
                    <span
                      className={`relative z-10 inline-flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full font-mono text-[9px] font-semibold transition-all duration-300 ${
                        lit
                          ? "bg-[var(--acc)] text-white"
                          : "border border-[var(--ink-3)] bg-[var(--paper)] text-[var(--ink-off)]"
                      }`}
                    >
                      {i + 1}
                    </span>
                    <span
                      className={`font-[family-name:var(--font-display)] text-[18px] font-medium transition-colors duration-300 ${
                        lit ? "text-[var(--ink)]" : "text-[var(--ink-off)]"
                      }`}
                    >
                      {title}
                    </span>
                  </div>
                  <p className="pl-8 text-[13px] leading-relaxed text-[var(--ink-2)]">{desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ============================================================
          SECTION 6: #graph — Two-Panel Interactive Provenance Graph
          ============================================================ */}
      <section
        id="graph"
        className="mx-auto max-w-[1440px] px-6 py-24 lg:px-16"
      >
        <div className="mb-10 flex flex-wrap items-end justify-between gap-6">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--ink-2)]">
              04 / Verification Graph
            </div>
            <h2 className="mt-2 font-[family-name:var(--font-display)] text-[38px] font-normal leading-none tracking-[-0.02em] sm:text-[54px]">
              Trace every claim<span className="text-[var(--acc)]">.</span>
            </h2>
          </div>
          <p className="lead-bar max-w-[360px] text-[14px] leading-relaxed text-[var(--ink-2)]">
            Switch between scenarios to watch which edges light up inside the deterministic
            provenance graph.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Left Panel: Replayable Audit Chat Card */}
          <div className="tick flex flex-col bg-[var(--paper)]">
            <div className="flex h-12 items-center justify-between border-b border-[var(--line)] px-4">
              <span className="font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--ink)]">
                Quira Trace <span className="text-[var(--ink-2)]">/ Live Proof</span>
              </span>
              <div className="flex border border-[var(--line)]">
                {(["baseline", "conflict"] as const).map((m, i) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setGraphMode(m)}
                    className={`px-2.5 py-1 font-mono text-[10px] uppercase ${
                      i > 0 ? "border-l border-[var(--line)]" : ""
                    } ${
                      graphMode === m
                        ? "bg-[var(--ink)] text-[var(--paper)]"
                        : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {GRAPH_MODES[m].label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-1 flex-col justify-between gap-6 p-5">
              <div className="space-y-4">
                {/* User message bubble */}
                <div className="ml-auto max-w-[85%] bg-[var(--dark)] px-4 py-3 font-mono text-[12px] text-[var(--dark-ink)]">
                  “{currentGraph.prompt}”
                </div>

                {/* Status line */}
                <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.05em] text-[var(--ink-2)]">
                  <span className="inline-block h-1.5 w-1.5 bg-[var(--acc)]" />
                  <span>{currentGraph.walkText}</span>
                </div>

                {/* Audited prose + inline square orange citation chips */}
                <p className="text-[14px] leading-[1.65] text-[var(--ink)]">
                  {currentGraph.prose}{" "}
                  <span className="ask-c ml-1">1</span>{" "}
                  <span className="ask-c ml-1">2</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-4">
                {currentGraph.citations.map((c) => (
                  <span
                    key={c.n}
                    className="inline-flex items-center gap-1.5 border border-[var(--line)] bg-[var(--paper-pure)] px-2.5 py-1 font-mono text-[10px] text-[var(--ink)]"
                  >
                    <span className="ask-c h-4 min-w-4 text-[9px]">{c.n}</span>
                    {c.text}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Right Panel: 4-Tier SVG Provenance Graph */}
          <div className="tick flex flex-col bg-[var(--paper)]">
            <div className="flex h-12 items-center justify-between border-b border-[var(--line)] px-4 font-mono text-[11px] uppercase tracking-[0.05em]">
              <span className="text-[var(--ink)]">
                Graph <span className="text-[var(--ink-2)]">/ Deterministic Flow</span>
              </span>
              <span className="num text-[var(--acc)]">{currentGraph.verdictLabel}</span>
            </div>

            <div className="dot-grid flex-1 p-4">
              <svg viewBox="0 0 560 320" className="h-full w-full" aria-label="Provenance Graph">
                {/* Tier labels */}
                {[
                  ["SOURCES", 48],
                  ["CLAIMS", 128],
                  ["FIREWALL", 208],
                  ["VERDICT", 282],
                ].map(([lbl, y]) => (
                  <text
                    key={String(lbl)}
                    x="546"
                    y={Number(y)}
                    textAnchor="end"
                    fontSize="9"
                    fill="rgba(39,38,37,0.45)"
                    fontFamily="var(--font-jetbrains-mono), monospace"
                  >
                    {lbl}
                  </text>
                ))}

                {/* Cubic Bezier Edges */}
                {[
                  { id: "e1", d: "M 130 48 C 130 88, 120 88, 120 128" },
                  { id: "e2", d: "M 130 48 C 130 88, 250 88, 250 128" },
                  { id: "e3", d: "M 320 48 C 320 88, 250 88, 250 128" },
                  { id: "e4", d: "M 320 48 C 320 88, 385 88, 385 128" },
                  { id: "e5", d: "M 120 128 C 120 168, 185 168, 185 208" },
                  { id: "e6", d: "M 250 128 C 250 168, 185 168, 185 208" },
                  { id: "e7", d: "M 385 128 C 385 168, 355 168, 355 208" },
                  { id: "e8", d: "M 185 208 C 185 246, 175 246, 175 282" },
                  { id: "e9", d: "M 355 208 C 355 246, 355 246, 355 282" },
                ].map((edge) => {
                  const active = currentGraph.activeEdges.has(edge.id);
                  return (
                    <path
                      key={edge.id}
                      d={edge.d}
                      fill="none"
                      stroke={active ? "#FF3D00" : "rgba(39,38,37,0.18)"}
                      strokeWidth={active ? 1.8 : 1}
                      className="transition-all duration-300"
                    />
                  );
                })}

                {/* Nodes with paint-order stroke knockouts */}
                {[
                  { id: "s1", x: 130, y: 48, lbl: "Quote A [Raw]" },
                  { id: "s2", x: 320, y: 48, lbl: "Quote B [Copy]" },
                  { id: "c1", x: 120, y: 128, lbl: "Deliverable" },
                  { id: "c2", x: 250, y: 128, lbl: "Vague Term" },
                  { id: "c3", x: 385, y: 128, lbl: "Timeline" },
                  { id: "f1", x: 185, y: 208, lbl: "3-Tier Match" },
                  { id: "f2", x: 355, y: 208, lbl: "Conflict −15" },
                  { id: "v1", x: 175, y: 282, lbl: "21/100 HOLD" },
                  { id: "v2", x: 355, y: 282, lbl: "20/100 BLOCK" },
                ].map((n) => {
                  const active = currentGraph.activeNodes.has(n.id);
                  return (
                    <g key={n.id}>
                      <rect
                        x={n.x - 6}
                        y={n.y - 6}
                        width="12"
                        height="12"
                        fill={active ? "#FF3D00" : "#EFEEEA"}
                        stroke={active ? "#FF3D00" : "#272625"}
                        strokeWidth="1.5"
                      />
                      <text
                        x={n.x}
                        y={n.y - 16}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight={active ? 600 : 400}
                        fill={active ? "#272625" : "rgba(39,38,37,0.5)"}
                        fontFamily="var(--font-jetbrains-mono), monospace"
                        style={{
                          paintOrder: "stroke",
                          stroke: "#EFEEEA",
                          strokeWidth: 5,
                          strokeLinejoin: "round",
                        }}
                      >
                        {n.lbl}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          CURVED MEMBRANE TRANSITION (Light #E6E4DF -> Dark #272625)
          ============================================================ */}
      <div className="relative h-14 w-full overflow-hidden bg-[var(--bg)]" aria-hidden="true">
        <svg
          viewBox="0 0 1440 56"
          preserveAspectRatio="none"
          className="block h-full w-full"
        >
          <path d="M 0 56 Q 720 -18 1440 56 L 1440 56 L 0 56 Z" fill="#272625" />
        </svg>
        <div className="absolute left-1/2 top-5 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-[var(--acc)]">
          <span className="pulse-ring absolute inset-0 rounded-full border border-[var(--acc)]" />
        </div>
      </div>

      {/* ============================================================
          SECTION 7: #proof — Dark #272625 Proof Metrics & Self-Test Bench
          ============================================================ */}
      <section
        id="proof"
        data-dark-band="true"
        className="dark w-full bg-[var(--dark)] text-[var(--dark-ink)]"
      >
        <div className="mx-auto max-w-[1440px] px-6 py-20 lg:px-16">
          <div className="mb-14 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--dark-2)]">
                05 / Deterministic Proof
              </div>
              <h2 className="mt-2 font-[family-name:var(--font-display)] text-[40px] font-normal leading-[0.98] tracking-[-0.02em] sm:text-[56px]">
                Every claim here<br />has a source<span className="text-[var(--acc)]">.</span>
              </h2>
            </div>
            <div className="lg:col-span-4 lg:col-start-9">
              <p className="lead-bar text-[14px] leading-relaxed text-[var(--dark-2)]">
                Don&apos;t trust AI to grade itself. Inspect our live verification matrix and run
                3 pure-TS red-team proofs directly in your browser.
              </p>
            </div>
          </div>

          {/* Metric Row 1: 100% Verbatim Quote Rate */}
          <div className="grid grid-cols-1 items-center gap-8 border-t border-[var(--dark-line)] py-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="num font-[family-name:var(--font-display)] text-[56px] leading-none text-[var(--dark-ink)]">
                100 %
              </div>
              <p className="mt-2 text-[14px] text-[var(--dark-ink-2)]">
                of confirmed claims anchored to exact character offsets.
              </p>
              <button
                type="button"
                onClick={() => setTraceMetricOpen((v) => !v)}
                className="mt-3 font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--dark-2)] hover:text-[var(--acc)]"
              >
                Firewall trace · 3 tiers {traceMetricOpen ? "↓" : "→"}
              </button>
              <div className={`trace-expand ${traceMetricOpen ? "is-open" : ""}`}>
                <div>
                  <div className="mt-3 space-y-1.5 border border-[var(--dark-line)] p-3 font-mono text-[11px] text-[var(--dark-2)]">
                    <div className="flex justify-between">
                      <span>TIER 1</span>
                      <span className="text-[var(--dark-ink)]">Exact substring match</span>
                    </div>
                    <div className="flex justify-between">
                      <span>TIER 2</span>
                      <span className="text-[var(--dark-ink)]">Normalized offset map-back</span>
                    </div>
                    <div className="flex justify-between">
                      <span>TIER 3</span>
                      <span className="text-[var(--acc)]">Hard block → audit.blockedClaims[]</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="hidden items-center justify-center lg:col-span-1 lg:flex">
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--acc)]" />
            </div>
            <div className="grid grid-cols-6 gap-2 sm:grid-cols-12 lg:col-span-6">
              {Array.from({ length: 12 }).map((_, i) => (
                <div
                  key={i}
                  title={`Tier check ${i + 1}/12 — verified verbatim`}
                  className="h-16 border border-[var(--acc)] bg-[var(--acc)]"
                />
              ))}
            </div>
          </div>

          {/* Metric Row 2: 118-Term Lexicon 100-Cell .pf-flows Matrix */}
          <div className="grid grid-cols-1 items-center gap-8 border-t border-[var(--dark-line)] py-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="num font-[family-name:var(--font-display)] text-[56px] leading-none text-[var(--dark-ink)]">
                118
              </div>
              <p className="mt-2 text-[14px] text-[var(--dark-ink-2)]">
                English + Hinglish vague terms caught before they become rework.
              </p>
              <div className="mt-2 font-mono text-[11px] uppercase text-[var(--dark-2)]">
                {hoveredCell !== null
                  ? `Cell #${hoveredCell + 1}: ${hoveredCell < 98 ? "Caught deterministically" : "Human review queue"}`
                  : "Hover any cell · 98 caught / 2 human review"}
              </div>
            </div>
            <div className="hidden items-center justify-center lg:col-span-1 lg:flex">
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--acc)]" />
            </div>
            <div className="lg:col-span-6">
              <div className="grid grid-cols-10 gap-1 sm:grid-cols-20 lg:grid-cols-25">
                {Array.from({ length: 100 }).map((_, idx) => {
                  const isOrange = idx < 98;
                  return (
                    <div
                      key={idx}
                      onMouseEnter={() => setHoveredCell(idx)}
                      onMouseLeave={() => setHoveredCell(null)}
                      className={`aspect-square transition-transform hover:scale-125 ${
                        isOrange
                          ? "bg-[var(--acc)]"
                          : "border border-[var(--dark-ink)] bg-transparent"
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          {/* Metric Row 3: Live Firewall Proof Bench */}
          <div className="grid grid-cols-1 items-start gap-8 border-t border-[var(--dark-line)] py-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="num font-[family-name:var(--font-display)] text-[56px] leading-none text-[var(--dark-ink)]">
                &lt;15 ms
              </div>
              <p className="mt-2 text-[14px] text-[var(--dark-ink-2)]">
                Pure-TypeScript self-test suite — zero Gemini quota consumed.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-4">
                <button type="button" onClick={handleRunProof} className="btn btn--acc">
                  <span>{proofResults ? "Re-run Firewall Proof" : "Run Firewall Proof"}</span>
                  <span className="arr" aria-hidden="true">→</span>
                </button>
                {proofResults && (
                  <span className="num font-mono text-[12px] uppercase text-[var(--acc)]">
                    {proofResults.filter((r) => r.passed).length}/{proofResults.length} PASSED
                  </span>
                )}
              </div>
            </div>
            <div className="hidden items-center justify-center pt-5 lg:col-span-1 lg:flex">
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--acc)]" />
            </div>
            <div className="lg:col-span-6">
              {!proofResults ? (
                <div className="dot-grid-dark tick p-6">
                  <div className="divide-y divide-[var(--dark-line)] font-mono text-[12px]">
                    {[
                      ["01", "Fake-Quote Injection", "Blocks unanchored LLM claims"],
                      ["02", "Vague-Term Smuggling", "Auto-downgrades vague overlaps"],
                      ["03", "Local PII Roundtrip", "Zero leaks + exact restore"],
                    ].map(([idx, name, desc]) => (
                      <div key={idx} className="flex items-center justify-between gap-2 py-3">
                        <span className="text-[var(--dark-ink)]">
                          <span className="mr-3 text-[var(--dark-2)]">{idx}</span>
                          {name}
                        </span>
                        <span className="hidden text-[11px] text-[var(--dark-2)] sm:inline">{desc}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {proofResults.map((r, idx) => {
                    const isOpen = expandedProofId === r.id;
                    return (
                      <div key={r.id} className="tick bg-[rgba(224,222,215,0.03)]">
                        <button
                          type="button"
                          onClick={() => setExpandedProofId(isOpen ? null : r.id)}
                          className="flex w-full items-center justify-between gap-3 p-4 text-left"
                        >
                          <div className="flex items-center gap-2.5">
                            {r.passed ? (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--acc)]" />
                            ) : (
                              <XCircle className="h-4 w-4 shrink-0 text-red-400" />
                            )}
                            <span className="font-mono text-[11px] text-[var(--dark-2)]">
                              0{idx + 1}
                            </span>
                            <span className="font-sans text-[14px] font-semibold text-[var(--dark-ink)]">
                              {r.title}
                            </span>
                          </div>
                          <span className="num font-mono text-[11px] uppercase text-[var(--acc)]">
                            {r.passed ? "PASS" : "FAIL"} · {r.durationMs}ms {isOpen ? "−" : "+"}
                          </span>
                        </button>
                        <div className={`trace-expand ${isOpen ? "is-open" : ""}`}>
                          <div>
                            <div className="border-t border-[var(--dark-line)] px-4 pb-4 pt-3">
                              <p className="text-[13px] text-[var(--dark-ink-2)]">{r.summary}</p>
                              <div className="mt-2.5 space-y-1 font-mono text-[11px] text-[var(--dark-2)]">
                                {r.proofDetail.map((line, i) => (
                                  <div key={i}>› {line}</div>
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          SECTION 8: #compiler — Live Brief Compiler Studio & 5 Presets
          ============================================================ */}
      <section
        id="compiler"
        className="mx-auto max-w-[1440px] px-6 py-24 lg:px-16"
      >
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--ink-2)]">
              06 / Live Brief Compiler
            </div>
            <h2 className="mt-2 font-[family-name:var(--font-display)] text-[38px] font-normal leading-none tracking-[-0.02em] sm:text-[54px]">
              Run it on your request<span className="text-[var(--acc)]">.</span>
            </h2>
          </div>
          <p className="lead-bar max-w-[360px] text-[13px] leading-relaxed text-[var(--ink-2)]">
            Paste any WhatsApp export, email, or vague message — or click one of the 5 stress-test
            presets below.
          </p>
        </div>

        {/* Elevated SumsLab .tick Live Compiler Window */}
        <div className="tick bg-[var(--paper)]">
          <div className="flex min-h-12 flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-2 sm:px-5">
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.05em]">
              <span className="font-semibold text-[var(--ink)]">Compiler</span>
              <span className="text-[var(--ink-3)]">/</span>
              <span className="text-[var(--ink-2)]">Raw Request Intake</span>
              <span className="text-[var(--ink-3)]">/</span>
              <span className="text-[var(--acc)]">
                {engineMode === "local" ? "Local TS Engine" : "Gemini + TS Firewall"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="num text-[var(--ink-2)]">
                <strong className="text-[var(--ink)]">{livePreview.words}</strong> words
              </span>
              <span className="text-[var(--ink-3)]">·</span>
              <span className="num text-[var(--ink-2)]">
                <strong className={livePreview.vaguenessCount > 0 ? "text-[var(--acc)]" : "text-[var(--ink)]"}>
                  {livePreview.vaguenessCount}
                </strong>{" "}
                vague
              </span>
              <span className="text-[var(--ink-3)]">·</span>
              <span className="num text-[var(--ink-2)]">
                <strong className={livePreview.trapCount > 0 ? "text-[var(--warn)]" : "text-[var(--ink)]"}>
                  {livePreview.trapCount}
                </strong>{" "}
                traps
              </span>
              <span className="text-[var(--ink-3)]">·</span>
              <span className="num text-[var(--ink-2)]">
                <strong className={livePreview.pii.totalMasked > 0 ? "text-[var(--ok)]" : "text-[var(--ink)]"}>
                  {livePreview.pii.totalMasked}
                </strong>{" "}
                PII
              </span>
            </div>
          </div>

          <div className="dot-grid relative p-4 sm:p-6">
            <label htmlFor="quira-raw-input" className="sr-only">
              Paste raw client project request
            </label>
            <textarea
              id="quira-raw-input"
              value={rawInput}
              onChange={(e) => {
                onChangeInput(e.target.value);
                if (streamError) onDismissError();
              }}
              placeholder="Paste a vague client email, WhatsApp chat export, or raw message..."
              rows={6}
              className="w-full resize-y border border-[var(--line)] bg-[var(--paper-pure)] p-4 font-mono text-[13px] leading-[1.65] text-[var(--ink)] outline-none transition-colors placeholder:text-[var(--ink-off)] focus:border-[var(--acc)] sm:p-5 sm:text-[14px]"
            />

            {livePreview.normalized.wasTruncated && (
              <div className="mt-2.5 flex items-center gap-2 border border-[var(--warn)] bg-[var(--warn-bg)] px-3 py-2 font-mono text-[11px] text-[var(--warn)]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Input exceeds 15,000 chars ({livePreview.normalized.originalLength}) — first
                  15,000 chars analyzed cleanly.
                </span>
              </div>
            )}

            {streamError && (
              <div
                role="alert"
                className="mt-2.5 flex items-center justify-between gap-3 border border-[var(--err)] bg-[var(--err-bg)] px-3.5 py-2.5 font-mono text-[12px] text-[var(--err)]"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{streamError}</span>
                </div>
                <button
                  type="button"
                  onClick={onDismissError}
                  className="font-mono text-[11px] uppercase underline"
                >
                  Dismiss
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] bg-[var(--paper)] px-4 py-3.5 sm:px-5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onTogglePiiShield}
                className={`btn--ghost ${
                  piiShieldEnabled
                    ? "border-[var(--ok)] text-[var(--ok)]"
                    : "border-[var(--warn)] text-[var(--warn)]"
                }`}
              >
                {piiShieldEnabled ? (
                  <ShieldCheck className="h-3.5 w-3.5" />
                ) : (
                  <ShieldOff className="h-3.5 w-3.5" />
                )}
                <span>[ PII SHIELD: {piiShieldEnabled ? "ON" : "OFF"} ]</span>
              </button>

              <button type="button" onClick={onOpenPayload} className="btn--ghost">
                <Eye className="h-3.5 w-3.5" />
                <span>[ INSPECT PAYLOAD ]</span>
              </button>

              <div className="inline-flex border border-[var(--line)]">
                <button
                  type="button"
                  onClick={() => onChangeEngineMode("auto")}
                  className={`h-9 px-3 font-mono text-[11px] uppercase tracking-[0.04em] transition-colors ${
                    engineMode === "auto"
                      ? "bg-[var(--ink)] text-[var(--paper)]"
                      : "bg-transparent text-[var(--ink-2)] hover:text-[var(--ink)]"
                  }`}
                >
                  Gemini Auto
                </button>
                <button
                  type="button"
                  onClick={() => onChangeEngineMode("local")}
                  className={`h-9 border-l border-[var(--line)] px-3 font-mono text-[11px] uppercase tracking-[0.04em] transition-colors ${
                    engineMode === "local"
                      ? "bg-[var(--ink)] text-[var(--paper)]"
                      : "bg-transparent text-[var(--ink-2)] hover:text-[var(--ink)]"
                  }`}
                >
                  Local (0 Quota)
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onAnalyze()}
              disabled={isStreaming}
              className="btn btn--acc w-full sm:w-auto"
            >
              <span>{isStreaming ? "Running 4-stage pipeline…" : "Compile Verified Brief"}</span>
              <span className="arr" aria-hidden="true">→</span>
            </button>
          </div>
        </div>

        {/* Live 4-Stage SSE Pipeline Stepper */}
        <div className="mt-8 grid grid-cols-1 gap-4 border-t border-[var(--line)] pt-6 sm:grid-cols-2 lg:grid-cols-4">
          {pipelineStages.map((stage) => {
            const active = stage.status === "running";
            const done = stage.status === "done";
            const fallback = stage.status === "fallback";
            return (
              <div key={stage.id} className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center font-mono text-[9px] font-semibold ${
                      active
                        ? "bg-[var(--acc)] text-white"
                        : done
                          ? "bg-[var(--ink)] text-[var(--paper)]"
                          : fallback
                            ? "border border-[var(--acc)] text-[var(--acc)]"
                            : "border border-[var(--ink-3)] text-[var(--ink-off)]"
                    }`}
                  >
                    {stage.index}
                  </span>
                  <span className="font-[family-name:var(--font-display)] text-[13px] font-medium">
                    {stage.label}
                  </span>
                  {stage.durationMs !== undefined && (
                    <span className="num ml-auto font-mono text-[10px] text-[var(--ink-2)]">
                      {stage.durationMs}ms
                    </span>
                  )}
                </div>
                <p className="pl-6 font-mono text-[10px] text-[var(--ink-2)]">{stage.detail}</p>
              </div>
            );
          })}
        </div>

        {/* 5 Judge Stress-Test Presets */}
        <div className="mt-14">
          <div className="mb-4 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--ink-2)]">
            Five Honest Stress-Test Presets
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {JUDGE_PRESETS.map((preset) => {
              const isLoaded = rawInput.trim() === preset.text.trim();
              return (
                <article
                  key={preset.id}
                  className={`tick flex flex-col justify-between bg-[var(--paper)] p-4 ${
                    isLoaded ? "tick-acc tr-hl" : ""
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between border-b border-[var(--line)] pb-2 font-mono text-[10px] uppercase tracking-[0.06em]">
                      <span className="text-[var(--ink-2)]">{preset.tag}</span>
                      <span className="num font-semibold text-[var(--acc)]">{preset.index}</span>
                    </div>
                    <h3 className="mt-3 font-[family-name:var(--font-display)] text-[16px] font-medium text-[var(--ink)]">
                      {preset.title}
                    </h3>
                    <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--ink-2)]">
                      {preset.subtitle}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => onLoadPreset(preset.id)}
                      className="btn--ghost flex-1 justify-center"
                    >
                      [ LOAD ]
                    </button>
                    <button
                      type="button"
                      disabled={isStreaming}
                      onClick={() => onAnalyze(preset.text)}
                      className="h-9 flex-1 border border-[var(--ink)] bg-[var(--ink)] font-mono text-[11px] uppercase text-[var(--paper)] transition-colors hover:border-[var(--acc)] hover:bg-[var(--acc)] hover:text-white disabled:opacity-40"
                    >
                      RUN →
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Dark #272625 SumsLab Footer */}
      <footer
        data-dark-band="true"
        className="dark border-t border-[var(--dark-line)] bg-[var(--dark)] text-[var(--dark-ink)]"
      >
        <div className="mx-auto flex min-h-24 max-w-[1440px] flex-wrap items-center justify-between gap-4 px-6 py-6 lg:px-16">
          <div className="flex items-center gap-6">
            <span className="font-[family-name:var(--font-display)] text-[14px] font-semibold tracking-[0.06em]">
              QUIRA <span className="font-normal text-[var(--dark-2)]">|</span> BRIEF
            </span>
            <span className="font-mono text-[11px] text-[var(--dark-2)]">
              Team Knight Rebels · Priyesh Raj &amp; Shyam Swaroop N
            </span>
          </div>
          <div className="font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--dark-2)]">
            Local-first IndexedDB · Zero mandatory login · Round 2 Build
          </div>
        </div>
      </footer>
    </div>
  );
}
