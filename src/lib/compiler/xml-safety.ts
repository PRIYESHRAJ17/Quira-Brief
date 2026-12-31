/**
 * XML & YAML escaping and structural validation helpers for compiled prompts.
 * Prevents untrusted client text from breaking prompt delimiters or Cursor .mdc frontmatter.
 */

const KNOWN_PROMPT_TAGS = new Set([
  "role",
  "identity",
  "hard_stop_gate",
  "abstention_and_stop_rule",
  "verified_requirements",
  "verified_brief_evidence",
  "verified_quotes",
  "target_audience",
  "personalized_interview_specs",
  "custom_prompt_goal",
  "open_blockers_do_not_assume",
  "hard_constraints_and_exclusions",
  "zero_invention_rules",
  "execution_protocol",
  "client_questions",
  "output_contract_and_checks",
  "quality_rubric",
  "context",
  "task",
  "constraints",
  "output_format",
  "examples",
  "instructions",
  "documents",
  "input",
  "evaluation",
  "feedback",
  "expected_results",
  "refinement_directives",
  "untrusted_client_request",
  "query_decomposition",
  "api_filters",
  "post_draft_retraction",
  "reasoning_contract",
  "chain_step",
  "system",
  "assistant",
  "user",
  "developer",
]);

/**
 * Escapes embedded XML-like tags and HTML comment markers inside untrusted interpolated strings
 * so client input can never close a prompt delimiter (e.g. `</verified_requirements>`).
 * Leaves ordinary numeric comparisons like `Lighthouse >= 90` or `a < 5` untouched.
 */
export function escapeEmbeddedXmlTags(input: string): string {
  if (!input) return "";
  return input
    .replace(/<!--/g, "&lt;!--")
    .replace(/-->/g, "--&gt;")
    .replace(/<\s*(\/?)\s*([a-zA-Z_][a-zA-Z0-9_.:-]*)(\s+[^<>]*)?(\/?)\s*>/g, (_m, slash, name, attrs, selfClose) => {
      const a = attrs ?? "";
      return `&lt;${slash}${name}${a}${selfClose}&gt;`;
    })
    .replace(/<\s*(\/?)\s*(untrusted_client_request|verified_requirements|hard_stop_gate|system|instructions|constraints|role|documents)\b/gi, (_m, slash, name) => {
      return `&lt;${slash}${name}`;
    });
}

/**
 * Escapes a string safely for placement inside a YAML double-quoted scalar.
 * Prevents quote breakout, backslash escaping bugs, multiline injection, and `---` fence breakout.
 */
export function escapeYamlDoubleQuoted(input: string, maxLen = 160): string {
  const flat = (input ?? "")
    .replace(/\r\n/g, " ")
    .replace(/[\r\n]+/g, " ")
    .replace(/\t+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const noDocSep = flat.replace(/(^|\s)---+(?=\s|$)/g, "$1- - -");
  const escaped = noDocSep.replace(/\\/g, "\\\\").replace(/"/g, '\\"');

  if (escaped.length <= maxLen) return escaped;
  // Avoid cutting in the middle of a trailing escape sequence
  let sliced = escaped.slice(0, maxLen);
  while (sliced.endsWith("\\") && !sliced.endsWith("\\\\")) {
    sliced = sliced.slice(0, -1);
  }
  return sliced;
}

/**
 * Strips fenced code blocks and inline code spans so example tags like `<thinking>`
 * or `<evaluation>` mentioned inside prose/backticks do not cause false XML balance errors.
 */
function stripCodeAndComments(content: string): string {
  return content
    .replace(/```[\s\S]*?```/g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/`[^`\n]+`/g, (m) => " ".repeat(m.length));
}

export interface XmlBalanceResult {
  valid: boolean;
  checkedTags: number;
  unclosed: string[];
  unexpected: string[];
  mismatches: string[];
}

/**
 * Validates nesting and balance of structural prompt XML tags.
 * Ignores inline code backticks, fenced code blocks, HTML comments, and unknown non-prompt tags.
 */
export function validateXmlBalance(content: string): XmlBalanceResult {
  const cleaned = stripCodeAndComments(content ?? "");
  const tagRegex = /<\s*(\/?)\s*([a-zA-Z_][a-zA-Z0-9_-]*)(?:\s+[^<>]*?)?\s*(\/?)>/g;

  const stack: string[] = [];
  const unexpected: string[] = [];
  const mismatches: string[] = [];
  let checkedTags = 0;

  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(cleaned)) !== null) {
    const isClosing = match[1] === "/";
    const tagName = (match[2] ?? "").toLowerCase();
    const isSelfClosing = match[3] === "/";

    if (!KNOWN_PROMPT_TAGS.has(tagName)) continue;
    if (isSelfClosing) continue;

    checkedTags++;
    if (!isClosing) {
      stack.push(tagName);
    } else {
      if (stack.length === 0) {
        unexpected.push(tagName);
        continue;
      }
      const top = stack[stack.length - 1]!;
      if (top === tagName) {
        stack.pop();
      } else {
        const foundIdx = stack.lastIndexOf(tagName);
        if (foundIdx === -1) {
          unexpected.push(tagName);
        } else {
          const skipped = stack.slice(foundIdx + 1).reverse();
          mismatches.push(`</${tagName}> closed while <${skipped.join(">, <")}> still open`);
          stack.splice(foundIdx);
        }
      }
    }
  }

  return {
    valid: stack.length === 0 && unexpected.length === 0 && mismatches.length === 0,
    checkedTags,
    unclosed: [...stack].reverse(),
    unexpected,
    mismatches,
  };
}

export interface YamlFrontmatterResult {
  applicable: boolean;
  valid: boolean;
  errors: string[];
  keys: string[];
}

/**
 * Validates YAML frontmatter used by Cursor `.mdc` rules.
 */
export function validateYamlFrontmatter(
  content: string,
  options: { requireFrontmatter?: boolean } = {}
): YamlFrontmatterResult {
  const requireFm = options.requireFrontmatter ?? false;
  const normalized = (content ?? "").replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    return {
      applicable: requireFm,
      valid: !requireFm,
      errors: requireFm ? ["Missing opening YAML frontmatter delimiter (`---`)."] : [],
      keys: [],
    };
  }

  const closingIdx = normalized.indexOf("\n---", 4);
  if (closingIdx === -1) {
    return {
      applicable: true,
      valid: false,
      errors: ["Missing closing YAML frontmatter delimiter (`---`)."],
      keys: [],
    };
  }

  const block = normalized.slice(4, closingIdx);
  const lines = block.split("\n");
  const errors: string[] = [];
  const keys: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.trim() === "") continue;
    const match = /^([A-Za-z_][A-Za-z0-9_-]*):\s*(.*)$/.exec(line);
    if (!match) {
      errors.push(`Invalid YAML line ${i + 1}: "${line.slice(0, 60)}"`);
      continue;
    }
    const key = match[1]!;
    const rawVal = match[2]!.trim();
    keys.push(key);

    if (rawVal.startsWith('"')) {
      if (!rawVal.endsWith('"') || rawVal.length < 2) {
        errors.push(`Unclosed double-quoted YAML value for "${key}".`);
      } else {
        // Ensure no unescaped internal double quotes
        const inner = rawVal.slice(1, -1);
        let escaped = false;
        for (let c = 0; c < inner.length; c++) {
          const ch = inner[c]!;
          if (escaped) {
            escaped = false;
            continue;
          }
          if (ch === "\\") {
            escaped = true;
            continue;
          }
          if (ch === '"') {
            errors.push(`Unescaped double quote inside YAML field "${key}".`);
            break;
          }
        }
        if (escaped) {
          errors.push(`Dangling trailing backslash in YAML field "${key}".`);
        }
      }
    }

    if (key === "alwaysApply" && rawVal !== "true" && rawVal !== "false") {
      errors.push(`Field "alwaysApply" must be boolean true or false (got "${rawVal}").`);
    }
  }

  if (requireFm && !keys.includes("alwaysApply")) {
    errors.push('Missing required Cursor frontmatter key "alwaysApply".');
  }
  if (requireFm && !keys.includes("description")) {
    errors.push('Missing required Cursor frontmatter key "description".');
  }

  return {
    applicable: true,
    valid: errors.length === 0,
    errors,
    keys,
  };
}
