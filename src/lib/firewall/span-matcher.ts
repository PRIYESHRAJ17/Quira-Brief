import type { SourceSpan } from "./schema";

export interface MatchOptions {
  turn?: 1 | 2;
  nearOffset?: number;
}

/**
 * Normalizes quotes, dashes, whitespace, and casing while maintaining
 * an exact character-index map back to the original un-normalized source string.
 */
function normalizeWithIndexMap(input: string): {
  norm: string;
  toOrigStart: number[];
  toOrigEnd: number[];
} {
  let norm = "";
  const toOrigStart: number[] = [];
  const toOrigEnd: number[] = [];
  let pendingSpaceStart = -1;
  let pendingSpaceEnd = -1;

  for (let i = 0; i < input.length; i++) {
    const rawCh = input[i]!;
    let ch = rawCh;

    if (rawCh === "“" || rawCh === "”" || rawCh === "„") ch = '"';
    else if (rawCh === "‘" || rawCh === "’" || rawCh === "`") ch = "'";
    else if (rawCh === "—" || rawCh === "–") ch = "-";

    if (/\s/.test(ch)) {
      if (norm.length > 0) {
        if (pendingSpaceStart === -1) pendingSpaceStart = i;
        pendingSpaceEnd = i + 1;
      }
      continue;
    }

    if (pendingSpaceStart !== -1) {
      norm += " ";
      toOrigStart.push(pendingSpaceStart);
      toOrigEnd.push(pendingSpaceEnd);
      pendingSpaceStart = -1;
      pendingSpaceEnd = -1;
    }

    norm += ch.toLowerCase();
    toOrigStart.push(i);
    toOrigEnd.push(i + 1);
  }

  return { norm, toOrigStart, toOrigEnd };
}

function normalizeQuery(input: string): string {
  return input
    .replace(/[“”„]/g, '"')
    .replace(/[‘’`]/g, "'")
    .replace(/[—–]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/^[.,;:!?()[\]]+|[.,;:!?()[\]]+$/g, "");
}

function stripMatchedOuterQuotes(input: string): string {
  const s = input.trim();
  if (s.length < 2) return s;
  const first = s[0];
  const last = s[s.length - 1];
  const pairs: Array<[string, string]> = [
    ['"', '"'],
    ["'", "'"],
    ["“", "”"],
    ["‘", "’"],
  ];
  for (const [open, close] of pairs) {
    if (first === open && last === close) {
      const inner = s.slice(1, -1);
      // Only unwrap if no earlier closing quote occurs inside (avoids breaking `"modern" dashboard "v1"`)
      if (!inner.includes(close)) {
        return inner.trim();
      }
    }
  }
  return s;
}

/**
 * 3-Tier Verbatim Quote-Verification Algorithm:
 * - Tier 1: Exact case-insensitive substring offset match (prefers nearOffset if duplicated).
 * - Tier 2: Whitespace / smart-quote / dash normalized match mapped back to exact original indices.
 * - Tier 3: Returns null (HARD REJECT — claim must NOT enter Confirmed).
 */
export function matchVerbatimSpan(
  rawSource: string,
  candidateQuote: string,
  options: MatchOptions = {}
): SourceSpan | null {
  const turn = options.turn ?? 1;
  const trimmedQuote = stripMatchedOuterQuotes(candidateQuote);

  if (!rawSource || trimmedQuote.length < 2) return null;

  // Tier 1: Exact case-insensitive substring match
  const lowerSrc = rawSource.toLowerCase();
  const lowerQ = trimmedQuote.toLowerCase();
  const allExactStarts: number[] = [];
  let fromIdx = 0;

  while (fromIdx <= lowerSrc.length - lowerQ.length) {
    const found = lowerSrc.indexOf(lowerQ, fromIdx);
    if (found === -1) break;
    allExactStarts.push(found);
    fromIdx = found + 1;
  }

  if (allExactStarts.length > 0) {
    let bestStart = allExactStarts[0]!;
    if (options.nearOffset !== undefined && allExactStarts.length > 1) {
      let bestDist = Math.abs(bestStart - options.nearOffset);
      for (const s of allExactStarts) {
        const dist = Math.abs(s - options.nearOffset);
        if (dist < bestDist) {
          bestDist = dist;
          bestStart = s;
        }
      }
    }
    const end = bestStart + trimmedQuote.length;
    return {
      quote: rawSource.slice(bestStart, end),
      start: bestStart,
      end,
      turn,
      matchTier: 1,
    };
  }

  // Tier 2: Normalized map-back match (handles WhatsApp newlines, smart quotes, dashes)
  const { norm, toOrigStart, toOrigEnd } = normalizeWithIndexMap(rawSource);
  const normQ = normalizeQuery(trimmedQuote);
  if (normQ.length < 2) return null;

  const normIdx = norm.indexOf(normQ);
  if (normIdx !== -1) {
    const endNormIdx = normIdx + normQ.length - 1;
    const origStart = toOrigStart[normIdx];
    const origEnd = toOrigEnd[endNormIdx];
    if (origStart !== undefined && origEnd !== undefined && origEnd > origStart) {
      return {
        quote: rawSource.slice(origStart, origEnd),
        start: origStart,
        end: origEnd,
        turn,
        matchTier: 2,
      };
    }
  }

  // Tier 3: Hard reject — no verbatim anchor exists in source text
  return null;
}
