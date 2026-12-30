export const MAX_INPUT_CHARS = 15000;

export type SignalQuality = "valid" | "empty" | "gibberish";

export interface NormalizedInput {
  text: string;
  originalLength: number;
  wasTruncated: boolean;
  signalQuality: SignalQuality;
  signalReason?: string;
}

/**
 * Normalizes line endings and removes invisible BOM/zero-width characters
 * while preserving deterministic indices across the remaining string.
 */
export function normalizeSourceText(raw: string): NormalizedInput {
  const cleaned = raw
    .replace(/\uFEFF|\u200B|\u200C|\u200D/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .trim();

  const originalLength = cleaned.length;
  const wasTruncated = originalLength > MAX_INPUT_CHARS;
  const text = wasTruncated ? cleaned.slice(0, MAX_INPUT_CHARS) : cleaned;

  const { quality, reason } = assessSignalQuality(text);

  return {
    text,
    originalLength,
    wasTruncated,
    signalQuality: quality,
    signalReason: reason,
  };
}

/**
 * Flags empty or obvious gibberish/non-language inputs WITHOUT ever
 * false-flagging short valid briefs ("Build a modern website quickly") or Hinglish.
 */
export function assessSignalQuality(text: string): {
  quality: SignalQuality;
  reason?: string;
} {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return {
      quality: "empty",
      reason: "Input is empty. Paste a project request or load a preset.",
    };
  }

  const words = trimmed
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, ""))
    .filter((w) => w.length > 0);

  const letterWords = words.filter((w) => /^[\p{L}\p{M}]{2,}$/u.test(w));

  if (letterWords.length === 0) {
    return {
      quality: "gibberish",
      reason: "No readable words detected. Paste a client project request in plain text.",
    };
  }

  // Only apply ASCII keyboard-mash checks to Latin words so Devanagari/Unicode briefs pass cleanly
  const isKeyboardMash = (w: string): boolean => {
    if (!/^[a-zA-Z]+$/.test(w)) return false;
    const lower = w.toLowerCase();
    if (/(.)\1{3,}/.test(lower)) return true;
    const rows = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "poiuytrewq", "lkjhgfdsa", "mnbvcxz"];
    if (lower.length >= 6 && rows.some((r) => r.includes(lower))) return true;
    const vowels = (lower.match(/[aeiou]/g) ?? []).length;
    if (lower.length >= 7 && vowels / lower.length < 0.16) return true;
    return false;
  };

  const mashCount = letterWords.filter(isKeyboardMash).length;
  if (letterWords.length >= 2 && mashCount / letterWords.length >= 0.6) {
    return {
      quality: "gibberish",
      reason: "Input appears to be random characters rather than a project request.",
    };
  }

  if (letterWords.length === 1 && (isKeyboardMash(letterWords[0]!) || letterWords[0]!.length < 3)) {
    return {
      quality: "gibberish",
      reason: "Too little readable context to compile a project brief.",
    };
  }

  const letterChars = (trimmed.match(/[\p{L}\p{M}]/gu) ?? []).length;
  if (trimmed.length >= 12 && letterChars / trimmed.length < 0.25) {
    return {
      quality: "gibberish",
      reason: "Mostly symbols or numbers detected. Paste readable project details.",
    };
  }

  return { quality: "valid" };
}
