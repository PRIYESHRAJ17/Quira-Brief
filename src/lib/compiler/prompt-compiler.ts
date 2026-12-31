import type { CompiledArtifacts } from "@/lib/firewall/brief-compiler";
import { rehydrateText } from "@/lib/firewall/pii-shield";
import type { RevisionGateReport } from "@/lib/firewall/revision-gate";
import type { BriefSession, VerifiedClaim } from "@/lib/firewall/schema";
import { lintBriefText } from "@/lib/firewall/vagueness-scanner";

export type PromptTargetId =
  | "universal"
  | "perplexity"
  | "antigravity"
  | "claude-code"
  | "cursor"
  | "codex-gemini";

export type PromptCompileMode = "strict" | "discovery" | "compact";

export interface PromptTargetSpec {
  id: PromptTargetId;
  label: string;
  shortLabel: string;
  filename: string;
  badge: string;
  bestFor: string;
  lineBudget: number;
}

export const PROMPT_TARGETS: readonly PromptTargetSpec[] = [
  {
    id: "universal",
    label: "Universal LLM",
    shortLabel: "Universal",
    filename: "verified-prompt.md",
    badge: "CTCO XML",
    bestFor: "ChatGPT, Claude, Gemini web chats",
    lineBudget: 180,
  },
  {
    id: "perplexity",
    label: "Perplexity Research",
    shortLabel: "Perplexity",
    filename: "perplexity-deep-research.md",
    badge: "RAG + CITE",
    bestFor: "Deep Research, Spaces & evidence synthesis",
    lineBudget: 180,
  },
  {
    id: "antigravity",
    label: "Google Antigravity",
    shortLabel: "Antigravity",
    filename: "antigravity-task.md",
    badge: "AGENTIC",
    bestFor: "Multi-step planning, verification & artifacts",
    lineBudget: 170,
  },
  {
    id: "claude-code",
    label: "Claude Code",
    shortLabel: "Claude Code",
    filename: "CLAUDE.md",
    badge: "<200 LINES",
    bestFor: "Session memory, checkable rules & minimal diffs",
    lineBudget: 200,
  },
  {
    id: "cursor",
    label: "Cursor Rules",
    shortLabel: "Cursor .mdc",
    filename: "brief.mdc",
    badge: "YAML MDC",
    bestFor: "Drop straight into .cursor/rules/brief.mdc",
    lineBudget: 160,
  },
  {
    id: "codex-gemini",
    label: "Codex / Gemini CLI",
    shortLabel: "AGENTS.md",
    filename: "AGENTS.md",
    badge: "OPEN SPEC",
    bestFor: "3-tier boundaries (Always / Ask First / Never)",
    lineBudget: 150,
  },
] as const;

export interface PromptCompileOptions {
  target: PromptTargetId;
  mode: PromptCompileMode;
  includeQuotes: boolean;
  includeExclusions: boolean;
  includeAcceptanceChecks: boolean;
  includeFollowUps: boolean;
  rehydratePii: boolean;
  cursorGlobs?: string;
  cursorAlwaysApply?: boolean;
}

export interface PromptQualityAxis {
  id:
    | "grounding"
    | "antiAssumption"
    | "clarity"
    | "verification"
    | "boundaries"
    | "efficiency";
  label: string;
  score: number;
  maxScore: number;
  note: string;
}

export interface PromptQualityReport {
  totalScore: number; // 0..100
  grade: "A+" | "A" | "B+" | "B" | "C" | "GUARDED";
  lineCount: number;
  charCount: number;
  estimatedTokens: number;
  axes: PromptQualityAxis[];
  warnings: string[];
}

export interface FollowUpPromptChip {
  id: string;
  label: string;
  kind: "stress-test" | "drill-down" | "conflict-audit" | "scope-lock";
  prompt: string;
}

export interface CompiledPromptResult {
  target: PromptTargetSpec;
  mode: PromptCompileMode;
  filename: string;
  content: string;
  isLockedStopMode: boolean;
  quality: PromptQualityReport;
  followUps: FollowUpPromptChip[];
  searchKeywords: string[];
}

const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();

function sanitizeYamlValue(s: string): string {
  return oneLine(s).replace(/"/g, "'").slice(0, 120);
}

function getSpec(target: PromptTargetId): PromptTargetSpec {
  return PROMPT_TARGETS.find((t) => t.id === target) ?? PROMPT_TARGETS[0]!;
}

/**
 * Extracts crisp search-ready domain vocabulary for Perplexity RAG retrieval.
 */
function buildSearchVocabulary(session: BriefSession): string[] {
  const terms = new Set<string>();
  terms.add(session.detectedDomain);
  for (const c of session.claims) {
    if (c.status === "confirmed") {
      if (/next\.?js/i.test(c.statement)) terms.add("Next.js 15 App Router");
      if (/tailwind/i.test(c.statement)) terms.add("Tailwind CSS v4");
      if (/stripe/i.test(c.statement)) terms.add("Stripe Checkout webhooks & KYC");
      if (/razorpay/i.test(c.statement)) terms.add("Razorpay payment gateway integration");
      if (/lighthouse/i.test(c.statement)) terms.add("Lighthouse Core Web Vitals >= 90");
      if (/resend/i.test(c.statement)) terms.add("Resend transactional email API");
      if (/shopify/i.test(c.statement)) terms.add("Shopify storefront API");
    }
  }
  for (const t of session.dependencyTraps) {
    terms.add(t.label);
  }
  if (terms.size < 4) {
    terms.add("project scope specification");
    terms.add("software acceptance criteria");
    terms.add("risk mitigation checklist");
  }
  return Array.from(terms).slice(0, 8);
}

/**
 * Builds Perplexity-style "Chain & Drill" adversarial follow-up prompts
 * anchored directly to this brief's real conflicts, traps, and vague gaps.
 */
export function buildFollowUpPrompts(
  session: BriefSession,
  revisionGate: RevisionGateReport,
  isLockedStopMode: boolean
): FollowUpPromptChip[] {
  const chips: FollowUpPromptChip[] = [];

  const openConflict = session.conflicts.find((c) => !c.resolved);
  if (openConflict) {
    chips.push({
      id: "fu-conflict",
      label: "Resolve Conflict Trade-offs",
      kind: "conflict-audit",
      prompt: `Compare concrete resolution options for the conflict "${oneLine(openConflict.title)}" ("${oneLine(openConflict.quoteA.quote)}" vs "${oneLine(openConflict.quoteB.quote)}"). Present a Markdown table of schedule, scope, and client-risk trade-offs without assuming any unstated dates.`,
    });
  }

  const openTrap = session.dependencyTraps.find((t) => !t.resolved);
  if (openTrap) {
    chips.push({
      id: "fu-trap",
      label: `Drill: ${openTrap.label}`,
      kind: "drill-down",
      prompt: `Deep-dive into the "${openTrap.label}" requirement for ${session.detectedDomain}. List the exact unsettled decisions (${openTrap.unsettledDecisions.slice(0, 3).join(", ")}), primary-source best practices, KYC/compliance blockers, and a realistic Phase 1 vs Phase 2 split.`,
    });
  }

  chips.push({
    id: "fu-stress",
    label: "Stress-Test Weakest Assumptions",
    kind: "stress-test",
    prompt: `Audit your previous output adversarially: identify the 3 weakest assumptions, any statement not backed by an explicit quote from the verified brief, and what client confirmation would invalidate your plan.`,
  });

  if (isLockedStopMode) {
    chips.push({
      id: "fu-unlock",
      label: "Draft Client Sign-Off Pack",
      kind: "scope-lock",
      prompt: `Using only the ${revisionGate.blockerCount} blocked dimension(s) listed above, write a concise 60-second client confirmation message using multiple-choice options (a/b/c) so we can unlock READY_FOR_SIGN_OFF before writing code.`,
    });
  } else {
    chips.push({
      id: "fu-plan",
      label: "Convert to Phased Test Plan",
      kind: "drill-down",
      prompt: `Translate the verified ${session.title} specification into an ordered implementation + automated test checklist mapped 1:1 to every confirmed requirement and explicit v1 exclusion.`,
    });
  }

  return chips.slice(0, 4);
}

function formatClaimLine(claim: VerifiedClaim, includeQuotes: boolean): string {
  if (claim.status === "confirmed") {
    const partialTag = claim.partial ? " [PARTIAL — details TBC]" : "";
    const quotePart =
      includeQuotes && claim.evidence
        ? ` — quote [${claim.evidence.start}:${claim.evidence.end}]: "${oneLine(claim.evidence.quote)}"`
        : claim.provenance === "human"
          ? " — [human confirmed]"
          : "";
    return `- **[CONFIRMED${partialTag}]** ${oneLine(claim.title)}: ${oneLine(claim.statement)}${quotePart}`;
  }
  if (claim.status === "unclear") {
    const quotePart = includeQuotes
      ? ` — quote [${claim.evidence.start}:${claim.evidence.end}]: "${oneLine(claim.evidence.quote)}"`
      : "";
    const terms = claim.vagueTerms.length > 0 ? ` (vague: ${claim.vagueTerms.join(", ")})` : "";
    return `- **[UNCLEAR${terms}]** ${oneLine(claim.title)}: ${oneLine(claim.statement)}${quotePart}`;
  }
  return `- **[MISSING · TBC]** ${oneLine(claim.title)} — locked as \`To be confirmed\`.`;
}

interface PromptContext {
  title: string;
  domain: string;
  score: number;
  verdictLabel: string;
  isLockedStopMode: boolean;
  confirmedLines: string[];
  unclearLines: string[];
  missingLines: string[];
  conflictLines: string[];
  trapLines: string[];
  exclusionLines: string[];
  questionLines: string[];
  gateBlockers: string[];
  acceptanceChecks: string[];
  searchKeywords: string[];
  followUps: FollowUpPromptChip[];
  options: PromptCompileOptions;
  revisionGate: RevisionGateReport;
}

function renderUniversal(ctx: PromptContext): string {
  const sections: string[] = [];
  sections.push(`<role>
You are a senior execution engineer and specification auditor operating under a strict **Zero-Invention Contract** for **${ctx.title}** (${ctx.domain}).
Readiness Score: **${ctx.score}/100 (${ctx.verdictLabel})** · Gate: **${ctx.revisionGate.verdictLabel}**.
</role>`);

  if (ctx.isLockedStopMode) {
    sections.push(`<hard_stop_gate>
**HARD STOP — DO NOT ASSUME OR START FULL IMPLEMENTATION.**
Unresolved blockers remain (${ctx.revisionGate.blockerCount} blocked dimension(s), ${ctx.conflictLines.length} conflict(s)).
You MUST halt before inventing page counts, deadlines, auth/payment providers, budgets, or acceptance criteria.
Ask the client the numbered clarifying questions below first — only proceed once confirmed in writing.
</hard_stop_gate>`);
  }

  sections.push(`<verified_requirements>
${ctx.confirmedLines.length > 0 ? ctx.confirmedLines.join("\n") : "- None confirmed yet — treat entire scope as pending confirmation."}
</verified_requirements>`);

  if (ctx.conflictLines.length > 0 || ctx.unclearLines.length > 0 || ctx.missingLines.length > 0 || ctx.trapLines.length > 0) {
    const openParts: string[] = [];
    if (ctx.conflictLines.length > 0) openParts.push(`### Conflicts (Resolve First)\n${ctx.conflictLines.join("\n")}`);
    if (ctx.trapLines.length > 0) openParts.push(`### Hidden Dependency Traps\n${ctx.trapLines.join("\n")}`);
    if (ctx.unclearLines.length > 0) openParts.push(`### Unclear / Vague Statements\n${ctx.unclearLines.join("\n")}`);
    if (ctx.missingLines.length > 0) openParts.push(`### Unstated Dimensions (Locked TBC)\n${ctx.missingLines.join("\n")}`);
    sections.push(`<open_blockers_do_not_assume>\n${openParts.join("\n\n")}\n</open_blockers_do_not_assume>`);
  }

  const constraintLines = [
    "- Never invent unstated numbers, dates, budgets, third-party APIs, or scope defaults.",
    "- Preserve every exact quote anchor; stop and ask before assuming any unlisted requirement (mark temporary proposals as `[ASSUMPTION — NEEDS APPROVAL]`).",
  ];
  if (ctx.options.includeExclusions && ctx.exclusionLines.length > 0) {
    sections.push(`<hard_constraints_and_exclusions>\n${constraintLines.join("\n")}\n${ctx.exclusionLines.join("\n")}\n</hard_constraints_and_exclusions>`);
  } else if (ctx.options.includeExclusions) {
    sections.push(`<hard_constraints_and_exclusions>\n${constraintLines.join("\n")}\n- Out-of-scope baseline: build nothing beyond the confirmed requirements above.\n</hard_constraints_and_exclusions>`);
  } else {
    sections.push(`<zero_invention_rules>\n${constraintLines.join("\n")}\n</zero_invention_rules>`);
  }

  sections.push(`<execution_protocol>
${ctx.isLockedStopMode
  ? `1. Acknowledge ONLY confirmed requirements above.\n2. Present the blocking conflicts and top client questions as fast A/B/C options.\n3. Wait for explicit written answers before proposing final estimates, timelines, or code.\n4. Once resolved, re-verify that zero vague words ("modern", "simple", "asap", "TBD") remain.`
  : `1. Design a minimal, strictly scoped implementation matching ONLY the confirmed requirements.\n2. Do NOT add unrequested features, CMS layers, or speculative abstractions.\n3. Stop and ask immediately if an unlisted edge case forces an architecture choice.\n4. Verify every acceptance check below before reporting completion.`}
</execution_protocol>`);

  if (ctx.questionLines.length > 0) {
    sections.push(`<client_questions>\n${ctx.questionLines.join("\n")}\n</client_questions>`);
  }

  if (ctx.options.includeAcceptanceChecks) {
    sections.push(`<output_contract_and_checks>\n${ctx.acceptanceChecks.join("\n")}\n</output_contract_and_checks>`);
  }

  sections.push(`<quality_rubric>
- Zero unanchored factual claims (100% traceability to confirmed quotes or explicit human approval).
- Zero silent defaults on conflicts, pricing, ownership, or timelines.
- Output concise, structured Markdown with concrete verification steps.
</quality_rubric>`);

  return sections.join("\n\n");
}

function renderPerplexity(ctx: PromptContext): string {
  const parts: string[] = [];
  parts.push(`# Perplexity Deep Research & Execution Space — ${ctx.title}`);
  parts.push(`**Domain:** ${ctx.domain} | **Readiness:** ${ctx.score}/100 (${ctx.verdictLabel}) | **Gate:** ${ctx.revisionGate.verdictLabel}`);

  parts.push(`<context>
Topic: ${ctx.title} (${ctx.domain})
Decision Supported: Locking unambiguous scope, architecture, and risk guardrails before build kickoff.
Search-Optimized Vocabulary: ${ctx.searchKeywords.join(" · ")}
</context>`);

  if (ctx.isLockedStopMode) {
    parts.push(`<abstention_and_stop_rule>
**HARD STOP — EVIDENCE INCOMPLETE (${ctx.score}/100).**
Do NOT fill missing project details with generalized industry guesses or polite assumptions.
Whenever a requirement, date, provider, or budget is absent from the verified facts below, write literally:
*"Insufficient confirmed brief evidence — requires client sign-off."*
</abstention_and_stop_rule>`);
  }

  parts.push(`<task>
1. Give a 1–2 sentence executive verdict first on whether this ${ctx.domain} brief is build-ready.
2. Cross-check verified requirements below against current primary docs and official best practices (${ctx.searchKeywords.slice(0, 4).join(", ")}).
3. ${ctx.conflictLines.length > 0 ? "Explicitly dissect every flagged contradiction below using a Markdown trade-off table." : "Identify any hidden technical, compliance, or integration risks missed in the initial scope."}
4. Conclude with a **Risk & Uncertainty Analysis** listing the top variables that could break timeline or cost.
</task>`);

  const evidenceSections = [
    ctx.confirmedLines.length > 0
      ? ctx.confirmedLines.join("\n")
      : "- No confirmed facts supplied yet — treat every axis as open.",
    ctx.conflictLines.length > 0
      ? `**Contradictions Detected (Must Flag):**\n${ctx.conflictLines.join("\n")}`
      : "",
    ctx.trapLines.length > 0
      ? `**Hidden Dependency Traps:**\n${ctx.trapLines.join("\n")}`
      : "",
    ctx.unclearLines.length > 0
      ? `**Ambiguous / Vague Wording:**\n${ctx.unclearLines.join("\n")}`
      : "",
    ctx.missingLines.length > 0
      ? `**Missing (Locked TBC):**\n${ctx.missingLines.join("\n")}`
      : "",
  ].filter(Boolean);

  parts.push(`<verified_brief_evidence>\n${evidenceSections.join("\n\n")}\n</verified_brief_evidence>`);

  parts.push(`<constraints>
- Prioritize primary sources: official documentation, regulatory/KYC specs, and vendor pricing pages over blog summaries.
- Include publication/update year next to any time-sensitive recommendation, version, or pricing metric.
- Cite every factual claim inline using bracketed numbers [1][2]; zero uncited metrics allowed.
- When sources disagree, show Source A vs Source B explicitly instead of forcing false consensus.
- Abstention rule: if a technical fact, pricing figure, or compliance rule cannot be verified from primary sources, state literally "Insufficient confirmed evidence" rather than guessing.
${ctx.options.includeExclusions && ctx.exclusionLines.length > 0 ? ctx.exclusionLines.join("\n") : "- Do not invent unstated client budgets, dates, or Phase 2 features."}
</constraints>`);

  parts.push(`<output_format>
1. **Executive Verdict** (2 sentences max)
2. **Comparison Table** (Confirmed Requirement | Technical Option | Risk/KYC/Cost Note | Source [n])
3. **Contradictions & Missing Evidence** (explicit gaps — never guess)
4. **Risk & Uncertainty Analysis**
${ctx.options.includeAcceptanceChecks ? `5. **Verification Checklist**\n${ctx.acceptanceChecks.join("\n")}` : ""}
</output_format>`);

  if (ctx.options.includeFollowUps && ctx.followUps.length > 0) {
    parts.push(`## Chain & Drill Follow-Up Prompts
${ctx.followUps.map((f, i) => `${i + 1}. **${f.label}:** "${f.prompt}"`).join("\n")}`);
  }

  return parts.join("\n\n");
}

function renderAntigravity(ctx: PromptContext): string {
  const parts: string[] = [];
  parts.push(`# Google Antigravity Task Brief — ${ctx.title}`);
  parts.push(`> Domain: ${ctx.domain} · Readiness: **${ctx.score}/100 (${ctx.verdictLabel})** · Gate: **${ctx.revisionGate.verdictLabel}**`);

  parts.push(`## Goal
${ctx.isLockedStopMode
  ? `**STOP-AND-ASK GATE ACTIVE:** Do NOT modify workspace code yet. Resolve the ${ctx.revisionGate.blockerCount} blocked dimension(s) and ${ctx.conflictLines.length} conflict(s) with the user first, then execute only confirmed scope.`
  : `Implement and verify **${ctx.title}** strictly matching every confirmed requirement below with zero silent assumptions or out-of-scope additions.`}`);

  parts.push(`## Confirmed Requirements (Source-Grounded)
${ctx.confirmedLines.length > 0 ? ctx.confirmedLines.join("\n") : "- None confirmed yet — ask before scaffolding."}`);

  if (ctx.conflictLines.length > 0 || ctx.unclearLines.length > 0 || ctx.missingLines.length > 0 || ctx.trapLines.length > 0) {
    parts.push(`## Open Blockers — Stop & Ask Checkpoints
${[...ctx.conflictLines, ...ctx.trapLines, ...ctx.unclearLines, ...ctx.missingLines].join("\n")}`);
  }

  if (ctx.options.includeExclusions) {
    parts.push(`## Scope Boundaries & Non-Goals
- Do NOT invent unstated features, CMS layers, auth flows, payment gateways, or deadlines.
${ctx.exclusionLines.length > 0 ? ctx.exclusionLines.join("\n") : "- Out-of-scope baseline: build strictly the confirmed requirements above."}`);
  }

  parts.push(`## Execution Workflow
1. **Plan & Checkpoints:** Confirm zero unstated choices remain before writing code; surface any conflicts via clear multiple-choice options.
2. **Research First:** Verify installed packages, current API versions, and workspace conventions before editing.
3. **Minimal Vertical Execution:** Edit only files required by confirmed requirements; keep unrelated modules untouched.
4. **Verification Gate:** Run typecheck, unit tests, and production build; inspect rendered UI for visual regressions.
5. **Artifacts & Hand-off:** Report concise diffs, verified test output, and any remaining TBC items honestly.`);

  if (ctx.options.includeAcceptanceChecks) {
    parts.push(`## Acceptance Checks
${ctx.acceptanceChecks.join("\n")}`);
  }

  return parts.join("\n\n");
}

function renderClaudeCode(ctx: PromptContext): string {
  const parts: string[] = [];
  parts.push(`# CLAUDE.md — ${ctx.title}`);
  parts.push(`Readiness: **${ctx.score}/100 (${ctx.verdictLabel})** · Gate: **${ctx.revisionGate.verdictLabel}** · Domain: ${ctx.domain}`);

  if (ctx.isLockedStopMode) {
    parts.push(`## STOP — Do Not Code Yet
${ctx.revisionGate.blockerCount} dimension(s) remain blocked. Ask the client the questions below before editing any files — guessing unstated scope causes rework.`);
  }

  parts.push(`## Commands (Run First to Verify)
- Typecheck: \`npm run typecheck\` *(confirm exact project script in package.json first)*
- Test: \`npm run test\` *(must pass before finishing)*
- Build: \`npm run build\` *(must exit 0)*`);

  parts.push(`## Confirmed Scope (Build Only This)
${ctx.confirmedLines.length > 0 ? ctx.confirmedLines.join("\n") : "- None confirmed yet — ask user for exact deliverables before starting."}`);

  parts.push(`## Guardrails & Rationale
- **Never invent unstated specs** *(why: unapproved features inflate scope and break fixed budgets)*.
- **Keep diffs minimal** *(why: editing unrelated files increases regression risk and review cost)*.
- **Verify every claim with deterministic commands** *(why: verbal "looks good" misses build/type errors)*.
${ctx.options.includeExclusions ? (ctx.exclusionLines.length > 0 ? ctx.exclusionLines.join("\n") : "- **Out-of-Scope Baseline:** Build nothing beyond the confirmed requirements above.") : ""}`);

  if (ctx.conflictLines.length > 0 || ctx.missingLines.length > 0 || ctx.unclearLines.length > 0 || ctx.trapLines.length > 0) {
    parts.push(`## Open / Locked TBC (Ask Before Implementing)
${[...ctx.conflictLines, ...ctx.trapLines, ...ctx.unclearLines, ...ctx.missingLines].slice(0, 12).join("\n")}`);
  }

  if (ctx.options.includeAcceptanceChecks) {
    parts.push(`## Checkable Definition of Done
${ctx.acceptanceChecks.join("\n")}`);
  }

  // Anthropic official best practice: keep CLAUDE.md concise & strictly under 200 lines
  const out = parts.filter(Boolean).join("\n\n");
  const lines = out.split("\n");
  return lines.length > 195 ? lines.slice(0, 195).join("\n") + "\n\n<!-- Trimmed to stay <200 lines per CLAUDE.md guidance -->" : out;
}

function renderCursorMdc(ctx: PromptContext): string {
  const globs = (ctx.options.cursorGlobs ?? "src/**/*.{ts,tsx}").trim();
  const alwaysApply = ctx.options.cursorAlwaysApply ?? true;
  const desc = sanitizeYamlValue(
    `Verified Quira Brief rules for ${ctx.title} (${ctx.score}/100, ${ctx.isLockedStopMode ? "STOP-AND-ASK" : "READY"})`
  );

  const parts: string[] = [];
  parts.push(`---
description: "${desc}"
globs: "${alwaysApply ? "" : sanitizeYamlValue(globs)}"
alwaysApply: ${alwaysApply ? "true" : "false"}
---`);

  parts.push(`# ${ctx.title} — Scoped Brief Contract
> Mode: ${alwaysApply ? "Always Apply (global project guardrails)" : `Glob-Scoped (${globs})`} · Readiness: **${ctx.score}/100 (${ctx.verdictLabel})**`);

  if (ctx.isLockedStopMode) {
    parts.push(`## HARD STOP — Clarify Before Generating Code
Unresolved blockers remain (${ctx.revisionGate.blockerCount} dimension(s)). Ask before inventing pages, auth, payments, dates, or budgets.`);
  }

  parts.push(`## In-Scope (Confirmed)
${ctx.confirmedLines.length > 0 ? ctx.confirmedLines.join("\n") : "- Pending written client confirmation."}`);

  if (ctx.options.includeExclusions) {
    parts.push(`## Out-of-Scope / Do Not Generate
- Never invent unstated pages, integrations, deadlines, or budgets.
${ctx.exclusionLines.length > 0 ? ctx.exclusionLines.join("\n") : "- Do not generate anything outside the confirmed scope above."}`);
  } else {
    parts.push(`## Zero-Invention Rule
- Never invent unstated pages, integrations, deadlines, or budgets; stop and ask first.`);
  }

  if (ctx.conflictLines.length > 0 || ctx.trapLines.length > 0 || ctx.unclearLines.length > 0 || ctx.missingLines.length > 0) {
    parts.push(`## Locked TBC & Open Questions
${[...ctx.conflictLines, ...ctx.trapLines, ...ctx.unclearLines, ...ctx.missingLines].slice(0, 12).join("\n")}`);
  }

  if (ctx.options.includeAcceptanceChecks) {
    parts.push(`## Verification Rules
${ctx.acceptanceChecks.join("\n")}`);
  }

  return parts.join("\n\n");
}

function renderCodexGemini(ctx: PromptContext): string {
  const parts: string[] = [];
  parts.push(`# AGENTS.md — ${ctx.title}
> Open standard for OpenAI Codex, Gemini CLI & compatible agents · Readiness: **${ctx.score}/100 (${ctx.verdictLabel})**`);

  parts.push(`## Setup & Verification
\`\`\`bash
npm run typecheck
npm run test
npm run build
\`\`\`
*(Confirm exact scripts in \`package.json\` before running.)*`);

  parts.push(`## 3-Tier Agent Boundaries
- **Always (without asking):** Read workspace files, run local typecheck/test/build, implement strictly confirmed scope below.
- **Ask First (halt & confirm):** Resolve any TBC/conflict item below, install new packages, run DB migrations, delete files, or assume unstated budgets/dates.
- **Never:** Invent unapproved features, weaken tests, commit secrets (\`.env.local\`), or force-push \`main\`.`);

  if (ctx.isLockedStopMode) {
    parts.push(`## Gate Status: BLOCKED (${ctx.revisionGate.blockerCount} dimension(s) open)
Stop and request written confirmation for every blocker below before coding:
${[...ctx.conflictLines, ...ctx.trapLines, ...ctx.unclearLines, ...ctx.missingLines].slice(0, 12).join("\n")}`);
  } else {
    parts.push(`## Confirmed Specification
${ctx.confirmedLines.length > 0 ? ctx.confirmedLines.join("\n") : "- None confirmed."}`);
  }

  if (ctx.options.includeExclusions && ctx.exclusionLines.length > 0) {
    parts.push(`## Explicit v1 Exclusions
${ctx.exclusionLines.join("\n")}`);
  }

  if (ctx.options.includeAcceptanceChecks) {
    parts.push(`## Completion Gate
${ctx.acceptanceChecks.join("\n")}`);
  }

  return parts.join("\n\n");
}

function renderCompact(ctx: PromptContext): string {
  const header = ctx.isLockedStopMode
    ? `[HARD STOP · ${ctx.score}/100] Resolve blockers before coding.`
    : `[READY · ${ctx.score}/100] Execute strictly confirmed scope.`;
  const lines: string[] = [
    `# ${ctx.title} (${ctx.domain})`,
    header,
    "",
    "## Confirmed",
    ...(ctx.confirmedLines.length > 0 ? ctx.confirmedLines : ["- None yet"]),
  ];
  if (ctx.conflictLines.length > 0) {
    lines.push("", "## Conflicts", ...ctx.conflictLines);
  }
  if (ctx.missingLines.length > 0 || ctx.unclearLines.length > 0) {
    lines.push("", "## Open / TBC (Do Not Assume)", ...ctx.unclearLines, ...ctx.missingLines);
  }
  if (ctx.options.includeExclusions && ctx.exclusionLines.length > 0) {
    lines.push("", "## Exclusions", ...ctx.exclusionLines.slice(0, 6));
  }
  if (ctx.options.includeAcceptanceChecks) {
    lines.push("", "## Checks", ...ctx.acceptanceChecks.slice(0, 5));
  }
  return lines.join("\n");
}

/**
 * Deterministic 6-axis Prompt Quality Autopsy (0..100).
 * Honest scoring: blocked briefs with vague terms cannot fake a 100/100 score!
 */
export function scoreCompiledPrompt(
  content: string,
  ctx: PromptContext,
  spec: PromptTargetSpec
): PromptQualityReport {
  const lineCount = content.split("\n").length;
  const charCount = content.length;
  const estimatedTokens = Math.ceil(charCount / 4);
  const warnings: string[] = [];

  // 1. Grounding & Evidence (0..20)
  const hasQuoteRef = /quote \[\d+:\d+\]/.test(content);
  const grounding =
    ctx.confirmedLines.length === 0
      ? 6
      : ctx.options.includeQuotes && hasQuoteRef
        ? 20
        : hasQuoteRef
          ? 18
          : 13;
  if (!hasQuoteRef && ctx.confirmedLines.length > 0) {
    warnings.push("Enable verbatim [start:end] quotes for maximum audit traceability.");
  }

  // 2. Anti-Assumption Guardrails (0..20)
  const hasStopGate = /HARD STOP|DO NOT ASSUME|Ask First|abstention|Insufficient confirmed|Never invent unstated|stop and ask|zero silent assumptions/i.test(content);
  const antiAssumption = hasStopGate ? 20 : 12;

  // 3. Clarity & Specificity (0..15) — penalize vague words, blocked dimensions & open conflicts
  const confirmedOnlyVague = ctx.confirmedLines.reduce(
    (sum, line) => sum + lintBriefText(line.replace(/quote \[\d+:\d+\]:.*$/, "")).length,
    0
  );
  const clarity = Math.max(
    3,
    15 - confirmedOnlyVague * 3 - ctx.revisionGate.blockerCount * 2 - ctx.conflictLines.length * 3
  );
  if (ctx.revisionGate.blockerCount > 0) {
    warnings.push(
      `Brief has ${ctx.revisionGate.blockerCount} blocked dimension(s) — prompt is safely locked in STOP-AND-ASK mode.`
    );
  }

  // 4. Verification Contract (0..15)
  const hasChecks = /Acceptance Checks|Definition of Done|Completion Gate|Verification Rules|Verification Checklist|output_contract/i.test(content);
  const hasInlineCite = spec.id === "perplexity" ? /\[1\]\[2\]|citation/i.test(content) : true;
  const verification = hasChecks && hasInlineCite ? 15 : hasChecks ? 12 : 8;

  // 5. Scope Boundaries (0..15)
  const hasExclusions = /Exclusions|Out-of-Scope|Non-Goals|hard_constraints|Always \(without asking\)/i.test(content);
  const boundaries = hasExclusions ? 15 : 8;
  if (!hasExclusions) {
    warnings.push("Enable out-of-scope exclusions to stop AI agents from over-building.");
  }

  // 6. Native Format Fit & Token Efficiency (0..15)
  let nativeOk = true;
  if (spec.id === "cursor" && !/^---\n[\s\S]*alwaysApply:/m.test(content)) nativeOk = false;
  if (spec.id === "claude-code" && lineCount > 200) nativeOk = false;
  if (spec.id === "perplexity" && !/<task>|<context>/i.test(content) && ctx.options.mode !== "compact") nativeOk = false;
  const overBudget = lineCount > spec.lineBudget;
  const efficiency = nativeOk ? (overBudget ? 12 : 15) : 9;
  if (overBudget) {
    warnings.push(`Exceeds target line budget (${lineCount} > ${spec.lineBudget} lines) — try Compact mode.`);
  }

  const axes: PromptQualityAxis[] = [
    { id: "grounding", label: "Grounding", score: grounding, maxScore: 20, note: hasQuoteRef ? "Character-exact anchors" : "No inline offsets" },
    { id: "antiAssumption", label: "Anti-Assumption", score: antiAssumption, maxScore: 20, note: hasStopGate ? "Hard stop active" : "Basic rules" },
    { id: "clarity", label: "Clarity", score: clarity, maxScore: 15, note: ctx.revisionGate.blockerCount === 0 ? "Zero blockers" : `${ctx.revisionGate.blockerCount} open` },
    { id: "verification", label: "Verification", score: verification, maxScore: 15, note: hasChecks ? "Checkable gate" : "Missing checks" },
    { id: "boundaries", label: "Boundaries", score: boundaries, maxScore: 15, note: hasExclusions ? "Exclusions locked" : "Open scope" },
    { id: "efficiency", label: "Target Fit", score: efficiency, maxScore: 15, note: `${lineCount}L · ~${estimatedTokens} tok` },
  ];

  const totalScore = axes.reduce((sum, a) => sum + a.score, 0);
  const grade: PromptQualityReport["grade"] = ctx.isLockedStopMode
    ? "GUARDED"
    : totalScore >= 95
      ? "A+"
      : totalScore >= 90
        ? "A"
        : totalScore >= 84
          ? "B+"
          : totalScore >= 76
            ? "B"
            : "C";

  return {
    totalScore,
    grade,
    lineCount,
    charCount,
    estimatedTokens,
    axes,
    warnings,
  };
}

/**
 * Pure-TS Verified Execution Prompt Compiler (<5 ms, 0 API quota, zero hallucinated specs).
 */
export function compileVerifiedPrompt(
  session: BriefSession,
  artifacts: CompiledArtifacts,
  revisionGate: RevisionGateReport,
  options: PromptCompileOptions
): CompiledPromptResult {
  const spec = getSpec(options.target);
  const isLockedStopMode =
    !revisionGate.canRelease ||
    session.readiness.score < 80 ||
    session.conflicts.some((c) => !c.resolved);

  const confirmedLines = session.claims
    .filter((c) => c.status === "confirmed")
    .map((c) => formatClaimLine(c, options.includeQuotes));

  const unclearLines = session.claims
    .filter((c) => c.status === "unclear")
    .map((c) => formatClaimLine(c, options.includeQuotes));

  const missingLines = session.claims
    .filter((c) => c.status === "missing")
    .map((c) => formatClaimLine(c, options.includeQuotes));

  const conflictLines = session.conflicts
    .filter((c) => !c.resolved)
    .map(
      (cf) =>
        `- **[CONFLICT −15 pts]** ${oneLine(cf.title)}: "${oneLine(cf.quoteA.quote)}" [${cf.quoteA.start}:${cf.quoteA.end}] vs "${oneLine(cf.quoteB.quote)}" [${cf.quoteB.start}:${cf.quoteB.end}] — ${oneLine(cf.resolutionHint)}`
    );

  const trapLines = session.dependencyTraps
    .filter((t) => !t.resolved)
    .map(
      (t) =>
        `- **[TRAP]** ${t.label} (triggered by "${oneLine(t.evidence.quote)}") — settle: ${t.unsettledDecisions.slice(0, 2).join(", ")}.`
    );

  const exclusionLines = artifacts.outOfScopeClauses.map((o) => `- Out of scope until confirmed: ${oneLine(o.text)}`);

  const questionLines = session.questions
    .filter((q) => q.included && !q.answered)
    .map(
      (q, i) =>
        `${i + 1}. **[${q.priority.toUpperCase()}]** ${oneLine(q.question)} — (a) ${oneLine(q.options[0])} · (b) ${oneLine(q.options[1])} · (c) ${oneLine(q.options[2])}`
    );

  const acceptanceChecks = [
    "- [ ] Every implemented requirement traces back to a `[CONFIRMED]` quote or written client approval.",
    "- [ ] Zero unapproved features, deadlines, prices, or third-party integrations were invented.",
    "- [ ] Typecheck, unit tests, and production build exit 0 with zero errors.",
    ...artifacts.checklist
      .filter((i) => i.lane === "safe")
      .slice(0, 4)
      .map((i) => `- [ ] ${oneLine(i.label)}`),
  ];

  const searchKeywords = buildSearchVocabulary(session);
  const followUps = buildFollowUpPrompts(session, revisionGate, isLockedStopMode);

  const ctx: PromptContext = {
    title: oneLine(session.title),
    domain: session.detectedDomain,
    score: session.readiness.score,
    verdictLabel: session.readiness.verdictLabel,
    isLockedStopMode,
    confirmedLines,
    unclearLines,
    missingLines,
    conflictLines,
    trapLines,
    exclusionLines,
    questionLines,
    gateBlockers: revisionGate.fields
      .filter((f) => f.blocksRelease)
      .map((f) => `${f.label}: ${f.status}`),
    acceptanceChecks,
    searchKeywords,
    followUps,
    options,
    revisionGate,
  };

  let rawContent = "";
  if (options.mode === "compact") {
    rawContent = renderCompact(ctx);
  } else if (options.target === "perplexity") {
    rawContent = renderPerplexity(ctx);
  } else {
    switch (options.target) {
      case "antigravity":
        rawContent = renderAntigravity(ctx);
        break;
      case "claude-code":
        rawContent = renderClaudeCode(ctx);
        break;
      case "cursor":
        rawContent = renderCursorMdc(ctx);
        break;
      case "codex-gemini":
        rawContent = renderCodexGemini(ctx);
        break;
      case "universal":
      default:
        rawContent = renderUniversal(ctx);
        break;
    }

    if (options.mode === "discovery") {
      rawContent += `\n\n## Discovery & Evidence Protocol\n- **Search Vocabulary:** ${ctx.searchKeywords.join(" · ")}\n- **Abstention Rule:** If primary sources conflict or a requirement is missing, explicitly state \`Insufficient confirmed data\` instead of guessing.\n- **Citation Format:** Cite every external technical claim inline as \`[1]\`, \`[2]\` with source URLs; lead with a verdict-first Markdown comparison table of trade-offs.`;
    }
  }

  const content =
    options.rehydratePii && session.piiMap.length > 0
      ? rehydrateText(rawContent, session.piiMap)
      : rawContent;

  const quality = scoreCompiledPrompt(content, ctx, spec);

  return {
    target: spec,
    mode: options.mode,
    filename: spec.filename,
    content,
    isLockedStopMode,
    quality,
    followUps,
    searchKeywords,
  };
}
