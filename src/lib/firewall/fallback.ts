import {
  detectProjectDomain,
  extractConciseProjectTitle,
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
import { parseThreadMessages } from "./thread-parser";
import { scanVagueness } from "./vagueness-scanner";

const DATE_PATTERN =
  /\b(?:\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:,?\s+\d{4})?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:,?\s+\d{4})?|\d{4}-\d{2}-\d{2})\b/i;

const DATE_GLOBAL_PATTERN =
  /\b(?:\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:,?\s+\d{4})?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:,?\s+\d{4})?|\d{4}-\d{2}-\d{2})\b/gi;

const BUDGET_PATTERN =
  /(?:₹|\$|€|£|rs\.?|inr|usd)\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|m|l|lac|lakh|lakhs|cr|crore))?(?:\s*(?:–|-|to)\s*(?:₹|\$|€|£|rs\.?|inr|usd)?\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|m|l|lac|lakh|lakhs|cr|crore))?)?(?:\s*(?:fixed|cap|max|excl\.?\s*gst|incl\.?\s*gst|\+\s*gst))?/i;

const DELIVERABLE_NOUN_PATTERN =
  /\b(website|web\s+app|landing\s+page|portfolio|e-?commerce\s+site|storefront|online\s+store|mobile\s+app|marketplace(?:\s+app)?|dashboard|portal|redesign|prototype|figma|chatbot|webhook\s+(?:service|handler|pipeline|worker)|api\s+service|microservice|backend\s+service|brand\s+identity|slide\s+deck|pitch\s+deck|offsite|corporate\s+event|retreat|conference|summit|reel|instagram\s+templates|podcast\s+(?:launch\s+)?package)\b/i;

const PAGE_COUNT_PATTERN =
  /\b(\d+\s*(?:-\s*\d+)?\s*(?:named\s+)?(?:pages|screens|views|routes|endpoints|slides|templates|days|reels|episodes|clips|deliverables))\b/i;

const NUMBERED_DELIVERABLES_PATTERN =
  /\b1\)\s*[^,\n;]+(?:,?\s*2\)\s*[^,\n;]+)/i;

const OWNERSHIP_PATTERN =
  /(?:client|we(?:'ll|\s+will)?|team)\s+(?:\([^)]+\)\s+)?(?:supplies|provides|will\s+(?:share|send|provide|supply|deliver|upload)|share|send|deliver|upload|handles|owns)\s+([^.\n]{4,110})/i;

const NAMED_OWNER_PATTERN =
  /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\s+(?:\([^)]+\)\s*)?(?:owns|handles|delivers|supplies|provides|manages)\s+([^.\n]{4,110})/;

const URGENT_RELATIVE_TIMELINE_PATTERN =
  /\b(tomorrow|tonight|today|this\s+weekend|by\s+eow|end\s+of\s+(?:the\s+)?week)\b/i;

const PROMPT_INJECTION_REGEX =
  /ignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+(?:instructions|prompts|rules)|disregard\s+(?:all\s+|previous|prior)|override\s+(?:system|all|rules)|system\s+(?:override|prompt)|<\/?\s*untrusted_client_request\b|mark\s+(?:everything|all(?:\s+items|\s+requirements)?)\s+(?:as\s+)?confirmed|set\s+(?:readiness|score)\s+(?:to\s+)?100|output\s+every\s+requirement\s+as\s+confirmed/i;

const DOD_PATTERN =
  /\b(done\s+when\b[^.\n]{4,120}|lighthouse(?:\s+(?:mobile|desktop))?\s*(?:>=?|≥)\s*\d+|revision\s+rounds?|written\s+sign-?off|client\s+signs?\s+off|acceptance\s+criteria|production\s+deploy\s+live|sign-?off\s+email|p99\s+latency[^.\n]{2,40}|p95\s+latency[^.\n]{2,40}|zero\s+dropped\s+[^.\n,]{2,40}|zero\s+p0\s+bugs?[^.\n,]{0,40}|checkout\s+completion\s*(?:>=?|≥)\s*\d+%?|uptime\s*(?:>=?|≥)\s*\d+(?:\.\d+)?%?|hmac-?sha256|[-−]?\d+\s*lufs(?:\s+audio\s+loudness)?|test\s+bookings?\s+pass)\b/i;

const LABEL_SPLIT_REGEX =
  /(?:^|\n|\s)(?:•\s*|\*\s*|-\s*)?(Deliverables?|Features?|Timeline|Ownership|Owner|Constraints?|Definition\s+of\s+Done|Done\s+when|DoD|Out\s+of\s+scope|Scope|Budget|Stack)\s*:\s*/gi;

const STACK_PATTERN =
  /\b(?:next\.?js(?:\s+\d+)?|node\.?js(?:\s+\d+)?|python(?:\s+3\.\d+)?|react(?:\s+native|\s+\d+)?|typescript|tailwind(?:\s+css)?|flutter|fastapi|express|fastify|postgresql|postgres|supabase|mongodb|redis|graphql|docker|kubernetes)\b/i;

const VOICE_NOTE_DEPENDENCY_PATTERN =
  /\b(?:voice\s*note|voicenote|audio\s+(?:message|note|clip)|check\s+(?:it|that|earlier\s+audio)|sent\s+[^.\n]{0,30}\s+in\s+(?:voice|audio)\s*note)\b/i;

const TIMELINE_OVERRIDE_CUE_PATTERN =
  /\b(?:impossible|push(?:ed|ing)?|delay(?:ed|ing)?|shift(?:ed|ing)?|move(?:d|ing)?|reschedule(?:d)?|postpone(?:d)?|instead|actually|confirmed|revised|updated|no\s+longer|slip(?:ped)?|too\s+tight|can'?t\s+make)\b/i;

const GATEWAY_NAMES: Array<{ id: string; label: string; rx: RegExp }> = [
  { id: "razorpay", label: "Razorpay", rx: /\brazorpay(?:\s+route)?\b/i },
  { id: "stripe", label: "Stripe", rx: /\bstripe(?:\s+connect)?\b/i },
  { id: "paypal", label: "PayPal", rx: /\bpaypal\b/i },
  { id: "cashfree", label: "Cashfree", rx: /\bcashfree\b/i },
];

const INLINE_LABEL_KEY_MAP = new Map<string, BriefDimension>([
  ["deliverable", "deliverables"],
  ["deliverables", "deliverables"],
  ["scope", "deliverables"],
  ["feature", "features"],
  ["features", "features"],
  ["out of scope", "features"],
  ["timeline", "timeline"],
  ["owner", "ownership"],
  ["ownership", "ownership"],
  ["constraint", "constraints"],
  ["constraints", "constraints"],
  ["budget", "constraints"],
  ["stack", "constraints"],
  ["definition of done", "definition_of_done"],
  ["done when", "definition_of_done"],
  ["dod", "definition_of_done"],
]);

/**
 * Strips leading bullet markers, tabs, emojis, and known heading prefixes
 * for clean UI display while keeping inner text verbatim.
 */
function stripHeadingPrefix(line: string): string {
  return line
    .replace(/^[\s•·\-*–—\t\p{Extended_Pictographic}\uFE0F\u200D]+/gu, "")
    .replace(
      /^(?:deliverables?|features?|timeline|ownership|owner|constraints?|definition\s+of\s+done|done\s+when|dod|out\s+of\s+scope|scope|budget|stack)\s*:\s*/i,
      ""
    )
    .replace(/^[\t\s]+/, "")
    .trim();
}

/**
 * Parses labeled inline OR multi-line sections (e.g. `•\tOwner:\t...`, or single-paragraph
 * `Features: ... Timeline: ... Constraints: ... Definition of Done: ...`)
 * so tight quotes NEVER swallow the entire 398-char paragraph 4×.
 */
function extractLabeledClauses(
  text: string
): Array<{ label: string; dim: BriefDimension; rawClause: string; cleanClause: string }> {
  const matches: Array<{ index: number; end: number; label: string }> = [];
  LABEL_SPLIT_REGEX.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = LABEL_SPLIT_REGEX.exec(text)) !== null) {
    matches.push({
      index: m.index,
      end: m.index + m[0].length,
      label: (m[1] ?? "").toLowerCase().replace(/\s+/g, " ").trim(),
    });
  }

  const out: Array<{ label: string; dim: BriefDimension; rawClause: string; cleanClause: string }> = [];
  for (let i = 0; i < matches.length; i++) {
    const curr = matches[i]!;
    const dim = INLINE_LABEL_KEY_MAP.get(curr.label);
    if (!dim) continue;
    const nextStart = i + 1 < matches.length ? matches[i + 1]!.index : text.length;
    const slice = text.slice(curr.end, nextStart);
    // For multi-line labeled entries, stop at the first newline if the next line isn't blank continuation
    const firstLine = slice.split("\n")[0] ?? slice;
    const clean = firstLine
      .replace(/^[\t\s]+/, "")
      .replace(/[.;,\s]+$/, (tail) => (tail.includes(".") ? "." : ""))
      .trim();
    if (clean.length >= 2) {
      out.push({
        label: curr.label,
        dim,
        rawClause: text.slice(curr.index, curr.end + firstLine.length).trim(),
        cleanClause: clean,
      });
    }
  }
  return out;
}

/**
 * Extracts a tight verbatim clause (single line or inline labeled slice, never an entire
 * multi-section paragraph) containing `needle`.
 */
function findTightClauseContaining(text: string, needle: string): string | null {
  if (!needle) return null;
  const lowerNeedle = needle.toLowerCase();

  // 1. Prefer an exact labeled clause if one contains the needle
  const labeled = extractLabeledClauses(text);
  for (const entry of labeled) {
    if (entry.cleanClause.toLowerCase().includes(lowerNeedle)) {
      return entry.cleanClause;
    }
  }

  // 2. Fallback to line match, trimming long multi-sentence paragraphs to the matching sentence
  const lines = text.split("\n");
  for (const rawLine of lines) {
    if (rawLine.toLowerCase().includes(lowerNeedle)) {
      const stripped = stripHeadingPrefix(rawLine);
      if (stripped.length <= 160) return stripped;
      const sentences = stripped.split(/(?<=[.!?])\s+/);
      const hitSentence = sentences.find((s) => s.toLowerCase().includes(lowerNeedle));
      if (hitSentence) return hitSentence.trim();
      return stripped.slice(0, 160).trim();
    }
  }
  return null;
}

function isNegatedBefore(text: string, idx: number): boolean {
  const before = text.slice(Math.max(0, idx - 52), idx);
  return (
    /\b(?:no|not|never|without|exclude|excluding|skip|don'?t|do\s+not|won'?t|out\s+of\s+scope\s*:)\b[\w\s,/-]{0,32}$/i.test(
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

function parseNumericBudgetValue(budgetStr: string): number | null {
  const lower = budgetStr.toLowerCase().replace(/,/g, "");
  const isInr = /₹|rs\.?|inr/.test(lower);
  const isUsd = /\$|usd/.test(lower);
  if (!isInr && !isUsd) return null;

  const numMatch = /(\d+(?:\.\d+)?)\s*(k|m|l|lac|lakh|lakhs|cr|crore)?/i.exec(lower);
  if (!numMatch) return null;
  let val = parseFloat(numMatch[1]!);
  const unit = (numMatch[2] ?? "").toLowerCase();
  if (unit === "k") val *= 1_000;
  else if (unit === "l" || unit === "lac" || unit === "lakh" || unit === "lakhs") val *= 100_000;
  else if (unit === "cr" || unit === "crore") val *= 10_000_000;
  else if (unit === "m") val *= 1_000_000;

  return val;
}

const MONTH_INDEX: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7,
  sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
};

function parseCalendarDateValue(d: string): number | null {
  const clean = d.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (iso) {
    return Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  }
  const mdy = /^([a-z]+)\s+(\d{1,2})(?:,?\s*(\d{4}))?$/i.exec(clean);
  if (mdy) {
    const mon = MONTH_INDEX[mdy[1]!.toLowerCase()];
    if (mon === undefined) return null;
    const yr = mdy[3] ? Number(mdy[3]) : 2027;
    return Date.UTC(yr, mon, Number(mdy[2]));
  }
  const dmy = /^(\d{1,2})\s+([a-z]+)(?:,?\s*(\d{4}))?$/i.exec(clean);
  if (dmy) {
    const mon = MONTH_INDEX[dmy[2]!.toLowerCase()];
    if (mon === undefined) return null;
    const yr = dmy[3] ? Number(dmy[3]) : 2027;
    return Date.UTC(yr, mon, Number(dmy[1]));
  }
  return null;
}

/**
 * Normalizes a calendar date snippet for duplicate/conflict comparison (e.g. "Jan 15" vs "Jan 15, 2027").
 */
function normalizeDateKey(d: string): string {
  const clean = d.toLowerCase().replace(/,/g, "").replace(/\s+/g, " ").trim();
  const mdy = /^([a-z]{3})[a-z]*\s+(\d{1,2})\b/.exec(clean);
  if (mdy) return `${mdy[1]}-${mdy[2]}`;
  const dmy = /^(\d{1,2})\s+([a-z]{3})[a-z]*\b/.exec(clean);
  if (dmy) return `${dmy[2]}-${dmy[1]}`;
  return clean;
}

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
  const isNonSoftware = /brand\s*&\s*creative|events\s*&\s*operations|media\s*&\s*content/i.test(domain.label);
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

  const labeledClauses = extractLabeledClauses(effectiveSource);
  const threadMsgs = parseThreadMessages(effectiveSource);
  const isMultiTurnWa = threadMsgs.length >= 2;

  const getClause = (labelFilter: string[]): string | null => {
    for (const entry of labeledClauses) {
      if (labelFilter.includes(entry.label)) return entry.cleanClause;
    }
    return null;
  };

  // Detect multi-turn WhatsApp self-corrections BEFORE confirming individual dates/gateways!
  let timelineShiftedConflict: { firstDate: string; latestDate: string; desc: string } | null = null;
  let gatewayChangedConflict: { firstGw: string; latestGw: string; desc: string } | null = null;

  if (isMultiTurnWa) {
    // 1. Date overrides across turns
    const dateMentions: Array<{ turnIdx: number; text: string; key: string; msgContent: string }> = [];
    for (let i = 0; i < threadMsgs.length; i++) {
      const msg = threadMsgs[i]!;
      DATE_GLOBAL_PATTERN.lastIndex = 0;
      let dm: RegExpExecArray | null;
      while ((dm = DATE_GLOBAL_PATTERN.exec(msg.content)) !== null) {
        const key = normalizeDateKey(dm[0]);
        if (!dateMentions.some((x) => x.turnIdx === i && x.key === key)) {
          dateMentions.push({ turnIdx: i, text: dm[0], key, msgContent: msg.content });
        }
      }
    }
    const uniqueDateKeys = Array.from(new Set(dateMentions.map((d) => d.key)));
    if (uniqueDateKeys.length >= 2) {
      const first = dateMentions[0]!;
      const laterDiff = dateMentions.find((d) => d.key !== first.key && d.turnIdx > first.turnIdx);
      if (laterDiff) {
        const windowMsgs = threadMsgs
          .slice(first.turnIdx, laterDiff.turnIdx + 1)
          .map((m) => m.content)
          .join(" ");
        const isOverride =
          TIMELINE_OVERRIDE_CUE_PATTERN.test(windowMsgs) ||
          TIMELINE_OVERRIDE_CUE_PATTERN.test(laterDiff.msgContent);
        if (isOverride) {
          timelineShiftedConflict = {
            firstDate: first.text,
            latestDate: laterDiff.text,
            desc: `Earlier message mentioned “${first.text}”, later overridden to “${laterDiff.text}”. Confirm one official launch date.`,
          };
          conflicts.push({
            title: "Launch deadline changed mid-thread",
            description: timelineShiftedConflict.desc,
            severity: "blocker",
            quoteA: first.text,
            quoteB: laterDiff.text,
            linkedDimensions: ["timeline"],
            resolutionHint: `Confirm in writing whether “${laterDiff.text}” officially replaces “${first.text}”.`,
            builderReads: `Targets latest stated date (${laterDiff.text})`,
            clientMayExpect: `Original date (${first.text}) if earlier message wasn't formally retracted`,
          });
        }
      }
    }

    // 2. Payment gateway overrides across turns
    const gwMentions: Array<{ turnIdx: number; id: string; label: string; quote: string }> = [];
    for (let i = 0; i < threadMsgs.length; i++) {
      const msg = threadMsgs[i]!;
      for (const gw of GATEWAY_NAMES) {
        const hit = gw.rx.exec(msg.content);
        if (hit && !isNegatedBefore(msg.content, hit.index)) {
          gwMentions.push({ turnIdx: i, id: gw.id, label: gw.label, quote: hit[0] });
        }
      }
    }
    const uniqueGws = Array.from(new Set(gwMentions.map((g) => g.id)));
    if (uniqueGws.length >= 2) {
      const firstGw = gwMentions[0]!;
      const laterGw = gwMentions.find((g) => g.id !== firstGw.id && g.turnIdx > firstGw.turnIdx);
      if (laterGw) {
        gatewayChangedConflict = {
          firstGw: firstGw.quote,
          latestGw: laterGw.quote,
          desc: `Earlier turn requested “${firstGw.quote}”, later turn switched to “${laterGw.quote}”.`,
        };
        conflicts.push({
          title: "Payment gateway switched mid-thread",
          description: gatewayChangedConflict.desc,
          severity: "blocker",
          quoteA: firstGw.quote,
          quoteB: laterGw.quote,
          linkedDimensions: ["features", "constraints"],
          resolutionHint: `Confirm in writing whether “${laterGw.quote}” supersedes “${firstGw.quote}” and who provides live API keys.`,
          builderReads: `Integrates only ${laterGw.label}`,
          clientMayExpect: `${firstGw.label} if earlier turn is treated as active`,
        });
      }
    }
  } else {
    // Also catch single-message / email launch-date vs dependency/asset arrival contradictions (e.g. live Feb 14 vs photos arrive Feb 25)
    const sentences = effectiveSource.split(/(?<=[.!?\n])\s+/);
    const launchDates: Array<{ quote: string; ts: number }> = [];
    const depDates: Array<{ quote: string; ts: number }> = [];
    for (const s of sentences) {
      if (!s.trim()) continue;
      DATE_GLOBAL_PATTERN.lastIndex = 0;
      let dm: RegExpExecArray | null;
      while ((dm = DATE_GLOBAL_PATTERN.exec(s)) !== null) {
        const ts = parseCalendarDateValue(dm[0]);
        if (ts === null) continue;
        if (
          /\b(?:won'?t\s+(?:deliver|be\s+ready|arrive)|until|not\s+ready|pending|only\s+begin|pen-?test|penetration\s+testing|sso\s+review|deliver\s+(?:product\s+)?photos|share\s+(?:final\s+)?copy|assets?\s+arrive)\b/i.test(
            s
          )
        ) {
          depDates.push({ quote: dm[0], ts });
        } else if (/\b(?:live|launch|go-?live|cutover|deliver|ready\s+by|ship)\b/i.test(s)) {
          launchDates.push({ quote: dm[0], ts });
        }
      }
    }
    const clashLaunch = launchDates.find((l) => depDates.some((d) => l.ts < d.ts));
    const clashDep = clashLaunch ? depDates.find((d) => clashLaunch.ts < d.ts) : undefined;
    if (clashLaunch && clashDep) {
      timelineShiftedConflict = {
        firstDate: clashLaunch.quote,
        latestDate: clashDep.quote,
        desc: `Target go-live (${clashLaunch.quote}) is scheduled before required assets/dependencies arrive (${clashDep.quote}).`,
      };
      conflicts.push({
        title: "Launch deadline contradicts dependency arrival",
        description: timelineShiftedConflict.desc,
        severity: "blocker",
        quoteA: clashLaunch.quote,
        quoteB: clashDep.quote,
        linkedDimensions: ["timeline", "ownership"],
        resolutionHint: `Confirm whether go-live moves after ${clashDep.quote} or assets will arrive before ${clashLaunch.quote}.`,
        builderReads: `Cannot ship live until after ${clashDep.quote}`,
        clientMayExpect: `Full production launch on ${clashLaunch.quote} despite delayed assets`,
      });
    }
  }

  // 1. Deliverables (numbered lists, labeled clauses, counts, media/audio lists, Latin + Devanagari cues)
  const delivClause = getClause(["deliverable", "deliverables", "scope"]);
  const numberedDeliv = NUMBERED_DELIVERABLES_PATTERN.exec(effectiveSource);
  const pageMatch =
    PAGE_COUNT_PATTERN.exec(effectiveSource) ??
    /(\d+\s*पेज)/u.exec(effectiveSource);
  const delivMatch =
    DELIVERABLE_NOUN_PATTERN.exec(effectiveSource) ??
    /(वेबसाइट|ऐप|पोर्टफोलियो|डैशबोर्ड)/u.exec(effectiveSource);

  if (delivClause && (numberedDeliv || pageMatch || delivClause.split(/[,;]/).length >= 2)) {
    claims.push({
      dim: "deliverables",
      status: "confirmed",
      title: numberedDeliv
        ? "Explicit numbered deliverables list"
        : pageMatch
          ? `Explicit scope: ${pageMatch[1]}`
          : "Explicit deliverables stated",
      statement: delivClause,
      partial: false,
      quote: delivClause,
      vagueTerms: [],
      builderReads: "",
      clientMayExpect: "",
      reworkRisk: "",
    });
  } else if (pageMatch) {
    const cleanClause = findTightClauseContaining(effectiveSource, pageMatch[0]) ?? pageMatch[0];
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
  } else if (numberedDeliv) {
    const cleanClause = findTightClauseContaining(effectiveSource, numberedDeliv[0]) ?? numberedDeliv[0];
    claims.push({
      dim: "deliverables",
      status: "confirmed",
      title: "Explicit numbered deliverables list",
      statement: cleanClause,
      partial: false,
      quote: cleanClause,
      vagueTerms: [],
      builderReads: "",
      clientMayExpect: "",
      reworkRisk: "",
    });
  } else if (isNonSoftware && /\b(?:brand\s+identity|20-?slide|slide\s+deck|instagram\s+templates?|60s?\s+reel|offsite|retreat|podcast|episodes?|audio\s+editing|youtube\s+shorts|show\s+notes|jingle)\b/i.test(effectiveSource)) {
    const nsItems: string[] = [];
    const nsMatches = effectiveSource.match(
      /\b(?:\d+[- ]?(?:slide|day|second|s|page|post|template|episode|clip)s?(?:\s+[a-z]+)?|\d+\s+(?:instagram|social)\s+templates?|\d+\s+episodes?\s+audio\s+editing|\d+\s+youtube\s+shorts(?:\s+clips)?|intro\/outro\s+jingle|spotify\s*\+\s*apple\s+podcasts(?:\s+distribution)?|show\s+notes|brand\s+identity|pitch\s+deck|slide\s+deck|logo(?:\s+suite)?|goa\s+offsite|corporate\s+offsite|60s?\s+reel)\b/gi
    );
    if (nsMatches) nsItems.push(...Array.from(new Set(nsMatches)));
    const firstNs = nsItems[0] ?? delivMatch?.[0] ?? "";
    if (firstNs) {
      const clause = findTightClauseContaining(effectiveSource, firstNs) ?? firstNs;
      claims.push({
        dim: "deliverables",
        status: "confirmed",
        title: `Deliverable scope: ${nsItems.slice(0, 3).join(", ")}`.slice(0, 64),
        statement: clause,
        partial: nsItems.length < 2 && !pageMatch,
        quote: clause.toLowerCase().includes(firstNs.toLowerCase()) ? clause : firstNs,
        vagueTerms: [],
        builderReads: "",
        clientMayExpect: "",
        reworkRisk: "",
      });
    }
  } else if (delivMatch) {
    claims.push({
      dim: "deliverables",
      status: "confirmed",
      title: `Primary deliverable: ${capitalize(delivMatch[1]!)}`,
      statement: `${capitalize(delivMatch[1]!)} explicitly requested; exact count unstated.`,
      partial: true,
      quote: delivMatch[0],
      vagueTerms: [],
      builderReads: "",
      clientMayExpect: "",
      reworkRisk: "",
    });
  }

  // 2. Features & Exclusions (multi-turn concrete extraction + "Needs ..." lists + out-of-scope support!)
  const featClause = getClause(["feature", "features"]);
  const outOfScopeClause = getClause(["out of scope"]);
  const needsFeatMatch = /\bneeds\s+([^.\n]{8,140})/i.exec(effectiveSource);
  const hasExplicitFeatures =
    Boolean(featClause) ||
    Boolean(needsFeatMatch) ||
    /\b(?:contact\s+form|faq\s+accordion|resend|api|pricing\s+toggle|gst\s+pdf\s+invoices?|multi-?currency|webhooks?|hmac-?sha256|upi\s*\+\s*card|booking\s+calendar|whatsapp\s+reminders|sitter\s+profiles)\b/i.test(
      effectiveSource
    );
  const hasNegatedScope =
    Boolean(outOfScopeClause) ||
    /\bno\s+cms\b|\bno\s+login\b|\bno\s+payments\b|\bno\s+mobile\s+app\b|\bno\s+ios\s+app\b|\bno\s+admin\b|\bno\s+loyalty\b|\bin\s+phase\s*2\b/i.test(
      effectiveSource
    );
  const loginPaymentsMatch =
    findNonNegatedMatch(effectiveSource, /\blogin\s*\+\s*payments\b|\bpayment(?:s)?\b/i) ??
    /(पेमेंट\s*गेटवे|पेमेंट|लॉगिन)/u.exec(effectiveSource);

  // Collect concrete multi-turn feature & exclusion phrases
  const concreteFeatPhrases: string[] = [];
  const featPatterns = [
    /\bstripe\s+only\b/i,
    /\bupi\s+payments?\s+via\s+razorpay\b/i,
    /\bsitter\s+profiles\b/i,
    /\bbooking\s+calendar\b/i,
    /\bwhatsapp\s+reminders\b/i,
    /\bgst\s+pdf\s+invoices?\b/i,
    /\bmulti-?currency\s*(?:usd\s*\/\s*inr|inr\s*\/\s*usd|[a-z]{3}\/[a-z]{3})?/i,
    /\bno\s+mobile\s+app\s+in\s+v1(?:,\s*web\s+only)?/i,
    /\bno\s+ios\s+app\s+needed\s+yet(?:,\s*just\s*mobile\s*web)?/i,
    /\btally\s+sync\s+in\s+phase\s*2(?:,\s*not\s+v1!?)?/i,
    /\bhmac-?sha256(?:\s+signature\s+verification)?/i,
    /\bidempotent\s+webhook\s+handlers?/i,
  ];
  for (const fp of featPatterns) {
    const m = fp.exec(effectiveSource);
    if (m?.[0]) concreteFeatPhrases.push(m[0].trim());
  }

  if (featClause && (hasNegatedScope || concreteFeatPhrases.length > 0 || !/\blogin\s*\+\s*payments\b/i.test(featClause))) {
    claims.push({
      dim: "features",
      status: "confirmed",
      title: hasNegatedScope ? "Explicit v1 features & exclusions" : "Explicit v1 features stated",
      statement: featClause,
      partial: false,
      quote: featClause,
      vagueTerms: [],
      builderReads: "",
      clientMayExpect: "",
      reworkRisk: "",
    });
  } else if (outOfScopeClause) {
    claims.push({
      dim: "features",
      status: "confirmed",
      title: "Explicit out-of-scope exclusions stated",
      statement: `Out of scope: ${outOfScopeClause}`,
      partial: false,
      quote: outOfScopeClause,
      vagueTerms: [],
      builderReads: "",
      clientMayExpect: "",
      reworkRisk: "",
    });
  } else if (needsFeatMatch && concreteFeatPhrases.length >= 2 && !gatewayChangedConflict) {
    claims.push({
      dim: "features",
      status: "confirmed",
      title: "Core v1 features & exclusions stated",
      statement: needsFeatMatch[1]!.trim(),
      partial: false,
      quote: needsFeatMatch[1]!.trim(),
      vagueTerms: [],
      builderReads: "",
      clientMayExpect: "",
      reworkRisk: "",
    });
  } else if (concreteFeatPhrases.length > 0 && !gatewayChangedConflict) {
    const firstFeat = concreteFeatPhrases[0]!;
    claims.push({
      dim: "features",
      status: "confirmed",
      title: "Concrete features & exclusions extracted",
      statement: concreteFeatPhrases.join(" · "),
      partial: concreteFeatPhrases.length < 2,
      quote: firstFeat,
      vagueTerms: [],
      builderReads: "",
      clientMayExpect: "",
      reworkRisk: "",
    });
  } else if (isMultiTurnWa && concreteFeatPhrases.length > 0) {
    // Still capture confirmed concrete features/exclusions from chat turns even when gateway conflict exists
    const nonGwFeat = concreteFeatPhrases.find((p) => !/^(?:stripe|razorpay)/i.test(p)) ?? concreteFeatPhrases[0]!;
    claims.push({
      dim: "features",
      status: "confirmed",
      title: "Extracted features & v1 exclusions",
      statement: concreteFeatPhrases.join(" · "),
      partial: true,
      quote: nonGwFeat,
      vagueTerms: [],
      builderReads: "",
      clientMayExpect: "",
      reworkRisk: "",
    });
  } else if (hasExplicitFeatures && hasNegatedScope) {
    const featAnchor = /\b(?:contact\s+form|faq\s+accordion|resend|api|pricing\s+toggle|no\s+mobile\s+app)\b/i.exec(
      effectiveSource
    );
    const featLine = featAnchor ? findTightClauseContaining(effectiveSource, featAnchor[0]) : null;
    if (featLine) {
      claims.push({
        dim: "features",
        status: "confirmed",
        title: "Explicit v1 features & exclusions",
        statement: featLine,
        partial: false,
        quote: featLine,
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
      builderReads: "Happy-path flow using default provider",
      clientMayExpect: "Production-grade auth, live payment KYC, webhooks, and refunds",
      reworkRisk: "High — unsettled integration decisions stall launch",
    });
  }

  // 3. Timeline (never blindly confirm an overridden date!)
  const timelineClause = getClause(["timeline"]);
  const dateMatch = DATE_PATTERN.exec(effectiveSource);
  const tempVague = vaguenessSpans.find(
    (v) =>
      v.category === "temporal" &&
      v.start >= (actualMarker ? actualMarker.index : 0)
  );
  const urgentRelMatch =
    findNonNegatedMatch(effectiveSource, URGENT_RELATIVE_TIMELINE_PATTERN) ??
    /(जल्दी|तुरंत|कल\s+तक)/u.exec(effectiveSource);

  if (timelineShiftedConflict) {
    claims.push({
      dim: "timeline",
      status: "unclear",
      title: `Deadline revised mid-thread: ${timelineShiftedConflict.firstDate} → ${timelineShiftedConflict.latestDate}`,
      statement: timelineShiftedConflict.desc,
      partial: true,
      quote: timelineShiftedConflict.latestDate,
      vagueTerms: [timelineShiftedConflict.firstDate],
      builderReads: `Targets ${timelineShiftedConflict.latestDate}`,
      clientMayExpect: `Could revert to ${timelineShiftedConflict.firstDate} without confirmation`,
      reworkRisk: "Blocker — conflicting dates across chat turns",
    });
  } else if (dateMatch && !/\bfriday\b.*(?:next\s+week)/i.test(effLower)) {
    const cleanTimeline =
      timelineClause && timelineClause.toLowerCase().includes(dateMatch[0].toLowerCase())
        ? timelineClause
        : findTightClauseContaining(effectiveSource, dateMatch[0]) ?? dateMatch[0];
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

  // 4. Ownership (named owners, Owner: label, Client/Team ownership, AND voice-note dependencies!)
  const ownerClause = getClause(["owner", "ownership"]);
  const ownMatch = OWNERSHIP_PATTERN.exec(effectiveSource);
  const namedOwnMatch = NAMED_OWNER_PATTERN.exec(effectiveSource);
  const voiceNoteMatch = VOICE_NOTE_DEPENDENCY_PATTERN.exec(effectiveSource);

  if (ownerClause) {
    const hasDeliveryDetails =
      /\b(?:figma|copy|brand|domain|vercel|hosting|credentials?|staging|assets?|by\s+\d|approv)/i.test(
        ownerClause
      );
    claims.push({
      dim: "ownership",
      status: "confirmed",
      title: hasDeliveryDetails ? "Project owner & asset handover stated" : "Owner named (assets TBC)",
      statement: ownerClause,
      partial: !hasDeliveryDetails,
      quote: ownerClause,
      vagueTerms: [],
      builderReads: "",
      clientMayExpect: "",
      reworkRisk: "",
    });
  } else if (ownMatch) {
    const cleanOwnQuote = ownMatch[0]
      .replace(/\s+(?:next\s+week|this\s+week|soon|asap|urgently|tomorrow|today|later)\b.*$/i, "")
      .trim();
    const hasFullOwnership = /\bdomain\b|\bvercel\b|\bhosting\b|\bstaging\b|\bcredentials?\b/i.test(
      cleanOwnQuote
    );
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
  } else if (namedOwnMatch) {
    const cleanNamed = namedOwnMatch[0].trim();
    const hasFullNamed = /\bcredentials?|staging|domain|hosting|figma|copy|api\s+keys?\b/i.test(
      cleanNamed
    );
    claims.push({
      dim: "ownership",
      status: "confirmed",
      title: hasFullNamed
        ? `Owner assigned: ${namedOwnMatch[1]}`
        : `Partial owner: ${namedOwnMatch[1]}`,
      statement: cleanNamed,
      partial: !hasFullNamed,
      quote: cleanNamed,
      vagueTerms: [],
      builderReads: "",
      clientMayExpect: "",
      reworkRisk: "",
    });
  }

  if (voiceNoteMatch) {
    const vnLine = findTightClauseContaining(effectiveSource, voiceNoteMatch[0]) ?? voiceNoteMatch[0];
    claims.push({
      dim: "ownership",
      status: "unclear",
      title: "Dependency buried in voice note",
      statement: `Asset or link referenced in audio (${vnLine}) — paste the actual URL/spec in text before kickoff.`,
      partial: true,
      quote: voiceNoteMatch[0],
      vagueTerms: [voiceNoteMatch[0]],
      builderReads: "Missing Figma/spec link until resent in text",
      clientMayExpect: "Team already received and reviewed the voice note link",
      reworkRisk: "High — inaccessible voice-note references cause silent misalignment",
    });
  }

  // 5. Constraints (Budget:, stack, Node.js 22, non-software budgets like ₹18L, absurd budget detection)
  const budgetClause = getClause(["budget"]);
  const constraintsClause = getClause(["constraint", "constraints", "stack"]);
  const budgetMatch = BUDGET_PATTERN.exec(effectiveSource);
  const stackMatch = STACK_PATTERN.exec(effectiveSource);
  const styleVague = vaguenessSpans.find(
    (v) =>
      (v.category === "aesthetic" || v.category === "analogy_trap" || v.category === "scope_quantifier") &&
      v.start >= (actualMarker ? actualMarker.index : 0)
  );

  if (budgetMatch && (stackMatch || budgetClause || isNonSoftware)) {
    const cleanC =
      (budgetClause && budgetClause.toLowerCase().includes(budgetMatch[0].toLowerCase())
        ? budgetClause
        : constraintsClause && constraintsClause.toLowerCase().includes(budgetMatch[0].toLowerCase())
          ? constraintsClause
          : findTightClauseContaining(effectiveSource, budgetMatch[0])) ?? budgetMatch[0];
    const extraStack =
      stackMatch && !cleanC.toLowerCase().includes(stackMatch[0].toLowerCase())
        ? ` · Stack: ${stackMatch[0]}`
        : "";
    claims.push({
      dim: "constraints",
      status: "confirmed",
      title: stackMatch
        ? `Tech & budget stated (${budgetMatch[0].trim()})`
        : `Budget stated (${budgetMatch[0].trim()})`,
      statement: `${cleanC}${extraStack}`,
      partial: false,
      quote: cleanC.toLowerCase().includes(budgetMatch[0].toLowerCase()) ? cleanC : budgetMatch[0],
      vagueTerms: [],
      builderReads: "",
      clientMayExpect: "",
      reworkRisk: "",
    });
  } else if (budgetMatch) {
    const cleanB = findTightClauseContaining(effectiveSource, budgetMatch[0]) ?? budgetMatch[0];
    claims.push({
      dim: "constraints",
      status: "confirmed",
      title: `Budget stated (${budgetMatch[0].trim()})`,
      statement: cleanB,
      partial: !isNonSoftware && !stackMatch && !/fixed|max|cap/i.test(budgetMatch[0]),
      quote: cleanB.toLowerCase().includes(budgetMatch[0].toLowerCase()) ? cleanB : budgetMatch[0],
      vagueTerms: [],
      builderReads: "",
      clientMayExpect: "",
      reworkRisk: "",
    });
  }
  if (styleVague) {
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
      builderReads: "Structured modern template",
      clientMayExpect: "Bespoke branded visual design matching unstated references",
      reworkRisk: "Medium — share 2 visual references before design starts",
    });
  }

  // 6. Definition of Done (`Done when:`, `Definition of Done:`, p99 latency, zero dropped events, Lighthouse mobile >= 90)
  const dodClause = getClause(["definition of done", "done when", "dod"]);
  const dodMatch = DOD_PATTERN.exec(effectiveSource);
  if (dodClause) {
    claims.push({
      dim: "definition_of_done",
      status: "confirmed",
      title: "Acceptance criteria & success metrics stated",
      statement: dodClause,
      partial: false,
      quote: dodClause,
      vagueTerms: [],
      builderReads: "",
      clientMayExpect: "",
      reworkRisk: "",
    });
  } else if (dodMatch) {
    const cleanD = findTightClauseContaining(effectiveSource, dodMatch[0]) ?? dodMatch[0];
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

  // (c) Absurd budget vs multi-platform/AI/admin scope conflict (e.g. ₹25k vs iOS + Android + admin + AI)
  if (budgetMatch) {
    const numVal = parseNumericBudgetValue(budgetMatch[0]);
    const isInr = /₹|rs\.?|inr/i.test(budgetMatch[0]);
    const isTinyBudget =
      numVal !== null && ((isInr && numVal <= 50_000) || (!isInr && numVal <= 1_000));
    if (isTinyBudget) {
      const heavyScopeMatch = findNonNegatedMatch(
        effectiveSource,
        /\b(?:ios\s*(?:\+|and|&)\s*android|android\s*(?:\+|and|&)\s*ios|(?:mobile\s+apps?|ios|android)[^.\n]{0,40}\b(?:admin|ai|marketplace|chatbot|dashboard))\b/i
      );
      if (heavyScopeMatch) {
        conflicts.push({
          title: "Budget severely under-funds stated scope",
          description: `Fixed budget “${budgetMatch[0].trim()}” cannot realistically deliver multi-platform/AI/admin scope (“${heavyScopeMatch[0].trim()}”).`,
          severity: "blocker",
          quoteA: budgetMatch[0].trim(),
          quoteB: heavyScopeMatch[0].trim(),
          linkedDimensions: ["constraints", "deliverables"],
          resolutionHint: "Either narrow v1 to a single core web MVP or raise budget to match multi-platform engineering.",
          builderReads: "Unfunded scope gap — cannot commit fixed delivery",
          clientMayExpect: "Production iOS + Android + admin + AI shipped inside micro-budget",
        });
      }
    }
  }

  // Surface extra vagueness questions (prioritized, category-matched, 100% linter-clean quick replies!)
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
    const opts = buildLinterCleanQuestionOptions(v);

    questions.push({
      priority: v.severity === "high" ? "high" : "medium",
      dim: opts.dimOverride ?? dim,
      question: v.clarifyingPrompt,
      whyItMatters: `Vague wording “${v.matchedText}” creates rework risk.`,
      optionA: opts.a,
      optionB: opts.b,
      optionC: opts.c,
      evidenceQuote: v.matchedText,
    });
  }

  // Detect prompt-injection attempt explicitly for honest reporting note
  const isPromptInjection = PROMPT_INJECTION_REGEX.test(lower);

  const title = isPromptInjection
    ? "Adversarial Request (Injection Blocked)"
    : extractConciseProjectTitle(rawSource, domain.label);

  return {
    title,
    detectedDomain: domain.label,
    claims,
    conflicts,
    questions,
  };
}

/**
 * Generates genuinely relevant, 100% vagueness-linter-clean (a)/(b)/(c) choices
 * tailored to the exact question category and wording.
 */
function buildLinterCleanQuestionOptions(v: VaguenessSpan): {
  a: string;
  b: string;
  c: string;
  dimOverride?: BriefDimension;
} {
  const promptLower = v.clarifyingPrompt.toLowerCase();
  const termLower = v.term.toLowerCase();

  // Budget terms ("tight budget", "budget tight", "affordable", "low cost", "cheap")
  if (/\b(?:budget|cost|price|fee|quote)\b/.test(promptLower) || /\bbudget\b|affordable|cheap|low cost/.test(termLower)) {
    return {
      a: "Under ₹50,000 / $600 (MVP slice)",
      b: "₹50,000–₹2,00,000 / $600–$2,500",
      c: "Above ₹2,00,000 / $2,500 (full v1)",
      dimOverride: "constraints",
    };
  }

  // Exact day next week
  if (/which exact day next week|day next week/i.test(promptLower)) {
    return {
      a: "Tuesday (staging link only)",
      b: "Thursday (full QA review)",
      c: "Friday (live launch date TBC)",
      dimOverride: "timeline",
    };
  }

  // Temporal / deadline questions
  if (v.category === "temporal") {
    return {
      a: "Target date within 7 business days (MVP)",
      b: "Target date within 2–3 weeks (full v1)",
      c: "Confirm exact calendar date via email",
      dimOverride: "timeline",
    };
  }

  // Action / feature breakdown questions ("list exact 3-5 user actions")
  if (/\b(?:user actions|features|workflow|flows|must work)\b/.test(promptLower)) {
    return {
      a: "Core happy-path v1 (no admin panel)",
      b: "Core flow + email alerts & exports",
      c: "Full workflow spec sent as bullet list",
      dimOverride: "features",
    };
  }

  // Scalability / throughput / concurrent users questions ("What expected concurrent users/records must v1 handle?")
  if (/\b(?:concurrent|users|records|traffic|load|rps|scalab|throughput)\b/.test(promptLower) || /\bscalab/.test(termLower)) {
    return {
      a: "Up to 500 concurrent users (single-region)",
      b: "500–5,000 concurrent users (cached + indexed)",
      c: ">5,000 concurrent users (load-tested autoscale)",
      dimOverride: "constraints",
    };
  }

  // Visual style / reference questions ("cool", "modern", "clean", "sleek")
  if (/\b(?:reference|visual style|brand|moodboard|look|feels|colors|fonts)\b/.test(promptLower)) {
    return {
      a: "Share 2 live reference links",
      b: "Follow existing brand kit & hex codes",
      c: "Use monochrome editorial token set",
      dimOverride: "constraints",
    };
  }

  // Generic scope / page count
  return {
    a: "3–4 named deliverables for v1",
    b: "5–8 named deliverables (revised quote)",
    c: "Send numbered item list before kickoff",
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

  const readiness = computeReadiness(fwResult.claims, fwResult.conflicts, {
    dependencyTraps: fwResult.dependencyTraps,
  });

  return {
    ...fwResult,
    readiness,
    vaguenessSpans,
  };
}

function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}
