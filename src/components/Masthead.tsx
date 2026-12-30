"use client";

import type { WorkbenchView } from "@/hooks/useBriefWorkbench";

interface MastheadProps {
  view: WorkbenchView;
  hasActiveSession: boolean;
  savedCount: number;
  onGoIntake: () => void;
  onGoWorkbench: () => void;
  onOpenProof: () => void;
  onOpenSessions: () => void;
  onPrivacyWipe: () => void;
}

/**
 * SumsLab-exact 56px fixed top navigation bar.
 * Solid var(--bg) with 1px bottom hairline, -12px spring-overshoot orange hover dot,
 * and right-side #FF3D00 action link.
 */
export function Masthead({
  view,
  hasActiveSession,
  savedCount,
  onGoIntake,
  onGoWorkbench,
  onOpenProof,
  onOpenSessions,
  onPrivacyWipe,
}: MastheadProps) {
  return (
    <header className="sticky top-0 z-50 h-14 w-full border-b border-[var(--line)] bg-[var(--bg)]">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between px-6 lg:px-16">
        {/* Left: Brand + Primary Nav */}
        <div className="flex items-center gap-8 lg:gap-14">
          <button
            type="button"
            onClick={onGoIntake}
            className="flex cursor-pointer items-center gap-2.5 text-left"
            aria-label="Quira Brief Home"
          >
            {/* Geometric 3-face isometric cube mark mirroring SumsLab */}
            <svg
              width="18"
              height="18"
              viewBox="0 0 20 20"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <polygon points="10,1.5 18,6 10,10.5 2,6" fill="#272625" />
              <polygon points="2,6 10,10.5 10,18.5 2,14" fill="#FF3D00" />
              <polygon points="18,6 10,10.5 10,18.5 18,14" fill="#6A6966" />
            </svg>
            <span className="font-[family-name:var(--font-display)] text-[14px] font-semibold tracking-[0.06em] text-[var(--ink)]">
              QUIRA <span className="text-[var(--ink-3)] font-normal">|</span> BRIEF
            </span>
          </button>

          <nav className="hidden items-center gap-8 md:flex" aria-label="Primary">
            <button
              type="button"
              onClick={onGoIntake}
              className={`nav-link ${view === "intake" ? "is-active" : ""}`}
            >
              Intake
            </button>
            <button
              type="button"
              onClick={onGoWorkbench}
              disabled={!hasActiveSession}
              className={`nav-link disabled:cursor-not-allowed disabled:opacity-35 ${
                view === "workbench" ? "is-active" : ""
              }`}
            >
              Workbench
            </button>
            <button
              type="button"
              onClick={onOpenProof}
              className="nav-link"
            >
              Architecture
            </button>
          </nav>
        </div>

        {/* Right: Bracketed micro-controls + SumsLab orange arrow CTA */}
        <div className="flex items-center gap-3 lg:gap-5">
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
            onClick={view === "workbench" ? onGoIntake : hasActiveSession ? onGoWorkbench : onGoIntake}
            className="nav-cta inline-flex cursor-pointer items-center gap-1.5 font-sans text-[14px] font-semibold text-[var(--acc)] transition-colors hover:text-[var(--ink)]"
          >
            <span>{view === "workbench" ? "New brief" : hasActiveSession ? "Open brief" : "Compile brief"}</span>
            <span className="arr" aria-hidden="true">→</span>
          </button>
        </div>
      </div>
    </header>
  );
}
