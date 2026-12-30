import type { PiiEntry, PiiMaskResult } from "./schema";

const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const URL_REGEX = /\b(?:https?:\/\/|www\.)[^\s<>()"'`,;]+/gi;
// Matches Indian (+91 98450 12345, +91-98765-43210, 9876543210) and international phone numbers
const PHONE_REGEX =
  /(?<![\w])(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,5}\)[\s.-]?\d{3,5}[\s.-]?\d{3,5}|\d{5}[\s.-]\d{5}|\d{3}[\s.-]\d{3}[\s.-]\d{4}|\d{10,12})(?![\w])/g;

/**
 * Masks sensitive client PII locally in the browser BEFORE any AI call.
 * Deduplicates identical values so the same email always receives the same token.
 */
export function maskPii(rawText: string): PiiMaskResult {
  const valueToToken = new Map<string, string>();
  const piiMap: PiiEntry[] = [];
  const counts = { email: 0, phone: 0, url: 0 };

  const register = (kind: "EMAIL" | "PHONE" | "URL", original: string): string => {
    const key = `${kind}:${original.toLowerCase()}`;
    const existing = valueToToken.get(key);
    if (existing) return existing;

    if (kind === "EMAIL") counts.email++;
    else if (kind === "PHONE") counts.phone++;
    else counts.url++;

    const idx =
      kind === "EMAIL" ? counts.email : kind === "PHONE" ? counts.phone : counts.url;
    const token = `[${kind}_${idx}]`;
    valueToToken.set(key, token);
    piiMap.push({ token, kind, original });
    return token;
  };

  // Order matters: URLs & Emails first so digits inside URLs/emails aren't mistaken for phones
  let maskedText = rawText.replace(URL_REGEX, (match) => {
    // Strip trailing sentence punctuation like "." or ")"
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
 * Restores masked tokens back into original strings strictly inside the browser.
 */
export function rehydrateText(text: string, piiMap: PiiEntry[]): string {
  if (!text || piiMap.length === 0) return text;
  let output = text;
  for (const entry of piiMap) {
    output = output.split(entry.token).join(entry.original);
  }
  return output;
}

/**
 * Deeply re-hydrates every string inside a structured analysis object.
 */
export function rehydrateDeep<T>(value: T, piiMap: PiiEntry[]): T {
  if (piiMap.length === 0) return value;
  if (typeof value === "string") {
    return rehydrateText(value, piiMap) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => rehydrateDeep(item, piiMap)) as unknown as T;
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = rehydrateDeep(v, piiMap);
    }
    return out as T;
  }
  return value;
}
