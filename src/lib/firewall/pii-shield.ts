import type { PiiEntry, PiiMaskResult } from "./schema";

const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const URL_REGEX = /\b(?:https?:\/\/|www\.)[^\s<>()"'`,;]+/gi;
// Matches Indian (+91 98450 12345, +91-98765-43210, 9876543210) and international phone numbers
const PHONE_REGEX =
  /(?<![\w])(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,5}\)[\s.-]?\d{3,5}[\s.-]?\d{3,5}|\d{5}[\s.-]\d{5}|\d{3}[\s.-]\d{3}[\s.-]\d{4}|\d{10,12})(?![\w])/g;

// Matches Bearer headers, JWT tokens, and common API keys (masked BEFORE cloud calls or compilation)
const BEARER_REGEX = /\bBearer\s+[A-Za-z0-9\-._~+/]{12,}=*/gi;
const JWT_REGEX =
  /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g;
const API_KEY_REGEX =
  /\b(?:sk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,}|ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|gsk_[A-Za-z0-9_-]{16,}|xox[baprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|(?:pk|rk)_live_[A-Za-z0-9]{16,})\b/g;

/**
 * Masks sensitive client PII and secrets locally in the browser BEFORE any AI call.
 * Deduplicates identical values so the same secret/email always receives the same token.
 */
export function maskPii(rawText: string): PiiMaskResult {
  const valueToToken = new Map<string, string>();
  const piiMap: PiiEntry[] = [];
  const counts = { email: 0, phone: 0, url: 0, secret: 0 };

  const register = (
    kind: "EMAIL" | "PHONE" | "URL" | "SECRET",
    original: string
  ): string => {
    const key =
      kind === "SECRET" ? `${kind}:${original}` : `${kind}:${original.toLowerCase()}`;
    const existing = valueToToken.get(key);
    if (existing) return existing;

    let idx: number;
    if (kind === "EMAIL") {
      counts.email++;
      idx = counts.email;
    } else if (kind === "PHONE") {
      counts.phone++;
      idx = counts.phone;
    } else if (kind === "URL") {
      counts.url++;
      idx = counts.url;
    } else {
      counts.secret++;
      idx = counts.secret;
    }

    const token = `[${kind}_${idx}]`;
    valueToToken.set(key, token);
    piiMap.push({ token, kind, original });
    return token;
  };

  // Order matters: Secrets (Bearer, JWT, API keys) FIRST so tokens/digits aren't partially masked as URLs or phones
  let maskedText = rawText.replace(BEARER_REGEX, (match) => {
    const prefix = match.slice(0, match.search(/\s/));
    const tokenVal = match.slice(prefix.length).trim();
    return `${prefix} ${register("SECRET", tokenVal)}`;
  });

  maskedText = maskedText.replace(JWT_REGEX, (match) => register("SECRET", match));
  maskedText = maskedText.replace(API_KEY_REGEX, (match) => register("SECRET", match));

  // Next URLs & Emails so digits inside URLs/emails aren't mistaken for phones
  maskedText = maskedText.replace(URL_REGEX, (match) => {
    const clean = match.replace(/[.)]+$/, "");
    const suffix = match.slice(clean.length);
    return `${register("URL", clean)}${suffix}`;
  });

  maskedText = maskedText.replace(EMAIL_REGEX, (match) => register("EMAIL", match));

  maskedText = maskedText.replace(PHONE_REGEX, (match) => {
    const digits = match.replace(/\D/g, "");
    // Avoid masking short years/budgets or pure 8-digit dates
    if (digits.length < 10 || digits.length > 13) return match;
    return register("PHONE", match.trim());
  });

  return {
    maskedText,
    piiMap,
    counts,
    totalMasked: piiMap.length,
  };
}

/**
 * Checks whether text contains raw unmasked secrets or API keys.
 */
export function containsUnmaskedSecret(text: string): boolean {
  if (!text) return false;
  BEARER_REGEX.lastIndex = 0;
  JWT_REGEX.lastIndex = 0;
  API_KEY_REGEX.lastIndex = 0;
  return BEARER_REGEX.test(text) || JWT_REGEX.test(text) || API_KEY_REGEX.test(text);
}

/**
 * Replaces internal wire-level redaction tokens (`[EMAIL_1]`, `[PHONE_1]`, `[URL_1]`, `[SECRET_1]`)
 * with human-readable labels for UI and client-facing / prompt views while keeping real PII masked.
 */
export function humanizePiiTokens(text: string): string {
  if (!text) return text;
  return text
    .replace(/\[EMAIL_\d+\]/g, "[Client Contact]")
    .replace(/\[PHONE_\d+\]/g, "[Client Phone]")
    .replace(/\[URL_\d+\]/g, "[Client Link]")
    .replace(/\[SECRET_\d+\]/g, "[REDACTED SECRET]");
}

/**
 * Restores masked tokens back into original strings strictly inside the browser.
 * Secrets stay masked unless caller explicitly opts in with includeSecrets=true.
 */
export function rehydrateText(
  text: string,
  piiMap: PiiEntry[],
  options: { includeSecrets?: boolean } = {}
): string {
  if (!text || piiMap.length === 0) return text;
  const includeSecrets = options.includeSecrets ?? false;
  let output = text;
  for (const entry of piiMap) {
    if (entry.kind === "SECRET" && !includeSecrets) continue;
    output = output.split(entry.token).join(entry.original);
  }
  return output;
}

/**
 * Deeply re-hydrates every string inside a structured analysis object.
 */
export function rehydrateDeep<T>(
  value: T,
  piiMap: PiiEntry[],
  options: { includeSecrets?: boolean } = {}
): T {
  if (piiMap.length === 0) return value;
  if (typeof value === "string") {
    return rehydrateText(value, piiMap, options) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => rehydrateDeep(item, piiMap, options)) as unknown as T;
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = rehydrateDeep(v, piiMap, options);
    }
    return out as T;
  }
  return value;
}
