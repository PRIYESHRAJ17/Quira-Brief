"use client";

import { useEffect, useRef, useState } from "react";
import type { EngineMode, PipelineStageState } from "@/hooks/useBriefWorkbench";
import { HeroCubesCanvas } from "@/components/three/HeroCubesCanvas";
import { ExplodedDimensionsScene } from "@/components/ExplodedDimensionsScene";
import { PipelineStepperScene } from "@/components/PipelineStepperScene";
import { AskGraphScene } from "@/components/AskGraphScene";
import { ArchMembraneScene } from "@/components/ArchMembraneScene";
import { ProofDarkScene } from "@/components/ProofDarkScene";
import { FinaleAccessScene } from "@/components/FinaleAccessScene";
import { CompilerStudioModal } from "@/components/CompilerStudioModal";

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
  isCompilerOpen: boolean;
  onOpenCompiler: () => void;
  onCloseCompiler: () => void;
  onNavigateSection: (id: "hero" | "dimensions" | "pipeline" | "proof" | "compiler") => void;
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
  isCompilerOpen,
  onOpenCompiler,
  onCloseCompiler,
  onNavigateSection,
}: SumsLabLandingProps) {
  // Scroll progress tracking for 3D morphs, manifesto illumination, 3D-to-flat trace, and stepper
  const heroRef = useRef<HTMLElement | null>(null);
  const manifestRef = useRef<HTMLElement | null>(null);

  const [heroProgress, setHeroProgress] = useState(0);
  const [manifestProgress, setManifestProgress] = useState(0);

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
    };

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const scrollToCompiler = () => {
    onOpenCompiler();
  };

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
        <div className="absolute inset-0 z-0 opacity-30 md:opacity-95">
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

              <h1 className="font-[family-name:var(--font-display)] text-[44px] font-normal leading-[0.94] tracking-[-0.028em] text-[var(--ink)] sm:text-[74px] sm:leading-[0.92] lg:text-[96px]">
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
                  href="#dimensions"
                  className="btn bg-[var(--bg)]"
                >
                  <span>See 6 Dimensions</span>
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
          SECTION 3: #dimensions — Exact SumsLab 4-Layer Exploded Isometric Stack
          ============================================================ */}
      <ExplodedDimensionsScene onJumpCompiler={scrollToCompiler} />

      {/* ============================================================
          SECTION 5: #pipeline — Exact SumsLab Scroll-Advancing 5-Step Rail
          ============================================================ */}
      <PipelineStepperScene />

      {/* ============================================================
          SECTION 6: #graph — Exact SumsLab Interactive Ask-the-Graph Scene
          ============================================================ */}
      <AskGraphScene onJumpCompiler={scrollToCompiler} />

      {/* ============================================================
          SECTION 6.5: #arch — Exact SumsLab Elastic Dark Membrane & 32-Cube 3D Morph
          ============================================================ */}
      <ArchMembraneScene />

      {/* ============================================================
          SECTION 7: #proof — Exact SumsLab Dark Scroll-Threaded Metrics & Quotes
          ============================================================ */}
      <ProofDarkScene />

      {/* ============================================================
          SECTION 8: #compiler (.fin2) — Verbatim SumsLab Full-Screen #FF3D00 Finale
          ============================================================ */}
      <FinaleAccessScene
        rawInput={rawInput}
        onChangeInput={onChangeInput}
        onOpenCompiler={onOpenCompiler}
        onNavigateSection={onNavigateSection}
      />

      {/* Full Live Brief Compiler Studio Modal (preserves 100% of Round 2 features) */}
      <CompilerStudioModal
        open={isCompilerOpen}
        onClose={onCloseCompiler}
        rawInput={rawInput}
        onChangeInput={onChangeInput}
        piiShieldEnabled={piiShieldEnabled}
        onTogglePiiShield={onTogglePiiShield}
        engineMode={engineMode}
        onChangeEngineMode={onChangeEngineMode}
        livePreview={livePreview}
        isStreaming={isStreaming}
        pipelineStages={pipelineStages}
        streamError={streamError}
        onDismissError={onDismissError}
        onAnalyze={onAnalyze}
        onLoadPreset={onLoadPreset}
        onOpenPayload={onOpenPayload}
      />
    </div>
  );
}
