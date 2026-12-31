import type { CompiledArtifacts } from "@/lib/firewall/brief-compiler";
import type { RevisionGateReport } from "@/lib/firewall/revision-gate";
import { DIMENSION_LABELS, type BriefDimension, type BriefSession } from "@/lib/firewall/schema";

export interface PromptVariable {
  key: string;
  label: string;
  kind: "missing_dim" | "conflict" | "trap" | "context";
  dim?: BriefDimension;
  placeholder: string;
  options?: string[];
  required: boolean;
}

const VARIABLE_TOKEN_REGEX = /\{\{([A-Z0-9_]{2,64})\}\}(?:\s*\/\*\s*TBC\s*\*\/)?/g;

/**
 * Converts text into a clean UPPER_SNAKE variable key truncated strictly on
 * word boundaries (NEVER mid-word like `RESOLVE_LAUNCH_DEADLINE_CONTRA`).
 */
function toVarKey(raw: string, maxLen = 28): string {
  const parts = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .split("_")
    .filter(Boolean);
  const out: string[] = [];
  let len = 0;
  for (const part of parts) {
    const nextLen = len + (out.length > 0 ? 1 : 0) + part.length;
    if (out.length > 0 && nextLen > maxLen) break;
    if (out.length === 0 && part.length > maxLen) {
      out.push(part.slice(0, maxLen));
      break;
    }
    out.push(part);
    len = nextLen;
  }
  return out.join("_");
}

/**
 * Extracts interactive `{{VAR}}` template variables anchored directly to missing/TBC
 * dimensions, unresolved conflicts, and hidden dependency traps in the brief.
 */
export function extractPromptVariables(
  session: BriefSession,
  artifacts: CompiledArtifacts,
  revisionGate: RevisionGateReport
): PromptVariable[] {
  const vars: PromptVariable[] = [];
  const seen = new Set<string>();

  const push = (v: PromptVariable) => {
    if (!v.key || seen.has(v.key)) return;
    seen.add(v.key);
    vars.push(v);
  };

  for (const field of artifacts.briefFields) {
    const gate = revisionGate.fields.find((f) => f.dim === field.dim);
    if (field.isLockedTbc || gate?.status === "OPEN_TBC") {
      const key = `${toVarKey(field.dim)}_SPEC`;
      push({
        key,
        label: `Missing ${DIMENSION_LABELS[field.dim]}`,
        kind: "missing_dim",
        dim: field.dim,
        placeholder: `Provide confirmed ${DIMENSION_LABELS[field.dim].toLowerCase()}...`,
        required: true,
      });
    }
  }

  for (const cf of session.conflicts) {
    if (!cf.resolved) {
      const key = `RESOLVE_${toVarKey(cf.title, 22)}`;
      push({
        key,
        label: `Conflict: ${cf.title}`,
        kind: "conflict",
        dim: cf.linkedDimensions[0],
        placeholder: "Choose which statement wins or revised agreement...",
        options: [cf.quoteA.quote.slice(0, 48), cf.quoteB.quote.slice(0, 48)],
        required: true,
      });
    }
  }

  for (const trap of session.dependencyTraps) {
    if (!trap.resolved) {
      const key = `DECISION_${toVarKey(trap.label, 20)}`;
      push({
        key,
        label: `Trap: ${trap.label}`,
        kind: "trap",
        dim: trap.dim,
        placeholder: trap.unsettledDecisions[0] ?? "Specify exact provider/policy...",
        options: [...trap.quickOptions],
        required: false,
      });
    }
  }

  push({
    key: "TARGET_AUDIENCE",
    label: "Target Audience (Optional)",
    kind: "context",
    placeholder: "e.g., B2B SaaS buyers, SMB owners, internal ops team",
    required: false,
  });

  return vars.slice(0, 12);
}

/**
 * Formats a single variable placeholder token.
 */
export function formatUnresolvedVariableToken(key: string): string {
  return `{{${key}}} /* TBC */`;
}

/**
 * Substitutes user-bound `{{KEY}}` variables into compiled prompt text.
 * Any unbound variable is preserved explicitly as `{{KEY}} /* TBC *\/` so
 * unresolved requirements are never silently dropped or replaced with guesses.
 */
export function substitutePromptVariables(
  content: string,
  bindings: Record<string, string>
): string {
  if (!content) return "";
  return content.replace(VARIABLE_TOKEN_REGEX, (_match, rawKey: string) => {
    const val = (bindings[rawKey] ?? "").trim();
    if (val.length > 0) {
      return val;
    }
    return `{{${rawKey}}} /* TBC */`;
  });
}

/**
 * Returns unique list of unresolved `{{KEY}}` variables still present in text.
 */
export function findUnresolvedVariables(content: string): string[] {
  if (!content) return [];
  const found = new Set<string>();
  VARIABLE_TOKEN_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = VARIABLE_TOKEN_REGEX.exec(content)) !== null) {
    if (match[1]) found.add(match[1]);
  }
  return Array.from(found);
}
