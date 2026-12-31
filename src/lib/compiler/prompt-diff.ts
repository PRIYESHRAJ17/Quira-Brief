import type { BriefSession } from "@/lib/firewall/schema";

export type DiffLineKind = "same" | "add" | "del";

export interface DiffLine {
  kind: DiffLineKind;
  text: string;
  beforeNum?: number;
  afterNum?: number;
}

export interface PromptDiffResult {
  lines: DiffLine[];
  addedCount: number;
  removedCount: number;
  unchangedCount: number;
  beforeTokens: number;
  afterTokens: number;
  tokenDelta: number;
  truncated: boolean;
}

const MAX_LCS_CELLS = 120_000;

/**
 * Generates the realistic "naive prompt" a typical user pastes into ChatGPT/Perplexity
 * before Quira Brief's zero-invention audit and compiler upgrades.
 */
export function buildNaiveRequestPrompt(session: BriefSession): string {
  const sourceSnippet = session.maskedSource.trim();
  return [
    `Help me plan and build this project: ${session.title || "New project"}.`,
    "",
    sourceSnippet,
    "",
    "Give me a complete plan, timeline, tech stack, and code to get started right away.",
  ].join("\n");
}

/**
 * Pure-TS LCS line-level diff between two prompt versions.
 * Guards against O(N*M) blowup on huge prompts by gracefully degrading to head/tail summary.
 */
export function computeLineDiff(before: string, after: string): PromptDiffResult {
  const aLines = (before ?? "").replace(/\r\n/g, "\n").split("\n");
  const bLines = (after ?? "").replace(/\r\n/g, "\n").split("\n");
  const beforeTokens = Math.ceil((before ?? "").length / 4);
  const afterTokens = Math.ceil((after ?? "").length / 4);

  const n = aLines.length;
  const m = bLines.length;

  // Bounded LCS guard so browser UI always stays instant
  if (n * m > MAX_LCS_CELLS) {
    const bSet = new Set(bLines);
    const aSet = new Set(aLines);
    const lines: DiffLine[] = [];
    let added = 0;
    let removed = 0;
    let same = 0;
    for (let i = 0; i < Math.min(n, 200); i++) {
      const t = aLines[i]!;
      if (bSet.has(t)) {
        lines.push({ kind: "same", text: t, beforeNum: i + 1 });
        same++;
      } else {
        lines.push({ kind: "del", text: t, beforeNum: i + 1 });
        removed++;
      }
    }
    for (let j = 0; j < Math.min(m, 200); j++) {
      const t = bLines[j]!;
      if (!aSet.has(t)) {
        lines.push({ kind: "add", text: t, afterNum: j + 1 });
        added++;
      }
    }
    return {
      lines,
      addedCount: added,
      removedCount: removed,
      unchangedCount: same,
      beforeTokens,
      afterTokens,
      tokenDelta: afterTokens - beforeTokens,
      truncated: n > 200 || m > 200,
    };
  }

  // Standard DP table using Int32Array for speed and low memory
  const stride = m + 1;
  const dp = new Int32Array((n + 1) * stride);

  for (let i = n - 1; i >= 0; i--) {
    const row = i * stride;
    const nextRow = (i + 1) * stride;
    const aVal = aLines[i];
    for (let j = m - 1; j >= 0; j--) {
      if (aVal === bLines[j]) {
        dp[row + j] = dp[nextRow + j + 1]! + 1;
      } else {
        const down = dp[nextRow + j]!;
        const right = dp[row + j + 1]!;
        dp[row + j] = down >= right ? down : right;
      }
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let addedCount = 0;
  let removedCount = 0;
  let unchangedCount = 0;

  while (i < n && j < m) {
    if (aLines[i] === bLines[j]) {
      lines.push({ kind: "same", text: aLines[i]!, beforeNum: i + 1, afterNum: j + 1 });
      unchangedCount++;
      i++;
      j++;
    } else if (dp[(i + 1) * stride + j]! >= dp[i * stride + (j + 1)]!) {
      lines.push({ kind: "del", text: aLines[i]!, beforeNum: i + 1 });
      removedCount++;
      i++;
    } else {
      lines.push({ kind: "add", text: bLines[j]!, afterNum: j + 1 });
      addedCount++;
      j++;
    }
  }
  while (i < n) {
    lines.push({ kind: "del", text: aLines[i]!, beforeNum: i + 1 });
    removedCount++;
    i++;
  }
  while (j < m) {
    lines.push({ kind: "add", text: bLines[j]!, afterNum: j + 1 });
    addedCount++;
    j++;
  }

  return {
    lines,
    addedCount,
    removedCount,
    unchangedCount,
    beforeTokens,
    afterTokens,
    tokenDelta: afterTokens - beforeTokens,
    truncated: false,
  };
}
