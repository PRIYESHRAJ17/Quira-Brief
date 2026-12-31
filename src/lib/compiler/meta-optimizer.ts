import { z } from "zod";
import { containsUnmaskedSecret, maskPii } from "@/lib/firewall/pii-shield";
import { matchVerbatimSpan } from "@/lib/firewall/span-matcher";
import type { PromptModelFamily } from "./prompt-models";
import { escapeEmbeddedXmlTags } from "./xml-safety";

export const MetaOptimizeRequestSchema = z
  .object({
    compiledPrompt: z.string().min(20).max(40_000),
    rawSource: z.string().min(1).max(40_000),
    verifiedQuotes: z.array(z.string().max(1_000)).max(40).default([]),
    targetId: z.string().min(1).max(40),
    modelFamily: z
      .enum(["standard_chat", "reasoning", "deep_research", "coding_agent", "prompt_chain"])
      .default("standard_chat"),
    mode: z.enum(["strict", "discovery", "compact"]).default("strict"),
    isLockedStopMode: z.boolean().default(false),
    piiShieldEnabled: z.boolean().default(true),
    expectedResults: z.string().max(2_000).default(""),
    refinementInstruction: z.string().max(1_200).default(""),
    forceLocal: z.boolean().default(false),
  })
  .strict();

export type MetaOptimizeRequest = z.infer<typeof MetaOptimizeRequestSchema>;

export const MetaOptimizeOutputSchema = z.object({
  optimizedPrompt: z.string().min(20),
  changelog: z.array(z.string()).max(12).default([]),
  warnings: z.array(z.string()).max(8).default([]),
  preservedQuoteCount: z.number().int().min(0).default(0),
  estimatedScore: z.number().min(0).max(100).optional(),
});

export type MetaOptimizeOutput = z.infer<typeof MetaOptimizeOutputSchema>;

export type VerifierStatus = "verified" | "repaired" | "rejected_hallucination";

export interface VerifierOutcome {
  status: VerifierStatus;
  prompt: string;
  violations: string[];
  verifiedQuotesCount: number;
  droppedQuotesCount: number;
}

/**
 * Meta-literals commonly referenced as warnings/examples inside prompt rules.
 * Excluded from invented-claim alarms so instructions like "avoid 'modern' or 'TBD'" stay legal.
 */
const META_LITERAL_ALLOWLIST = new Set([
  "modern",
  "simple",
  "asap",
  "tbd",
  "tba",
  "todo",
  "quickly",
  "soon",
  "clean",
  "fast",
  "minimal",
  "nice",
  "affordable",
  "cheap",
  "insufficient confirmed evidence",
  "insufficient confirmed data",
  "to be confirmed",
  "pass",
  "needs_improvement",
  "fail",
  "assumption — needs approval",
  "prev_step_output",
]);

function extractStopGateSnippet(originalPrompt: string): string {
  const xmlStop = /<(hard_stop_gate|abstention_and_stop_rule)>[\s\S]*?<\/\1>/i.exec(originalPrompt);
  if (xmlStop) return xmlStop[0];
  const mdStop = /##\s*(?:HARD STOP|STOP — Do Not Code|Gate Status: BLOCKED)[\s\S]*?(?=\n##\s|$)/i.exec(
    originalPrompt
  );
  if (mdStop) return mdStop[0].trim();
  return `<hard_stop_gate>\n**HARD STOP — DO NOT ASSUME OR START FULL IMPLEMENTATION.**\nUnresolved blockers remain. Ask the client for written confirmation before inventing unstated scope.\n</hard_stop_gate>`;
}

/**
 * Verifies ANY AI-optimized prompt against the original raw source and zero-invention rules:
 * 1. Rejects immediately if raw unmasked secrets leak.
 * 2. Uses `matchVerbatimSpan()` on every `quote [start:end]: "..."` reference to block fabricated quotes.
 * 3. Repairs dropped HARD STOP gates when `isLockedStopMode === true`.
 * 4. Returns `"verified" | "repaired" | "rejected_hallucination"`.
 */
export function verifyOptimizedPrompt(params: {
  originalPrompt: string;
  candidatePrompt: string;
  rawSource: string;
  verifiedQuotes: string[];
  isLockedStopMode: boolean;
}): VerifierOutcome {
  const violations: string[] = [];
  let prompt = (params.candidatePrompt ?? "").trim();

  if (!prompt || prompt.length < 20) {
    return {
      status: "rejected_hallucination",
      prompt: params.originalPrompt,
      violations: ["Optimizer returned empty or truncated prompt."],
      verifiedQuotesCount: 0,
      droppedQuotesCount: 0,
    };
  }

  // 1. Secret leak hard rejection
  if (containsUnmaskedSecret(prompt)) {
    return {
      status: "rejected_hallucination",
      prompt: params.originalPrompt,
      violations: ["Unmasked API key/JWT/Bearer secret detected in optimized prompt."],
      verifiedQuotesCount: 0,
      droppedQuotesCount: 0,
    };
  }

  let repaired = false;
  let verifiedQuotesCount = 0;
  let droppedQuotesCount = 0;

  // 2. Verify every cited `quote [s:e]: "..."` span verbatim via matchVerbatimSpan
  const quoteCiteRegex = /—\s*quote\s*\[\d+:\d+\]:\s*"([^"]+)"/gi;
  const scrubbed = prompt.replace(quoteCiteRegex, (fullMatch, quotedText: string) => {
    const cleanQ = quotedText.trim();
    if (META_LITERAL_ALLOWLIST.has(cleanQ.toLowerCase())) {
      return fullMatch;
    }
    const hit = matchVerbatimSpan(params.rawSource, cleanQ);
    if (hit) {
      verifiedQuotesCount++;
      return `— quote [${hit.start}:${hit.end}]: "${hit.quote.replace(/[\r\n]+/g, " ")}"`;
    }
    droppedQuotesCount++;
    repaired = true;
    violations.push(`Removed fabricated/unverifiable quote citation: "${cleanQ.slice(0, 60)}"`);
    return `— [removed unverified quote]`;
  });
  prompt = scrubbed;

  // If too many quotes were fabricated relative to legitimate ones, reject outright
  if (droppedQuotesCount >= 2 || (droppedQuotesCount > 0 && verifiedQuotesCount === 0)) {
    return {
      status: "rejected_hallucination",
      prompt: params.originalPrompt,
      violations: [
        ...violations,
        "Optimizer fabricated source quotes — rejected and fell back safely.",
      ],
      verifiedQuotesCount,
      droppedQuotesCount,
    };
  }

  // 3. Ensure locked briefs preserve the HARD STOP gate
  if (params.isLockedStopMode) {
    const hasStop =
      /HARD STOP|STOP — Do Not Code|STOP-AND-ASK|BLOCKED \(|Insufficient confirmed|Ask the client.*questions|halt before/i.test(
        prompt
      );
    if (!hasStop) {
      const stopBlock = extractStopGateSnippet(params.originalPrompt);
      prompt = `${stopBlock}\n\n${prompt}`;
      repaired = true;
      violations.push("Restored missing HARD STOP gate stripped by optimizer.");
    }
  }

  // 4. Check core verified quotes weren't silently wiped out (warn/repair if all dropped)
  if (params.verifiedQuotes.length > 0 && verifiedQuotesCount === 0) {
    const missing = params.verifiedQuotes.filter(
      (q) => !q || !prompt.toLowerCase().includes(q.toLowerCase().slice(0, Math.min(24, q.length)))
    );
    if (missing.length === params.verifiedQuotes.length) {
      return {
        status: "rejected_hallucination",
        prompt: params.originalPrompt,
        violations: [
          ...violations,
          "Optimizer dropped ALL verified source quotes — rejected to protect grounding.",
        ],
        verifiedQuotesCount,
        droppedQuotesCount,
      };
    }
  }

  return {
    status: repaired ? "repaired" : "verified",
    prompt,
    violations,
    verifiedQuotesCount,
    droppedQuotesCount,
  };
}

export interface LocalOptimizeResult {
  optimizedPrompt: string;
  changelog: string[];
  warnings: string[];
  verifierStatus: VerifierStatus;
  violations: string[];
}

/**
 * Pure-TS instant Meta-Prompt Optimizer (<5 ms, 0 API quota).
 * Applies live-verified Perplexity / Anthropic / OpenAI / Feedough patterns:
 * - Static prefix / long-doc-first organization
 * - Native adaptive thinking warning (no `<thinking>` tags)
 * - Two-step quote grounding + post-draft retraction
 * - Feedough `Expected Results` & Conversational `Refinement Instruction` transformations
 */
export function runLocalMetaOptimizer(params: {
  compiledPrompt: string;
  rawSource: string;
  verifiedQuotes: string[];
  targetId: string;
  modelFamily: PromptModelFamily;
  mode: "strict" | "discovery" | "compact";
  isLockedStopMode: boolean;
  expectedResults?: string;
  refinementInstruction?: string;
}): LocalOptimizeResult {
  const changelog: string[] = [];
  const warnings: string[] = [];
  let text = params.compiledPrompt.trim();

  const ref = (params.refinementInstruction ?? "").trim();
  const exp = (params.expectedResults ?? "").trim();

  // Safe secret masking on user-supplied refinement/expected notes
  const safeExp = exp ? escapeEmbeddedXmlTags(maskPii(exp).maskedText) : "";
  const safeRef = ref ? escapeEmbeddedXmlTags(maskPii(ref).maskedText) : "";

  // 1. Tighten mode (~30% shorter) if requested
  if (/tighten|shorter|concise|−30%|-30%|trim|compact/i.test(safeRef)) {
    const beforeLen = text.length;
    text = text
      .split("\n")
      .filter((line, idx, arr) => {
        if (line.trim() === "" && arr[idx - 1]?.trim() === "") return false;
        if (/^<!--\s*Trimmed/.test(line.trim())) return false;
        return true;
      })
      .map((line) => line.replace(/[ \t]+$/g, ""))
      .join("\n")
      .replace(/\*(?:why:[^*]+)\*/gi, (m) => m.slice(0, 68) + (m.length > 68 ? ")*" : ""));
    if (text.length < beforeLen) {
      changelog.push("Tightened redundant whitespace and verbose rationale phrasing.");
    } else {
      changelog.push("Applied compact formatting pass without losing anchors or STOP gates.");
    }
  }

  // 2. Native adaptive thinking & post-draft retraction guards
  const extras: string[] = [];
  if (!/do not (?:output|emit).*<thinking>/i.test(text)) {
    extras.push(
      "- **Native Thinking Guard:** Do not output `<thinking>` tags when native adaptive thinking is enabled (prevents extraction refusals)."
    );
    changelog.push("Added native adaptive-thinking `<thinking>` tag guardrail.");
  }

  if (!/post-draft retraction|retract any claim/i.test(text)) {
    extras.push(
      "- **Two-Step Retraction Pass:** Extract exact supporting quotes before concluding; after drafting, remove any sentence lacking verified evidence and mark it `[]`."
    );
    changelog.push("Added Anthropic two-step quote grounding & post-draft retraction pass.");
  }

  // 3. Apply specific refinement directives deterministically
  if (/stricter|anti-guess|abstention|zero-invention/i.test(safeRef)) {
    extras.push(
      "- **Strict Abstention Contract:** For every unstated figure, deadline, owner, or vendor policy, respond literally with `Insufficient confirmed brief evidence — requires client sign-off.`"
    );
    changelog.push("Tightened strict abstention phrasing across unstated fields.");
  }

  if (/json/i.test(safeRef)) {
    extras.push(
      '- **JSON Output Contract:** Return strictly valid JSON with keys `{"verdict": string, "confirmed": string[], "blockers": string[], "risks": string[], "checks": string[]}`.'
    );
    changelog.push("Added strict JSON output schema requirement.");
  }

  if (/table|executive/i.test(safeRef)) {
    extras.push(
      "- **Executive Table Layout:** Open with a 2-sentence verdict, then present every trade-off as `| Option | Confirmed Basis | Risk / Blocker | Verification |`."
    );
    changelog.push("Added verdict-first executive Markdown trade-off table directive.");
  }

  if (/risk\s*register/i.test(safeRef)) {
    extras.push(
      "- **Risk Register Required:** Include a table `| Risk | Likelihood | Impact | Owner | Mitigation |` mapped strictly to unresolved blockers/traps above."
    );
    changelog.push("Added grounded Risk Register output section.");
  }

  if (/client|sign-?off|plain-?english/i.test(safeRef)) {
    extras.push(
      "- **Client Sign-Off Tone:** Use calm, jargon-free plain English ready for direct stakeholder approval via A/B/C choices."
    );
    changelog.push("Adjusted tone for calm client-ready sign-off communication.");
  }

  // 4. Separate Expected Results section (Feedough pattern) — strip prior blocks first to prevent duplicates
  const blocksToAppend: string[] = [];
  if (extras.length > 0) {
    text = text.replace(/\n*<post_draft_retraction>[\s\S]*?<\/post_draft_retraction>/gi, "").trim();
    blocksToAppend.push(
      `<post_draft_retraction>\n${extras.join("\n")}\n</post_draft_retraction>`
    );
  }

  if (safeExp) {
    text = text.replace(/\n*<expected_results>[\s\S]*?<\/expected_results>/gi, "").trim();
    blocksToAppend.push(`<expected_results>\n${safeExp}\n</expected_results>`);
    changelog.push("Attached dedicated `<expected_results>` target contract.");
  }

  if (safeRef) {
    text = text.replace(/\n*<refinement_directives>[\s\S]*?<\/refinement_directives>/gi, "").trim();
    blocksToAppend.push(
      `<refinement_directives>\nApply this refinement strictly without relaxing any quote anchor or STOP gate: ${safeRef}\n</refinement_directives>`
    );
    changelog.push("Applied custom refinement directive.");
  }

  if (params.modelFamily === "reasoning") {
    warnings.push("Reasoning model mode: avoided fluff persona and CoT nagging (zero-shot).");
  }

  const candidate =
    blocksToAppend.length > 0 ? `${text}\n\n${blocksToAppend.join("\n\n")}` : text;

  const verified = verifyOptimizedPrompt({
    originalPrompt: params.compiledPrompt,
    candidatePrompt: candidate,
    rawSource: params.rawSource,
    verifiedQuotes: params.verifiedQuotes,
    isLockedStopMode: params.isLockedStopMode,
  });

  if (verified.violations.length > 0) {
    warnings.push(...verified.violations);
  }

  return {
    optimizedPrompt: verified.prompt,
    changelog,
    warnings,
    verifierStatus: verified.status,
    violations: verified.violations,
  };
}
