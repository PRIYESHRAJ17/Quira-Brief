import { humanizePiiTokens } from "./pii-shield";
import { lintBriefText } from "./vagueness-scanner";
import {
  BRIEF_DIMENSIONS,
  DIMENSION_LABELS,
  type BriefSession,
  type ClientQuestion,
  type DeliverableChecklistItem,
  type OutOfScopeClause,
  type StrictBriefField,
} from "./schema";

export type QuestionChannel = "whatsapp" | "email" | "markdown";

export interface CompiledArtifacts {
  briefFields: StrictBriefField[];
  checklist: DeliverableChecklistItem[];
  outOfScopeClauses: OutOfScopeClause[];
  readTimeSeconds: number;
}

/**
 * Compiles all synchronized brief artifacts strictly from verified state:
 * - Tab 2: Editable Strict Brief (confirmed only; unresolved fields locked as "To be confirmed")
 * - Tab 3: Separated Deliverables Checklist (Safe to Scope Now vs Blocked Pending Answer)
 * - Auto-Synced Out-of-Scope / Pending Confirmation Guardrails
 */
export function compileBriefArtifacts(session: BriefSession): CompiledArtifacts {
  const briefFields: StrictBriefField[] = BRIEF_DIMENSIONS.map((dim) => {
    const edited = session.briefEdits[dim];
    const dimClaims = session.claims.filter((c) => c.dim === dim);
    const confirmed = dimClaims.find((c) => c.status === "confirmed");
    const hasUnresolvedConflict = session.conflicts.some(
      (c) => !c.resolved && c.linkedDimensions.includes(dim)
    );

    if (edited !== undefined && edited.trim().length > 0) {
      const isTbc = edited.trim().toLowerCase().startsWith("to be confirmed");
      return {
        dim,
        label: DIMENSION_LABELS[dim],
        value: edited,
        isLockedTbc: isTbc,
        provenance: isTbc ? "missing" : "human",
        editedByUser: true,
      };
    }

    if (confirmed && !hasUnresolvedConflict) {
      const suffix = confirmed.partial ? " (partial — details TBC)" : "";
      return {
        dim,
        label: DIMENSION_LABELS[dim],
        value: `${confirmed.statement}${suffix}`,
        isLockedTbc: false,
        provenance: confirmed.provenance,
        evidenceQuote: confirmed.evidence?.quote,
      };
    }

    if (hasUnresolvedConflict) {
      return {
        dim,
        label: DIMENSION_LABELS[dim],
        value: "To be confirmed (unresolved conflict)",
        isLockedTbc: true,
        provenance: "missing",
      };
    }

    return {
      dim,
      label: DIMENSION_LABELS[dim],
      value: "To be confirmed",
      isLockedTbc: true,
      provenance: "missing",
    };
  });

  const checklist: DeliverableChecklistItem[] = [];

  // Safe lane: confirmed deliverables/features/DoD items only — exclude vague, partial-ownership, or unsplit bundle claims
  for (const c of session.claims) {
    if (c.status === "confirmed") {
      const hasVagueOrBundle =
        lintBriefText(c.title).length > 0 ||
        /\blogin\s*\+\s*payments\b/i.test(`${c.title} ${c.statement}`);
      const isPartialOwnership = c.dim === "ownership" && Boolean(c.partial);
      if (hasVagueOrBundle || isPartialOwnership) {
        const id = `chk-blk-${c.id}`;
        checklist.push({
          id,
          dim: c.dim,
          label: c.title,
          lane: "blocked",
          provenance: c.provenance,
          evidenceQuote: c.evidence?.quote,
          reason: hasVagueOrBundle
            ? "Contains vague wording or unsplit feature bundle — confirm concrete breakdown before scoping."
            : "Ownership is only partially stated — confirm remaining asset/hosting owners before kickoff.",
          checked: false,
          linkedId: c.id,
        });
        continue;
      }
      const id = `chk-safe-${c.id}`;
      checklist.push({
        id,
        dim: c.dim,
        label: c.title,
        lane: "safe",
        provenance: c.provenance,
        evidenceQuote: c.evidence?.quote,
        checked: Boolean(session.checklistOverrides[id]),
        linkedId: c.id,
      });
    }
  }

  // Blocked lane: unresolved conflicts, traps, unclear & missing items
  for (const cf of session.conflicts) {
    if (!cf.resolved) {
      const id = `chk-blk-${cf.id}`;
      checklist.push({
        id,
        dim: cf.linkedDimensions[0] ?? "timeline",
        label: `Resolve conflict: ${cf.title}`,
        lane: "blocked",
        provenance: "rule",
        evidenceQuote: `${cf.quoteA.quote} vs ${cf.quoteB.quote}`,
        reason: cf.resolutionHint,
        checked: false,
        linkedId: cf.id,
      });
    }
  }

  const seenBlockedTrapKeys = new Set<string>();
  for (const trap of session.dependencyTraps) {
    if (!trap.resolved) {
      const key = `${trap.dim}:${trap.evidence.quote.toLowerCase().trim()}`;
      seenBlockedTrapKeys.add(key);
      const id = `chk-blk-${trap.id}`;
      const detailRaw = (trap.unsettledDecisions[0] ?? "scope TBC").replace(/^\((.*)\)$/, "$1");
      checklist.push({
        id,
        dim: trap.dim,
        label: `${trap.label} — ${detailRaw}`,
        lane: "blocked",
        provenance: "rule",
        evidenceQuote: trap.evidence.quote,
        reason: trap.mismatch.reworkRisk,
        checked: false,
        linkedId: trap.id,
      });
    }
  }

  for (const c of session.claims) {
    if (c.status === "unclear" || c.status === "missing") {
      // Deduplicate bundle/unclear cards that reference the exact same unresolved scope as an open trap
      if (c.status === "unclear") {
        const quoteLower = c.evidence.quote.toLowerCase().trim();
        const coveredByTrap =
          seenBlockedTrapKeys.has(`${c.dim}:${quoteLower}`) ||
          session.dependencyTraps.some(
            (t) =>
              !t.resolved &&
              t.dim === c.dim &&
              (quoteLower.includes(t.evidence.quote.toLowerCase()) ||
                t.evidence.quote.toLowerCase().includes(quoteLower)) &&
              /\b(?:login|payments?|checkout|admin|dashboard)\b/i.test(quoteLower)
          );
        if (coveredByTrap) continue;
      }
      const id = `chk-blk-${c.id}`;
      checklist.push({
        id,
        dim: c.dim,
        label: c.title,
        lane: "blocked",
        provenance: "rule",
        evidenceQuote: c.status === "unclear" ? c.evidence.quote : undefined,
        reason:
          c.status === "unclear"
            ? c.downgradeReason ?? `Clarify vague wording: ${c.vagueTerms.join(", ")}`
            : "Unstated in source — locked as To be confirmed",
        checked: false,
        linkedId: c.id,
      });
    }
  }

  // Auto-synced Out-of-Scope / Pending Confirmation Guardrails
  const outOfScopeClauses: OutOfScopeClause[] = [];

  for (const cf of session.conflicts) {
    if (!cf.resolved) {
      outOfScopeClauses.push({
        id: `oos-${cf.id}`,
        dim: cf.linkedDimensions[0] ?? "timeline",
        text: `Timeline commitment pending resolution of “${cf.quoteA.quote}” vs “${cf.quoteB.quote}”.`,
        source: "conflict",
        linkedId: cf.id,
      });
    }
  }

  for (const trap of session.dependencyTraps) {
    if (!trap.resolved) {
      outOfScopeClauses.push({
        id: `oos-${trap.id}`,
        dim: trap.dim,
        text: `Not included until confirmed: ${trap.label} specifics (${trap.unsettledDecisions.slice(0, 2).join(", ")}).`,
        source: "dependency",
        linkedId: trap.id,
      });
    }
  }

  for (const c of session.claims) {
    if (c.status === "missing") {
      const label = DIMENSION_LABELS[c.dim];
      const phrase =
        c.dim === "deliverables"
          ? "Deliverables excluded from fixed scope until confirmed in writing."
          : `${label} items excluded from fixed scope until confirmed in writing.`;
      outOfScopeClauses.push({
        id: `oos-${c.id}`,
        dim: c.dim,
        text: phrase,
        source: "missing",
        linkedId: c.id,
      });
    } else if (c.status === "unclear") {
      outOfScopeClauses.push({
        id: `oos-${c.id}`,
        dim: c.dim,
        text: `Subjective requirement “${c.evidence.quote}” requires concrete reference or metric before sign-off.`,
        source: "unclear",
        linkedId: c.id,
      });
    }
  }

  const includedQs = session.questions.filter((q) => q.included && !q.answered);
  const words = includedQs.reduce(
    (sum, q) => sum + q.question.split(/\s+/).length + q.options.join(" ").split(/\s+/).length,
    18
  );
  const readTimeSeconds = Math.max(15, Math.ceil((words / 180) * 60));

  return {
    briefFields,
    checklist,
    outOfScopeClauses,
    readTimeSeconds,
  };
}

function oneLine(text: string): string {
  return text.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
}

export function formatBriefAsMarkdown(
  session: BriefSession,
  artifacts: CompiledArtifacts,
  clientSafe = false
): string {
  const safeTitle = oneLine(session.title);
  const lines: string[] = [];
  if (clientSafe) {
    lines.push(`# Project Clarification Brief — ${safeTitle}`);
    lines.push("");
    lines.push("Thank you for sharing the request. To ensure we build exactly what you expect, here is what we have confirmed so far and what needs a quick confirmation before kickoff:");
    lines.push("");
  } else {
    lines.push(`# ${safeTitle} — Quira Brief`);
    lines.push(`> Readiness: ${session.readiness.score}/100 (${session.readiness.verdictLabel}) · Engine: ${session.audit.engine}`);
    lines.push("");
  }

  lines.push("## Project Summary");
  for (const field of artifacts.briefFields) {
    const val = oneLine(field.value);
    const quote = field.evidenceQuote ? oneLine(field.evidenceQuote) : "";
    const tag = field.isLockedTbc
      ? "To be confirmed"
      : quote && !clientSafe
        ? `${val} *(quote: "${quote}")*`
        : val;
    lines.push(`- **${field.label}:** ${tag}`);
  }

  if (artifacts.outOfScopeClauses.length > 0) {
    lines.push("");
    lines.push(
      clientSafe
        ? "## Pending Confirmation (Before Kickoff)"
        : "## Out-of-Scope / Pending Client Confirmation Guardrails"
    );
    for (const clause of artifacts.outOfScopeClauses) {
      lines.push(`- ${oneLine(clause.text)}`);
    }
  }

  const pendingQs = session.questions.filter((q) => q.included && !q.answered);
  if (clientSafe && pendingQs.length > 0) {
    lines.push("");
    lines.push("## Quick Questions to Lock Scope");
    pendingQs.forEach((q, idx) => {
      lines.push(`${idx + 1}. **${oneLine(q.question)}**`);
      lines.push(
        `   (a) ${oneLine(q.options[0])} · (b) ${oneLine(q.options[1])} · (c) ${oneLine(q.options[2])}`
      );
    });
  }

  return lines.join("\n");
}

export function formatChecklistAsMarkdown(checklist: DeliverableChecklistItem[]): string {
  const safe = checklist.filter((i) => i.lane === "safe");
  const blocked = checklist.filter((i) => i.lane === "blocked");
  const lines: string[] = ["## Deliverables Checklist", "", "### Safe to Scope Now"];
  if (safe.length === 0) lines.push("- (No fully confirmed deliverables yet)");
  for (const item of safe) {
    lines.push(
      `- [${item.checked ? "x" : " "}] ${humanizePiiTokens(item.label)}${item.evidenceQuote ? ` ("${humanizePiiTokens(item.evidenceQuote)}")` : ""}`
    );
  }
  lines.push("", "### Blocked Pending Client Answer");
  if (blocked.length === 0) lines.push("- (All items cleared)");
  for (const item of blocked) {
    lines.push(`- [ ] [BLOCKED] ${humanizePiiTokens(item.label)}`);
  }
  return lines.join("\n");
}

export function extractClientNameFromSession(session: BriefSession): string | null {
  const firstMsg = session.threadMessages[0];
  if (firstMsg && firstMsg.sender && firstMsg.sender !== "Client Request" && firstMsg.sender !== "Client Email") {
    const rawSender = firstMsg.sender.trim();
    // If sender is an email like priya.sharma@novacart.in -> Priya
    if (rawSender.includes("@")) {
      const local = rawSender.split("@")[0] ?? "";
      const firstPart = local.split(/[._-]/)[0] ?? "";
      if (firstPart.length >= 2 && /^[a-zA-Z]+$/.test(firstPart)) {
        return firstPart.charAt(0).toUpperCase() + firstPart.slice(1).toLowerCase();
      }
    } else {
      const nameToken = rawSender.split(/\s+/)[0] ?? "";
      if (nameToken.length >= 2 && /^[a-zA-Z]+$/.test(nameToken)) {
        return nameToken.charAt(0).toUpperCase() + nameToken.slice(1);
      }
    }
  }
  const fromMatch = /^From:\s*([^\n<]+)/im.exec(session.rawSource);
  if (fromMatch?.[1]) {
    const val = fromMatch[1].trim();
    if (val.includes("@")) {
      const local = val.split("@")[0] ?? "";
      const firstPart = local.split(/[._-]/)[0] ?? "";
      if (firstPart.length >= 2 && /^[a-zA-Z]+$/.test(firstPart)) {
        return firstPart.charAt(0).toUpperCase() + firstPart.slice(1).toLowerCase();
      }
    } else {
      const nameToken = val.split(/\s+/)[0] ?? "";
      if (nameToken.length >= 2 && /^[a-zA-Z]+$/.test(nameToken)) {
        return nameToken;
      }
    }
  }
  return null;
}

export function formatQuestionsForChannel(
  questions: ClientQuestion[],
  channel: QuestionChannel,
  projectTitle = "your project",
  clientName?: string | null,
  confirmedFields?: StrictBriefField[]
): string {
  const active = questions.filter((q) => q.included && !q.answered);
  const safeName = clientName?.trim() ? clientName.trim() : "";

  if (active.length === 0) {
    const excludedOpen = questions.filter((q) => !q.included && !q.answered);
    if (excludedOpen.length > 0) {
      const hint = `No open questions are selected for this message (${excludedOpen.length} excluded). Re-check any item above to include it.`;
      if (channel === "email") {
        return `Subject: Scope follow-up for ${projectTitle}\n\n${safeName ? `Hi ${safeName},` : "Hi team,"}\n\n${hint}`;
      }
      if (channel === "markdown") {
        return `### Scope Follow-Up — ${projectTitle}\n\n_${hint}_`;
      }
      return hint;
    }

    const confirmedLines = (confirmedFields ?? [])
      .filter((f) => !f.isLockedTbc && f.value.trim().length > 0)
      .map((f) => ({
        label: f.label,
        value: humanizePiiTokens(
          f.value
            .replace(/\s*\(partial\s*[—–-]\s*details\s+TBC\)/gi, "")
            .replace(/\s+/g, " ")
            .trim()
        ),
      }));
    const openTbcLabels = (confirmedFields ?? [])
      .filter((f) => f.isLockedTbc)
      .map((f) => f.label);

    if (channel === "whatsapp") {
      const greet = safeName ? `Hey ${safeName}!` : "Hey!";
      if (confirmedLines.length === 0) {
        return `${greet} All key scope questions for ${projectTitle} are confirmed — ready to kick off!`;
      }
      const bullets = confirmedLines.map((l) => `✓ *${l.label}:* ${l.value}`).join("\n");
      const tbcNote =
        openTbcLabels.length > 0
          ? `\n\n_Still pending details for: ${openTbcLabels.join(", ")}._`
          : "";
      return `${greet} All open questions for ${projectTitle} are answered. Quick kickoff summary:\n\n${bullets}${tbcNote}\n\nReply "Confirmed" to lock this and begin!`;
    }

    if (channel === "email") {
      const salutation = safeName ? `Hi ${safeName},` : "Hi team,";
      const subject = `Subject: Scope confirmed & kickoff summary — ${projectTitle}`;
      if (confirmedLines.length === 0) {
        return `${subject}\n\n${salutation}\n\nAll key scope questions for ${projectTitle} are now confirmed and we're ready to kick off.\n\nBest regards,\nThe Delivery Team`;
      }
      const bullets = confirmedLines.map((l) => `- ${l.label}: ${l.value}`).join("\n");
      const tbcNote =
        openTbcLabels.length > 0
          ? `\n\nStill pending details for: ${openTbcLabels.join(", ")}.`
          : "";
      return `${subject}\n\n${salutation}\n\nAll open questions for ${projectTitle} are now answered. Here is our current kickoff summary:\n\n${bullets}${tbcNote}\n\nPlease reply if anything needs adjustment before we begin work.\n\nBest regards,\nThe Delivery Team`;
    }

    // Markdown kickoff summary
    const mdHeader = `### Scope Summary — ${projectTitle}\n\nAll open questions are answered:`;
    if (confirmedLines.length === 0) {
      return mdHeader;
    }
    const mdBullets = confirmedLines.map((l) => `- **${l.label}:** ${l.value}`).join("\n");
    const mdTbc =
      openTbcLabels.length > 0
        ? `\n\n> Pending confirmation for: ${openTbcLabels.join(", ")}.`
        : "";
    return `${mdHeader}\n\n${mdBullets}${mdTbc}`;
  }

  if (channel === "whatsapp") {
    const greet = safeName ? `Hey ${safeName}!` : "Hey!";
    const header = `${greet} To lock scope cleanly before we start ${projectTitle}, quick replies like "1A, 2B, 3A" work great:`;
    const body = active
      .map(
        (q, i) =>
          `\n${i + 1}. ${q.question}\n   (a) ${q.options[0]}\n   (b) ${q.options[1]}\n   (c) ${q.options[2]}`
      )
      .join("\n");
    return `${header}\n${body}`;
  }

  if (channel === "email") {
    const salutation = safeName ? `Hi ${safeName},` : "Hi team,";
    const subject = `Subject: Quick scope confirmation for ${projectTitle}`;
    const intro = `${salutation}\n\nThanks for sending over the details for ${projectTitle}. Before we lock timelines and begin work, could you reply briefly (e.g. "1A, 2B") to confirm the points below?\n`;
    const body = active
      .map(
        (q, i) =>
          `${i + 1}. ${q.question}\n   a) ${q.options[0]}\n   b) ${q.options[1]}\n   c) ${q.options[2]}`
      )
      .join("\n\n");
    return `${subject}\n\n${intro}\n${body}\n\nOnce confirmed, we'll send the finalized brief and schedule.\n\nBest regards,\nThe Delivery Team`;
  }

  // Markdown bullets with clean intro/outro framing
  const mdIntro = `### Scope Confirmation — ${projectTitle}\n\nPlease reply with your preferred option for each open item below (e.g. \`1A, 2B\`):`;
  const mdBody = active
    .map(
      (q, i) =>
        `${i + 1}. **[${q.priority.toUpperCase()}]** ${q.question}\n   - (a) ${q.options[0]}\n   - (b) ${q.options[1]}\n   - (c) ${q.options[2]}`
    )
    .join("\n");
  const mdOutro = `\nOnce confirmed, we will lock the finalized brief and milestone dates.`;
  return `${mdIntro}\n\n${mdBody}\n${mdOutro}`;
}
