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
      const rx = new RegExp(`(?<![a-zA-Z0-9])${escaped}(?![a-zA-Z0-9])`, "gi");
      let m: RegExpExecArray | null;
      let countedForKw = false;
      while ((m = rx.exec(lower)) !== null) {
        const before = lower.slice(Math.max(0, m.index - 34), m.index);
        const after = lower.slice(
          m.index + m[0].length,
          Math.min(lower.length, m.index + m[0].length + 28)
        );
        const negatedBefore =
          /\b(?:no|not|without|exclude|excluding|skip|never|don'?t\s+(?:need|want))\b[^.!?;]{0,20}$/i.test(
            before
          );
        const negatedAfter =
          /^[^.\n,;]{0,18}\b(?:not\s+needed|not\s+required|later|phase\s*2)\b/i.test(after);
        if (negatedBefore || negatedAfter) continue;
        if (!countedForKw) {
          // Multi-word domain phrases carry stronger signal than generic single words like "site"
          hits += kw.includes(" ") ? 2 : 1;
          countedForKw = true;
        }
      }
    }
    if (hits > bestHits) {
      bestHits = hits;
      best = bp;
    }
  }
  return best;
}

const NON_SOFTWARE_DOMAIN_IDS = new Set(["brand_creative", "events_ops", "media_content"]);
const SOFTWARE_ONLY_TRAP_IDS = new Set([
  "payments",
  "auth",
  "admin",
  "ecommerce",
  "booking",
  "cms",
  "mobile",
  "analytics",
  "subscriptions",
  "chat",
  "seo",
  "migration",
  "hipaa_compliance",
  "enterprise_sso",
  "split_payments",
]);
const EXPLICIT_SOFTWARE_BUILD_RE =
  /\b(?:website|web\s+app|webapp|landing\s+page|source\s+code|codebase|github|next\.?js|react|node\.?js|typescript|database|postgres|supabase|api\s+endpoint|microservices?|webhook|play\s+store|app\s+store|flutter|react\s+native)\b/i;

function isBrowserCompatibilityMatch(rawSource: string, start: number, end: number): boolean {
  const matched = rawSource.slice(start, end).toLowerCase();
  if (matched !== "ios" && matched !== "android") return false;
  const after = rawSource.slice(end, Math.min(rawSource.length, end + 20));
  const before = rawSource.slice(Math.max(0, start - 20), start);
  if (/^\s*(?:safari|chrome|firefox|edge|browser|web\s*view)\b/i.test(after)) return true;
  if (/\b(?:safari|chrome|firefox|edge)\s+(?:on|for)\s+$/i.test(before)) return true;
  return false;
}

function isLogisticsTrackingMatch(rawSource: string, start: number): boolean {
  const before = rawSource.slice(Math.max(0, start - 32), start);
  return /\b(?:delivery(?:\s+boy|\s+partner)?|rider|driver|order|shipment|parcel|package|courier|fleet|gps|live\s+order)\s+$/i.test(
    before
  );
}

function isPhase2DeferredMatch(rawSource: string, end: number): boolean {
  const after = rawSource.slice(end, Math.min(rawSource.length, end + 36));
  return /^\s*(?:in\s+|for\s+)?phase\s*2\b|^\s*,?\s*not\s+(?:in\s+)?v1\b/i.test(after);
}

/**
 * Checks whether a trigger match is explicitly negated (e.g. "no CMS, no login, no payments")
 * so clear specs never raise false-alarm dependency traps!
 */
function isNegatedTrigger(rawSource: string, start: number): boolean {
  const windowStart = Math.max(0, start - 68);
  const before = rawSource.slice(windowStart, start);
  if (NEGATION_PREFIX_REGEX.test(before)) return true;
  // Handle lists like "no CMS, no login, and no payments" or "NO loyalty points, NO international currencies, NO admin dashboard"
  if (
    /\b(?:no|without|exclude|excluding|not\s+including|out\s+of\s+scope\s*:)\s+[^.\n]{0,60}$/i.test(
      before
    ) &&
    !/\b(?:in\s+scope|deliverables?|features?)\s*:/i.test(before.slice(-30))
  ) {
    return true;
  }
  return false;
}

export function detectDependencyTraps(rawSource: string): DependencyTrap[] {
  const lower = rawSource.toLowerCase();
  const domain = detectProjectDomain(rawSource);
  const isNonSoftware =
    NON_SOFTWARE_DOMAIN_IDS.has(domain.id) && !EXPLICIT_SOFTWARE_BUILD_RE.test(rawSource);
  const traps: DependencyTrap[] = [];

  for (const rule of DEPENDENCY_RULES) {
    if (isNonSoftware && SOFTWARE_ONLY_TRAP_IDS.has(rule.id)) {
      continue;
    }
    let matchedSpan = null;
    for (const trigger of rule.triggers) {
      const escaped = trigger.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(`(?<![a-zA-Z0-9])${escaped}(?![a-zA-Z0-9])`, "gi");
      let m: RegExpExecArray | null;
      while ((m = rx.exec(rawSource)) !== null) {
        const end = m.index + m[0].length;
        if (isNegatedTrigger(rawSource, m.index)) continue;
        if (isPhase2DeferredMatch(rawSource, end)) continue;
        if (rule.id === "mobile" && isBrowserCompatibilityMatch(rawSource, m.index, end)) {
          continue;
        }
        if (rule.id === "analytics" && isLogisticsTrackingMatch(rawSource, m.index)) {
          continue;
        }
        matchedSpan = {
          quote: m[0],
          start: m.index,
          end,
          turn: 1 as const,
          matchTier: 1 as const,
        };
        break;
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

  const isNonSoftwareDomain = /brand\s*&\s*creative|events\s*&\s*operations/i.test(domain);
  // Ensure every canonical dimension has at least one claim (missing -> TBC if unrepresented)
  const coveredDims = new Set(verifiedClaims.map((c) => c.dim));
  for (const dim of BRIEF_DIMENSIONS) {
    if (!coveredDims.has(dim)) {
      const info = getMissingHintForDomain(dim, isNonSoftwareDomain);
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
    candidateDraft.questions,
    domain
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

function getConflictQuickOptions(c: ConflictPair): [string, string, string] {
  const combined = `${c.title} ${c.description} ${c.quoteA.quote} ${c.quoteB.quote}`.toLowerCase();
  if (/\b(?:security|pen-?test|hipaa|soc2|compliance|audit|encryption)\b/.test(combined)) {
    return [
      "OWASP baseline HTTPS + input validation (v1)",
      "External pen-test & compliance audit (separate quote)",
      "Pause build until security owner signs off",
    ];
  }
  if (/\b(?:gateway|stripe|razorpay|paypal|cashfree|payment)\b/.test(combined)) {
    return [
      `Confirm ${c.quoteB.quote} only (supersedes ${c.quoteA.quote})`,
      `Keep ${c.quoteA.quote} only (client supplies KYC)`,
      "Hold integration until merchant account approved",
    ];
  }
  if (/\b(?:budget|cost|price|₹|\$)\b/.test(combined)) {
    return [
      "Trim v1 to core web MVP matching budget cap",
      "Expand budget to fund full stated scope",
      "Split into funded Phase 1 + quoted Phase 2",
    ];
  }
  if (/\b(?:deadline|launch|shifted|push|go-?live|date|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/.test(combined) && !/\bcopy\b/.test(combined)) {
    return [
      `Lock latest date (${c.quoteB.quote}) as official launch`,
      `Keep ${c.quoteA.quote} with reduced v1 slice`,
      "Confirm updated calendar date in writing",
    ];
  }
  if (/\b(?:static|dynamic|login|admin|dashboard)\b/.test(combined)) {
    return [
      "Static site only in v1 (defer backend to Phase 2)",
      "Full-stack web app with revised quote & timeline",
      "Split static launch now + backend slice next sprint",
    ];
  }
  return [
    "Launch with placeholder content first",
    "Shift launch date until final copy arrives",
    "Split launch into Phase 1 preview + final release",
  ];
}

function getMissingDimQuickOptions(
  dim: BriefDimension,
  isNonSoftware: boolean
): [string, string, string] {
  switch (dim) {
    case "definition_of_done":
      return isNonSoftware
        ? [
            "Written stakeholder approval + 2 revision rounds",
            "Checklist of confirmed deliverables signed off",
            "Final invoice release upon delivery confirmation",
          ]
        : [
            "Lighthouse >= 90 + 2 revision rounds + sign-off email",
            "Zero P0 bugs on target browsers + live deploy",
            "Staging QA checklist approved before production",
          ];
    case "timeline":
      return [
        "Set calendar dates: staging draft + final launch",
        "2-week fixed sprint from kickoff date",
        "4-week milestone schedule (weekly reviews)",
      ];
    case "ownership":
      return isNonSoftware
        ? [
            "Client supplies copy, logos & final approver name",
            "Shared doc owner assigned before kickoff",
            "Agency drafts copy; client reviews within 48h",
          ]
        : [
            "Client supplies copy, assets, domain DNS & hosting",
            "Builder sets up hosting; client owns billing & DNS",
            "Kickoff blocked until credential owner is named",
          ];
    case "constraints":
      return isNonSoftware
        ? [
            "Confirm fixed budget cap & 2 reference examples",
            "State brand color codes, format sizes & licensing",
            "Approve Phase-1 ceiling before concept work",
          ]
        : [
            "Confirm fixed budget cap & target browser list",
            "State preferred stack (Next.js / Node / other)",
            "Define hard scope ceiling + out-of-scope list",
          ];
    case "features":
      return [
        "List 3–5 mandatory v1 actions + exclusions",
        "Ship single core workflow first; defer extras",
        "Confirm exact integrations & webhook/API owners",
      ];
    case "deliverables":
    default:
      return isNonSoftware
        ? [
            "Confirm exact count of assets, slides, or days",
            "Lock deliverable formats (PDF/Figma/MP4/venue)",
            "Send numbered item list before quote lock",
          ]
        : [
            "List exact named pages/endpoints/screens for v1",
            "Confirm target breakpoints (375px + 1440px)",
            "Freeze numbered deliverables table prior to build",
          ];
  }
}

function getMissingHintForDomain(
  dim: BriefDimension,
  isNonSoftware: boolean
): { title: string; statement: string; prompt: string } {
  if (!isNonSoftware) return MISSING_HINTS[dim];
  const map: Record<BriefDimension, { title: string; statement: string; prompt: string }> = {
    deliverables: {
      title: "Exact deliverables, counts & formats",
      statement: "No explicit asset count, slide/template list, or event headcount stated.",
      prompt: "Which exact deliverables, counts, and formats are included in v1?",
    },
    features: {
      title: "Core requirements & explicit exclusions",
      statement: "No explicit breakdown of mandatory elements vs out-of-scope extras.",
      prompt: "What are the 3–5 must-have items, and what is explicitly excluded?",
    },
    timeline: {
      title: "Target dates & review milestones",
      statement: "No calendar date, draft review checkpoint, or final deadline specified.",
      prompt: "What exact calendar dates apply for first review and final handoff?",
    },
    ownership: {
      title: "Client inputs, brand assets & approver",
      statement: "Unstated who supplies copy, logos, photos, attendee lists, or final sign-off.",
      prompt: "Who provides final inputs/approvals and by what date?",
    },
    constraints: {
      title: "Budget cap, formats & style references",
      statement: "No budget ceiling, licensing rules, venue class, or visual reference links stated.",
      prompt: "Share total budget cap, mandatory formats, and 2 reference examples.",
    },
    definition_of_done: {
      title: "Sign-off criteria & revision limits",
      statement: "No acceptance checklist, revision cap, or written approval rule stated.",
      prompt: "How many revision rounds and what checks define final sign-off?",
    },
  };
  return map[dim];
}

function compilePrioritisedQuestions(
  claims: VerifiedClaim[],
  conflicts: ConflictPair[],
  traps: DependencyTrap[],
  candidateQuestions: CandidateDraft["questions"],
  domainLabel = ""
): ClientQuestion[] {
  const out: ClientQuestion[] = [];
  const seenKeys = new Set<string>();
  const isNonSoftware = /brand\s*&\s*creative|events\s*&\s*operations|media\s*&\s*content/i.test(domainLabel);

  const pushUnique = (q: ClientQuestion) => {
    const key = q.question.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 48);
    if (seenKeys.has(key)) return;
    // Deduplicate questions targeting the same unresolved conflict or exact evidence quote
    if (q.linkedConflictId && out.some((existing) => existing.linkedConflictId === q.linkedConflictId)) {
      return;
    }
    if (
      q.evidenceQuote &&
      out.some(
        (existing) =>
          existing.dim === q.dim &&
          existing.evidenceQuote?.toLowerCase() === q.evidenceQuote?.toLowerCase() &&
          existing.question.toLowerCase().includes("how should we resolve") ===
            q.question.toLowerCase().includes("how should we resolve")
      )
    ) {
      return;
    }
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
      options: getConflictQuickOptions(c),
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
      const domainHint = getMissingHintForDomain(c.dim, isNonSoftware);
      pushUnique({
        id: `q-missing-${c.dim}`,
        priority: c.dim === "definition_of_done" || c.dim === "timeline" ? "high" : "medium",
        dim: c.dim,
        question: isNonSoftware ? domainHint.prompt : c.promptHint,
        whyItMatters: `${DIMENSION_LABELS[c.dim]} is currently unstated and locked as To be confirmed.`,
        options: getMissingDimQuickOptions(c.dim, isNonSoftware),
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

export function extractConciseProjectTitle(rawSource: string, domain: string): string {
  const proj = /^Project:\s*(.+)$/im.exec(rawSource);
  if (proj?.[1]) return proj[1].trim().slice(0, 60);
  const subj = /^Subject:\s*(.+)$/im.exec(rawSource);
  if (subj?.[1]) return subj[1].trim().slice(0, 60);

  // Quoted project code name: — “Project Phoenix” or "Project Phoenix"
  const quotedProj = /[“"](Project\s+[^”"\n]{2,40})[”"]/i.exec(rawSource);
  if (quotedProj?.[1]) return quotedProj[1].trim().slice(0, 60);

  // First non-empty heading-like line (strip emojis, bullets, WhatsApp timestamps/headers)
  const firstLine = rawSource
    .split("\n")
    .map((l) => l.trim())
    .find(
      (l) =>
        l.length > 0 &&
        !/^(?:from|to|cc|date|phone|sent):/i.test(l) &&
        !/^(?:\[?\d{1,2}\/\d{1,2}\/\d{2,4})/.test(l)
    );
  if (firstLine) {
    // Strip leading emojis / bullets / symbols
    const cleaned = firstLine
      .replace(/^[\p{Extended_Pictographic}\uFE0F\u200D•·\-*#\s]+/gu, "")
      .replace(/\s*[—–]\s*[“"][^”"]+[”"]\s*$/, "")
      .trim();
    if (cleaned.length >= 4 && cleaned.length <= 52 && !/^(?:deliverables?|features?|timeline|ownership|constraints?|dod|scope|budget|owner|hi|hey|hello)\b[:\s]/i.test(cleaned)) {
      return cleaned;
    }
    // Single-paragraph brief starting with "<Name> — <Deliverables>..." or "Build <Name> landing page..."
    const leadMatch =
      /(?:^|\b(?:for|build(?:\s+a|\s+an)?|create(?:\s+a|\s+an)?|make(?:\s+a|\s+an)?|need(?:\s+a|\s+an)?|design(?:\s+a|\s+an)?|redesign)\s+)([A-Z][A-Za-z0-9&-]+(?:\s+[A-Z][A-Za-z0-9&-]+)?\s+(?:Landing\s+Page|Website|Web\s+App|Mobile\s+App|API|Service|Dashboard|Redesign|Checkout|Platform|Storefront|Brand\s+Identity|Offsite|Retreat|Deck))/i.exec(
        cleaned
      );
    if (leadMatch?.[1]) {
      return leadMatch[1]
        .replace(/^(?:build|create|make|need|design|redesign)\s+(?:a\s+|an\s+)?/i, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 52);
    }
  }

  // Fallback: extract short capitalized brand + deliverable noun from full source
  const brandNoun =
    /\b([A-Z][A-Za-z0-9]+(?:\s+[A-Z][A-Za-z0-9]+)?)\s+(landing\s+page|website|web\s+app|mobile\s+app|redesign|offsite|retreat|checkout|api|webhook|microservice|brand\s+identity)\b/i.exec(
      rawSource
    );
  if (brandNoun) {
    return `${brandNoun[1]} ${brandNoun[2]}`
      .split(/\s+/)
      .map((w) => (w.length <= 3 && w === w.toUpperCase() ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
      .join(" ")
      .slice(0, 52);
  }

  const singleLine = rawSource.replace(/\s+/g, " ").trim();
  if (singleLine.length <= 42) return singleLine;
  return `${domain} Request`;
}

function inferTitle(rawSource: string, domain: string): string {
  return extractConciseProjectTitle(rawSource, domain);
}
