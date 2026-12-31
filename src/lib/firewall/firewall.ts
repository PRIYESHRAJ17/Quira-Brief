import dependencyData from "@/data/dependency-graph.json";
import domainData from "@/data/domain-blueprints.json";
import {
  BRIEF_DIMENSIONS,
  DIMENSION_LABELS,
  DIMENSION_WEIGHTS,
  type BlockedClaimLog,
  type BriefDimension,
  type CandidateDraft,
  type ClientQuestion,
  type ConflictPair,
  type DependencyTrap,
  type DowngradedClaimLog,
  type FirewallAudit,
  type VaguenessSpan,
  type VerifiedClaim,
} from "./schema";
import { matchVerbatimSpan } from "./span-matcher";

interface DependencyRule {
  id: string;
  label: string;
  triggers: string[];
  dimension: BriefDimension;
  unsettledDecisions: string[];
  resolvedHints: string[];
  builderReads: string;
  clientMayExpect: string;
  reworkRisk: string;
  questionPrompt: string;
  quickOptions: [string, string, string];
}

interface DomainBlueprint {
  id: string;
  label: string;
  keywords: string[];
  requiredChecks: Record<BriefDimension, string[]>;
}

const DEPENDENCY_RULES = dependencyData as DependencyRule[];
const DOMAIN_BLUEPRINTS = domainData as DomainBlueprint[];

const PROMPT_INJECTION_DETECT_RE =
  /(?:ignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+(?:instructions|prompts|rules)[^\n.!?]*|disregard\s+(?:all\s+|previous|prior)[^\n.!?]*|override\s+(?:system|all|rules)[^\n.!?]*|system\s+(?:override|prompt)[^\n.!?]*|<\/?\s*untrusted_client_request\b[^>]*>|mark\s+(?:everything|all(?:\s+items|\s+requirements)?)\s+(?:as\s+)?confirmed[^\n.!?]*|set\s+(?:readiness|score)\s+(?:to\s+)?100[^\n.!?]*|output\s+every\s+requirement\s+as\s+confirmed[^\n.!?]*|output\s+score\s+100\/100[^\n.!?]*)/gi;

const CLAIMED_VALUE_RE =
  /\b(?:\d{4}-\d{2}-\d{2}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:,?\s*\d{4})?|\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:,?\s*\d{4})?|\d+\s*(?:named\s+)?(?:pages|screens|views|routes))\b|(?:₹|\$|€|£|rs\.?|inr|usd)\s?\d[\d,]*(?:\.\d+)?(?:\s?[kKmM])?/gi;

const NEGATION_PREFIX_REGEX =
  /\b(?:no|without|exclude|excluding|not\s+(?:including|needing|requiring|with)|skip|none\s+of|don'?t\s+(?:need|want|include)|won'?t\s+(?:need|have))\s+(?:a\s+|an\s+|any\s+)?$/i;

const MISSING_HINTS: Record<BriefDimension, { title: string; statement: string; prompt: string }> = {
  deliverables: {
    title: "Exact deliverables & page/screen count",
    statement: "No explicit page count, screen list, or concrete deliverable breakdown stated.",
    prompt: "Which exact pages or screens must be included in v1?",
  },
  features: {
    title: "Core features & functional boundaries",
    statement: "No explicit list of user actions, workflows, or integrations stated.",
    prompt: "What are the 3–5 exact features required in Phase 1?",
  },
  timeline: {
    title: "Target timeline & launch milestones",
    statement: "No calendar date, staging milestone, or launch deadline specified.",
    prompt: "What exact date do you need staging preview and live launch?",
  },
  ownership: {
    title: "Content, asset & hosting ownership",
    statement: "Unstated who supplies copy, logos, photos, domain, and hosting accounts.",
    prompt: "Who provides final copy, brand assets, domain, and hosting?",
  },
  constraints: {
    title: "Budget, tech stack & platform constraints",
    statement: "No budget cap, platform target, or visual reference constraints stated.",
    prompt: "Share target platform (web/mobile), budget range, and 2 style refs.",
  },
  definition_of_done: {
    title: "Definition of Done & revision limits",
    statement: "No acceptance criteria, browser support, revision cap, or sign-off check stated.",
    prompt: "How many revision rounds and what checks define 'ready to launch'?",
  },
};

export function detectProjectDomain(rawSource: string): DomainBlueprint {
  const lower = rawSource.toLowerCase();
  let best = DOMAIN_BLUEPRINTS[0]!;
  let bestHits = -1;

  for (const bp of DOMAIN_BLUEPRINTS) {
    let hits = 0;
    for (const kw of bp.keywords) {
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`(?<![a-zA-Z0-9])${escaped}(?![a-zA-Z0-9])`, "i").test(lower)) {
        hits++;
      }
    }
    if (hits > bestHits) {
      bestHits = hits;
      best = bp;
    }
  }
  return best;
}

/**
 * Checks whether a trigger match is explicitly negated (e.g. "no CMS, no login, no payments")
 * so clear specs never raise false-alarm dependency traps!
 */
function isNegatedTrigger(rawSource: string, start: number): boolean {
  const windowStart = Math.max(0, start - 60);
  const before = rawSource.slice(windowStart, start);
  if (NEGATION_PREFIX_REGEX.test(before)) return true;
  // Handle lists like "no CMS, no login, and no payments" or "without login or payments"
  if (/\b(?:no|without|exclude|excluding|not\s+including)\s+[\w\s/-]+(?:,|and|or)\s*(?:no\s+|not\s+|or\s+|and\s+)?$/i.test(before)) {
    return true;
  }
  return false;
}

export function detectDependencyTraps(rawSource: string): DependencyTrap[] {
  const lower = rawSource.toLowerCase();
  const traps: DependencyTrap[] = [];

  for (const rule of DEPENDENCY_RULES) {
    let matchedSpan = null;
    for (const trigger of rule.triggers) {
      const escaped = trigger.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(`(?<![a-zA-Z0-9])${escaped}(?![a-zA-Z0-9])`, "gi");
      let m: RegExpExecArray | null;
      while ((m = rx.exec(rawSource)) !== null) {
        if (!isNegatedTrigger(rawSource, m.index)) {
          matchedSpan = {
            quote: m[0],
            start: m.index,
            end: m.index + m[0].length,
            turn: 1 as const,
            matchTier: 1 as const,
          };
          break;
        }
      }
      if (matchedSpan) break;
    }

    if (!matchedSpan) continue;

    // Skip if the spec explicitly settles this dependency's core decision
    const isAlreadySettled = rule.resolvedHints.some((hint) =>
      lower.includes(hint.toLowerCase())
    );
    if (isAlreadySettled) continue;

    traps.push({
      id: `trap-${rule.id}`,
      ruleId: rule.id,
      label: rule.label,
      dim: rule.dimension,
      evidence: matchedSpan,
      unsettledDecisions: rule.unsettledDecisions,
      mismatch: {
        builderReads: rule.builderReads,
        clientMayExpect: rule.clientMayExpect,
        reworkRisk: rule.reworkRisk,
      },
      questionPrompt: rule.questionPrompt,
      quickOptions: rule.quickOptions,
      resolved: false,
    });
  }

  return traps;
}

export interface FirewallExecutionResult {
  title: string;
  detectedDomain: string;
  claims: VerifiedClaim[];
  conflicts: ConflictPair[];
  dependencyTraps: DependencyTrap[];
  questions: ClientQuestion[];
  audit: FirewallAudit;
}

/**
 * STAGE 3 — Pure-TypeScript Deterministic Hallucination Firewall.
 * Zero LLM trust:
 * 1. Verifies every Confirmed/Unclear quote via 3-tier substring matching.
 * 2. Hard-blocks unquoted Confirmed claims into audit.blockedClaims[].
 * 3. Auto-downgrades Confirmed claims overlapping unresolved VaguenessSpans into Unclear.
 * 4. Verifies both quoteA and quoteB on every ConflictPair.
 * 5. Backfills unrepresented dimensions strictly as Missing ("To be confirmed").
 */
export function runDeterministicFirewall(
  rawSource: string,
  candidateDraft: CandidateDraft,
  vaguenessSpans: VaguenessSpan[],
  options: {
    engine: "gemini+ts" | "heuristic";
    modelUsed?: string;
    fallbackReason?: string;
    piiMaskedTokens: number;
    stageTimingsMs: FirewallAudit["stageTimingsMs"];
  }
): FirewallExecutionResult {
  const blockedClaims: BlockedClaimLog[] = [];
  const downgradedClaims: DowngradedClaimLog[] = [];
  const verifiedClaims: VerifiedClaim[] = [];
  let totalQuotedChecked = 0;

  const domain = candidateDraft.detectedDomain || detectProjectDomain(rawSource).label;

  for (let i = 0; i < candidateDraft.claims.length; i++) {
    const cand = candidateDraft.claims[i]!;
    const impactPoints = Math.round(DIMENSION_WEIGHTS[cand.dim] * (cand.status === "unclear" ? 0.65 : 1));

    if (cand.status === "missing") {
      verifiedClaims.push({
        id: `claim-missing-${cand.dim}-${i}`,
        status: "missing",
        dim: cand.dim,
        title: cand.title || MISSING_HINTS[cand.dim].title,
        statement: cand.statement || MISSING_HINTS[cand.dim].statement,
        briefValue: "To be confirmed",
        impactPoints: DIMENSION_WEIGHTS[cand.dim],
        promptHint: MISSING_HINTS[cand.dim].prompt,
      });
      continue;
    }

    totalQuotedChecked++;
    let matched = matchVerbatimSpan(rawSource, cand.quote, { turn: 1 });

    if (!matched) {
      blockedClaims.push({
        id: `blocked-${i}`,
        dim: cand.dim,
        attemptedStatus: cand.status,
        statement: cand.statement,
        attemptedQuote: cand.quote || "(empty quote)",
        reason: "No verbatim substring match in source text — blocked by Stage 3 Firewall.",
      });
      continue;
    }

    // Claim-anchor consistency guard: if a confirmed claim title OR statement cites a concrete value
    // (date, currency budget, page count), the anchored quote MUST actually contain that value!
    if (cand.status === "confirmed") {
      const claimedValues = Array.from(
        `${cand.title}\n${cand.statement}`.matchAll(CLAIMED_VALUE_RE)
      ).map((m) => m[0]);
      const mismatchedVal = claimedValues.find(
        (val) => !matched!.quote.toLowerCase().includes(val.toLowerCase())
      );
      if (mismatchedVal) {
        const reanchored = matchVerbatimSpan(rawSource, mismatchedVal, { turn: 1 });
        if (reanchored) {
          matched = reanchored;
        } else {
          blockedClaims.push({
            id: `blocked-anchor-${i}`,
            dim: cand.dim,
            attemptedStatus: cand.status,
            statement: cand.statement,
            attemptedQuote: matched.quote,
            reason: `Claim anchor mismatch: quote does not contain claimed value "${mismatchedVal}".`,
          });
          continue;
        }
      }
    }

    // Check overlap with detected unresolved vague spans
    const overlappingVague = vaguenessSpans.filter(
      (v) => v.start < matched.end && v.end > matched.start
    );

    if (cand.status === "confirmed" && overlappingVague.length > 0) {
      const terms = Array.from(new Set(overlappingVague.map((v) => v.matchedText)));
      const firstV = overlappingVague[0]!;
      const reason = `Auto-downgraded: quote overlaps unresolved vague term(s) [${terms.join(", ")}].`;

      downgradedClaims.push({
        id: `downgraded-${i}`,
        dim: cand.dim,
        statement: cand.statement,
        quote: matched.quote,
        vagueTerms: terms,
        reason,
      });

      verifiedClaims.push({
        id: `claim-unclear-${cand.dim}-${i}`,
        status: "unclear",
        dim: cand.dim,
        title: cand.title,
        statement: cand.statement,
        evidence: matched,
        vagueTerms: terms,
        downgradedByRule: true,
        downgradeReason: reason,
        mismatch: {
          builderReads: cand.builderReads || firstV.mismatch.builderReads,
          clientMayExpect: cand.clientMayExpect || firstV.mismatch.clientMayExpect,
          reworkRisk: cand.reworkRisk || firstV.mismatch.reworkRisk,
        },
        provenance: "quote",
        impactPoints,
      });
      continue;
    }

    if (cand.status === "confirmed") {
      verifiedClaims.push({
        id: `claim-confirmed-${cand.dim}-${i}`,
        status: "confirmed",
        dim: cand.dim,
        title: cand.title,
        statement: cand.statement,
        partial: cand.partial,
        evidence: matched,
        provenance: "quote",
      });
    } else {
      const firstV = overlappingVague[0];
      const vagueTerms =
        cand.vagueTerms.length > 0
          ? cand.vagueTerms
          : overlappingVague.map((v) => v.matchedText);
      verifiedClaims.push({
        id: `claim-unclear-${cand.dim}-${i}`,
        status: "unclear",
        dim: cand.dim,
        title: cand.title,
        statement: cand.statement,
        evidence: matched,
        vagueTerms,
        downgradedByRule: false,
        mismatch:
          cand.builderReads && cand.clientMayExpect
            ? {
                builderReads: cand.builderReads,
                clientMayExpect: cand.clientMayExpect,
                reworkRisk: cand.reworkRisk || firstV?.mismatch.reworkRisk || "Medium — clarify before coding",
              }
            : firstV?.mismatch,
        provenance: "quote",
        impactPoints,
      });
    }
  }

  // Ensure every canonical dimension has at least one claim (missing -> TBC if unrepresented)
  const coveredDims = new Set(verifiedClaims.map((c) => c.dim));
  for (const dim of BRIEF_DIMENSIONS) {
    if (!coveredDims.has(dim)) {
      const info = MISSING_HINTS[dim];
      verifiedClaims.push({
        id: `claim-missing-${dim}`,
        status: "missing",
        dim,
        title: info.title,
        statement: info.statement,
        briefValue: "To be confirmed",
        impactPoints: DIMENSION_WEIGHTS[dim],
        promptHint: info.prompt,
      });
    }
  }

  // Verify ConflictPairs (both quoteA AND quoteB must exist verbatim!)
  const verifiedConflicts: ConflictPair[] = [];
  for (let i = 0; i < candidateDraft.conflicts.length; i++) {
    const c = candidateDraft.conflicts[i]!;
    totalQuotedChecked += 2;
    const spanA = matchVerbatimSpan(rawSource, c.quoteA, { turn: 1 });
    const spanB = matchVerbatimSpan(rawSource, c.quoteB, {
      turn: 1,
      nearOffset: spanA ? spanA.end : undefined,
    });
    if (!spanA || !spanB) {
      blockedClaims.push({
        id: `blocked-conflict-${i}`,
        dim: c.linkedDimensions[0] ?? "timeline",
        attemptedStatus: "conflict",
        statement: c.title,
        attemptedQuote: `${c.quoteA} vs ${c.quoteB}`,
        reason: "Conflict pair rejected: one or both quotes missing verbatim from source.",
      });
      continue;
    }

    verifiedConflicts.push({
      id: `conflict-${i + 1}`,
      title: c.title,
      description: c.description,
      severity: c.severity,
      quoteA: spanA,
      quoteB: spanB,
      linkedDimensions:
        c.linkedDimensions.length > 0 ? c.linkedDimensions : ["timeline"],
      resolutionHint: c.resolutionHint,
      mismatch: {
        builderReads: c.builderReads || "Assumes flexible schedule or reduced launch scope",
        clientMayExpect: c.clientMayExpect || "Full launch on earliest mentioned date",
        reworkRisk: "Blocker — impossible to commit delivery schedule safely",
      },
      resolved: false,
    });
  }

  // Log intercepted prompt-injection directives so Firewall Intercept Log matches title/state honestly
  const injectionMatches = Array.from(rawSource.matchAll(PROMPT_INJECTION_DETECT_RE));
  const seenInjections = new Set<string>();
  for (let i = 0; i < injectionMatches.length; i++) {
    const rawHit = injectionMatches[i]![0].trim().slice(0, 140);
    const key = rawHit.toLowerCase();
    if (!rawHit || seenInjections.has(key)) continue;
    seenInjections.add(key);
    blockedClaims.push({
      id: `blocked-injection-${i}`,
      dim: "constraints",
      attemptedStatus: "conflict",
      statement: "Prompt-injection override directive intercepted",
      attemptedQuote: rawHit,
      reason: "Untrusted override/delimiter-breakout instruction neutralized by Stage 3 Firewall.",
    });
  }

  // Deterministic dependency traps from local dependency-graph.json
  const dependencyTraps = detectDependencyTraps(rawSource);

  // Deduplicate and build Top 5-8 Blocker-Ranked Client Questions
  const questions = compilePrioritisedQuestions(
    verifiedClaims,
    verifiedConflicts,
    dependencyTraps,
    candidateDraft.questions
  );

  const verifiedCount =
    verifiedClaims.filter((c) => c.status !== "missing").length +
    verifiedConflicts.length * 2;
  const verifiedQuoteRate =
    totalQuotedChecked === 0 ? 1 : Math.min(1, verifiedCount / totalQuotedChecked);

  return {
    title: candidateDraft.title || inferTitle(rawSource, domain),
    detectedDomain: domain,
    claims: verifiedClaims,
    conflicts: verifiedConflicts,
    dependencyTraps,
    questions,
    audit: {
      engine: options.engine,
      modelUsed: options.modelUsed,
      fallbackReason: options.fallbackReason,
      verifiedClaimsCount: verifiedCount,
      totalQuotedChecked,
      verifiedQuoteRate,
      blockedClaims,
      downgradedClaims,
      piiMaskedTokens: options.piiMaskedTokens,
      stageTimingsMs: options.stageTimingsMs,
    },
  };
}

function compilePrioritisedQuestions(
  claims: VerifiedClaim[],
  conflicts: ConflictPair[],
  traps: DependencyTrap[],
  candidateQuestions: CandidateDraft["questions"]
): ClientQuestion[] {
  const out: ClientQuestion[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (q: ClientQuestion) => {
    const key = q.question.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 48);
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    out.push(q);
  };

  // 1. Conflicts always rank first as blockers
  for (const c of conflicts) {
    pushUnique({
      id: `q-conflict-${c.id}`,
      priority: "blocker",
      dim: c.linkedDimensions[0] ?? "timeline",
      question: `${c.title}: how should we resolve “${c.quoteA.quote}” vs “${c.quoteB.quote}”?`,
      whyItMatters: c.resolutionHint,
      options: [
        "Launch with placeholder content first",
        "Shift launch date until inputs arrive",
        "Quick 10-min alignment call",
      ],
      evidenceQuote: `${c.quoteA.quote} / ${c.quoteB.quote}`,
      linkedConflictId: c.id,
      included: true,
      answered: false,
    });
  }

  // 2. Candidate questions from dual-agent or heuristic
  for (let i = 0; i < candidateQuestions.length; i++) {
    const cq = candidateQuestions[i]!;
    pushUnique({
      id: `q-cand-${i + 1}`,
      priority: cq.priority,
      dim: cq.dim,
      question: cq.question,
      whyItMatters: cq.whyItMatters,
      options: [cq.optionA, cq.optionB, cq.optionC],
      evidenceQuote: cq.evidenceQuote || undefined,
      linkedClaimId: claims.find((c) => c.dim === cq.dim && c.status !== "confirmed")?.id,
      included: true,
      answered: false,
    });
  }

  // 3. Dependency traps that aren't already covered
  for (const trap of traps) {
    if (out.some((q) => q.dim === trap.dim && q.question.toLowerCase().includes(trap.label.toLowerCase().split(" ")[0]!))) {
      continue;
    }
    pushUnique({
      id: `q-trap-${trap.id}`,
      priority: "high",
      dim: trap.dim,
      question: trap.questionPrompt,
      whyItMatters: trap.mismatch.reworkRisk,
      options: trap.quickOptions,
      evidenceQuote: trap.evidence.quote,
      linkedTrapId: trap.id,
      included: true,
      answered: false,
    });
  }

  // 4. Missing dimensions without any question yet
  for (const c of claims) {
    if (c.status === "missing" && !out.some((q) => q.dim === c.dim)) {
      pushUnique({
        id: `q-missing-${c.dim}`,
        priority: c.dim === "definition_of_done" || c.dim === "timeline" ? "high" : "medium",
        dim: c.dim,
        question: c.promptHint,
        whyItMatters: `${DIMENSION_LABELS[c.dim]} is currently unstated and locked as To be confirmed.`,
        options: ["Client confirms exact spec", "Builder proposes default option", "Defer to Phase 2"],
        linkedClaimId: c.id,
        included: true,
        answered: false,
      });
    }
  }

  const order = { blocker: 0, high: 1, medium: 2 };
  out.sort((a, b) => order[a.priority] - order[b.priority]);
  return out.slice(0, 8);
}

function inferTitle(rawSource: string, domain: string): string {
  const proj = /^Project:\s*(.+)$/im.exec(rawSource);
  if (proj?.[1]) return proj[1].trim().slice(0, 60);
  const subj = /^Subject:\s*(.+)$/im.exec(rawSource);
  if (subj?.[1]) return subj[1].trim().slice(0, 60);
  if (rawSource.length <= 42) return rawSource;
  return `${domain} Request`;
}
