"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { JUDGE_PRESETS } from "@/data/presets";
import {
  streamBriefAnalysis,
  type AnalyzeCompletePayload,
  type PipelineStageId,
  type SseStageEvent,
} from "@/lib/ai";
import { scrubVaguePhrases, scrubVaguePhrasesForDimension } from "@/lib/compiler";
import {
  DIMENSION_LABELS,
  appendVersionSnapshot,
  buildRollbackSession,
  compileBriefArtifacts,
  computeReadiness,
  createVersionSnapshot,
  detectDependencyTraps,
  ensureVersions,
  lintBriefText,
  maskPii,
  normalizeSourceText,
  scanVagueness,
  verifyRevisionAgainstFindings,
  type BriefDimension,
  type BriefSession,
  type BriefVersionSnapshot,
  type PromptStudioState,
  type VerifiedClaim,
} from "@/lib/firewall";
import {
  deleteBriefSession,
  listBriefSessions,
  saveBriefSession,
  wipeAllBriefSessions,
} from "@/lib/storage/indexeddb";

export type WorkbenchView = "intake" | "workbench";
export type WorkbenchTab = "triage" | "brief" | "checklist" | "questions" | "prompt";
export type EngineMode = "auto" | "local";

export interface ActiveCitation {
  id: string;
  start: number;
  end: number;
  quote: string;
  kind: "confirmed" | "unclear" | "conflict" | "trap";
  label?: string;
}

export interface PipelineStageState {
  id: PipelineStageId;
  index: string;
  label: string;
  status: "idle" | "running" | "done" | "fallback";
  durationMs?: number;
  detail: string;
  modelUsed?: string;
}

const INITIAL_STAGES: PipelineStageState[] = [
  {
    id: "stage1_prescan",
    index: "01",
    label: "Pre-Scan & Offset Map",
    status: "idle",
    detail: "Thread turns, 118-term vagueness lexicon & 15 dependency traps",
  },
  {
    id: "stage2a_miner",
    index: "02",
    label: "Agent A · Fact Miner",
    status: "idle",
    detail: "Quoted-only extraction fenced inside XML delimiters",
  },
  {
    id: "stage2b_skeptic",
    index: "03",
    label: "Agent B · Scope Skeptic",
    status: "idle",
    detail: "Contradiction hunting, missing gaps & quick-reply questions",
  },
  {
    id: "stage3_firewall",
    index: "04",
    label: "Stage 3 · Quote Firewall",
    status: "idle",
    detail: "3-tier verbatim check, auto-downgrade & exact readiness math",
  },
];

function createEmptyStages(): PipelineStageState[] {
  return INITIAL_STAGES.map((s) => ({ ...s }));
}

const SESSION_CACHE_KEY = "qb_analyze_cache_v1";
const MAX_CACHE_ENTRIES = 15;

function readSessionCache(): Map<string, AnalyzeCompletePayload> {
  const map = new Map<string, AnalyzeCompletePayload>();
  if (typeof window === "undefined") return map;
  try {
    const raw = window.sessionStorage.getItem(SESSION_CACHE_KEY);
    if (!raw) return map;
    const parsed = JSON.parse(raw) as Array<[string, AnalyzeCompletePayload]>;
    if (!Array.isArray(parsed)) return map;
    for (const entry of parsed.slice(-MAX_CACHE_ENTRIES)) {
      if (Array.isArray(entry) && typeof entry[0] === "string" && entry[1]) {
        map.set(entry[0], entry[1]);
      }
    }
  } catch {
    // Ignore storage quota/privacy mode failures cleanly
  }
  return map;
}

function writeSessionCache(map: Map<string, AnalyzeCompletePayload>): void {
  if (typeof window === "undefined") return;
  try {
    const entries = Array.from(map.entries()).slice(-MAX_CACHE_ENTRIES);
    window.sessionStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota/privacy mode failures cleanly
  }
}

function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `qb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function useBriefWorkbench() {
  const [view, setView] = useState<WorkbenchView>("intake");
  const [rawInput, setRawInput] = useState<string>(JUDGE_PRESETS[0]!.text);
  const [piiShieldEnabled, setPiiShieldEnabled] = useState<boolean>(true);
  const [engineMode, setEngineMode] = useState<EngineMode>("auto");

  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [pipelineStages, setPipelineStages] = useState<PipelineStageState[]>(createEmptyStages);
  const [streamError, setStreamError] = useState<string | null>(null);

  const [activeSession, setActiveSession] = useState<BriefSession | null>(null);
  const [savedSessions, setSavedSessions] = useState<BriefSession[]>([]);
  const [activeTab, setActiveTab] = useState<WorkbenchTab>("triage");
  const [selectedDimension, setSelectedDimension] = useState<BriefDimension | null>(null);
  const [activeCitation, setActiveCitation] = useState<ActiveCitation | null>(null);
  const [hoveredLiftPoints, setHoveredLiftPoints] = useState<number>(0);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isPayloadModalOpen, setIsPayloadModalOpen] = useState<boolean>(false);
  const [isProofModalOpen, setIsProofModalOpen] = useState<boolean>(false);
  const [isSessionsDrawerOpen, setIsSessionsDrawerOpen] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);
  const responseCacheRef = useRef<Map<string, AnalyzeCompletePayload>>(new Map());
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editSnapshotTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const studioSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 2600);
  }, []);

  // Read ?engine=local (saves free Gemini quota during automated/visual testing) and load IndexedDB sessions
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const eng = params.get("engine");
      if (eng === "local" || eng === "heuristic") {
        setEngineMode("local");
      }
    }
    responseCacheRef.current = readSessionCache();
    void listBriefSessions().then((rows) => setSavedSessions(rows));
    return () => {
      abortRef.current?.abort();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (editSnapshotTimerRef.current) clearTimeout(editSnapshotTimerRef.current);
      if (studioSaveTimerRef.current) clearTimeout(studioSaveTimerRef.current);
    };
  }, []);

  // Real-time local Stage-1 pre-scan preview (0 API calls, <2 ms)
  const livePreview = useMemo(() => {
    const normalized = normalizeSourceText(rawInput);
    const pii = maskPii(normalized.text);
    const outgoingText = piiShieldEnabled ? pii.maskedText : normalized.text;
    const vagueness = normalized.signalQuality === "valid" ? scanVagueness(outgoingText) : [];
    const traps = normalized.signalQuality === "valid" ? detectDependencyTraps(outgoingText) : [];
    const words = normalized.text.trim() ? normalized.text.trim().split(/\s+/).length : 0;

    return {
      normalized,
      pii,
      outgoingText,
      vaguenessCount: vagueness.length,
      trapCount: traps.length,
      words,
    };
  }, [rawInput, piiShieldEnabled]);

  const compiledArtifacts = useMemo(() => {
    if (!activeSession) return null;
    return compileBriefArtifacts(activeSession);
  }, [activeSession]);

  const revisionGate = useMemo(() => {
    if (!activeSession || !compiledArtifacts) return null;
    return verifyRevisionAgainstFindings(activeSession, compiledArtifacts);
  }, [activeSession, compiledArtifacts]);

  const persistSession = useCallback(async (next: BriefSession) => {
    setActiveSession(next);
    setSavedSessions((prev) => {
      const filtered = prev.filter((s) => s.id !== next.id);
      return [next, ...filtered];
    });
    await saveBriefSession(next);
  }, []);

  const analyzeCurrentInput = useCallback(
    async (overrideText?: string, overrideEngine?: EngineMode) => {
      const sourceText = overrideText !== undefined ? overrideText : rawInput;
      if (overrideText !== undefined) setRawInput(overrideText);

      const effectiveEngine = overrideEngine ?? engineMode;
      const forceHeuristic = effectiveEngine === "local";

      const normalized = normalizeSourceText(sourceText);
      if (normalized.signalQuality !== "valid") {
        setStreamError(
          normalized.signalReason ?? "Input could not be analyzed. Paste a readable project request."
        );
        return;
      }

      const pii = maskPii(normalized.text);
      const maskedText = piiShieldEnabled ? pii.maskedText : normalized.text;
      const piiMaskedTokens = piiShieldEnabled ? pii.totalMasked : 0;

      setStreamError(null);
      setHoveredLiftPoints(0);
      setSelectedDimension(null);
      setActiveCitation(null);

      // Quota-protection cache: identical (maskedText, engine, shield) costs 0 API calls
      const cacheKey = `${forceHeuristic ? "local" : "auto"}::${piiShieldEnabled ? "s1" : "s0"}::${maskedText}`;
      const cachedPayload = responseCacheRef.current.get(cacheKey);
      if (cachedPayload) {
        const now = new Date().toISOString();
        const session: BriefSession = {
          id: generateId(),
          title: cachedPayload.title,
          createdAt: now,
          updatedAt: now,
          rawSource: normalized.text,
          maskedSource: cachedPayload.analyzedText,
          piiShieldEnabled,
          piiMap: piiShieldEnabled ? pii.piiMap : [],
          detectedDomain: cachedPayload.detectedDomain,
          wasTruncated: cachedPayload.wasTruncated,
          originalLength: cachedPayload.originalLength,
          threadMessages: cachedPayload.threadMessages,
          vaguenessSpans: cachedPayload.vaguenessSpans,
          claims: cachedPayload.claims,
          conflicts: cachedPayload.conflicts,
          dependencyTraps: cachedPayload.dependencyTraps,
          questions: cachedPayload.questions,
          briefEdits: {},
          checklistOverrides: {},
          readiness: cachedPayload.readiness,
          audit: {
            ...cachedPayload.audit,
            piiMaskedTokens,
          },
        };
        session.versions = [
          createVersionSnapshot(session, 1, "initial", "Initial compiled brief"),
        ];
        await persistSession(session);
        setActiveTab("triage");
        setView("workbench");
        showToast("Loaded verified brief from local cache (0 API calls)");
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsStreaming(true);
      setPipelineStages(createEmptyStages());

      const applyStageEvent = (ev: SseStageEvent) => {
        setPipelineStages((prev) =>
          prev.map((s) =>
            s.id === ev.stage
              ? {
                  ...s,
                  status: ev.status === "start" ? "running" : ev.status,
                  durationMs: ev.durationMs ?? s.durationMs,
                  detail: ev.detail,
                  modelUsed: ev.modelUsed ?? s.modelUsed,
                }
              : s
          )
        );
      };

      try {
        const complete = await streamBriefAnalysis(
          {
            text: maskedText,
            piiMaskedTokens,
            forceHeuristic,
            piiShieldEnabled,
          },
          {
            onStage: applyStageEvent,
          },
          controller.signal
        );

        responseCacheRef.current.set(cacheKey, complete);
        if (responseCacheRef.current.size > MAX_CACHE_ENTRIES) {
          const oldest = responseCacheRef.current.keys().next().value;
          if (oldest) responseCacheRef.current.delete(oldest);
        }
        writeSessionCache(responseCacheRef.current);

        const now = new Date().toISOString();
        const session: BriefSession = {
          id: generateId(),
          title: complete.title,
          createdAt: now,
          updatedAt: now,
          rawSource: normalized.text,
          maskedSource: complete.analyzedText,
          piiShieldEnabled,
          piiMap: piiShieldEnabled ? pii.piiMap : [],
          detectedDomain: complete.detectedDomain,
          wasTruncated: complete.wasTruncated,
          originalLength: complete.originalLength,
          threadMessages: complete.threadMessages,
          vaguenessSpans: complete.vaguenessSpans,
          claims: complete.claims,
          conflicts: complete.conflicts,
          dependencyTraps: complete.dependencyTraps,
          questions: complete.questions,
          briefEdits: {},
          checklistOverrides: {},
          readiness: complete.readiness,
          audit: complete.audit,
        };
        session.versions = [
          createVersionSnapshot(session, 1, "initial", "Initial compiled brief"),
        ];

        await persistSession(session);
        setActiveTab("triage");
        setView("workbench");
        showToast(
          complete.audit.engine === "gemini+ts"
            ? `Verified with ${complete.audit.modelUsed ?? "Gemini"} + TS Firewall`
            : "Verified with local deterministic engine (0 API quota used)"
        );
      } catch (err) {
        if (controller.signal.aborted) return;
        const msg =
          err instanceof Error
            ? err.message
            : "Failed to compile brief. Please try again.";
        setStreamError(msg);
      } finally {
        setIsStreaming(false);
      }
    },
    [rawInput, engineMode, piiShieldEnabled, persistSession, showToast]
  );

  const loadPreset = useCallback((presetId: string) => {
    const preset = JUDGE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setRawInput(preset.text);
    setStreamError(null);
    showToast(`Loaded preset ${preset.index}: ${preset.title}`);
  }, [showToast]);

  const mutateActiveSession = useCallback(
    (
      updater: (session: BriefSession) => BriefSession,
      snapshot?: { reason: BriefVersionSnapshot["reason"]; label: string }
    ) => {
      setActiveSession((prev) => {
        if (!prev) return prev;
        const updatedBase = updater(prev);
        const withReadiness: BriefSession = {
          ...updatedBase,
          readiness: computeReadiness(updatedBase.claims, updatedBase.conflicts, {
            dependencyTraps: updatedBase.dependencyTraps,
            briefEdits: updatedBase.briefEdits,
          }),
          updatedAt: new Date().toISOString(),
        };
        const next: BriefSession = snapshot
          ? {
              ...withReadiness,
              versions: appendVersionSnapshot(
                { ...withReadiness, versions: ensureVersions(prev) },
                snapshot.reason,
                snapshot.label
              ),
            }
          : withReadiness;
        setSavedSessions((list) => [next, ...list.filter((s) => s.id !== next.id)]);
        void saveBriefSession(next);
        return next;
      });
    },
    []
  );

  const resolveClaim = useCallback(
    (claimId: string, humanNote: string) => {
      const note = humanNote.trim();
      if (!note) return;
      mutateActiveSession((s) => {
        const claims: VerifiedClaim[] = s.claims.map((c) => {
          if (c.id !== claimId) return c;
          return {
            id: c.id,
            status: "confirmed",
            dim: c.dim,
            title:
              lintBriefText(c.title).length > 0
                ? `Confirmed · ${DIMENSION_LABELS[c.dim]}`
                : c.title,
            statement: note,
            partial: false,
            evidence: c.status === "missing" ? null : c.evidence,
            provenance: "human",
            humanNote: note,
            resolvedAt: new Date().toISOString(),
          };
        });
        return { ...s, claims };
      }, { reason: "resolve_claim", label: "Confirmed requirement" });
      setHoveredLiftPoints(0);
      showToast("Requirement confirmed & readiness updated");
    },
    [mutateActiveSession, showToast]
  );

  const resolveConflict = useCallback(
    (conflictId: string, resolutionNote: string) => {
      const note = resolutionNote.trim();
      if (!note) return;
      mutateActiveSession((s) => {
        const conflicts = s.conflicts.map((cf) =>
          cf.id === conflictId ? { ...cf, resolved: true, resolutionNote: note } : cf
        );
        const questions = s.questions.map((q) =>
          q.linkedConflictId === conflictId ? { ...q, answered: true } : q
        );
        return { ...s, conflicts, questions };
      }, { reason: "resolve_conflict", label: "Resolved conflict (−15 pts lifted)" });
      setHoveredLiftPoints(0);
      showToast("Conflict resolved — −15 pt penalty lifted");
    },
    [mutateActiveSession, showToast]
  );

  const resolveTrap = useCallback(
    (trapId: string, resolutionNote: string) => {
      const note = resolutionNote.trim();
      if (!note) return;
      mutateActiveSession((s) => {
        const dependencyTraps = s.dependencyTraps.map((t) =>
          t.id === trapId ? { ...t, resolved: true, resolutionNote: note } : t
        );
        const questions = s.questions.map((q) =>
          q.linkedTrapId === trapId ? { ...q, answered: true } : q
        );
        return { ...s, dependencyTraps, questions };
      }, { reason: "resolve_trap", label: "Resolved hidden dependency trap" });
      showToast("Hidden dependency resolved");
    },
    [mutateActiveSession, showToast]
  );

  const addTaggedSpanClaim = useCallback(
    (
      dim: BriefDimension,
      status: "confirmed" | "unclear",
      quote: string,
      start: number,
      end: number
    ) => {
      const cleanQuote = quote.trim();
      if (!cleanQuote || end <= start) return;
      mutateActiveSession((s) => {
        const id = `claim-tag-${generateId()}`;
        const matchedTurn = s.threadMessages.find(
          (m) => start >= m.contentStartOffset && start < m.contentEndOffset
        );
        const turn: 1 | 2 = matchedTurn && matchedTurn.id !== "msg-1" ? 2 : 1;
        const newClaim: VerifiedClaim =
          status === "confirmed"
            ? {
                id,
                status: "confirmed",
                dim,
                title: `Tagged: ${cleanQuote.slice(0, 44)}${cleanQuote.length > 44 ? "…" : ""}`,
                statement: cleanQuote,
                partial: false,
                evidence: { quote: cleanQuote, start, end, turn, matchTier: 1 },
                provenance: "quote",
              }
            : {
                id,
                status: "unclear",
                dim,
                title: `Tagged unclear: ${cleanQuote.slice(0, 38)}${cleanQuote.length > 38 ? "…" : ""}`,
                statement: `Manually flagged for clarification: "${cleanQuote}"`,
                evidence: { quote: cleanQuote, start, end, turn, matchTier: 1 },
                vagueTerms: [cleanQuote],
                downgradedByRule: false,
                provenance: "human",
                impactPoints: 8,
              };
        return { ...s, claims: [...s.claims, newClaim] };
      }, {
        reason: "tag_span",
        label: status === "confirmed" ? `Tagged quote in ${dim}` : `Flagged unclear span in ${dim}`,
      });
      setActiveCitation({
        id: `tag-${start}-${end}`,
        start,
        end,
        quote: cleanQuote,
        kind: status,
        label: `Tagged → ${dim}`,
      });
      showToast(
        status === "confirmed"
          ? `Confirmed quote [${start}:${end}] under ${dim}`
          : `Flagged [${start}:${end}] as unclear`
      );
    },
    [mutateActiveSession, showToast]
  );

  const updateBriefEdit = useCallback(
    (dim: BriefDimension, value: string) => {
      mutateActiveSession((s) => ({
        ...s,
        briefEdits: { ...s.briefEdits, [dim]: value },
      }));
      if (editSnapshotTimerRef.current) clearTimeout(editSnapshotTimerRef.current);
      editSnapshotTimerRef.current = setTimeout(() => {
        setActiveSession((prev) => {
          if (!prev) return prev;
          const existing = ensureVersions(prev);
          const latest = existing[existing.length - 1];
          const currentVal = prev.briefEdits[dim] ?? "";
          const prevVal = latest?.briefEdits[dim] ?? "";
          if (currentVal === prevVal) return prev;
          const next: BriefSession = {
            ...prev,
            versions: appendVersionSnapshot(
              { ...prev, versions: existing },
              "edit_brief",
              `Edited ${dim.replace(/_/g, " ")}`
            ),
            updatedAt: new Date().toISOString(),
          };
          setSavedSessions((list) => [next, ...list.filter((s) => s.id !== next.id)]);
          void saveBriefSession(next);
          return next;
        });
      }, 900);
    },
    [mutateActiveSession]
  );

  const updatePromptStudioState = useCallback((nextStudio: PromptStudioState) => {
    setActiveSession((prev) => {
      if (!prev) return prev;
      const next: BriefSession = {
        ...prev,
        promptStudioState: nextStudio,
        updatedAt: new Date().toISOString(),
      };
      setSavedSessions((list) => [next, ...list.filter((s) => s.id !== next.id)]);
      if (studioSaveTimerRef.current) clearTimeout(studioSaveTimerRef.current);
      studioSaveTimerRef.current = setTimeout(() => {
        void saveBriefSession(next);
      }, 300);
      return next;
    });
  }, []);

  const toggleChecklistItem = useCallback(
    (id: string) => {
      mutateActiveSession((s) => ({
        ...s,
        checklistOverrides: {
          ...s.checklistOverrides,
          [id]: !s.checklistOverrides[id],
        },
      }));
    },
    [mutateActiveSession]
  );

  const toggleQuestionIncluded = useCallback(
    (id: string) => {
      mutateActiveSession((s) => ({
        ...s,
        questions: s.questions.map((q) =>
          q.id === id ? { ...q, included: !q.included } : q
        ),
      }));
    },
    [mutateActiveSession]
  );

  const markQuestionAnswered = useCallback(
    (questionId: string, answerText: string) => {
      mutateActiveSession((s) => {
        const target = s.questions.find((q) => q.id === questionId);
        if (!target) return s;

        const questions = s.questions.map((q) =>
          q.id === questionId ? { ...q, answered: true } : q
        );

        let conflicts = s.conflicts;
        if (target.linkedConflictId) {
          conflicts = s.conflicts.map((cf) =>
            cf.id === target.linkedConflictId
              ? { ...cf, resolved: true, resolutionNote: `Client replied: ${answerText}` }
              : cf
          );
        }

        let dependencyTraps = s.dependencyTraps;
        if (target.linkedTrapId) {
          dependencyTraps = s.dependencyTraps.map((t) =>
            t.id === target.linkedTrapId
              ? { ...t, resolved: true, resolutionNote: `Client replied: ${answerText}` }
              : t
          );
        }

        let claims = s.claims;
        if (target.linkedClaimId) {
          claims = s.claims.map((c) => {
            if (c.id !== target.linkedClaimId) return c;
            return {
              id: c.id,
              status: "confirmed" as const,
              dim: c.dim,
              title: c.title,
              statement: `Client confirmed: ${answerText}`,
              partial: false as const,
              evidence: c.status === "missing" ? null : c.evidence,
              provenance: "human" as const,
              humanNote: answerText,
              resolvedAt: new Date().toISOString(),
            };
          });
        }

        return { ...s, questions, conflicts, dependencyTraps, claims };
      }, { reason: "answer_question", label: "Applied client reply" });
      showToast("Reply applied — brief & readiness synced");
    },
    [mutateActiveSession, showToast]
  );

  const applyGrillAnswersToBrief = useCallback(
    (
      updates: Array<{
        dim: BriefDimension;
        label: string;
        value: string;
        isCustom?: boolean;
      }>
    ) => {
      if (updates.length === 0) return;
      const byDim = new Map<BriefDimension, string[]>();
      for (const u of updates) {
        const raw = u.value.trim();
        const scrubbed = u.isCustom ? raw : scrubVaguePhrases(raw).cleaned;
        const clean = maskPii(scrubbed).maskedText;
        if (!clean) continue;
        const list = byDim.get(u.dim) ?? [];
        list.push(`${u.label}: ${clean}`);
        byDim.set(u.dim, list);
      }
      if (byDim.size === 0) return;

      mutateActiveSession(
        (s) => {
          const nextEdits = { ...s.briefEdits };
          for (const [dim, lines] of byDim) {
            nextEdits[dim] = lines.join("; ");
          }
          const nowIso = new Date().toISOString();
          const coveredDims = new Set(byDim.keys());
          const seenConfirmedDim = new Set<BriefDimension>();
          const updatedClaims: VerifiedClaim[] = [];

          for (const c of s.claims) {
            if (!coveredDims.has(c.dim)) {
              updatedClaims.push(c);
              continue;
            }
            // Deduplicate synced dimensions into 1 crisp confirmed claim per dimension
            if (seenConfirmedDim.has(c.dim)) continue;
            seenConfirmedDim.add(c.dim);
            const summary = (byDim.get(c.dim) ?? []).join("; ");
            const fallbackClaim = s.claims.find(
              (other): other is Exclude<VerifiedClaim, { status: "missing" }> =>
                other.dim === c.dim && other.status !== "missing" && other.evidence !== null
            );
            const existingEvidence =
              c.status === "missing" ? (fallbackClaim?.evidence ?? null) : c.evidence;
            updatedClaims.push({
              id: c.id,
              status: "confirmed" as const,
              dim: c.dim,
              title: `Grill-Me · ${DIMENSION_LABELS[c.dim]}`,
              statement: summary,
              partial: false as const,
              evidence: existingEvidence,
              provenance: "human" as const,
              humanNote: summary,
              resolvedAt: nowIso,
            });
          }

          // Ensure dimensions answered via Grill-Me have one confirmed claim if none existed
          for (const [dim, lines] of byDim) {
            if (!seenConfirmedDim.has(dim)) {
              const summary = lines.join("; ");
              updatedClaims.push({
                id: `claim-grill-${dim}-${generateId()}`,
                status: "confirmed",
                dim,
                title: `Grill-Me · ${DIMENSION_LABELS[dim]}`,
                statement: summary,
                partial: false,
                evidence: null,
                provenance: "human",
                humanNote: summary,
                resolvedAt: nowIso,
              });
            }
          }

          // Auto-resolve open conflicts touching any dimension covered by Grill-Me answers
          const updatedConflicts = s.conflicts.map((cf) => {
            if (cf.resolved) return cf;
            const touchedDim = cf.linkedDimensions.find((d) => coveredDims.has(d));
            if (!touchedDim) return cf;
            const note = (byDim.get(touchedDim) ?? []).join("; ");
            return {
              ...cf,
              resolved: true,
              resolutionNote: `Resolved via Grill-Me (${DIMENSION_LABELS[touchedDim]}): ${note}`,
            };
          });

          // Auto-resolve open dependency traps on dimensions covered by Grill-Me answers
          const updatedTraps = s.dependencyTraps.map((t) => {
            if (t.resolved || !coveredDims.has(t.dim)) return t;
            const note = (byDim.get(t.dim) ?? []).join("; ");
            return {
              ...t,
              resolved: true,
              resolutionNote: `Resolved via Grill-Me (${DIMENSION_LABELS[t.dim]}): ${note}`,
            };
          });

          // Mark linked open questions as answered on covered dimensions
          const updatedQuestions = s.questions.map((q) => {
            if (q.answered || !coveredDims.has(q.dim)) return q;
            return { ...q, answered: true };
          });

          return {
            ...s,
            claims: updatedClaims,
            conflicts: updatedConflicts,
            dependencyTraps: updatedTraps,
            questions: updatedQuestions,
            briefEdits: nextEdits,
          };
        },
        {
          reason: "grill_interview",
          label: `Applied Grill-Me Q&A (${updates.length} answers)`,
        }
      );
      showToast(
        `Synced ${updates.length} Grill-Me answer(s) to brief & recorded new version`
      );
    },
    [mutateActiveSession, showToast]
  );

  const tightenVagueBriefSpecs = useCallback(() => {
    let totalReplaced = 0;
    let changedAny = false;
    const nowIso = new Date().toISOString();

    mutateActiveSession(
      (s) => {
        const nextEdits: Partial<Record<BriefDimension, string>> = { ...s.briefEdits };
        const editedDimsWithText = new Set<BriefDimension>();

        for (const [rawDim, rawVal] of Object.entries(s.briefEdits)) {
          const dim = rawDim as BriefDimension;
          if (!rawVal || !rawVal.trim()) continue;
          const res = scrubVaguePhrasesForDimension(rawVal, dim);
          if (res.cleaned !== rawVal.trim() || res.replacedTerms.length > 0) {
            nextEdits[dim] = res.cleaned;
            totalReplaced += res.replacedTerms.length;
            changedAny = true;
          }
          editedDimsWithText.add(dim);
        }

        const nextClaims: VerifiedClaim[] = [];
        for (const c of s.claims) {
          if (c.status === "confirmed" && c.provenance === "human") {
            const stRes = scrubVaguePhrasesForDimension(c.statement, c.dim);
            const noteRes = scrubVaguePhrasesForDimension(c.humanNote, c.dim);
            const titleRes = scrubVaguePhrasesForDimension(c.title, c.dim);
            const nextTitle =
              titleRes.replacedTerms.length > 0
                ? `Grill-Me · ${DIMENSION_LABELS[c.dim]}`
                : c.title;
            const localReplaced =
              stRes.replacedTerms.length +
              noteRes.replacedTerms.length +
              titleRes.replacedTerms.length;
            if (localReplaced > 0) {
              totalReplaced += stRes.replacedTerms.length;
              changedAny = true;
            }
            nextClaims.push({
              ...c,
              title: nextTitle,
              statement: stRes.cleaned,
              humanNote: noteRes.cleaned,
            });
            continue;
          }
          // Drop redundant unclear claims on dimensions already overridden by non-empty briefEdits
          if (c.status === "unclear" && editedDimsWithText.has(c.dim)) {
            changedAny = true;
            continue;
          }
          nextClaims.push(c);
        }

        // Ensure every edited dim has a crisp human-confirmed claim if none existed after dropping unclear
        for (const dim of editedDimsWithText) {
          if (nextClaims.some((c) => c.dim === dim && c.status === "confirmed")) continue;
          const val = (nextEdits[dim] ?? "").trim();
          if (!val) continue;
          changedAny = true;
          nextClaims.push({
            id: `claim-tight-${dim}-${generateId()}`,
            status: "confirmed",
            dim,
            title: `Grill-Me · ${DIMENSION_LABELS[dim]}`,
            statement: val,
            partial: false,
            evidence: null,
            provenance: "human",
            humanNote: val,
            resolvedAt: nowIso,
          });
        }

        if (!changedAny) return s;
        return {
          ...s,
          claims: nextClaims,
          briefEdits: nextEdits,
        };
      },
      {
        reason: "edit_brief",
        label: `Auto-tightened vague specs`,
      }
    );

    if (totalReplaced > 0) {
      showToast(`Replaced ${totalReplaced} vague term(s) with measurable specs`);
    } else if (changedAny) {
      showToast("Tightened brief specs — cleared redundant unclear claims");
    } else {
      showToast("All brief specs are already free of vague buzzwords");
    }
  }, [mutateActiveSession, showToast]);

  const rollbackToVersion = useCallback(
    (targetVersion: number) => {
      if (!activeSession) return;
      if (editSnapshotTimerRef.current) clearTimeout(editSnapshotTimerRef.current);
      const restored = buildRollbackSession(activeSession, targetVersion);
      if (!restored) return;
      setActiveSession(restored);
      setSavedSessions((list) => [restored, ...list.filter((s) => s.id !== restored.id)]);
      void saveBriefSession(restored);
      setHoveredLiftPoints(0);
      showToast(`Restored v${targetVersion} as new immutable snapshot`);
    },
    [activeSession, showToast]
  );

  const loadSession = useCallback(
    (id: string) => {
      const found = savedSessions.find((s) => s.id === id);
      if (!found) return;
      setActiveSession(found);
      setRawInput(found.rawSource);
      setActiveTab("triage");
      setSelectedDimension(null);
      setActiveCitation(null);
      setIsSessionsDrawerOpen(false);
      setView("workbench");
      showToast(`Opened saved brief: ${found.title}`);
    },
    [savedSessions, showToast]
  );

  const removeSession = useCallback(
    async (id: string) => {
      await deleteBriefSession(id);
      setSavedSessions((prev) => prev.filter((s) => s.id !== id));
      if (activeSession?.id === id) {
        setActiveSession(null);
        setView("intake");
      }
      showToast("Saved brief deleted");
    },
    [activeSession, showToast]
  );

  const wipePrivacyData = useCallback(async () => {
    await wipeAllBriefSessions();
    responseCacheRef.current.clear();
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.removeItem(SESSION_CACHE_KEY);
      } catch {
        // Ignore privacy-mode storage errors
      }
    }
    setSavedSessions([]);
    setActiveSession(null);
    setView("intake");
    setIsSessionsDrawerOpen(false);
    showToast("All local IndexedDB sessions & cache wiped");
  }, [showToast]);

  const returnToIntake = useCallback(() => {
    setView("intake");
    setHoveredLiftPoints(0);
    setActiveCitation(null);
  }, []);

  return {
    view,
    setView,
    rawInput,
    setRawInput,
    piiShieldEnabled,
    setPiiShieldEnabled,
    engineMode,
    setEngineMode,
    isStreaming,
    pipelineStages,
    streamError,
    setStreamError,
    activeSession,
    savedSessions,
    activeTab,
    setActiveTab,
    selectedDimension,
    setSelectedDimension,
    activeCitation,
    setActiveCitation,
    hoveredLiftPoints,
    setHoveredLiftPoints,
    livePreview,
    compiledArtifacts,
    revisionGate,
    toastMessage,
    showToast,
    isPayloadModalOpen,
    setIsPayloadModalOpen,
    isProofModalOpen,
    setIsProofModalOpen,
    isSessionsDrawerOpen,
    setIsSessionsDrawerOpen,
    analyzeCurrentInput,
    loadPreset,
    resolveClaim,
    resolveConflict,
    resolveTrap,
    addTaggedSpanClaim,
    updateBriefEdit,
    updatePromptStudioState,
    toggleChecklistItem,
    toggleQuestionIncluded,
    markQuestionAnswered,
    applyGrillAnswersToBrief,
    tightenVagueBriefSpecs,
    rollbackToVersion,
    loadSession,
    removeSession,
    wipePrivacyData,
    returnToIntake,
  };
}
