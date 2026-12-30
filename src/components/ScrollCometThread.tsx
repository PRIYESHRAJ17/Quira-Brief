"use client";

import { useEffect, useState } from "react";

/**
 * SumsLab-inspired global vertical #FF3D00 scroll signal comet.
 * Renders a razor-thin right-edge architectural progress rail + glowing orange dot
 * with subtle section percentage readout as you scroll through the 3D story.
 */
export function ScrollCometThread() {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const update = () => {
      const doc = document.documentElement;
      const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
      setProgress(Math.max(0, Math.min(1, window.scrollY / maxScroll)));
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  const topPct = 10 + progress * 80;

  return (
    <div
      className="pointer-events-none fixed bottom-0 right-4 top-14 z-30 hidden lg:block"
      aria-hidden="true"
    >
      {/* Background hairline track */}
      <div className="absolute bottom-[10%] right-[3px] top-[10%] w-[1px] bg-[var(--ink-3)]" />

      {/* Active orange comet trail */}
      <div
        className="absolute right-[2.75px] top-[10%] w-[1.5px] bg-[var(--acc)]"
        style={{ height: `${progress * 80}%` }}
      />

      {/* Glowing pulsing orange node */}
      <div
        className="absolute right-[-1px] -translate-y-1/2"
        style={{ top: `${topPct}%` }}
      >
        <span className="relative flex h-[9px] w-[9px] items-center justify-center rounded-full bg-[var(--acc)]">
          <span className="pulse-ring absolute inset-0 rounded-full border border-[var(--acc)]" />
        </span>
      </div>
    </div>
  );
}
