"use client";

import { useEffect, useState } from "react";
import type { WorkbenchView } from "@/hooks/useBriefWorkbench";

export type LandingSectionId =
  | "hero"
  | "dimensions"
  | "pipeline"
  | "proof"
  | "compiler";

const NAV_SHORTCUTS: Array<{ id: LandingSectionId; label: string }> = [
  { id: "hero", label: "Overview" },
  { id: "dimensions", label: "Dimensions" },
  { id: "pipeline", label: "Pipeline" },
  { id: "proof", label: "Proof" },
  { id: "compiler", label: "Compiler" },
];

interface MastheadProps {
  view: WorkbenchView;
  hasActiveSession: boolean;
  savedCount: number;
  onNavigateSection: (sectionId: LandingSectionId) => void;
  onOpenCompiler: () => void;
  onGoWorkbench: () => void;
  onOpenSessions: () => void;
  onPrivacyWipe: () => void;
}

/**
 * Exact SumsLab 56px fixed header with:
 * - Isometric cube brand mark
 * - 5 custom Quira Brief shortcuts with -12px spring-overshoot #FF3D00 dot
 * - Smart dark-band inversion (#272625 / #E0DED7) when scrolled over [data-dark-band]
 */
export function Masthead({
  view,
  hasActiveSession,
  savedCount,
  onNavigateSection,
  onOpenCompiler,
  onGoWorkbench,
  onOpenSessions,
  onPrivacyWipe,
}: MastheadProps) {
  const [activeSection, setActiveSection] = useState<LandingSectionId>("hero");
  const [isOverDark, setIsOverDark] = useState(false);
  const [isAccHidden, setIsAccHidden] = useState(false);

  useEffect(() => {
    const onAccEvent = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail;
      setIsAccHidden(Boolean(detail && view === "intake"));
    };

    const onScroll = () => {
      // Hide seamlessly in orange accent mode when #access (.fin2) floods the viewport
      const compilerEl = document.getElementById("compiler");
      const accByScroll = Boolean(
        compilerEl &&
          view === "intake" &&
          compilerEl.getBoundingClientRect().top <= (window.innerHeight || 900) * 0.68
      );
      const accEl = document.querySelector<HTMLElement>("[data-acc-active='true']");
      setIsAccHidden(Boolean((accByScroll || accEl) && view === "intake"));

      // Check dark band intersection directly beneath header center (y = 28px)
      const darkBands = Array.from(
        document.querySelectorAll<HTMLElement>("[data-dark-band]")
      );
      const overDark = darkBands.some((el) => {
        const rect = el.getBoundingClientRect();
        return rect.top <= 56 && rect.bottom >= 12;
      });
      setIsOverDark(overDark);

      if (view !== "intake") return;

      // Track current active shortcut section
      let current: LandingSectionId = "hero";
      for (const s of NAV_SHORTCUTS) {
        const el = document.getElementById(s.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= 200) {
          current = s.id;
        }
      }
      setActiveSection(current);
    };

    onScroll();
    window.addEventListener("qb-acc-active", onAccEvent);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("qb-acc-active", onAccEvent);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [view]);

  return (
    <header
      className={`qb-nav fixed left-0 right-0 top-0 z-50 h-14 w-full border-b ${
        isAccHidden ? "is-acc is-hidden" : isOverDark ? "is-dark" : ""
      }`}
    >
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-4 px-5 lg:px-16">
        {/* Left: Isometric Cube Mark + Brand */}
        <button
          type="button"
          onClick={() => onNavigateSection("hero")}
          className="flex shrink-0 items-center gap-2.5 text-left"
          aria-label="Quira Brief Home"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <polygon
              points="10,1.5 18,6 10,10.5 2,6"
              fill={isOverDark ? "#E0DED7" : "#272625"}
            />
            <polygon points="2,6 10,10.5 10,18.5 2,14" fill="#FF3D00" />
            <polygon points="18,6 10,10.5 10,18.5 18,14" fill="#6A6966" />
          </svg>
          <span className="font-[family-name:var(--font-display)] text-[14px] font-semibold tracking-[0.06em]">
            QUIRA <span className="qb-nav-sep font-normal text-[var(--ink-3)]">|</span> BRIEF
          </span>
        </button>

        {/* Center: 5 Custom Quira Brief Shortcuts */}
        <nav
          className="hidden items-center gap-6 md:flex lg:gap-8"
          aria-label="Primary Shortcuts"
        >
          {NAV_SHORTCUTS.map((item) => {
            const isActive = view === "intake" && activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigateSection(item.id)}
                className={`nav-link ${isActive ? "is-active" : ""}`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Right: Bracketed micro-controls + Signature #FF3D00 CTA */}
        <div className="flex shrink-0 items-center gap-3 lg:gap-4">
          <button
            type="button"
            onClick={onOpenSessions}
            className="btn--ghost hidden sm:inline-flex"
            title="Open saved local IndexedDB briefs"
          >
            [ SESSIONS <span className="num text-[var(--acc)]">{savedCount}</span> ]
          </button>

          {savedCount > 0 && (
            <button
              type="button"
              onClick={onPrivacyWipe}
              className="btn--ghost hidden xl:inline-flex"
              title="Erase all local IndexedDB data and cache"
            >
              [ WIPE ]
            </button>
          )}

          <button
            type="button"
            onClick={
              view === "workbench"
                ? onOpenCompiler
                : hasActiveSession
                  ? onGoWorkbench
                  : onOpenCompiler
            }
            className="nav-cta inline-flex items-center gap-1.5 font-sans text-[13px] font-semibold text-[var(--acc)] transition-colors hover:opacity-80 lg:text-[14px]"
          >
            <span>
              {view === "workbench"
                ? "New brief"
                : hasActiveSession
                  ? "Open workbench"
                  : "Try compiler"}
            </span>
            <span className="arr" aria-hidden="true">→</span>
          </button>
        </div>
      </div>
    </header>
  );
}
