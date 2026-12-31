"use client";

import { useEffect, useLayoutEffect, useState } from "react";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

/**
 * Exact SumsLab split orange #FF3D00 curtain preloader.
 * Phase 1 (0–420ms): white 1.5px center thread drops + white node dot locks.
 * Phase 2 (420–1120ms): left/right shutters part cleanly outward via cubic-bezier(.7,0,.2,1).
 */
export function CurtainPreloader() {
  const [phase, setPhase] = useState<"closed" | "opening" | "done">("closed");

  useIsomorphicLayoutEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const skip =
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("skipPreloader") === "1";

    if (prefersReduced || skip) {
      setPhase("done");
      return;
    }

    const openTimer = window.setTimeout(() => setPhase("opening"), 420);
    const doneTimer = window.setTimeout(() => setPhase("done"), 1140);
    return () => {
      window.clearTimeout(openTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  if (phase === "done") return null;

  const isOpening = phase === "opening";

  return (
    <div
      className={`fixed inset-0 z-[100] flex w-screen overflow-hidden ${
        isOpening ? "pointer-events-none" : "pointer-events-auto bg-[var(--acc)]"
      }`}
      aria-hidden="true"
    >
      <div
        className="pre-shutter relative h-full w-1/2 bg-[var(--acc)]"
        style={{
          transform: isOpening ? "translateX(-101%)" : "translateX(0%)",
        }}
      />
      <div
        className="pre-shutter relative h-full w-1/2 bg-[var(--acc)]"
        style={{
          transform: isOpening ? "translateX(101%)" : "translateX(0%)",
        }}
      />
      <div
        className={`pointer-events-none absolute inset-0 transition-opacity duration-200 ${
          isOpening ? "opacity-0" : "opacity-100"
        }`}
      >
        <div className="pre-line absolute left-1/2 top-0 h-1/2 w-[1.5px] -translate-x-1/2 bg-white" />
        <div className="pre-dot absolute left-1/2 top-1/2 h-3.5 w-3.5 rounded-full bg-white" />
        <div className="absolute left-1/2 top-[calc(50%+26px)] -translate-x-1/2 whitespace-nowrap font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-white">
          QUIRA | BRIEF
        </div>
      </div>
    </div>
  );
}
