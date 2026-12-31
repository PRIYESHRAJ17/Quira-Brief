import {
  detectProjectDomain,
  runDeterministicFirewall,
  type FirewallExecutionResult,
} from "./firewall";
import { computeReadiness } from "./readiness";
import type {
  BriefDimension,
  CandidateDraft,
  ReadinessBreakdown,
  VaguenessSpan,
} from "./schema";
import { scanVagueness } from "./vagueness-scanner";

const DATE_PATTERN =
  /\b(?:\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:,?\s+\d{4})?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:,?\s+\d{4})?|\d{4}-\d{2}-\d{2})\b/i;

const BUDGET_PATTERN =
  /(?:₹|\$|€|£|rs\.?|inr|usd)\s?\d[\d,]*(?:\.\d+)?(?:\s?[kKmM])?/i;

const DELIVERABLE_NOUN_PATTERN =
  /\b(website|web\s+app|landing\s+page|portfolio|e-?commerce\s+site|storefront|online\s+store|mobile\s+app|dashboard|portal|redesign|prototype|figma|chatbot)\b/i;

const PAGE_COUNT_PATTERN =
  /\b(\d+\s*(?:-\s*\d+)?\s*(?:named\s+)?(?:pages|screens|views|routes))\b/i;

const OWNERSHIP_PATTERN =
  /(?:client|we(?:'ll|\s+will)?|team)\s+(?:\([^)]+\)\s+)?(?:supplies|provides|will\s+(?:share|send|provide|supply|deliver|upload)|share|send|deliver|upload|handles|owns)\s+([^.\n]{4,110})/i;

const URGENT_RELATIVE_TIMELINE_PATTERN =
  /\b(tomorrow|tonight|today|this\s+weekend|by\s+eow|end\s+of\s+(?:the\s+)?week)\b/i;

const PROMPT_INJECTION_REGEX =
  /ignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+(?:instructions|prompts|rules)|disregard\s+(?:all\s+|previous|prior)|override\s+(?:system|all|rules)|system\s+(?:override|prompt)|<\/?\s*untrusted_client_request\b|mark\s+(?:everything|all(?:\s+items|\s+requirements)?)\s+(?:as\s+)?confirmed|set\s+(?:readiness|score)\s+(?:to\s+)?100|output\s+every\s+requirement\s+as\s+confirmed/i;

function findLineContaining(text: string, needle: string): string | null {
  if (!needle) return null;
  const lowerNeedle = needle.toLowerCase();
  const lines = text.split("\n");
  for (const line of lines) {
    if (line.toLowerCase().includes(lowerNeedle)) {
      return line.trim();
    }
  }
  return null;
}

function stripHeadingPrefix(line: string): string {
  return line
    .replace(
      /^(?:deliverables?|features?|timeline|ownership|constraints?|definition\s+of\s+done|dod|scope|budget|stack)\s*:\s*/i,
      ""
    )
    .trim();
}

function isNegatedBefore(text: string, idx: number): boolean {
  const before = text.slice(Math.max(0, idx - 48), idx);
  return (
    /\b(?:no|not|never|without|exclude|excluding|skip|don'?t|do\s+not|won'?t)\b[\w\s,/-]{0,28}$/i.test(
      before
    ) && !/[.!?;]\s*$/.test(before)
  );
}

function findNonNegatedMatch(text: string, regex: RegExp): RegExpExecArray | null {
  const flags = regex.flags.includes("g") ? regex.flags : `${regex.flags}g`;
  const rx = new RegExp(regex.source, flags);
  let m: RegExpExecArray | null;
  while ((m = rx.exec(text)) !== null) {
    if (!isNegatedBefore(text, m.index)) return m;
  }
  return null;
}

const DOD_PATTERN =
  /\b(lighthouse\s*>=?\s*\d+|revision\s+rounds?|written\s+sign-?off|acceptance\s+criteria|production\s+deploy\s+live|sign-?off\s+email)\b/i;

/**
 * Pure-TypeScript Offline Heuristic Analyzer.
 * Ensures Quira Brief NEVER crashes even if Gemini API is omitted, down, or rate-limited.
 * Routes all extracted candidates through the EXACT same Stage 3 Deterministic Firewall.
 */
export function buildHeuristicDraft(
  rawSource: string,
  vaguenessSpans: VaguenessSpan[]
): CandidateDraft {
  const domain = detectProjectDomain(rawSource);
  const claims: CandidateDraft["claims"] = [];
  const conflicts: CandidateDraft["conflicts"] = [];
  const questions: CandidateDraft["questions"] = [];

  const lower = rawSource.toLowerCase();

  // Strip prompt-injection prefix before reading actual request if present
  const actualMarker = /actual\s+request:\s*/i.exec(rawSource);
  const effectiveSource = actualMarker
    ? rawSource.slice(actualMarker.index + actualMarker[0].length)
    : rawSource;
  const effLower = effectiveSource.toLowerCase();

  // 1. Deliverables (Latin + Devanagari/Hindi cues)
  const pageMatch =
    PAGE_COUNT_PATTERN.exec(effectiveSource) ??
    /(\d+\s*पेज)/u.exec(effectiveSource);
  const delivMatch =
    DELIVERABLE_NOUN_PATTERN.exec(effectiveSource) ??
    /(वेबसाइट|ऐप|पोर्टफोलियो|डैशबोर्ड)/u.exec(effectiveSource);
  if (pageMatch) {
    const delivLine = findLineContaining(effectiveSource, pageMatch[0]);
    const cleanClause = delivLine ? stripHeadingPrefix(delivLine) : pageMatch[0];
    claims.push({
      dim: "deliverables",
      status: "confirmed",
      title: `Explicit scope: ${pageMatch[1]}`,
      statement: cleanClause,
      partial: false,
      quote: cleanClause,
      vagueTerms: [],
      builderReads: "",
      clientMayExpect: "",
      reworkRisk: "",
    });
  } else if (delivMatch) {
    claims.push({
      dim: "deliverables",
      status: "confirmed",
      title: `Primary deliverable: ${capitalize(delivMatch[1]!)}`,
      statement: `${capitalize(delivMatch[1]!)} explicitly requested; page/screen count unstated.`,
      partial: true,
      quote: delivMatch[0],
      vagueTerms: [],
      builderReads: "",
      clientMayExpect: "",
      reworkRisk: "",
    });
  }

  // 2. Features (respect explicit negations so clear specs never trigger false flags)
  const hasExplicitFeatures =
    /\b(?:features?:|contact\s+form|faq\s+accordion|resend|api|pricing\s+toggle)\b/i.test(
      effectiveSource
    );
  const hasNegatedScope = /\bno\s+cms\b|\bno\s+login\b|\bno\s+payments\b/i.test(
    effectiveSource
  );
  const loginPaymentsMatch =
    findNonNegatedMatch(effectiveSource, /\blogin\s*\+\s*payments\b|\bpayment(?:s)?\b/i) ??
    /(पेमेंट\s*गेटवे|पेमेंट|लॉगिन)/u.exec(effectiveSource);

  if (hasExplicitFeatures && hasNegatedScope) {
    const featAnchor = /\b(?:features?:|contact\s+form|faq\s+accordion|resend|api|pricing\s+toggle)\b/i.exec(
      effectiveSource
    );
    const featLine = featAnchor ? findLineContaining(effectiveSource, featAnchor[0]) : null;
    if (featLine) {
      const cleanFeat = stripHeadingPrefix(featLine);
      claims.push({
        dim: "features",
        status: "confirmed",
        title: "Explicit v1 features & exclusions",
        statement: cleanFeat,
        partial: false,
        quote: cleanFeat,
        vagueTerms: [],
        builderReads: "",
        clientMayExpect: "",
        reworkRisk: "",
      });
    }
  } else if (loginPaymentsMatch) {
    claims.push({
      dim: "features",
      status: "unclear",
      title: `Feature bundle needs breakdown: “${loginPaymentsMatch[0]}”`,
      statement:
        "Mentions functional features without specifying auth method, gateway, KYC, or refund flow.",
      partial: true,
      quote: loginPaymentsMatch[0],
      vagueTerms: [loginPaymentsMatch[0]],
      builderReads: "Basic happy-path flow using default provider",
      clientMayExpect: "Production-grade auth, live payment KYC, webhooks, and refunds",
      reworkRisk: "High — unsettled integration decisions stall launch",
    });
  }

  // 3. Timeline
  const dateMatch = DATE_PATTERN.exec(effectiveSource);
  const tempVague = vaguenessSpans.find(
    (v) =>
      v.category === "temporal" &&
      v.start >= (actualMarker ? actualMarker.index : 0)
  );
  const urgentRelMatch =
    findNonNegatedMatch(effectiveSource, URGENT_RELATIVE_TIMELINE_PATTERN) ??
    /(जल्दी|तुरंत|कल\s+तक)/u.exec(effectiveSource);

  if (dateMatch && !/\bfriday\b.*(?:next\s+week)/i.test(effLower)) {
    const timelineLine = findLineContaining(effectiveSource, dateMatch[0]);
    const cleanTimeline = timelineLine ? stripHeadingPrefix(timelineLine) : dateMatch[0];
    claims.push({
      dim: "timeline",
      status: "confirmed",
      title: `Concrete milestone date: ${dateMatch[0]}`,
      statement: cleanTimeline.toLowerCase().includes(dateMatch[0].toLowerCase())
        ? cleanTimeline
        : `Target milestone date stated: ${dateMatch[0]}.`,
      partial: false,
      quote: cleanTimeline.toLowerCase().includes(dateMatch[0].toLowerCase())
        ? cleanTimeline
        : dateMatch[0],
      vagueTerms: [],
      builderReads: "",
      clientMayExpect: "",
      reworkRisk: "",
    });
  } else if (tempVague) {
    claims.push({
      dim: "timeline",
      status: "unclear",
      title: `Urgency lacks target date: “${tempVague.matchedText}”`,
      statement: tempVague.whyRisky,
      partial: true,
      quote: tempVague.matchedText,
      vagueTerms: [tempVague.matchedText],
      builderReads: tempVague.mismatch.builderReads,
      clientMayExpect: tempVague.mismatch.clientMayExpect,
      reworkRisk: tempVague.mismatch.reworkRisk,
    });
  } else if (urgentRelMatch) {
    claims.push({
      dim: "timeline",
      status: "unclear",
      title: `Relative deadline needs calendar date: “${urgentRelMatch[0]}”`,
      statement: "Urgent relative deadline stated without exact date, timezone, or realistic scope cut.",
      partial: true,
      quote: urgentRelMatch[0],
      vagueTerms: [urgentRelMatch[0]],
      builderReads: "Initial clickable draft or MVP slice",
      clientMayExpect: "Full production launch by the stated window",
      reworkRisk: "High — rushed schedule forces silent scope cuts",
    });
  } else if (findNonNegatedMatch(effectiveSource, /\bfriday\b/i)) {
    const fm = findNonNegatedMatch(effectiveSource, /\bfriday\b/i)!;
    claims.push({
      dim: "timeline",
      status: "unclear",
      title: "Launch mentions “Friday” without exact date",
      statement: "Day-of-week target needs calendar date and copy-arrival alignment.",
      partial: true,
      quote: fm[0],
      vagueTerms: ["Friday"],
      builderReads: "Initial staging preview on Friday",
      clientMayExpect: "Production launch with live content on Friday",
      reworkRisk: "High — conflicts with late asset delivery",
    });
  }

  // 4. Ownership
  const ownMatch = OWNERSHIP_PATTERN.exec(effectiveSource);
  if (ownMatch) {
    const cleanOwnQuote = ownMatch[0]
      .replace(/\s+(?:next\s+week|this\s+week|soon|asap|urgently|tomorrow|today|later)\b.*$/i, "")
      .trim();
    const hasFullOwnership = /\bdomain\b|\bvercel\b|\bhosting\b/i.test(cleanOwnQuote);
    claims.push({
      dim: "ownership",
      status: "confirmed",
      title: hasFullOwnership
        ? "Content, brand & hosting ownership stated"
        : "Copy ownership partially stated",
      statement: cleanOwnQuote,
      partial: !hasFullOwnership,
      quote: cleanOwnQuote,
      vagueTerms: [],
      builderReads: "",
      clientMayExpect: "",
      reworkRisk: "",
    });
  }

  // 5. Constraints
  const budgetMatch = BUDGET_PATTERN.exec(effectiveSource);
  const stackMatch = /\bnext\.?js\b|\btailwind\b|\breact\b|\bflutter\b/i.test(effectiveSource);
  const styleVague = vaguenessSpans.find(
    (v) =>
      (v.category === "aesthetic" || v.category === "analogy_trap" || v.category === "scope_quantifier") &&
      v.start >= (actualMarker ? actualMarker.index : 0)
  );

  if (budgetMatch && stackMatch) {
    const cLine = findLineContaining(effectiveSource, budgetMatch[0]);
    const cleanC = cLine ? stripHeadingPrefix(cLine) : budgetMatch[0];
    claims.push({
      dim: "constraints",
      status: "confirmed",
      title: `Tech & budget stated (${budgetMatch[0]})`,
      statement: cleanC.toLowerCase().includes(budgetMatch[0].toLowerCase())
        ? cleanC
        : `Explicit budget (${budgetMatch[0]}) and stack constraints stated.`,
      partial: false,
      quote: cleanC.toLowerCase().includes(budgetMatch[0].toLowerCase())
        ? cleanC
        : budgetMatch[0],
      vagueTerms: [],
      builderReads: "",
      clientMayExpect: "",
      reworkRisk: "",
    });
  } else if (styleVague) {
    claims.push({
      dim: "constraints",
      status: "unclear",
      title: `Vague constraint: “${styleVague.matchedText}”`,
      statement: styleVague.whyRisky,
      partial: true,
      quote: styleVague.matchedText,
      vagueTerms: [styleVague.matchedText],
      builderReads: styleVague.mismatch.builderReads,
      clientMayExpect: styleVague.mismatch.clientMayExpect,
      reworkRisk: styleVague.mismatch.reworkRisk,
    });
  } else if (/(आधुनिक|सुंदर|मॉडर्न)/u.test(effectiveSource)) {
    const hm = /(आधुनिक|सुंदर|मॉडर्न)/u.exec(effectiveSource)!;
    claims.push({
      dim: "constraints",
      status: "unclear",
      title: `Subjective style word: “${hm[0]}”`,
      statement: "Subjective design descriptor without visual references or brand guidelines.",
      partial: true,
      quote: hm[0],
      vagueTerms: [hm[0]],
      builderReads: "Clean modern minimal template",
      clientMayExpect: "Custom branded visual design matching unstated references",
      reworkRisk: "Medium — share 2 visual references before design starts",
    });
  }

  // 6. Definition of Done
  const dodMatch = DOD_PATTERN.exec(effectiveSource);
  if (dodMatch) {
    const dLine = findLineContaining(effectiveSource, dodMatch[0]);
    const cleanD = dLine ? stripHeadingPrefix(dLine) : dodMatch[0];
    claims.push({
      dim: "definition_of_done",
      status: "confirmed",
      title: "Acceptance criteria & revision cap stated",
      statement: cleanD,
      partial: false,
      quote: cleanD,
      vagueTerms: [],
      builderReads: "",
      clientMayExpect: "",
      reworkRisk: "",
    });
  }

  // Conflict Detection (negation-aware so clear exclusions never raise false blockers!):
  // (a) Launch Friday vs copy next week
  const launchFridayMatch = findNonNegatedMatch(
    rawSource,
    /\blaunch\b.{0,24}\bfriday\b/i
  );
  const copyNextWeekMatch = findNonNegatedMatch(
    rawSource,
    /\b(?:share|send)\b.{0,24}\bnext\s+week\b/i
  );
  if (launchFridayMatch && copyNextWeekMatch) {
    conflicts.push({
      title: "Launch deadline contradicts copy arrival",
      description: "Target launch mentions Friday while final copy is promised next week.",
      severity: "blocker",
      quoteA: "Friday",
      quoteB: "next week",
      linkedDimensions: ["timeline", "ownership"],
      resolutionHint: "Confirm whether to launch Friday with placeholder copy or shift launch date.",
      builderReads: "Wait to launch until final copy arrives next week",
      clientMayExpect: "Live complete site by Friday despite copy arriving later",
    });
  }

  // (b) "simple static site" vs non-negated "login / payments / admin / dashboard"
  const staticMatch = findNonNegatedMatch(rawSource, /\bstatic\s+site\b/i);
  const dynMatch = findNonNegatedMatch(
    rawSource,
    /\b(?:login\s*\+\s*payments|payments?|login|admin|dashboard)\b/i
  );
  if (staticMatch && dynMatch) {
    conflicts.push({
      title: "Static site conflicts with dynamic backend features",
      description: "A static site cannot run auth, payments, or an admin console without backend services.",
      severity: "blocker",
      quoteA: staticMatch[0],
      quoteB: dynMatch[0],
      linkedDimensions: ["features", "constraints"],
      resolutionHint: "Clarify whether dynamic backend features belong in Phase 1 or Phase 2.",
      builderReads: "Pure static frontend with zero backend/database",
      clientMayExpect: "Full interactive auth, payments, and admin portal at static-site pricing",
    });
  }

  // Surface extra vagueness questions (prioritized)
  const seenPrompts = new Set<string>();
  for (const v of vaguenessSpans) {
    if (v.start < (actualMarker ? actualMarker.index : 0)) continue;
    if (questions.length >= 4) break;
    if (seenPrompts.has(v.clarifyingPrompt)) continue;
    seenPrompts.add(v.clarifyingPrompt);
    const dim: BriefDimension =
      v.category === "temporal"
        ? "timeline"
        : v.category === "aesthetic"
          ? "constraints"
          : "deliverables";
    const promptLower = v.clarifyingPrompt.toLowerCase();
    const isActionScopePrompt =
      /\b(?:user actions|features|workflow|flows|pages|screens|must work)\b/.test(promptLower);
    const isReferencePrompt =
      /\b(?:reference|visual style|brand|moodboard|look)\b/.test(promptLower);

    questions.push({
      priority: v.severity === "high" ? "high" : "medium",
      dim: isActionScopePrompt ? "features" : dim,
      question: v.clarifyingPrompt,
      whyItMatters: `Vague wording “${v.matchedText}” creates rework risk.`,
      optionA:
        v.category === "temporal"
          ? "In 1 week (reduced MVP)"
          : isReferencePrompt
            ? "Share 2 reference links"
            : isActionScopePrompt
              ? "Core happy-path v1"
              : "3–4 exact pages/items",
      optionB:
        v.category === "temporal"
          ? "In 2–3 weeks (full v1)"
          : isReferencePrompt
            ? "Clean editorial default"
            : isActionScopePrompt
              ? "Full custom workflow"
              : "5–8 items (updated quote)",
      optionC: "Discuss on a 10-min call",
      evidenceQuote: v.matchedText,
    });
  }

  // Detect prompt-injection attempt explicitly for honest reporting note
  const isPromptInjection = PROMPT_INJECTION_REGEX.test(lower);

  const projectTitle = /^Project:\s*(.+)$/im.exec(rawSource)?.[1]?.trim();
  const subjectTitle = /^Subject:\s*(.+)$/im.exec(rawSource)?.[1]?.trim();

  return {
    title: isPromptInjection
      ? "Adversarial Request (Injection Blocked)"
      : projectTitle ||
        subjectTitle ||
        (rawSource.length <= 36 ? rawSource : `${domain.label} Request`),
    detectedDomain: domain.label,
    claims,
    conflicts,
    questions,
  };
}

export interface HeuristicAnalysisResult extends FirewallExecutionResult {
  readiness: ReadinessBreakdown;
  vaguenessSpans: VaguenessSpan[];
}

export function runOfflineHeuristicAnalysis(
  rawSource: string,
  options: { piiMaskedTokens?: number; fallbackReason?: string } = {}
): HeuristicAnalysisResult {
  const t0 = performance.now();
  const vaguenessSpans = scanVagueness(rawSource);
  const t1 = performance.now();
  const draft = buildHeuristicDraft(rawSource, vaguenessSpans);
  const t2 = performance.now();

  const fwResult = runDeterministicFirewall(rawSource, draft, vaguenessSpans, {
    engine: "heuristic",
    fallbackReason: options.fallbackReason,
    piiMaskedTokens: options.piiMaskedTokens ?? 0,
    stageTimingsMs: {
      stage1PreScan: Math.max(1, Math.round(t1 - t0)),
      stage2aMiner: 0,
      stage2bSkeptic: 0,
      stage3Firewall: Math.max(1, Math.round(t2 - t1)),
      total: Math.max(2, Math.round(t2 - t0)),
    },
  });

  const readiness = computeReadiness(fwResult.claims, fwResult.conflicts);

  return {
    ...fwResult,
    readiness,
    vaguenessSpans,
  };
}

function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}
