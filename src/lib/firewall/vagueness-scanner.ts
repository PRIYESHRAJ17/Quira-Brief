import lexiconData from "@/data/vagueness-lexicon.json";
import type { VaguenessCategory, VaguenessSpan } from "./schema";

interface LexiconEntry {
  term: string;
  category: VaguenessCategory;
  severity: "high" | "medium";
  whyRisky: string;
  builderReads: string;
  clientMayExpect: string;
  reworkRisk: string;
  clarifyingPrompt: string;
}

const LEXICON: LexiconEntry[] = lexiconData as LexiconEntry[];

// Pre-compile longest-first word-boundary-safe regexes once at module load (<1 ms)
const COMPILED_ENTRIES = [...LEXICON]
  .sort((a, b) => b.term.length - a.term.length)
  .map((entry) => {
    const escaped = entry.term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const startsWithWord = /^[a-zA-Z0-9]/.test(entry.term);
    const endsWithWord = /[a-zA-Z0-9]$/.test(entry.term);
    const prefix = startsWithWord ? "(?<![a-zA-Z0-9])" : "";
    const suffix = endsWithWord ? "(?![a-zA-Z0-9])" : "";
    return {
      entry,
      regex: new RegExp(`${prefix}${escaped}${suffix}`, "gi"),
    };
  });

/**
 * Pure-TS lexical vagueness scanner (<1 ms).
 * Respects strict word boundaries so "clean" never matches "cleaning",
 * "fast" never matches "breakfast", and "simple" never matches "simplification".
 */
export function scanVagueness(rawSource: string): VaguenessSpan[] {
  if (!rawSource) return [];

  const candidates: VaguenessSpan[] = [];
  for (const { entry, regex } of COMPILED_ENTRIES) {
    regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(rawSource)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      if (isConversationalFalsePositive(entry.term, rawSource, start, end)) {
        continue;
      }
      candidates.push({
        id: `vague-${start}-${end}`,
        term: entry.term,
        matchedText: match[0],
        start,
        end,
        category: entry.category,
        severity: entry.severity,
        whyRisky: entry.whyRisky,
        mismatch: {
          builderReads: entry.builderReads,
          clientMayExpect: entry.clientMayExpect,
          reworkRisk: entry.reworkRisk,
        },
        clarifyingPrompt: entry.clarifyingPrompt,
      });
    }
  }

  // Keep longest non-overlapping matches, then sort chronologically by offset
  candidates.sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);

  const accepted: VaguenessSpan[] = [];
  for (const cand of candidates) {
    const overlaps = accepted.some((k) => cand.start < k.end && cand.end > k.start);
    if (!overlaps) {
      accepted.push(cand);
    }
  }

  accepted.sort((a, b) => a.start - b.start);
  return accepted;
}

/**
 * Suppresses conversational chat filler (e.g. "Okay cool", "sounds cool", "cool thanks",
 * standalone "cool!" turn) while keeping design descriptors like "cool website" or "make it cool".
 */
function isConversationalFalsePositive(
  term: string,
  rawSource: string,
  start: number,
  end: number
): boolean {
  const lowerTerm = term.toLowerCase();
  if (lowerTerm !== "cool") return false;

  const before = rawSource.slice(Math.max(0, start - 32), start);
  const after = rawSource.slice(end, Math.min(rawSource.length, end + 24));

  // Preceded by chat acknowledgement words: "okay cool", "ok cool", "yeah cool", "sounds cool", "got it, cool"
  if (/(?:^|[\s,.:;—–-])(?:okay|ok|oh|yeah|yep|yup|alright|sure|great|nice|got\s+it|sounds|that'?s|thats|looks)[,!\s]*$/i.test(before)) {
    return true;
  }

  // Standalone message/line/clause: "] Name: cool" or "\ncool!" or "cool, thanks" / "cool lets"
  const atStartOfTurn = /(?:^|\n|:\s*)$/.test(before);
  const followedByChatEnd = /^[\s,!.]*(?:$|[\n]|thanks|thx|got\s+it|let'?s|we'?ll|will\s+do|noted|done|perfect|awesome|bye)/i.test(after);
  if (atStartOfTurn && followedByChatEnd) {
    return true;
  }

  return false;
}

/**
 * Reused by the live "Silent-Assumption" Brief Linter (Superpower #7)
 * whenever the human edits Tab 2 (Strict Brief) or Tab 3 (Checklist).
 */
export function lintBriefText(text: string): Array<{
  term: string;
  category: VaguenessCategory;
  suggestion: string;
  start: number;
  end: number;
}> {
  if (!text || text.trim() === "" || text.trim().toLowerCase() === "to be confirmed") {
    return [];
  }
  return scanVagueness(text).map((v) => ({
    term: v.matchedText,
    category: v.category,
    suggestion: v.clarifyingPrompt,
    start: v.start,
    end: v.end,
  }));
}
