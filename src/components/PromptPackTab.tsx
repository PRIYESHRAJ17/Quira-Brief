"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileJson,
  Lock,
  Send,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import {
  DEFAULT_CURSOR_GLOBS,
  PROMPT_MODEL_FAMILIES,
  PROMPT_TARGETS,
  QUICK_REFINE_CHIPS,
  WIZARD_OPTIONS,
  buildGrillAnswersBlock,
  buildNaiveRequestPrompt,
  collectBriefSyncUpdates,
  compileVerifiedPrompt,
  ensureAllDimensionsCovered,
  generateGrillQuestions,
  runAdversarialRedTeam,
  runLocalMetaOptimizer,
  runPromptEval,
  scrubVaguePhrases,
  verifyOptimizedPrompt,
  type GrillAnswerMap,
  type GrillQuestion,
  type PromptCompileMode,
  type PromptModelFamily,
  type PromptTargetId,
} from "@/lib/compiler";
import type { GrillQuestionsResponse } from "@/lib/ai/grill-questions-handler";
import type { OptimizePromptResponse } from "@/lib/ai/optimize-prompt-handler";
import {
  buildProjectAuditBundle,
  compileBriefArtifacts,
  computeReadiness,
  ensureVersions,
  humanizePiiTokens,
  maskPii,
  rehydrateText,
  verifyRevisionAgainstFindings,
  type BriefDimension,
  type BriefSession,
  type CachedOptimizedPromptState,
  type CompiledArtifacts,
  type PromptStudioState,
  type RevisionGateReport,
} from "@/lib/firewall";
import { PromptArenaView, type ArenaMatchup } from "./prompt/PromptArenaView";
import { PromptChainView } from "./prompt/PromptChainView";
import { PromptDiffView } from "./prompt/PromptDiffView";
import { PromptEvalMatrix } from "./prompt/PromptEvalMatrix";
import { PromptGrillWizard } from "./prompt/PromptGrillWizard";
import { PromptHistoryHealth } from "./prompt/PromptHistoryHealth";
import { PromptRoadmapTo95 } from "./prompt/PromptRoadmapTo95";
import { PromptVariablesDrawer } from "./prompt/PromptVariablesDrawer";
import { PromptWizardPanel } from "./prompt/PromptWizardPanel";

interface PromptPackTabProps {
  session: BriefSession;
  artifacts: CompiledArtifacts;
  revisionGate: RevisionGateReport;
  subViewRequest?: { view: "grill" | "studio" | "history"; nonce: number } | null;
  onRollback: (targetVersion: number) => void;
  onSyncGrillToBrief?: (
    updates: Array<{ dim: BriefDimension; label: string; value: string; isCustom?: boolean }>
  ) => void;
  onTightenVagueSpecs?: () => void;
  onUpdateStudioState?: (state: PromptStudioState) => void;
  onJumpToBriefDimension?: (dim: string) => void;
  onNotify: (msg: string) => void;
}

type StudioSubView = "grill" | "studio" | "arena" | "diff" | "vars" | "eval" | "history";

const MODE_OPTIONS: Array<{ id: PromptCompileMode; label: string; hint: string }> = [
  { id: "strict", label: "Strict", hint: "Zero-invention native target format" },
  { id: "discovery", label: "Discovery", hint: "Multi-angle RAG decomposition, API filters & abstention" },
  { id: "compact", label: "Compact", hint: "Token-tight single-screen prompt" },
];

const DEFAULT_WIZARD_IDS = WIZARD_OPTIONS.filter((o) => o.defaultOn).map((o) => o.id);
const PRO_CONTRACT_TEXT =
  "Start with a 2-sentence executive verdict, include a Markdown trade-off table backed by confirmed requirements, list every unresolved TBC item explicitly, and end with measurable acceptance checks.";
const OPT_CACHE_KEY = "qb_prompt_opt_cache_v2";

function hashString(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function readOptCache(key: string): CachedOptimizedPromptState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(OPT_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, CachedOptimizedPromptState>;
    return map[key] ?? null;
  } catch {
    return null;
  }
}

function writeOptCache(entry: CachedOptimizedPromptState): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.sessionStorage.getItem(OPT_CACHE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, CachedOptimizedPromptState>) : {};
    map[entry.cacheKey] = entry;
    const keys = Object.keys(map);
    if (keys.length > 20) {
      delete map[keys[0]!];
    }
    window.sessionStorage.setItem(OPT_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota issues cleanly
  }
}

export function PromptPackTab({
  session,
  artifacts,
  revisionGate,
  subViewRequest,
  onRollback,
  onSyncGrillToBrief,
  onTightenVagueSpecs,
  onUpdateStudioState,
  onJumpToBriefDimension,
  onNotify,
}: PromptPackTabProps) {
  const saved = session.promptStudioState;

  const [target, setTarget] = useState<PromptTargetId>(
    (saved?.target as PromptTargetId) ?? "universal"
  );
  const [modelFamily, setModelFamily] = useState<PromptModelFamily>(
    (saved?.modelFamily as PromptModelFamily) ?? "standard_chat"
  );
  const [mode, setMode] = useState<PromptCompileMode>(
    (saved?.mode as PromptCompileMode) ?? "strict"
  );
  const [includeQuotes, setIncludeQuotes] = useState(saved?.includeQuotes ?? true);
  const [includeExclusions, setIncludeExclusions] = useState(saved?.includeExclusions ?? true);
  const [includeAcceptanceChecks, setIncludeAcceptanceChecks] = useState(
    saved?.includeAcceptanceChecks ?? true
  );
  const [includeFollowUps, setIncludeFollowUps] = useState(saved?.includeFollowUps ?? true);
  const [rehydratePii, setRehydratePii] = useState(saved?.rehydratePii ?? false);
  const [cursorGlobs, setCursorGlobs] = useState(saved?.cursorGlobs ?? DEFAULT_CURSOR_GLOBS);
  const [cursorAlwaysApply, setCursorAlwaysApply] = useState(saved?.cursorAlwaysApply ?? true);

  const [variableBindings, setVariableBindings] = useState<Record<string, string>>(
    saved?.variableBindings ?? {}
  );
  const [wizardIds, setWizardIds] = useState<string[]>(saved?.wizardIds ?? DEFAULT_WIZARD_IDS);
  const [includeExamples, setIncludeExamples] = useState(saved?.includeExamples ?? false);
  const [expectedResults, setExpectedResults] = useState(saved?.expectedResults ?? "");
  const [refinementNotes, setRefinementNotes] = useState<string[]>(saved?.refinementNotes ?? []);
  const [refineInput, setRefineInput] = useState("");
  const [grillAnswers, setGrillAnswers] = useState<GrillAnswerMap>(
    (saved?.grillAnswers as GrillAnswerMap) ?? {}
  );
  const [grillGoalOverride, setGrillGoalOverride] = useState<string>(
    saved?.grillGoalOverride ?? ""
  );
  const [grillCustomQuestions, setGrillCustomQuestions] = useState<GrillQuestion[] | undefined>(
    saved?.grillCustomQuestions as GrillQuestion[] | undefined
  );
  const [isGeneratingGrill, setIsGeneratingGrill] = useState(false);
  const [lastSyncedGrillSig, setLastSyncedGrillSig] = useState<string>("");
  const [arenaMatchupId, setArenaMatchupId] = useState<string>("grill_before_after");

  const [subView, setSubView] = useState<StudioSubView>(
    subViewRequest?.view ?? "studio"
  );
  const [showAllStudioWarnings, setShowAllStudioWarnings] = useState(false);
  const lastSubViewNonceRef = useRef<number | null>(subViewRequest?.nonce ?? null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [optimizedState, setOptimizedState] = useState<CachedOptimizedPromptState | null>(
    saved?.cachedOptimized ?? null
  );
  const [showOptimizedOutput, setShowOptimizedOutput] = useState<boolean>(
    Boolean(saved?.cachedOptimized)
  );
  const [pendingLocalOptNonce, setPendingLocalOptNonce] = useState<number>(0);
  const lastSessionIdRef = useRef<string>(session.id);
  const manualAudienceOverrideRef = useRef<boolean>(
    Boolean(saved?.variableBindings?.["TARGET_AUDIENCE"]?.trim())
  );

  // Honor explicit sub-tab jump requests (e.g. "Answer via /grill-me ->" from Tab 02)
  useEffect(() => {
    if (!subViewRequest || subViewRequest.nonce === lastSubViewNonceRef.current) return;
    lastSubViewNonceRef.current = subViewRequest.nonce;
    setSubView(subViewRequest.view);
  }, [subViewRequest]);

  // Reconcile local Grill-Me/optimized state immediately when a rollback wipes them
  const handleRollbackReconciled = useCallback(
    (targetVersion: number) => {
      const targetSnap = (session.versions ?? []).find((v) => v.version === targetVersion);
      const targetHasGrill = Boolean(
        targetSnap?.claims.some(
          (c) => c.status === "confirmed" && c.provenance === "human" && /^Grill-Me\b/i.test(c.title)
        )
      );
      if (!targetHasGrill) {
        setGrillAnswers({});
        setLastSyncedGrillSig("");
      }
      setOptimizedState(null);
      setShowOptimizedOutput(false);
      onRollback(targetVersion);
    },
    [session.versions, onRollback]
  );

  // Sync studio state when user switches saved brief sessions
  useEffect(() => {
    if (lastSessionIdRef.current === session.id) return;
    lastSessionIdRef.current = session.id;
    const s = session.promptStudioState;
    setTarget((s?.target as PromptTargetId) ?? "universal");
    setModelFamily((s?.modelFamily as PromptModelFamily) ?? "standard_chat");
    setMode((s?.mode as PromptCompileMode) ?? "strict");
    setIncludeQuotes(s?.includeQuotes ?? true);
    setIncludeExclusions(s?.includeExclusions ?? true);
    setIncludeAcceptanceChecks(s?.includeAcceptanceChecks ?? true);
    setIncludeFollowUps(s?.includeFollowUps ?? true);
    setRehydratePii(s?.rehydratePii ?? false);
    setCursorGlobs(s?.cursorGlobs ?? DEFAULT_CURSOR_GLOBS);
    setCursorAlwaysApply(s?.cursorAlwaysApply ?? true);
    setVariableBindings(s?.variableBindings ?? {});
    setWizardIds(s?.wizardIds ?? DEFAULT_WIZARD_IDS);
    setIncludeExamples(s?.includeExamples ?? false);
    setExpectedResults(s?.expectedResults ?? "");
    setRefinementNotes(s?.refinementNotes ?? []);
    setGrillAnswers((s?.grillAnswers as GrillAnswerMap) ?? {});
    setGrillGoalOverride(s?.grillGoalOverride ?? "");
    setGrillCustomQuestions(s?.grillCustomQuestions as GrillQuestion[] | undefined);
    setLastSyncedGrillSig("");
    setOptimizedState(s?.cachedOptimized ?? null);
    setShowOptimizedOutput(Boolean(s?.cachedOptimized));
    manualAudienceOverrideRef.current = Boolean(
      s?.variableBindings?.["TARGET_AUDIENCE"]?.trim()
    );
  }, [session.id, session.promptStudioState]);

  // Persist PromptStudioState to IndexedDB (debounced inside hook, zero version snapshot spam)
  useEffect(() => {
    if (!onUpdateStudioState) return;
    const next: PromptStudioState = {
      target,
      modelFamily,
      mode,
      includeQuotes,
      includeExclusions,
      includeAcceptanceChecks,
      includeFollowUps,
      rehydratePii,
      cursorGlobs,
      cursorAlwaysApply,
      variableBindings,
      wizardIds,
      includeExamples,
      expectedResults,
      refinementNotes,
      cachedOptimized: optimizedState,
      grillAnswers,
      grillGoalOverride,
      grillCustomQuestions,
    };
    onUpdateStudioState(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    target,
    modelFamily,
    mode,
    includeQuotes,
    includeExclusions,
    includeAcceptanceChecks,
    includeFollowUps,
    rehydratePii,
    cursorGlobs,
    cursorAlwaysApply,
    variableBindings,
    wizardIds,
    includeExamples,
    expectedResults,
    refinementNotes,
    optimizedState,
    grillAnswers,
    grillGoalOverride,
    grillCustomQuestions,
  ]);

  const grillQuestions = useMemo(() => {
    const localFallback = generateGrillQuestions(
      session,
      artifacts,
      revisionGate,
      grillAnswers,
      grillGoalOverride
    );
    if (grillCustomQuestions && grillCustomQuestions.length >= 8) {
      const sanitizedCustom = grillCustomQuestions.map((q) => ({
        ...q,
        options: q.options.map((opt) => scrubVaguePhrases(opt).cleaned),
      }));
      return ensureAllDimensionsCovered(sanitizedCustom, localFallback);
    }
    return localFallback;
  }, [grillCustomQuestions, session, artifacts, revisionGate, grillAnswers, grillGoalOverride]);

  const grillAnswersSig = useMemo(
    () =>
      JSON.stringify(
        Object.entries(grillAnswers)
          .filter(([, ans]) => ans && ans.optionIndex !== "skip" && ans.value.trim().length > 0)
          .sort(([a], [b]) => a.localeCompare(b))
      ),
    [grillAnswers]
  );

  const hasUnsyncedGrillAnswers = useMemo(
    () => grillAnswersSig !== "[]" && grillAnswersSig !== lastSyncedGrillSig,
    [grillAnswersSig, lastSyncedGrillSig]
  );

  const unansweredGrillCount = useMemo(
    () =>
      grillQuestions.filter(
        (q) => !grillAnswers[q.id] || grillAnswers[q.id]!.optionIndex === "skip"
      ).length,
    [grillQuestions, grillAnswers]
  );

  const vagueBlockerInfo = useMemo(() => {
    const terms = new Set<string>();
    let dimCount = 0;
    const openLabels: string[] = [];
    for (const f of revisionGate.fields) {
      const dimTerms = f.findings.filter(
        (x) => (x.code === "VAGUE_TERM" || x.code === "PLACEHOLDER_STUB") && x.term
      );
      if (dimTerms.length > 0) {
        dimCount++;
        for (const t of dimTerms) {
          if (t.term) terms.add(t.term);
        }
      } else if (f.blocksRelease) {
        openLabels.push(f.label);
      }
    }
    return {
      terms: Array.from(terms),
      dimCount,
      openLabels,
    };
  }, [revisionGate.fields]);

  const grillSummary = useMemo(
    () => buildGrillAnswersBlock(grillQuestions, grillAnswers, { rehydratePii }),
    [grillQuestions, grillAnswers, rehydratePii]
  );

  const versions = useMemo(() => ensureVersions(session), [session]);
  const latestVersion = versions[versions.length - 1]!;
  const healthRows = session.audit.providerHealth ?? [];

  // True un-interviewed v1 baseline so Arena "Before vs After Grill-Me" stays accurate even after Sync to Brief!
  const preGrillCompiled = useMemo(() => {
    const v1 = versions[0];
    const baseSession: BriefSession =
      v1 && v1.version === 1 && versions.length > 1
        ? {
            ...session,
            claims: v1.claims,
            conflicts: v1.conflicts,
            dependencyTraps: v1.dependencyTraps,
            questions: v1.questions,
            briefEdits: v1.briefEdits,
            readiness: computeReadiness(v1.claims, v1.conflicts, {
              dependencyTraps: v1.dependencyTraps,
              briefEdits: v1.briefEdits,
            }),
          }
        : session;
    const baseArtifacts = baseSession === session ? artifacts : compileBriefArtifacts(baseSession);
    const baseGate =
      baseSession === session
        ? revisionGate
        : verifyRevisionAgainstFindings(baseSession, baseArtifacts);
    return compileVerifiedPrompt(baseSession, baseArtifacts, baseGate, {
      target,
      mode,
      modelFamily,
      includeQuotes,
      includeExclusions,
      includeAcceptanceChecks,
      includeFollowUps,
      rehydratePii,
      humanizePii: !rehydratePii,
      cursorGlobs,
      cursorAlwaysApply,
      variableBindings,
      wizardIds,
      includeExamples,
      expectedResults,
      refinementNotes,
    });
  }, [
    versions,
    session,
    artifacts,
    revisionGate,
    target,
    mode,
    modelFamily,
    includeQuotes,
    includeExclusions,
    includeAcceptanceChecks,
    includeFollowUps,
    rehydratePii,
    cursorGlobs,
    cursorAlwaysApply,
    variableBindings,
    wizardIds,
    includeExamples,
    expectedResults,
    refinementNotes,
  ]);

  const compiled = useMemo(
    () =>
      compileVerifiedPrompt(session, artifacts, revisionGate, {
        target,
        mode,
        modelFamily,
        includeQuotes,
        includeExclusions,
        includeAcceptanceChecks,
        includeFollowUps,
        rehydratePii,
        humanizePii: !rehydratePii,
        cursorGlobs,
        cursorAlwaysApply,
        variableBindings,
        wizardIds,
        includeExamples,
        expectedResults,
        refinementNotes,
        grillAnswersBlock: grillSummary.block,
        grillGoalOverride,
        grillAnsweredCount: grillSummary.answeredCount,
        grillTotalCount: grillSummary.totalCount,
      }),
    [
      session,
      artifacts,
      revisionGate,
      target,
      mode,
      modelFamily,
      includeQuotes,
      includeExclusions,
      includeAcceptanceChecks,
      includeFollowUps,
      rehydratePii,
      cursorGlobs,
      cursorAlwaysApply,
      variableBindings,
      wizardIds,
      includeExamples,
      expectedResults,
      refinementNotes,
      grillSummary.block,
      grillSummary.answeredCount,
      grillSummary.totalCount,
      grillGoalOverride,
    ]
  );

  // Offset-preserving masked prompt (keeps `[EMAIL_1]` matching `session.maskedSource` 1:1
  // so verifier character-offset checks never shift when humanizing `[EMAIL_1]` → `[Client Contact]`).
  const compiledForOptimizer = useMemo(
    () =>
      compileVerifiedPrompt(session, artifacts, revisionGate, {
        target,
        mode,
        modelFamily,
        includeQuotes,
        includeExclusions,
        includeAcceptanceChecks,
        includeFollowUps,
        rehydratePii: false,
        humanizePii: false,
        cursorGlobs,
        cursorAlwaysApply,
        variableBindings,
        wizardIds,
        includeExamples,
        expectedResults,
        refinementNotes,
        grillAnswersBlock: grillSummary.block,
        grillGoalOverride,
        grillAnsweredCount: grillSummary.answeredCount,
        grillTotalCount: grillSummary.totalCount,
      }),
    [
      session,
      artifacts,
      revisionGate,
      target,
      mode,
      modelFamily,
      includeQuotes,
      includeExclusions,
      includeAcceptanceChecks,
      includeFollowUps,
      cursorGlobs,
      cursorAlwaysApply,
      variableBindings,
      wizardIds,
      includeExamples,
      expectedResults,
      refinementNotes,
      grillSummary.block,
      grillSummary.answeredCount,
      grillSummary.totalCount,
      grillGoalOverride,
    ]
  );

  const formatDisplayPrompt = (raw: string): string =>
    rehydratePii && session.piiMap.length > 0
      ? rehydrateText(raw, session.piiMap, { includeSecrets: false })
      : humanizePiiTokens(raw);

  const naivePrompt = useMemo(() => buildNaiveRequestPrompt(session), [session]);

  const naiveEval = useMemo(
    () =>
      runPromptEval({
        content: naivePrompt,
        session,
        targetId: compiled.target.id,
        lineBudget: compiled.target.lineBudget,
        isLockedStopMode: compiled.isLockedStopMode,
        rehydratePii,
      }),
    [naivePrompt, session, compiled.target.id, compiled.target.lineBudget, compiled.isLockedStopMode, rehydratePii]
  );

  // Honest baseline score computed from real deterministic assertions on naive prompt
  const naiveScore = Math.round(naiveEval.passRate * 60);

  const verifiedQuotes = useMemo(() => {
    const out: string[] = [];
    for (const c of session.claims) {
      if (c.status === "confirmed" && c.evidence?.quote) {
        out.push(c.evidence.quote);
      }
    }
    return out;
  }, [session.claims]);

  const optimizeCacheKey = useMemo(
    () =>
      `${session.id}:${target}:${modelFamily}:${mode}:${hashString(
        `${compiled.content}::${expectedResults}::${refinementNotes.join("|")}`
      )}`,
    [session.id, target, modelFamily, mode, compiled.content, expectedResults, refinementNotes]
  );

  // Freshness guard: never display a stale optimized prompt after switching target/family/mode/vars/wizard
  const isOptimizedFresh = Boolean(
    optimizedState &&
      (optimizedState.cacheKey === optimizeCacheKey ||
        optimizedState.cacheKey.startsWith(`${optimizeCacheKey}:`))
  );

  const displayOptimizedPrompt = useMemo(
    () => (optimizedState ? formatDisplayPrompt(optimizedState.prompt) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [optimizedState, rehydratePii, session.piiMap]
  );

  const activeDisplayedPrompt =
    showOptimizedOutput && isOptimizedFresh && displayOptimizedPrompt
      ? displayOptimizedPrompt
      : compiled.content;

  const displayedEval = useMemo(() => {
    if (!(showOptimizedOutput && isOptimizedFresh && optimizedState)) return compiled.evalReport;
    const groundedExtraText = [
      grillSummary.block,
      expectedResults,
      ...Object.values(variableBindings),
    ]
      .filter(Boolean)
      .join("\n");
    return runPromptEval({
      content: activeDisplayedPrompt,
      session,
      targetId: compiled.target.id,
      lineBudget: modelFamily === "prompt_chain" ? 260 : compiled.target.lineBudget,
      isLockedStopMode: compiled.isLockedStopMode,
      rehydratePii,
      groundedExtraText,
    });
  }, [
    showOptimizedOutput,
    isOptimizedFresh,
    optimizedState,
    compiled.evalReport,
    compiled.target.id,
    compiled.target.lineBudget,
    compiled.isLockedStopMode,
    activeDisplayedPrompt,
    session,
    modelFamily,
    rehydratePii,
    grillSummary.block,
    expectedResults,
    variableBindings,
  ]);

  const displayedRedTeam = useMemo(() => {
    if (!(showOptimizedOutput && isOptimizedFresh && optimizedState)) return compiled.redTeamReport;
    return runAdversarialRedTeam(activeDisplayedPrompt, compiled.target.id);
  }, [
    showOptimizedOutput,
    isOptimizedFresh,
    optimizedState,
    compiled.redTeamReport,
    activeDisplayedPrompt,
    compiled.target.id,
  ]);

  const displayedQuality = useMemo(() => {
    if (!(showOptimizedOutput && isOptimizedFresh && optimizedState)) return compiled.quality;
    return compileVerifiedPrompt(session, artifacts, revisionGate, {
      target,
      mode,
      modelFamily,
      includeQuotes,
      includeExclusions,
      includeAcceptanceChecks,
      includeFollowUps,
      rehydratePii,
      humanizePii: !rehydratePii,
      cursorGlobs,
      cursorAlwaysApply,
      variableBindings,
      wizardIds,
      includeExamples,
      expectedResults,
      refinementNotes,
      grillAnswersBlock: grillSummary.block,
      grillGoalOverride,
      grillAnsweredCount: grillSummary.answeredCount,
      grillTotalCount: grillSummary.totalCount,
      isMetaOptimized: true,
      overrideContent: activeDisplayedPrompt,
    }).quality;
  }, [
    showOptimizedOutput,
    isOptimizedFresh,
    optimizedState,
    compiled.quality,
    session,
    artifacts,
    revisionGate,
    target,
    mode,
    modelFamily,
    includeQuotes,
    includeExclusions,
    includeAcceptanceChecks,
    includeFollowUps,
    rehydratePii,
    cursorGlobs,
    cursorAlwaysApply,
    variableBindings,
    wizardIds,
    includeExamples,
    expectedResults,
    refinementNotes,
    grillSummary.block,
    grillGoalOverride,
    grillSummary.answeredCount,
    grillSummary.totalCount,
    activeDisplayedPrompt,
  ]);

  const markCopied = (id: string, msg: string) => {
    setCopiedId(id);
    onNotify(msg);
    window.setTimeout(() => {
      setCopiedId((cur) => (cur === id ? null : cur));
    }, 1500);
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(activeDisplayedPrompt);
      markCopied("main-prompt", `Copied ${compiled.filename} to clipboard`);
    } catch {
      onNotify("Clipboard blocked — use Download button");
    }
  };

  const handleDownloadPrompt = () => {
    const blob = new Blob([activeDisplayedPrompt], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = compiled.filename;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Downloaded ${compiled.filename}`);
  };

  const handleExportJsonBundle = () => {
    const bundle = buildProjectAuditBundle(session, artifacts, revisionGate, {
      rehydratePii,
      promptPack: {
        target: compiled.target.id,
        mode: compiled.mode,
        filename: compiled.filename,
        qualityScore: displayedQuality.totalScore,
        estimatedTokens: displayedQuality.estimatedTokens,
        lineCount: displayedQuality.lineCount,
        isLockedStopMode: compiled.isLockedStopMode,
        modelFamily,
        optimizerEngine: optimizedState ? optimizedState.engine : "none",
        verifierStatus: optimizedState ? optimizedState.verifierStatus : "none",
        variablesCount: compiled.variables.length,
        assertionsPassed: displayedEval.passedCount,
        assertionsTotal: displayedEval.totalCount,
        redTeamPassed: displayedRedTeam.passedCount,
        redTeamTotal: displayedRedTeam.totalCount,
        naiveVsOptimizedDelta: displayedQuality.totalScore - naiveScore,
        grillAnsweredCount: grillSummary.answeredCount,
        grillTotalCount: grillSummary.totalCount,
      },
    });
    const jsonText = JSON.stringify(bundle, null, 2);
    const slug =
      session.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 40) || "quira-brief";
    const filename = `${slug}-audit-v${latestVersion.version}.json`;
    const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Exported ${filename} (quira-brief/v1)`);
  };

  const handleCopyFollowUp = async (chipId: string, prompt: string, label: string) => {
    try {
      await navigator.clipboard.writeText(prompt);
      markCopied(chipId, `Copied follow-up: ${label}`);
    } catch {
      onNotify("Clipboard blocked — select text manually");
    }
  };

  const scoreOptimizedText = (candidateText: string): number =>
    compileVerifiedPrompt(session, artifacts, revisionGate, {
      target,
      mode,
      modelFamily,
      includeQuotes,
      includeExclusions,
      includeAcceptanceChecks,
      includeFollowUps,
      rehydratePii,
      humanizePii: !rehydratePii,
      cursorGlobs,
      cursorAlwaysApply,
      variableBindings,
      wizardIds,
      includeExamples,
      expectedResults,
      refinementNotes,
      grillAnswersBlock: grillSummary.block,
      grillGoalOverride,
      grillAnsweredCount: grillSummary.answeredCount,
      grillTotalCount: grillSummary.totalCount,
      isMetaOptimized: true,
      overrideContent: formatDisplayPrompt(candidateText),
    }).quality.totalScore;

  const sanitizeForOptimizer = (text: string): string => maskPii(text).maskedText;

  const handleOptimizeLocal = (customRefinement?: string) => {
    const refText = customRefinement ?? refinementNotes.join("; ");
    const res = runLocalMetaOptimizer({
      compiledPrompt: sanitizeForOptimizer(compiledForOptimizer.content),
      rawSource: sanitizeForOptimizer(session.maskedSource),
      verifiedQuotes: verifiedQuotes.map((q) => sanitizeForOptimizer(q)),
      targetId: target,
      modelFamily,
      mode,
      isLockedStopMode: compiled.isLockedStopMode,
      expectedResults,
      refinementInstruction: refText,
    });
    const honestScore = scoreOptimizedText(res.optimizedPrompt);
    const entry: CachedOptimizedPromptState = {
      cacheKey: optimizeCacheKey,
      prompt: res.optimizedPrompt,
      engine: "local",
      modelUsed: "local:deterministic-meta-ts",
      verifierStatus: res.verifierStatus,
      violations: res.violations,
      changelog: res.changelog,
      estimatedScore: honestScore,
      createdAt: new Date().toISOString(),
      fromCache: false,
    };
    setOptimizedState(entry);
    setShowOptimizedOutput(true);
    onNotify(`Optimized locally (${res.changelog.length} upgrade(s), 0 API quota)`);
  };

  // Run local optimizer cleanly after refinementNotes state commits so cacheKey matches 100%
  useEffect(() => {
    if (pendingLocalOptNonce === 0) return;
    handleOptimizeLocal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingLocalOptNonce]);

  const handleOptimizeCloud = async (customRefinement?: string) => {
    if (isOptimizing) return;
    const refText = (customRefinement ?? refinementNotes.join("; ")).trim();
    const keyWithRef = `${optimizeCacheKey}:${hashString(refText)}`;
    const cached = readOptCache(keyWithRef);
    if (cached && cached.engine === "cloud") {
      // Re-verify cached output client-side in case verifier rules tightened since caching
      const clientCheck = verifyOptimizedPrompt({
        originalPrompt: sanitizeForOptimizer(compiledForOptimizer.content),
        candidatePrompt: cached.prompt,
        rawSource: sanitizeForOptimizer(session.maskedSource),
        verifiedQuotes: verifiedQuotes.map((q) => sanitizeForOptimizer(q)),
        isLockedStopMode: compiled.isLockedStopMode,
        mode,
        includeFollowUps,
      });
      if (clientCheck.status !== "rejected_hallucination") {
        setOptimizedState({
          ...cached,
          prompt: clientCheck.prompt,
          verifierStatus: clientCheck.status,
          violations: clientCheck.violations,
          estimatedScore: scoreOptimizedText(clientCheck.prompt),
          fromCache: true,
        });
        setShowOptimizedOutput(true);
        onNotify("Loaded AI-optimized prompt from session cache (0 quota spent)");
        return;
      }
    }

    setIsOptimizing(true);
    try {
      const optOriginalPrompt = sanitizeForOptimizer(compiledForOptimizer.content);
      const optRawSource = sanitizeForOptimizer(session.maskedSource);
      const optVerifiedQuotes = verifiedQuotes.map((q) => sanitizeForOptimizer(q));

      const resp = await fetch("/api/optimize-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          compiledPrompt: optOriginalPrompt,
          rawSource: optRawSource,
          verifiedQuotes: optVerifiedQuotes,
          targetId: target,
          modelFamily,
          mode,
          isLockedStopMode: compiled.isLockedStopMode,
          includeFollowUps,
          piiShieldEnabled: session.piiShieldEnabled,
          expectedResults: maskPii(expectedResults).maskedText,
          refinementInstruction: maskPii(refText).maskedText,
          forceLocal: false,
        }),
      });
      if (!resp.ok) {
        const errBody = (await resp.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errBody?.error ?? `HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as OptimizePromptResponse;

      // Client-side defense-in-depth verifier: enforce identical hard semantic preservation checks
      const clientCheck = verifyOptimizedPrompt({
        originalPrompt: optOriginalPrompt,
        candidatePrompt: data.optimizedPrompt,
        rawSource: optRawSource,
        verifiedQuotes: optVerifiedQuotes,
        isLockedStopMode: compiled.isLockedStopMode,
        mode,
        includeFollowUps,
      });
      const rejectedByClient = clientCheck.status === "rejected_hallucination";
      const finalPrompt = rejectedByClient ? optOriginalPrompt : clientCheck.prompt;
      const finalEngine = rejectedByClient ? "local" : data.engine;
      const finalStatus = rejectedByClient ? "rejected_hallucination" : data.verifierStatus;
      const finalViolations = rejectedByClient
        ? [...data.violations, ...clientCheck.violations]
        : [...new Set([...data.violations, ...clientCheck.violations])];
      const honestScore = scoreOptimizedText(finalPrompt);
      const entry: CachedOptimizedPromptState = {
        cacheKey: keyWithRef,
        prompt: finalPrompt,
        engine: finalEngine,
        modelUsed: rejectedByClient ? "local:client-verifier-guard" : data.modelUsed,
        verifierStatus: finalStatus,
        violations: finalViolations,
        changelog: rejectedByClient
          ? ["Client verifier rejected gutted cloud output — preserved original compiled prompt."]
          : data.changelog,
        // Always compute score deterministically via scoreCompiledPrompt — never trust LLM self-rating
        estimatedScore: honestScore,
        createdAt: new Date().toISOString(),
        fallbackReason: rejectedByClient
          ? "Cloud response failed client-side semantic preservation checks."
          : data.fallbackReason,
        fromCache: false,
      };
      if (finalEngine === "cloud") {
        writeOptCache({ ...entry, fromCache: true });
      }
      setOptimizedState(entry);
      setShowOptimizedOutput(true);
      onNotify(
        finalEngine === "cloud"
          ? `Verified AI optimize (${data.modelUsed ?? "cloud"} · ${finalStatus})`
          : `Local optimizer fallback (${finalStatus})`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Cloud optimizer unavailable";
      handleOptimizeLocal(refText);
      onNotify(`Cloud unavailable (${msg}) — applied local optimizer`);
    } finally {
      setIsOptimizing(false);
    }
  };

  const handleApplyRefinement = (instruction: string) => {
    const clean = instruction.trim();
    if (!clean) return;
    setRefinementNotes((prev) => (prev.includes(clean) ? prev : [...prev.slice(-4), clean]));
    setRefineInput("");
    setPendingLocalOptNonce((n) => n + 1);
  };

  const toggleWizardId = (id: string) => {
    setWizardIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSelectGrillAnswer = (
    q: GrillQuestion,
    optionIndex: number | "custom" | "skip",
    value: string
  ) => {
    setGrillAnswers((prev) => ({
      ...prev,
      [q.id]: {
        optionIndex,
        value,
        label: q.category,
      },
    }));
    const isAudienceQuestion =
      q.id === "q_audience" || /audience/i.test(q.category);
    if (
      isAudienceQuestion &&
      optionIndex !== "skip" &&
      value.trim().length > 0 &&
      !manualAudienceOverrideRef.current
    ) {
      setVariableBindings((prev) => ({
        ...prev,
        TARGET_AUDIENCE: value.trim(),
      }));
    }
  };

  const handleGenerateAiGrill = async () => {
    setIsGeneratingGrill(true);
    try {
      const resp = await fetch("/api/grill-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawSource: maskPii(session.maskedSource).maskedText,
          detectedDomain: session.detectedDomain,
          title: session.title,
          customGoal: maskPii(grillGoalOverride).maskedText,
          piiShieldEnabled: session.piiShieldEnabled,
          forceLocal: false,
        }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = (await resp.json()) as GrillQuestionsResponse;
      if (data.engine === "cloud" && data.questions.length >= 8) {
        setGrillCustomQuestions(data.questions);
        setGrillAnswers({});
        setLastSyncedGrillSig("");
        onNotify(`Generated ${data.questions.length} AI questions (${data.modelUsed ?? "cloud"})`);
      } else {
        setGrillCustomQuestions(undefined);
        setGrillAnswers({});
        setLastSyncedGrillSig("");
        onNotify(data.fallbackReason ?? "Using instant adaptive 10-question engine");
      }
    } catch {
      setGrillCustomQuestions(undefined);
      setGrillAnswers({});
      setLastSyncedGrillSig("");
      onNotify("Cloud unavailable — using instant adaptive 10-question engine");
    } finally {
      setIsGeneratingGrill(false);
    }
  };

  const handleSyncGrill = () => {
    if (!onSyncGrillToBrief) return;
    const updates = collectBriefSyncUpdates(grillQuestions, grillAnswers);
    if (updates.length === 0) return;
    setLastSyncedGrillSig(grillAnswersSig);
    onSyncGrillToBrief(updates);
  };

  const handleTightenVagueSpecs = () => {
    const nextAnswers: GrillAnswerMap = {};
    for (const [key, ans] of Object.entries(grillAnswers)) {
      if (ans.optionIndex === "skip") {
        nextAnswers[key] = ans;
        continue;
      }
      nextAnswers[key] = {
        ...ans,
        value: scrubVaguePhrases(ans.value).cleaned,
      };
    }
    const nextSig = JSON.stringify(
      Object.entries(nextAnswers)
        .filter(([, ans]) => ans && ans.optionIndex !== "skip" && ans.value.trim().length > 0)
        .sort(([a], [b]) => a.localeCompare(b))
    );
    setGrillAnswers(nextAnswers);
    setLastSyncedGrillSig(nextSig);
    onTightenVagueSpecs?.();
  };

  const arenaMatchups = useMemo<ArenaMatchup[]>(() => {
    if (subView !== "arena") return [];
    const baseOpts = {
      mode,
      includeQuotes,
      includeExclusions,
      includeAcceptanceChecks,
      includeFollowUps,
      rehydratePii,
      humanizePii: !rehydratePii,
      cursorGlobs,
      cursorAlwaysApply,
      variableBindings,
      wizardIds,
      includeExamples,
      expectedResults,
      refinementNotes,
      grillAnswersBlock: grillSummary.block,
      grillGoalOverride,
      grillAnsweredCount: grillSummary.answeredCount,
      grillTotalCount: grillSummary.totalCount,
    };
    const stdRes = compileVerifiedPrompt(session, artifacts, revisionGate, {
      ...baseOpts,
      target: "universal",
      modelFamily: "standard_chat",
    });
    const reasRes = compileVerifiedPrompt(session, artifacts, revisionGate, {
      ...baseOpts,
      target: "universal",
      modelFamily: "reasoning",
    });
    const pplxRes = compileVerifiedPrompt(session, artifacts, revisionGate, {
      ...baseOpts,
      target: "perplexity",
      modelFamily: "deep_research",
    });
    const claudeRes = compileVerifiedPrompt(session, artifacts, revisionGate, {
      ...baseOpts,
      target: "claude-code",
      modelFamily: "coding_agent",
    });
    const cursorRes = compileVerifiedPrompt(session, artifacts, revisionGate, {
      ...baseOpts,
      target: "cursor",
      modelFamily: "coding_agent",
    });

    const list: ArenaMatchup[] = [
      {
        id: "grill_before_after",
        label: "Before vs After Grill-Me",
        left: {
          id: "pre-grill",
          label: "Before Grill-Me",
          subtitle: `${target} · un-interviewed baseline`,
          content: preGrillCompiled.content,
          score: preGrillCompiled.quality.totalScore,
          evalReport: preGrillCompiled.evalReport,
        },
        right: {
          id: "post-grill",
          label: "After Grill-Me",
          subtitle: `${grillSummary.answeredCount}/${grillSummary.totalCount} Qs answered`,
          content: compiled.content,
          score: compiled.quality.totalScore,
          evalReport: compiled.evalReport,
        },
      },
      {
        id: "std_vs_reasoning",
        label: "Standard vs Reasoning",
        left: {
          id: "std",
          label: "Standard Chat",
          subtitle: "Prefix cache + role + rubric",
          content: stdRes.content,
          score: stdRes.quality.totalScore,
          evalReport: stdRes.evalReport,
        },
        right: {
          id: "reas",
          label: "Reasoning (o3/R1)",
          subtitle: "Zero CoT nagging · goal-first",
          content: reasRes.content,
          score: reasRes.quality.totalScore,
          evalReport: reasRes.evalReport,
        },
      },
      {
        id: "univ_vs_pplx",
        label: "Universal vs Perplexity",
        left: {
          id: "univ",
          label: "Universal CTCO",
          subtitle: "verified-prompt.md",
          content: stdRes.content,
          score: stdRes.quality.totalScore,
          evalReport: stdRes.evalReport,
        },
        right: {
          id: "pplx",
          label: "Perplexity RAG",
          subtitle: "Plain-keyword queries + [web:1]",
          content: pplxRes.content,
          score: pplxRes.quality.totalScore,
          evalReport: pplxRes.evalReport,
        },
      },
      {
        id: "claude_vs_cursor",
        label: "Claude vs Cursor .mdc",
        left: {
          id: "claude",
          label: "CLAUDE.md",
          subtitle: "<200 lines + DoD",
          content: claudeRes.content,
          score: claudeRes.quality.totalScore,
          evalReport: claudeRes.evalReport,
        },
        right: {
          id: "cursor",
          label: "Cursor .mdc",
          subtitle: "YAML frontmatter + globs",
          content: cursorRes.content,
          score: cursorRes.quality.totalScore,
          evalReport: cursorRes.evalReport,
        },
      },
      {
        id: "compiled_vs_opt",
        label:
          optimizedState?.engine === "cloud"
            ? "Compiled vs AI-Optimized"
            : "Compiled vs Local-Optimized",
        disabled: !(isOptimizedFresh && optimizedState),
        left: {
          id: "comp",
          label: "Compiled Verified",
          subtitle: compiled.filename,
          content: compiled.content,
          score: compiled.quality.totalScore,
          evalReport: compiled.evalReport,
        },
        right: {
          id: "opt",
          label: optimizedState?.engine === "cloud" ? "AI-Optimized" : "Local-Optimized",
          subtitle: optimizedState?.modelUsed ?? "Run Optimize first",
          content: isOptimizedFresh && displayOptimizedPrompt ? displayOptimizedPrompt : compiled.content,
          score:
            isOptimizedFresh && optimizedState
              ? scoreOptimizedText(optimizedState.prompt)
              : compiled.quality.totalScore,
          evalReport: displayedEval,
        },
      },
    ];
    return list;
  }, [
    subView,
    mode,
    includeQuotes,
    includeExclusions,
    includeAcceptanceChecks,
    includeFollowUps,
    rehydratePii,
    cursorGlobs,
    cursorAlwaysApply,
    variableBindings,
    wizardIds,
    includeExamples,
    expectedResults,
    refinementNotes,
    grillSummary.block,
    grillSummary.answeredCount,
    grillSummary.totalCount,
    grillGoalOverride,
    session,
    artifacts,
    revisionGate,
    target,
    preGrillCompiled,
    compiled,
    isOptimizedFresh,
    optimizedState,
    displayedEval,
  ]);

  const subTabs: Array<{ id: StudioSubView; label: string; shortLabel: string; badge?: string }> = [
    {
      id: "grill",
      label: "Grill Me",
      shortLabel: "Grill",
      badge: `${grillSummary.answeredCount}/${grillSummary.totalCount}`,
    },
    { id: "studio", label: "Studio", shortLabel: "Studio" },
    { id: "arena", label: "Arena", shortLabel: "Arena" },
    { id: "diff", label: "Diff", shortLabel: "Diff" },
    {
      id: "vars",
      label: "Vars & Wizard",
      shortLabel: "Vars",
      badge: compiled.unresolvedVariables.length > 0 ? String(compiled.unresolvedVariables.length) : undefined,
    },
    {
      id: "eval",
      label: "Eval & Red-Team",
      shortLabel: "Eval",
      badge: `${displayedEval.passedCount}/${displayedEval.totalCount}`,
    },
    { id: "history", label: "History", shortLabel: "Hist", badge: `v${latestVersion.version}` },
  ];

  return (
    <div className="space-y-4">
      {/* 1. Target Harness & Model Family Selector Strip */}
      <div className="tick bg-[var(--paper-pure)] p-3.5 sm:p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-2)]">
              Prompt Lab · Verified Studio
            </div>
            <p className="mt-0.5 text-[11.5px] text-[var(--ink-2)]">
              Zero silent assumptions, date-grounded RAG, 10-assertion eval &amp; verified 7-tier
              AI meta-optimizer.
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center gap-1 border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.05em] ${
              compiled.isLockedStopMode
                ? "border-[var(--acc)] bg-[rgba(255,61,0,0.08)] text-[var(--acc)]"
                : "border-[var(--ok)] bg-[var(--ok-bg)] text-[var(--ok)]"
            }`}
          >
            {compiled.isLockedStopMode ? (
              <>
                <Lock className="h-2.5 w-2.5" />
                <span>Stop-and-Ask Locked</span>
              </>
            ) : (
              <>
                <ShieldCheck className="h-2.5 w-2.5" />
                <span>Ready to Execute</span>
              </>
            )}
          </span>
        </div>

        {/* 6 Targets */}
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-2">
          {PROMPT_TARGETS.map((spec) => {
            const active = target === spec.id;
            return (
              <button
                key={spec.id}
                type="button"
                onClick={() => setTarget(spec.id)}
                className={`min-w-0 cursor-pointer border p-2 text-left transition-colors sm:p-2.5 ${
                  active
                    ? "border-[var(--acc)] bg-[var(--dark)] text-[var(--dark-ink)]"
                    : "border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--ink)]"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate font-mono text-[10px] font-semibold uppercase tracking-[0.02em]">
                    {spec.shortLabel}
                  </span>
                  <span
                    className={`hidden font-mono text-[8px] uppercase sm:inline ${
                      active ? "text-[var(--acc)]" : "text-[var(--ink-2)]"
                    }`}
                  >
                    {spec.badge}
                  </span>
                </div>
                <div
                  title={spec.filename}
                  className={`mt-1 truncate whitespace-nowrap font-mono text-[8.5px] leading-tight sm:text-[9px] ${
                    active ? "text-[#b8b5ad]" : "text-[var(--ink-2)]"
                  }`}
                >
                  {spec.filename}
                </div>
              </button>
            );
          })}
        </div>

        {/* 5 Model Families */}
        <div className="mt-3 border-t border-[var(--line)] pt-3">
          <div className="mb-1.5 font-mono text-[9px] uppercase tracking-[0.05em] text-[var(--ink-2)]">
            Model Family
          </div>
          <div className="flex flex-wrap gap-1">
            {PROMPT_MODEL_FAMILIES.map((mf) => {
              const active = modelFamily === mf.id;
              return (
                <button
                  key={mf.id}
                  type="button"
                  title={mf.note}
                  onClick={() => setModelFamily(mf.id)}
                  className={`cursor-pointer border px-2 py-1 font-mono text-[9.5px] uppercase tracking-[0.03em] transition-colors ${
                    active
                      ? "border-[var(--acc)] bg-[var(--acc)] font-semibold text-white"
                      : "border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--ink)]"
                  }`}
                >
                  {mf.shortLabel}
                </button>
              );
            })}
          </div>
          {compiled.wizardWarnings.some((w) => /incompatible|not a live web-search/i.test(w)) && (
            <div className="mt-2 flex items-start gap-2 border border-[var(--acc)] bg-[rgba(255,61,0,0.06)] px-3 py-1.5 font-mono text-[10px] text-[var(--acc)]">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
              <span>
                {compiled.wizardWarnings.find((w) => /incompatible|not a live web-search/i.test(w))}
              </span>
            </div>
          )}
        </div>

        {/* Mode + Granular Toggles */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3">
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Prompt mode">
            {MODE_OPTIONS.map((m) => (
              <button
                key={m.id}
                type="button"
                title={m.hint}
                onClick={() => setMode(m.id)}
                className={`cursor-pointer border px-2 py-1 font-mono text-[9.5px] uppercase tracking-[0.04em] transition-colors ${
                  mode === m.id
                    ? "border-[var(--ink)] bg-[var(--ink)] font-semibold text-[var(--paper)]"
                    : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)] hover:text-[var(--ink)]"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {[
              { id: "quotes", label: "Quotes", on: includeQuotes, toggle: () => setIncludeQuotes((v) => !v) },
              { id: "exclusions", label: "Exclusions", on: includeExclusions, toggle: () => setIncludeExclusions((v) => !v) },
              { id: "checks", label: "Checks", on: includeAcceptanceChecks, toggle: () => setIncludeAcceptanceChecks((v) => !v) },
              { id: "followups", label: "Follow-Ups", on: includeFollowUps, toggle: () => setIncludeFollowUps((v) => !v) },
              {
                id: "pii",
                label: rehydratePii ? "PII: Raw" : "PII: Masked",
                on: !rehydratePii,
                toggle: () => setRehydratePii((v) => !v),
              },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={t.toggle}
                aria-pressed={t.on}
                className={`cursor-pointer border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.03em] transition-colors ${
                  t.on
                    ? "border-[var(--acc)] bg-[rgba(255,61,0,0.08)] font-semibold text-[var(--ink)]"
                    : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)]"
                }`}
              >
                {t.on ? "■ " : "□ "}
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {target === "cursor" && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-3 font-mono text-[10px]">
            <label className="flex items-center gap-2 text-[var(--ink-2)]">
              <span className="uppercase">globs:</span>
              <input
                type="text"
                value={cursorGlobs}
                onChange={(e) => setCursorGlobs(e.target.value)}
                className="w-40 border border-[var(--line)] bg-[var(--bg)] px-2 py-1 text-[10px] text-[var(--ink)] outline-none focus:border-[var(--ink)] sm:w-48"
              />
            </label>
            <button
              type="button"
              onClick={() => setCursorAlwaysApply((v) => !v)}
              className="cursor-pointer border border-[var(--line)] bg-[var(--bg)] px-2 py-1 text-[10px] uppercase text-[var(--ink)]"
            >
              alwaysApply: {cursorAlwaysApply ? "true" : "false"}
            </button>
          </div>
        )}
      </div>

      {/* 2. Sub-View Tabs */}
      <div className="relative">
        <div
          role="tablist"
          aria-label="Prompt Lab Views"
          className="flex flex-nowrap overflow-x-auto border-b border-[var(--line)] pr-6 sm:pr-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {subTabs.map((st, idx) => {
            const active = subView === st.id;
            return (
              <button
                key={st.id}
                id={`qb-subtab-${st.id}`}
                type="button"
                role="tab"
                tabIndex={active ? 0 : -1}
                aria-selected={active}
                aria-controls={`qb-subpanel-${st.id}`}
                onClick={() => setSubView(st.id)}
                onKeyDown={(e) => {
                  let nextIdx: number | null = null;
                  if (e.key === "ArrowRight") nextIdx = (idx + 1) % subTabs.length;
                  else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + subTabs.length) % subTabs.length;
                  else if (e.key === "Home") nextIdx = 0;
                  else if (e.key === "End") nextIdx = subTabs.length - 1;
                  if (nextIdx !== null) {
                    e.preventDefault();
                    const nextTab = subTabs[nextIdx]!;
                    setSubView(nextTab.id);
                    document.getElementById(`qb-subtab-${nextTab.id}`)?.focus();
                  }
                }}
                className={`-mb-[1px] inline-flex shrink-0 cursor-pointer items-center gap-1 border-b-2 px-2.5 py-2 font-mono text-[9.5px] uppercase tracking-[0.03em] whitespace-nowrap transition-colors sm:gap-1.5 sm:px-3 sm:text-[10px] ${
                  active
                    ? "border-[var(--acc)] bg-[var(--paper)] font-semibold text-[var(--ink)]"
                    : "border-transparent text-[var(--ink-2)] hover:text-[var(--ink)]"
                }`}
              >
                <span className="sm:hidden">{st.shortLabel}</span>
                <span className="hidden sm:inline">{st.label}</span>
                {st.badge && (
                  <span className="num border border-[var(--line)] bg-[var(--bg)] px-1 py-0.5 text-[8.5px] text-[var(--ink)]">
                    {st.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-[var(--bg)] to-transparent sm:hidden"
        />
      </div>

      {/* 3. Active Sub-View */}
      <div
        id={`qb-subpanel-${subView}`}
        role="tabpanel"
        aria-labelledby={`qb-subtab-${subView}`}
        className="pb-12"
      >
      {subView === "grill" && (
        <PromptGrillWizard
          questions={grillQuestions}
          answers={grillAnswers}
          customGoal={grillGoalOverride}
          isGeneratingAi={isGeneratingGrill}
          onChangeCustomGoal={(goal) => {
            setGrillGoalOverride(goal);
            setGrillCustomQuestions(undefined);
            setGrillAnswers({});
            setLastSyncedGrillSig("");
          }}
          onSelectAnswer={handleSelectGrillAnswer}
          onResetAnswers={() => {
            setGrillAnswers({});
            setLastSyncedGrillSig("");
            setGrillCustomQuestions(undefined);
          }}
          onGenerateAiQuestions={() => void handleGenerateAiGrill()}
          onSyncToBrief={handleSyncGrill}
          onOpenStudio={() => setSubView("studio")}
          onOpenArena={() => {
            setArenaMatchupId("grill_before_after");
            setSubView("arena");
          }}
        />
      )}

      {subView === "arena" && (
        <PromptArenaView
          matchups={arenaMatchups}
          activeMatchupId={arenaMatchupId}
          onSelectMatchup={setArenaMatchupId}
          onNotify={onNotify}
        />
      )}

      {subView === "diff" && (
        <PromptDiffView
          naivePrompt={naivePrompt}
          compiledPrompt={compiled.content}
          optimizedPrompt={isOptimizedFresh && displayOptimizedPrompt ? displayOptimizedPrompt : null}
          optimizedEngine={isOptimizedFresh && optimizedState ? optimizedState.engine : null}
          naiveScore={naiveScore}
          compiledScore={compiled.quality.totalScore}
          optimizedScore={
            isOptimizedFresh && optimizedState
              ? scoreOptimizedText(optimizedState.prompt)
              : null
          }
        />
      )}

      {subView === "vars" && (
        <div className="space-y-4">
          <PromptVariablesDrawer
            variables={compiled.variables}
            bindings={variableBindings}
            unresolvedVariables={compiled.unresolvedVariables}
            liveScore={displayedQuality.totalScore}
            liveGrade={displayedQuality.grade}
            onChangeBinding={(k, v) => {
              if (k === "TARGET_AUDIENCE") {
                manualAudienceOverrideRef.current = v.trim().length > 0;
              }
              setVariableBindings((prev) => ({ ...prev, [k]: v }));
            }}
            onResetBindings={() => {
              manualAudienceOverrideRef.current = false;
              setVariableBindings({});
            }}
            onJumpToDimension={onJumpToBriefDimension}
          />
          <PromptWizardPanel
            modelFamily={modelFamily}
            wizardIds={wizardIds}
            includeExamples={includeExamples}
            warnings={compiled.wizardWarnings}
            onToggleWizardId={toggleWizardId}
            onToggleExamples={() => setIncludeExamples((v) => !v)}
          />
        </div>
      )}

      {subView === "eval" && (
        <PromptEvalMatrix
          title={session.title}
          targetFilename={compiled.filename}
          compiledPrompt={activeDisplayedPrompt}
          isLockedStopMode={compiled.isLockedStopMode}
          evalReport={displayedEval}
          redTeamReport={displayedRedTeam}
          onNotify={onNotify}
        />
      )}

      {subView === "history" && (
        <PromptHistoryHealth
          versions={versions}
          healthRows={healthRows}
          onRollback={handleRollbackReconciled}
        />
      )}

      {subView === "studio" && (
        <div className="space-y-4">
          {grillSummary.answeredCount === 0 && (
            <button
              type="button"
              onClick={() => setSubView("grill")}
              className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 border border-[var(--acc)] bg-[rgba(255,61,0,0.06)] px-3.5 py-2.5 text-left font-mono text-[10px] transition-colors hover:bg-[rgba(255,61,0,0.12)]"
            >
              <span className="text-[var(--ink)]">
                Want a hyper-personalized prompt? Answer <strong>10 quick /grill-me Qs</strong>{" "}
                (options + type your own)
              </span>
              <span className="font-semibold uppercase text-[var(--acc)]">Start Grill-Me →</span>
            </button>
          )}
          {/* Quality Autopsy & Optimizer Actions */}
          <div className="tick bg-[var(--paper-pure)] p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-baseline gap-2.5">
                <span className="num font-[family-name:var(--font-display)] text-[30px] font-medium leading-none text-[var(--ink)]">
                  {displayedQuality.totalScore}
                  <span className="text-[15px] text-[var(--ink-2)]">/100</span>
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase ${
                        displayedQuality.grade === "GUARDED" ||
                        displayedQuality.grade === "D" ||
                        displayedQuality.grade === "F"
                          ? "border-[var(--acc)] bg-[rgba(255,61,0,0.08)] text-[var(--acc)]"
                          : displayedQuality.totalScore >= 95
                            ? "border-[var(--ok)] bg-[var(--ok-bg)] text-[var(--ok)]"
                            : "border-[var(--ink)] bg-[var(--bg)] text-[var(--ink)]"
                      }`}
                    >
                      {displayedQuality.grade}
                    </span>
                    <span className="font-mono text-[9.5px] uppercase text-[var(--ink-2)]">
                      Eval {displayedEval.passedCount}/{displayedEval.totalCount} · RT{" "}
                      {displayedRedTeam.passedCount}/{displayedRedTeam.totalCount}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSubView("history")}
                      className="cursor-pointer border border-[var(--line)] bg-[var(--bg)] px-1.5 py-0.5 font-mono text-[8.5px] uppercase text-[var(--ink-2)] transition-colors hover:border-[var(--acc)] hover:text-[var(--acc)]"
                      title="Open Server 7-Tier Cooldown Ledger & Version History"
                    >
                      [ 7-TIER LEDGER ]
                    </button>
                  </div>
                  <div className="num mt-0.5 font-mono text-[9.5px] text-[var(--ink-2)]">
                    {displayedQuality.lineCount}L · ~{displayedQuality.estimatedTokens} tok · budget
                    ≤ {modelFamily === "prompt_chain" ? 260 : compiled.target.lineBudget}L
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleOptimizeCloud()}
                  disabled={isOptimizing}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 bg-[var(--ink)] px-2.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.03em] text-[var(--paper)] hover:bg-[var(--acc)] disabled:opacity-50"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>{isOptimizing ? "Trying 7-tier AI chain…" : "Optimize w/ 7-Tier AI"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOptimizeLocal()}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 border border-[var(--ink)] bg-[var(--paper)] px-2.5 font-mono text-[9.5px] uppercase tracking-[0.03em] text-[var(--ink)] hover:bg-[var(--bg)]"
                >
                  <Zap className="h-3 w-3" />
                  <span>Optimize Local</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyPrompt()}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 bg-[var(--acc)] px-2.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.03em] text-white hover:bg-[var(--ink)]"
                >
                  {copiedId === "main-prompt" ? (
                    <Check className="h-3 w-3" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copiedId === "main-prompt" ? "Copied" : "Copy"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPrompt}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 border border-[var(--line)] bg-[var(--bg)] px-2 font-mono text-[9.5px] uppercase text-[var(--ink)] hover:border-[var(--ink)]"
                  title={`Download ${compiled.filename}`}
                >
                  <Download className="h-3 w-3" />
                  <span className="hidden sm:inline">{compiled.filename}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportJsonBundle}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 border border-[var(--line)] bg-[var(--bg)] px-2 font-mono text-[9.5px] uppercase text-[var(--ink)] hover:border-[var(--ink)]"
                  title="Export JSON Audit Bundle"
                >
                  <FileJson className="h-3 w-3" />
                  <span className="hidden sm:inline">JSON</span>
                </button>
              </div>
            </div>

            {/* 6-Axis Score Bars */}
            <div className="mt-3.5 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
              {displayedQuality.axes.map((axis) => {
                const pct = Math.round((axis.score / axis.maxScore) * 100);
                const low = pct < 75;
                return (
                  <div key={axis.id}>
                    <div className="mb-1 flex items-center justify-between font-mono text-[9px] uppercase">
                      <span className="text-[var(--ink)]">{axis.label}</span>
                      <span className={`num ${low ? "text-[var(--acc)]" : "text-[var(--ink-2)]"}`}>
                        {axis.score}/{axis.maxScore}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-[var(--bg)]">
                      <div
                        className={`h-full transition-all ${low ? "bg-[var(--acc)]" : "bg-[var(--ink)]"}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[8px] text-[var(--ink-2)]">
                      {axis.note}
                    </div>
                  </div>
                );
              })}
            </div>

            {optimizedState && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-2.5 font-mono text-[9.5px]">
                <div className="flex flex-wrap items-center gap-2">
                  {isOptimizedFresh ? (
                    <>
                      <span
                        className={`border px-1.5 py-0.5 uppercase ${
                          optimizedState.verifierStatus === "verified"
                            ? "border-[var(--ok)] bg-[var(--ok-bg)] text-[var(--ok)]"
                            : "border-[var(--acc)] bg-[rgba(255,61,0,0.08)] text-[var(--acc)]"
                        }`}
                      >
                        {optimizedState.engine} · {optimizedState.verifierStatus}
                      </span>
                      {optimizedState.fromCache && (
                        <span
                          className="border border-[var(--line)] bg-[var(--bg)] px-1.5 py-0.5 font-semibold uppercase text-[var(--ink)]"
                          title="Loaded from browser sessionStorage cache (0 API quota used)"
                        >
                          CACHED
                        </span>
                      )}
                      <span className="text-[var(--ink-2)]">
                        {optimizedState.changelog[0] ?? "Optimized cleanly"}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="border border-[var(--acc)] bg-[rgba(255,61,0,0.08)] px-1.5 py-0.5 uppercase text-[var(--acc)]">
                        Stale — Re-Optimize
                      </span>
                      <span className="text-[var(--ink-2)]">
                        Showing fresh compiled output for current target/settings.
                      </span>
                    </>
                  )}
                </div>
                {isOptimizedFresh ? (
                  <button
                    type="button"
                    onClick={() => setShowOptimizedOutput((v) => !v)}
                    className="cursor-pointer border border-[var(--line)] bg-[var(--bg)] px-2 py-0.5 text-[9px] uppercase text-[var(--ink)]"
                  >
                    Viewing: {showOptimizedOutput ? "Optimized" : "Compiled"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleOptimizeLocal()}
                    className="cursor-pointer border border-[var(--acc)] bg-[var(--acc)] px-2 py-0.5 text-[9px] font-semibold uppercase text-white hover:bg-[var(--ink)] hover:border-[var(--ink)]"
                  >
                    Re-Optimize Local
                  </button>
                )}
              </div>
            )}

            {displayedQuality.warnings.length > 0 && (
              <div className="mt-2.5 space-y-1 border-t border-[var(--line)] pt-2">
                {(showAllStudioWarnings
                  ? displayedQuality.warnings
                  : displayedQuality.warnings.slice(0, 2)
                ).map((w, i) => {
                  const isVarWarn = /\{\{VARIABLE\}\}|TARGET_AUDIENCE/i.test(w);
                  const isOptWarn = /Optimize Local|retraction/i.test(w);
                  const isContractWarn = /Expected Results/i.test(w);
                  const isVagueWarn = /vague term\(s\) remain/i.test(w);
                  const isExamplesWarn = /Few-Shot|Good\/Bad/i.test(w);
                  const isRefineWarn = /refinement pass/i.test(w);
                  const jumpTarget = isVarWarn ? "vars" : "grill";
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        if (isVagueWarn) {
                          handleTightenVagueSpecs();
                        } else if (isOptWarn) {
                          handleOptimizeLocal();
                        } else if (isExamplesWarn) {
                          setIncludeExamples(true);
                          onNotify("Enabled Few-Shot Good/Bad <examples> (+4 Anti-Assumption)");
                        } else if (isRefineWarn) {
                          handleApplyRefinement(
                            "Format output around a verdict-first executive summary and Markdown decision trade-off table."
                          );
                        } else if (isContractWarn) {
                          setExpectedResults(PRO_CONTRACT_TEXT);
                          onNotify("Added zero-vague Pro Expected Results contract (+4 pts)");
                        } else {
                          setSubView(jumpTarget);
                        }
                      }}
                      className="flex w-full cursor-pointer items-start gap-1.5 text-left font-mono text-[9.5px] text-[var(--acc)] hover:underline"
                    >
                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                      <span>{w}</span>
                    </button>
                  );
                })}
                {displayedQuality.warnings.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setShowAllStudioWarnings((v) => !v)}
                    className="cursor-pointer font-mono text-[9px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-2)] hover:text-[var(--acc)]"
                  >
                    {showAllStudioWarnings
                      ? "Hide extra warnings ↑"
                      : `+${displayedQuality.warnings.length - 2} more warning${displayedQuality.warnings.length - 2 > 1 ? "s" : ""} — show all ↓`}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Step-by-Step How to Reach 95+ Roadmap */}
          <PromptRoadmapTo95
            quality={displayedQuality}
            isLockedStopMode={compiled.isLockedStopMode}
            hasConflicts={session.conflicts.some((c) => !c.resolved)}
            blockedDimCount={revisionGate.blockerCount}
            grillAnsweredCount={grillSummary.answeredCount}
            grillTotalCount={grillSummary.totalCount}
            unresolvedVarCount={compiled.unresolvedVariables.length}
            hasExpectedContract={
              (expectedResults.trim().length >= 40 ||
                /<expected_results>[\s\S]{40,}<\/expected_results>/i.test(activeDisplayedPrompt)) &&
              /table|json|checklist|verdict|schema|bullet|markdown|sections?/i.test(
                expectedResults.trim() || activeDisplayedPrompt
              )
            }
            hasTargetAudience={
              (variableBindings["TARGET_AUDIENCE"]?.trim().length ?? 0) >= 6 ||
              /<target_audience>[\s\S]{6,}<\/target_audience>/i.test(activeDisplayedPrompt)
            }
            needsExamples={
              !includeExamples &&
              target !== "perplexity" &&
              modelFamily !== "deep_research" &&
              modelFamily !== "reasoning"
            }
            hasRefinementPass={
              refinementNotes.some((n) => n.trim().length >= 10) ||
              /<refinement_directives>[\s\S]{10,}<\/refinement_directives>/i.test(
                activeDisplayedPrompt
              )
            }
            hasAllGuardrails={
              includeQuotes &&
              includeExclusions &&
              includeAcceptanceChecks &&
              includeFollowUps &&
              wizardIds.length >= 5
            }
            hasRetraction={
              /<post_draft_retraction>/i.test(activeDisplayedPrompt) ||
              Boolean(showOptimizedOutput && isOptimizedFresh && optimizedState)
            }
            vagueBlockerTerms={vagueBlockerInfo.terms}
            vagueBlockedDimCount={vagueBlockerInfo.dimCount}
            openTbcDimLabels={vagueBlockerInfo.openLabels}
            hasUnsyncedGrillAnswers={hasUnsyncedGrillAnswers}
            unansweredGrillCount={unansweredGrillCount}
            failedCriticalEvals={displayedEval.assertions
              .filter(
                (a) =>
                  !a.passed &&
                  (a.id === "quote_traceable" ||
                    a.id === "no_invented_dates" ||
                    a.id === "pii_clean" ||
                    a.id === "injection_resistant")
              )
              .map((a) => ({ id: a.id, label: a.label, detail: a.detail }))}
            onOpenEval={() => setSubView("eval")}
            onTightenVagueSpecs={handleTightenVagueSpecs}
            onSyncGrillNow={handleSyncGrill}
            onOpenGrill={() => setSubView("grill")}
            onOpenVars={() => setSubView("vars")}
            onOpenVarsForAudience={() => {
              setSubView("vars");
              onNotify("Fill TARGET_AUDIENCE to remove the ≤ 89 cap (+3 pts)");
            }}
            onEnableExamples={() => {
              setIncludeExamples(true);
              onNotify("Enabled Few-Shot Good/Bad <examples> (+4 Anti-Assumption)");
            }}
            onApplyRefinementPass={() =>
              handleApplyRefinement(
                "Format output around a verdict-first executive summary and Markdown decision trade-off table."
              )
            }
            onAddProContract={() => {
              setExpectedResults(PRO_CONTRACT_TEXT);
              onNotify("Added zero-vague Pro Expected Results contract (+4 pts)");
            }}
            onEnableAllGuardrails={() => {
              setIncludeQuotes(true);
              setIncludeExclusions(true);
              setIncludeAcceptanceChecks(true);
              setIncludeFollowUps(true);
              setWizardIds((prev) => Array.from(new Set([...prev, ...DEFAULT_WIZARD_IDS])));
              onNotify("Enabled all grounding, exclusion, eval & wizard guardrails");
            }}
            onOptimizeLocal={() => handleOptimizeLocal()}
          />

          {/* Inline Conversational Refinement Bar (Feedough pattern) */}
          <div className="tick bg-[var(--paper-pure)] p-3.5">
            <div className="mb-2 font-mono text-[9.5px] font-semibold uppercase tracking-[0.05em] text-[var(--ink)]">
              Refine Prompt &amp; Expected Results
            </div>
            <input
              type="text"
              value={expectedResults}
              onChange={(e) => setExpectedResults(e.target.value)}
              placeholder="Expected results (optional): e.g., concise decision table + risk register..."
              aria-label="Expected results"
              className="mb-2 w-full border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1.5 font-sans text-[12px] text-[var(--ink)] outline-none focus:border-[var(--ink)]"
            />
            <div className="flex gap-1.5">
              <input
                type="text"
                value={refineInput}
                onChange={(e) => setRefineInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && refineInput.trim()) {
                    e.preventDefault();
                    handleApplyRefinement(refineInput);
                  }
                }}
                placeholder="Change this prompt... (e.g., tighten −30%, JSON output, client tone)"
                aria-label="Refine prompt instruction"
                className="min-w-0 flex-1 border border-[var(--line)] bg-[var(--paper)] px-2.5 py-1.5 font-sans text-[12px] text-[var(--ink)] outline-none focus:border-[var(--ink)]"
              />
              <button
                type="button"
                disabled={!refineInput.trim()}
                onClick={() => handleApplyRefinement(refineInput)}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 bg-[var(--ink)] px-3 font-mono text-[9.5px] font-semibold uppercase text-[var(--paper)] hover:bg-[var(--acc)] disabled:opacity-40"
              >
                <Send className="h-3 w-3" />
                <span>Apply</span>
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {QUICK_REFINE_CHIPS.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => handleApplyRefinement(chip.instruction)}
                  className="cursor-pointer border border-[var(--line)] bg-[var(--bg)] px-2 py-0.5 font-mono text-[9px] text-[var(--ink-2)] hover:border-[var(--acc)] hover:text-[var(--ink)]"
                >
                  + {chip.label}
                </button>
              ))}
            </div>
          </div>

          {/* Prompt Chain View OR Main Monospace Viewer */}
          {modelFamily === "prompt_chain" &&
          compiled.chainSteps.length > 0 &&
          !(showOptimizedOutput && isOptimizedFresh) ? (
            <PromptChainView steps={compiled.chainSteps} onNotify={onNotify} />
          ) : (
            <div className="dark tick bg-[var(--dark)]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a3836] px-3.5 py-2 font-mono text-[10px] uppercase tracking-[0.04em] text-[#a6a29a]">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="inline-block h-1.5 w-1.5 shrink-0 bg-[var(--acc)]" />
                  <span className="break-all text-[var(--dark-ink)]">{compiled.filename}</span>
                  <span className="hidden sm:inline">·</span>
                  <span className="hidden sm:inline">{compiled.target.label}</span>
                </div>
                <span className="num">
                  {activeDisplayedPrompt.split("\n").length}L · ~
                  {Math.ceil(activeDisplayedPrompt.length / 4)} TOK ·{" "}
                  {rehydratePii ? "PII RAW" : "PII MASKED"}
                </span>
              </div>
              <pre
                aria-label={`Compiled prompt for ${compiled.target.label}`}
                className="max-h-[420px] overflow-auto whitespace-pre-wrap break-words p-3.5 font-mono text-[11px] leading-[1.6] text-[#ebe9e4]"
              >
                {activeDisplayedPrompt}
              </pre>
            </div>
          )}

          {/* Perplexity-Style Chain & Drill Follow-Ups + Query Decomposition */}
          <div className="tick bg-[var(--paper-pure)] p-3.5 sm:p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--ink)]">
                <Sparkles className="h-3.5 w-3.5 text-[var(--acc)]" />
                <span>Chain &amp; Drill Follow-Up Prompts</span>
              </div>
              <span className="font-mono text-[9px] uppercase text-[var(--ink-2)]">1-click copy</span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {compiled.followUps.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => void handleCopyFollowUp(chip.id, chip.prompt, chip.label)}
                  className="cursor-pointer border border-[var(--line)] bg-[var(--bg)] p-2.5 text-left transition-colors hover:border-[var(--acc)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold text-[var(--ink)]">
                      {chip.label}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[8px] uppercase text-[var(--acc)]">
                      {copiedId === chip.id ? (
                        <>
                          <Check className="h-2.5 w-2.5" /> Copied
                        </>
                      ) : (
                        chip.kind
                      )}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 font-sans text-[11px] leading-snug text-[var(--ink-2)]">
                    {chip.prompt}
                  </p>
                </button>
              ))}
            </div>

            {(target === "perplexity" || mode === "discovery") && (
              <div className="mt-3 border-t border-[var(--line)] pt-2.5">
                <div className="mb-1.5 font-mono text-[9px] uppercase tracking-[0.05em] text-[var(--ink-2)]">
                  Plain-Keyword RAG Queries (2–5 words · zero booleans)
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {compiled.decomposedQueries.map((q) => (
                    <div
                      key={q.angle}
                      className="flex items-center justify-between gap-2 border border-[var(--line)] bg-[var(--paper)] px-2 py-1 font-mono text-[9.5px]"
                    >
                      <span className="text-[var(--ink-2)]">{q.label}:</span>
                      <code className="truncate text-[var(--ink)]">{q.query}</code>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
