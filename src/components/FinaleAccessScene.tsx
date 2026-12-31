"use client";

import { useEffect, useRef, useState } from "react";

interface FinaleAccessSceneProps {
  rawInput: string;
  onChangeInput: (val: string) => void;
  onOpenCompiler: () => void;
  onNavigateSection: (id: "hero" | "dimensions" | "pipeline" | "proof" | "compiler") => void;
}

/**
 * Verbatim SumsLab #access (.fin2) expanding #FF3D00 orange circle finale
 * + exact 96px dark #272625 footer underneath.
 *
 * The orange disc blooms radially straight out of the incoming center comet dot
 * when #access top crosses 66% viewport height, hides the fixed Masthead seamlessly
 * via `data-acc-active="true"`, runs the exact dot -> hairline -> .tick field reveal,
 * and hands directly into CompilerStudioModal on "Try compiler →".
 */
export function FinaleAccessScene({
  rawInput,
  onChangeInput,
  onOpenCompiler,
  onNavigateSection,
}: FinaleAccessSceneProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const pinRef = useRef<HTMLDivElement | null>(null);
  const orgRef = useRef<HTMLDivElement | null>(null);
  const discRef = useRef<HTMLDivElement | null>(null);
  const [quickPrompt, setQuickPrompt] = useState("");
  const [isActive, setIsActive] = useState(false);

  // Sync quick prompt cleanly with rawInput only if empty on mount
  useEffect(() => {
    const section = sectionRef.current;
    const pin = pinRef.current;
    const org = orgRef.current;
    const disc = discRef.current;
    if (!section || !pin || !org || !disc) return;

    const LEAD = 0.66;
    let wasOn = false;
    let prevScrollY = window.scrollY;
    let rafId = 0;

    const computeScale = () => {
      const vw = window.innerWidth || 1440;
      const vh = window.innerHeight || 900;
      const finS = Math.min(1, vw / 620, vh / 640);
      section.style.setProperty("--fin-s", (vw < 768 ? 1 : Math.max(0.75, finS)).toFixed(4));
    };
    computeScale();

    const frame = () => {
      rafId = 0;
      const r = section.getBoundingClientRect();
      const vw = window.innerWidth || 1440;
      const vh = window.innerHeight || 900;
      const curY = window.scrollY;
      const jumpedFast = Math.abs(curY - prevScrollY) > vh * 0.85 || r.top <= 40;
      prevScrollY = curY;

      // Exact SumsLab hysteresis: enter at 0.66 * vh, exit at 0.81 * vh
      const on = r.top <= vh * (wasOn ? LEAD + 0.15 : LEAD);
      if (on !== wasOn) {
        wasOn = on;
        setIsActive(on);
        section.classList.toggle("on", on);
        section.classList.toggle("lead-in", on);
        section.classList.toggle("fin-instant", on && jumpedFast);
        section.dataset.accActive = on ? "true" : "false";
        window.dispatchEvent(new CustomEvent("qb-acc-active", { detail: on }));
      } else if (!on && section.classList.contains("fin-instant")) {
        section.classList.remove("fin-instant");
      }

      const hold = on && r.bottom >= vh;
      section.classList.toggle("hold", hold);

      // Anchor expanding orange disc origin directly on the center seam point
      const pr = pin.getBoundingClientRect();
      const originX = vw / 2;
      const originY = Math.max(0, Math.min(vh, r.top));
      org.style.left = `${(originX - pr.left).toFixed(1)}px`;
      org.style.top = `${(originY - pr.top).toFixed(1)}px`;

      const cover = (Math.hypot(vw, vh * 2.4) / 2 / 380) * 1.14;
      disc.style.transform = `scale(${on ? cover.toFixed(4) : "0.012"})`;
    };

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(frame);
    };

    const onResize = () => {
      computeScale();
      schedule();
    };

    frame();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", onResize);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickPrompt.trim();
    if (trimmed) {
      onChangeInput(trimmed);
    } else if (!rawInput.trim()) {
      onChangeInput("Build a modern website quickly");
    }
    onOpenCompiler();
  };

  return (
    <>
      <section
        id="compiler"
        ref={sectionRef}
        data-acc-active={isActive ? "true" : "false"}
        data-dark-band="true"
        className="fin2 dark"
      >
        <div ref={pinRef} className="fin-pin">
          <div ref={orgRef} className="fin-a">
            <div ref={discRef} className="fin-disc" />
          </div>

          <div className="fin-c">
            <form className="fin-in" onSubmit={handleSubmit} noValidate>
              <span className="fin-ln">
                <span className="fin-eyebrow">Live Compiler</span>
              </span>
              <span className="fin-ln fin-h">
                <span>Verify every</span>
              </span>
              <span className="fin-ln fin-h">
                <span>brief.</span>
              </span>

              <span className="fin-ln fin-row">
                <span>
                  <span className="fin-field tick">
                    <input
                      type="text"
                      name="brief"
                      value={quickPrompt}
                      onChange={(e) => setQuickPrompt(e.target.value)}
                      placeholder="Paste a client request…"
                      aria-label="Paste a vague client project request"
                      autoComplete="off"
                    />
                    <button type="submit" className="fin-btn">
                      <span>Try compiler →</span>
                    </button>
                  </span>
                </span>
              </span>

              <span className="fin-ln">
                <span className="fin-note">
                  Zero silent assumptions · Verified locally in &lt;15 ms
                </span>
              </span>
            </form>
          </div>
        </div>
      </section>

      {/* Exact SumsLab 96px dark #272625 footer sitting cleanly below the orange screen */}
      <footer id="footer" data-dark-band="true" className="fin-footer dark">
        <div className="mx-auto flex min-h-24 max-w-[1440px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-6 text-[13px] font-semibold lg:px-16">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 sm:gap-x-10">
            <button
              type="button"
              onClick={() => onNavigateSection("hero")}
              className="font-[family-name:var(--font-display)] text-[14px] uppercase tracking-[0.04em] transition-colors"
            >
              QUIRA <span className="font-normal text-[var(--dark-2)]">|</span> BRIEF
            </button>
            <button
              type="button"
              onClick={() => onNavigateSection("dimensions")}
              className="transition-colors"
            >
              Dimensions
            </button>
            <button
              type="button"
              onClick={() => onNavigateSection("pipeline")}
              className="transition-colors"
            >
              Pipeline
            </button>
            <button
              type="button"
              onClick={() => onNavigateSection("proof")}
              className="transition-colors"
            >
              Proof
            </button>
          </div>

          <div className="font-mono text-[11px] font-normal uppercase tracking-[0.05em] text-[var(--dark-2)]">
            Team Knight Rebels
          </div>
        </div>
      </footer>
    </>
  );
}
