"use client";

import { useEffect, useRef } from "react";

/**
 * Silky 60fps global #FF3D00 orange dot follower mirroring sumslab.com.
 * Uses rAF lerp + transform: translate3d with zero React re-renders.
 */
export function OrangeCursor() {
  const dotRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const fineHover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!fineHover || window.innerWidth < 768) return;

    document.body.classList.add("qb-dot-cursor");

    let targetX = -100;
    let targetY = -100;
    let ringX = -100;
    let ringY = -100;
    let visible = false;
    let interactive = false;
    let inReticleZone = false;
    let onOrange = false;
    let rafId = 0;

    const applyCursorState = (el: HTMLElement | null) => {
      inReticleZone = Boolean(el?.closest("[data-reticle-zone]"));
      interactive = Boolean(
        el?.closest("a, button, [role='button'], [role='tab'], select, label")
      );
      onOrange = Boolean(el?.closest(".fin2.on .fin-disc, .fin2.on .fin-in"));
    };

    const onMove = (e: MouseEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      visible = true;
      applyCursorState(e.target as HTMLElement | null);
    };

    const onHitTest = () => {
      if (!visible) return;
      const el = document.elementFromPoint(targetX, targetY) as HTMLElement | null;
      applyCursorState(el);
    };

    const onLeave = () => {
      visible = false;
    };

    const tick = () => {
      ringX += (targetX - ringX) * 0.22;
      ringY += (targetY - ringY) * 0.22;

      const dotColor = onOrange ? "#000000" : "";

      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${targetX}px, ${targetY}px, 0) translate(-50%, -50%) scale(${
          interactive ? 1.3 : 1
        })`;
        dotRef.current.style.opacity = visible && !inReticleZone ? "1" : "0";
        dotRef.current.style.backgroundColor = dotColor;
      }

      if (ringRef.current) {
        const scale = interactive ? 1.65 : 1;
        ringRef.current.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%) scale(${scale})`;
        ringRef.current.style.opacity =
          visible && !inReticleZone ? (interactive ? "0.85" : "0.38") : "0";
        ringRef.current.style.borderColor = dotColor;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const onClickHitTest = () => {
      window.requestAnimationFrame(onHitTest);
    };

    window.addEventListener("mousemove", onMove, { passive: true });
    window.addEventListener("scroll", onHitTest, { passive: true });
    window.addEventListener("qb-acc-active", onHitTest);
    document.addEventListener("transitionend", onHitTest);
    document.addEventListener("click", onClickHitTest);
    document.addEventListener("mouseleave", onLeave);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      document.body.classList.remove("qb-dot-cursor");
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("scroll", onHitTest);
      window.removeEventListener("qb-acc-active", onHitTest);
      document.removeEventListener("transitionend", onHitTest);
      document.removeEventListener("click", onClickHitTest);
      document.removeEventListener("mouseleave", onLeave);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <>
      <div
        ref={ringRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-[94] h-5 w-5 rounded-full border border-[var(--acc)] opacity-0 transition-opacity duration-150"
      />
      <div
        ref={dotRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-[95] h-2 w-2 rounded-full bg-[var(--acc)] opacity-0 transition-opacity duration-150"
      />
    </>
  );
}
