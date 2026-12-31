"use client";

import { useCallback, useEffect, useState } from "react";
import { useBriefWorkbench, type WorkbenchTab } from "@/hooks/useBriefWorkbench";
import { formatBriefAsMarkdown, humanizePiiTokens, rehydrateText } from "@/lib/firewall";
import { CurtainPreloader } from "@/components/CurtainPreloader";
import { OrangeCursor } from "@/components/OrangeCursor";
import { ScrollCometThread } from "@/components/ScrollCometThread";
import { Masthead, type LandingSectionId } from "@/components/Masthead";
import { SumsLabLanding } from "@/components/SumsLabLanding";
import { DarkMatrixBand } from "@/components/DarkMatrixBand";
import { TelemetryRail } from "@/components/TelemetryRail";
import { SourceProofPane } from "@/components/SourceProofPane";
import { AuditTriageTab } from "@/components/AuditTriageTab";
import { StrictBriefTab } from "@/components/StrictBriefTab";
import { ChecklistTab } from "@/components/ChecklistTab";
import { QuestionsTab } from "@/components/QuestionsTab";
import { PromptPackTab } from "@/components/PromptPackTab";
import {
  FirewallProofModal,
  PayloadInspectorModal,
  SessionsDrawer,
} from "@/components/Modals";

export default function HomePage() {
  const wb = useBriefWorkbench();
  const [isCompilerOpen, setIsCompilerOpen] = useState(false);
  const [clientSafe, setClientSafe] = useState(false);
  const [isWipeConfirmOpen, setIsWipeConfirmOpen] = useState(false);

  // Close the studio modal and reset scroll cleanly when entering the workbench
  useEffect(() => {
    if (wb.view === "workbench") {
      setIsCompilerOpen(false);
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }, [wb.view]);

  // Honor direct section hash URLs (/#dimensions, /#pipeline, /#proof, /#compiler)
  useEffect(() => {
    if (wb.view !== "intake") return;
    const hash = window.location.hash.replace(/^#/, "");
    if (!hash || !["hero", "dimensions", "pipeline", "proof", "compiler"].includes(hash)) {
      return;
    }
    const timer = window.setTimeout(() => {
      document.getElementById(hash)?.scrollIntoView({ behavior: "auto" });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [wb.view]);

  const handleOpenCompiler = useCallback(() => {
    if (wb.view !== "intake") {
      wb.returnToIntake();
    }
    setIsCompilerOpen(true);
  }, [wb]);

  const handleNavigateSection = useCallback(
    (sectionId: LandingSectionId) => {
      if (sectionId === "compiler") {
        handleOpenCompiler();
        return;
      }
      if (wb.view !== "intake") {
        wb.returnToIntake();
        window.setTimeout(() => {
          const target = document.getElementById(sectionId);
          if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
          else window.scrollTo({ top: 0, behavior: "smooth" });
        }, 60);
        return;
      }
      const target = document.getElementById(sectionId);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      else window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [wb, handleOpenCompiler]
  );

  const handleExportMarkdown = () => {
    if (!wb.activeSession || !wb.compiledArtifacts) return;
    let md = formatBriefAsMarkdown(wb.activeSession, wb.compiledArtifacts, clientSafe);
    const shouldRehydrate =
      clientSafe || Boolean(wb.activeSession.promptStudioState?.rehydratePii);
    if (shouldRehydrate && wb.activeSession.piiMap.length > 0) {
      md = rehydrateText(md, wb.activeSession.piiMap, { includeSecrets: false });
    } else {
      md = humanizePiiTokens(md);
    }
    const slug =
      wb.activeSession.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 40) || "quira-brief";
    const filename = clientSafe ? `${slug}-client-brief.md` : `${slug}-brief.md`;
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 500);
    wb.showToast(
      clientSafe
        ? `Downloaded ${filename} (client-safe, secrets masked)`
        : `Downloaded ${filename}`
    );
  };

  const handleJumpToBriefDimension = useCallback(
    (dim: string) => {
      wb.setActiveTab("brief");
      window.setTimeout(() => {
        const el = document.getElementById(`brief-dim-${dim}`);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 60);
    },
    [wb]
  );

  const tabItems: Array<{
    id: WorkbenchTab;
    num: string;
    label: string;
    shortLabel: string;
    badge?: number;
  }> = [
    {
      id: "triage",
      num: "01",
      label: "Audit Triage",
      shortLabel: "Triage",
      badge: wb.activeSession
        ? wb.activeSession.conflicts.filter((c) => !c.resolved).length +
          wb.activeSession.claims.filter((c) => c.status !== "confirmed").length
        : undefined,
    },
    { id: "brief", num: "02", label: "Strict Brief", shortLabel: "Brief" },
    {
      id: "checklist",
      num: "03",
      label: "Checklist",
      shortLabel: "Checklist",
      badge: wb.compiledArtifacts
        ? wb.compiledArtifacts.checklist.filter((i) => i.lane === "blocked").length
        : undefined,
    },
    {
      id: "questions",
      num: "04",
      label: "Client Questions",
      shortLabel: "Questions",
      badge: wb.activeSession
        ? wb.activeSession.questions.filter((q) => q.included && !q.answered).length
        : undefined,
    },
    {
      id: "prompt",
      num: "05",
      label: "Prompt Pack",
      shortLabel: "Prompts",
      badge: wb.revisionGate && wb.revisionGate.blockerCount > 0 ? wb.revisionGate.blockerCount : undefined,
    },
  ];

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      {/* SumsLab Signature Opening Curtain + Orange Dot Pointer */}
      <CurtainPreloader />
      <OrangeCursor />

      <Masthead
        view={wb.view}
        hasActiveSession={Boolean(wb.activeSession)}
        savedCount={wb.savedSessions.length}
        onNavigateSection={handleNavigateSection}
        onOpenCompiler={handleOpenCompiler}
        onGoWorkbench={() => {
          if (wb.activeSession) {
            wb.setView("workbench");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }
        }}
        onOpenSessions={() => wb.setIsSessionsDrawerOpen(true)}
        onPrivacyWipe={() => setIsWipeConfirmOpen(true)}
      />

      {wb.view === "intake" && <ScrollCometThread />}

      <main>
        {wb.view === "intake" || !wb.activeSession || !wb.compiledArtifacts ? (
          <SumsLabLanding
            rawInput={wb.rawInput}
            onChangeInput={wb.setRawInput}
            piiShieldEnabled={wb.piiShieldEnabled}
            onTogglePiiShield={() => wb.setPiiShieldEnabled((v) => !v)}
            engineMode={wb.engineMode}
            onChangeEngineMode={wb.setEngineMode}
            livePreview={wb.livePreview}
            isStreaming={wb.isStreaming}
            pipelineStages={wb.pipelineStages}
            streamError={wb.streamError}
            onDismissError={() => wb.setStreamError(null)}
            onAnalyze={(text, eng) => void wb.analyzeCurrentInput(text, eng)}
            onLoadPreset={wb.loadPreset}
            onOpenPayload={() => wb.setIsPayloadModalOpen(true)}
            isCompilerOpen={isCompilerOpen}
            onOpenCompiler={() => setIsCompilerOpen(true)}
            onCloseCompiler={() => setIsCompilerOpen(false)}
            onNavigateSection={handleNavigateSection}
          />
        ) : (
          <div className="w-full pt-14">
            <h1 className="sr-only">Quira Brief Workbench — {wb.activeSession.title}</h1>
            <div data-dark-band="true">
              <DarkMatrixBand
                readiness={wb.activeSession.readiness}
                hoveredLiftPoints={wb.hoveredLiftPoints}
                selectedDimension={wb.selectedDimension}
                onSelectDimension={wb.setSelectedDimension}
              />
            </div>

            <TelemetryRail
              session={wb.activeSession}
              onOpenPayload={() => wb.setIsPayloadModalOpen(true)}
              onOpenProof={() => wb.setIsProofModalOpen(true)}
              onExportMarkdown={() => void handleExportMarkdown()}
              onNewBrief={() => handleNavigateSection("compiler")}
            />

            <section className="mx-auto max-w-[1440px] px-6 py-8 lg:px-16">
              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                <div className="lg:col-span-5 lg:sticky lg:top-[72px]">
                  <SourceProofPane
                    session={wb.activeSession}
                    activeCitation={wb.activeCitation}
                    onSelectCitation={wb.setActiveCitation}
                    onAddTaggedSpan={wb.addTaggedSpanClaim}
                  />
                </div>

                <div className="lg:col-span-7">
                  <h1 className="sr-only">
                    {wb.activeSession.title} — Quira Brief Workbench ({wb.activeSession.readiness.score}/100)
                  </h1>
                  <div className="relative mb-5">
                    <div
                      role="tablist"
                      aria-label="Brief Workbench Tabs"
                      className="flex flex-nowrap overflow-x-auto border-b border-[var(--line)] pr-6 sm:pr-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                    >
                      {tabItems.map((tab, idx) => {
                        const active = wb.activeTab === tab.id;
                        return (
                          <button
                            key={tab.id}
                            id={`qb-tab-${tab.id}`}
                            role="tab"
                            type="button"
                            tabIndex={active ? 0 : -1}
                            aria-selected={active}
                            aria-controls={`qb-tabpanel-${tab.id}`}
                            title={`${tab.num} ${tab.label}`}
                            onClick={() => wb.setActiveTab(tab.id)}
                            onKeyDown={(e) => {
                              let nextIdx: number | null = null;
                              if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabItems.length;
                              else if (e.key === "ArrowLeft")
                                nextIdx = (idx - 1 + tabItems.length) % tabItems.length;
                              else if (e.key === "Home") nextIdx = 0;
                              else if (e.key === "End") nextIdx = tabItems.length - 1;
                              if (nextIdx !== null) {
                                e.preventDefault();
                                const nextTab = tabItems[nextIdx]!;
                                wb.setActiveTab(nextTab.id);
                                document.getElementById(`qb-tab-${nextTab.id}`)?.focus();
                              }
                            }}
                            className={`relative -mb-[1px] inline-flex shrink-0 items-center gap-1 border-b-2 px-2 py-2.5 font-mono text-[9.5px] uppercase tracking-[0.015em] whitespace-nowrap transition-colors sm:gap-1.5 sm:px-2.5 sm:py-3 sm:text-[10px] lg:px-2 lg:text-[9.5px] xl:px-3 xl:text-[10.5px] xl:tracking-[0.02em] ${
                              active
                                ? "border-[var(--acc)] bg-[var(--paper)] font-semibold text-[var(--ink)]"
                                : "border-transparent text-[var(--ink-2)] hover:text-[var(--ink)]"
                            }`}
                          >
                            <span className={active ? "text-[var(--acc)]" : "text-[var(--ink-off)]"}>
                              {tab.num}
                            </span>
                            <span>{tab.shortLabel}</span>
                            {tab.badge !== undefined && tab.badge > 0 && (
                              <span className="num border border-[var(--line)] bg-[var(--bg)] px-1 py-0.5 text-[9px] text-[var(--ink)]">
                                {tab.badge}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[var(--bg)] to-transparent sm:hidden"
                    />
                  </div>

                  <div
                    id={`qb-tabpanel-${wb.activeTab}`}
                    role="tabpanel"
                    aria-labelledby={`qb-tab-${wb.activeTab}`}
                  >
                  <h2 className="sr-only">
                    {tabItems.find((t) => t.id === wb.activeTab)?.label ?? "Active Panel"}
                  </h2>
                  {wb.activeTab === "triage" && (
                    <AuditTriageTab
                      session={wb.activeSession}
                      artifacts={wb.compiledArtifacts}
                      revisionGate={wb.revisionGate}
                      selectedDimension={wb.selectedDimension}
                      onClearFilter={() => wb.setSelectedDimension(null)}
                      onSelectCitation={wb.setActiveCitation}
                      onHoverLift={wb.setHoveredLiftPoints}
                      onResolveClaim={wb.resolveClaim}
                      onResolveConflict={wb.resolveConflict}
                      onResolveTrap={wb.resolveTrap}
                    />
                  )}

                  {wb.activeTab === "brief" && wb.revisionGate && (
                    <StrictBriefTab
                      session={wb.activeSession}
                      artifacts={wb.compiledArtifacts}
                      revisionGate={wb.revisionGate}
                      clientSafe={clientSafe}
                      onToggleClientSafe={() => setClientSafe((v) => !v)}
                      onEditField={wb.updateBriefEdit}
                      onTightenVagueSpecs={wb.tightenVagueBriefSpecs}
                      onJumpToTriageDim={(dim) => {
                        wb.setSelectedDimension(dim);
                        wb.setActiveTab("triage");
                      }}
                      onJumpToQuestions={() => wb.setActiveTab("questions")}
                      onJumpToGrill={() => wb.openPromptSubView("grill")}
                      onNotify={wb.showToast}
                    />
                  )}

                  {wb.activeTab === "checklist" && (
                    <ChecklistTab
                      artifacts={wb.compiledArtifacts}
                      onToggleItem={wb.toggleChecklistItem}
                      onJumpToTriage={() => wb.setActiveTab("triage")}
                      onNotify={wb.showToast}
                    />
                  )}

                  {wb.activeTab === "questions" && (
                    <QuestionsTab
                      session={wb.activeSession}
                      artifacts={wb.compiledArtifacts}
                      onToggleIncluded={wb.toggleQuestionIncluded}
                      onMarkAnswered={wb.markQuestionAnswered}
                      onNotify={wb.showToast}
                    />
                  )}

                  {wb.activeTab === "prompt" && wb.revisionGate && (
                    <PromptPackTab
                      session={wb.activeSession}
                      artifacts={wb.compiledArtifacts}
                      revisionGate={wb.revisionGate}
                      subViewRequest={wb.promptSubViewRequest}
                      onRollback={wb.rollbackToVersion}
                      onSyncGrillToBrief={wb.applyGrillAnswersToBrief}
                      onTightenVagueSpecs={wb.tightenVagueBriefSpecs}
                      onUpdateStudioState={wb.updatePromptStudioState}
                      onJumpToBriefDimension={handleJumpToBriefDimension}
                      onNotify={wb.showToast}
                    />
                  )}
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>

      <PayloadInspectorModal
        open={wb.isPayloadModalOpen}
        onClose={() => wb.setIsPayloadModalOpen(false)}
        rawText={
          wb.view === "workbench" && wb.activeSession
            ? wb.activeSession.rawSource
            : wb.livePreview.normalized.text
        }
        maskedText={
          wb.view === "workbench" && wb.activeSession
            ? wb.activeSession.maskedSource
            : wb.livePreview.pii.maskedText
        }
        piiShieldEnabled={
          wb.view === "workbench" && wb.activeSession
            ? wb.activeSession.piiShieldEnabled
            : wb.piiShieldEnabled
        }
        piiMap={
          wb.view === "workbench" && wb.activeSession
            ? wb.activeSession.piiMap
            : wb.livePreview.pii.piiMap
        }
        forceHeuristic={wb.engineMode === "local"}
      />

      <FirewallProofModal
        open={wb.isProofModalOpen}
        onClose={() => wb.setIsProofModalOpen(false)}
      />

      <SessionsDrawer
        open={wb.isSessionsDrawerOpen}
        onClose={() => wb.setIsSessionsDrawerOpen(false)}
        sessions={wb.savedSessions}
        activeId={wb.activeSession?.id}
        onLoad={wb.loadSession}
        onDelete={(id) => void wb.removeSession(id)}
        onWipeAll={() => {
          wb.setIsSessionsDrawerOpen(false);
          setIsWipeConfirmOpen(true);
        }}
      />

      {isWipeConfirmOpen && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-[rgba(39,38,37,0.75)] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="qb-wipe-dialog-title"
          onClick={() => setIsWipeConfirmOpen(false)}
        >
          <div
            className="tick w-full max-w-[420px] bg-[var(--paper)] p-5 text-[var(--ink)]"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id="qb-wipe-dialog-title"
              className="font-[family-name:var(--font-display)] text-[22px] font-normal text-[var(--ink)]"
            >
              Wipe all local sessions?
            </h2>
            <p className="mt-2 font-sans text-[13px] leading-relaxed text-[var(--ink-2)]">
              This permanently deletes all <strong>{wb.savedSessions.length}</strong> saved{" "}
              {wb.savedSessions.length === 1 ? "brief" : "briefs"} and local cache from this
              browser. This action cannot be undone.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsWipeConfirmOpen(false)}
                className="btn--ghost h-9 px-3"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsWipeConfirmOpen(false);
                  void wb.wipePrivacyData();
                }}
                className="h-9 cursor-pointer bg-[var(--acc)] px-4 font-mono text-[11px] font-semibold uppercase tracking-[0.04em] text-white hover:bg-[var(--ink)]"
              >
                Confirm Wipe
              </button>
            </div>
          </div>
        </div>
      )}

      {wb.toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="dark tick tick-acc fixed bottom-3 left-1/2 z-[90] flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-2.5 bg-[var(--dark)] px-3.5 py-2 font-mono text-[10.5px] uppercase tracking-[0.04em] text-[var(--dark-ink)] shadow-lg sm:bottom-4 sm:max-w-2xl"
        >
          <span className="inline-block h-1.5 w-1.5 shrink-0 bg-[var(--acc)]" />
          <span className="truncate">{wb.toastMessage}</span>
          <button
            type="button"
            onClick={wb.dismissToast}
            aria-label="Dismiss notification"
            className="ml-1 shrink-0 cursor-pointer px-1 font-mono text-[12px] leading-none text-[var(--dark-2)] hover:text-white"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}
