import { describe, expect, it } from "vitest";
import { normalizeSourceText } from "../normalizer";
import { matchVerbatimSpan } from "../span-matcher";
import { parseThreadMessages } from "../thread-parser";
import { lintBriefText, scanVagueness } from "../vagueness-scanner";

describe("normalizer", () => {
  it("detects empty and gibberish inputs without flagging short valid briefs", () => {
    expect(normalizeSourceText("   \n\t ").signalQuality).toBe("empty");
    expect(normalizeSourceText("asdfghjkl qwertyuiop zxcvbnm 12345").signalQuality).toBe("gibberish");
    expect(normalizeSourceText("!!! ??? --- 12345 99999").signalQuality).toBe("gibberish");
    expect(normalizeSourceText("Build a modern website quickly").signalQuality).toBe("valid");
    expect(normalizeSourceText("Bhai ek clean site bana do jaldi").signalQuality).toBe("valid");
    expect(normalizeSourceText("मुझे एक वेबसाइट चाहिए").signalQuality).toBe("valid");
  });

  it("truncates oversized threads over 15,000 characters cleanly", () => {
    const big = "Please add a sleek dashboard feature with reports. ".repeat(360);
    const res = normalizeSourceText(big);
    expect(res.wasTruncated).toBe(true);
    expect(res.text.length).toBe(15000);
    expect(res.originalLength).toBeGreaterThan(15000);
  });
});

describe("thread-parser", () => {
  it("parses WhatsApp 12h and 24h exports preserving exact raw character offsets", () => {
    const wa12 =
      "[28/12/26, 9:14 PM] Rohan Verma: Bhai ek clean e-commerce site chahiye next week tak\n[28/12/26, 9:15 PM] Rohan Verma: payment laga dena";
    const msgs12 = parseThreadMessages(wa12);
    expect(msgs12.length).toBe(2);
    for (const m of msgs12) {
      expect(wa12.slice(m.contentStartOffset, m.contentEndOffset)).toBe(m.content);
    }

    const wa24 =
      "29/12/26, 21:05 - Priya: Need 5 pages\n29/12/26, 21:06 - Priya: Add Stripe checkout";
    const msgs24 = parseThreadMessages(wa24);
    expect(msgs24.length).toBe(2);
    for (const m of msgs24) {
      expect(wa24.slice(m.contentStartOffset, m.contentEndOffset)).toBe(m.content);
    }
  });

  it("parses email headers preserving exact body offsets", () => {
    const email =
      "From: ananya@studio.in\nSubject: Redesign\n\nPlease redesign our site to look sleek.";
    const msgs = parseThreadMessages(email);
    expect(msgs.length).toBe(1);
    expect(msgs[0]!.sender).toBe("ananya@studio.in");
    expect(email.slice(msgs[0]!.contentStartOffset, msgs[0]!.contentEndOffset)).toBe(
      msgs[0]!.content
    );
  });
});

describe("span-matcher (3-tier verification)", () => {
  it("verifies exact Tier 1 offsets for Specimen A", () => {
    const src = "Build a modern website quickly";
    const m = matchVerbatimSpan(src, "modern");
    const w = matchVerbatimSpan(src, "website");
    const q = matchVerbatimSpan(src, "quickly");
    expect(m).toMatchObject({ start: 8, end: 14, quote: "modern", matchTier: 1 });
    expect(w).toMatchObject({ start: 15, end: 22, quote: "website", matchTier: 1 });
    expect(q).toMatchObject({ start: 23, end: 30, quote: "quickly", matchTier: 1 });
  });

  it("handles Tier 2 smart quotes, dashes, and multi-whitespace map-back cleanly", () => {
    const src = "We need a “modern” dashboard with\n\n  user accounts   — due May 1.";
    const res = matchVerbatimSpan(src, '"modern" dashboard with user accounts - due May 1');
    expect(res).not.toBeNull();
    expect(res!.matchTier).toBe(2);
    expect(src.slice(res!.start, res!.end)).toBe(res!.quote);
    expect(res!.quote).toContain("“modern”");
    expect(res!.quote).toContain("May 1");
  });

  it("picks nearest occurrence when nearOffset is provided", () => {
    const src = "We sell website templates on our website starting June 1.";
    const second = matchVerbatimSpan(src, "website", { nearOffset: 33 });
    expect(second).not.toBeNull();
    expect(second!.start).toBeGreaterThan(20);
  });

  it("hard rejects hallucinated quotes (Tier 3)", () => {
    expect(matchVerbatimSpan("Build a modern website quickly", "5 pages with CMS")).toBeNull();
    expect(matchVerbatimSpan("Build a modern website quickly", "")).toBeNull();
  });
});

describe("vagueness-scanner & live brief linter", () => {
  it("flags Specimen A vague words with exact offsets and avoids partial-word false positives", () => {
    const spans = scanVagueness("Build a modern website quickly");
    expect(spans.map((s) => `${s.matchedText}[${s.start}:${s.end}]`)).toEqual([
      "modern[8:14]",
      "quickly[23:30]",
    ]);

    expect(
      scanVagueness("We run a cleaning company and breakfast cafe with workflow simplification.").length
    ).toBe(0);
  });

  it("flags Hinglish terms and ignores 'To be confirmed' inside live brief linter", () => {
    const hinglish = scanVagueness(
      "Sir ek chota sa achha sa portfolio site bana do thoda jaldi, sasta rakhna."
    );
    expect(hinglish.map((h) => h.term)).toEqual([
      "chota sa",
      "achha sa",
      "thoda jaldi",
      "sasta",
    ]);
    expect(lintBriefText("To be confirmed")).toEqual([]);
    expect(lintBriefText("Deliver a fast modern dashboard").map((l) => l.term)).toEqual([
      "fast",
      "modern",
    ]);
  });
});
