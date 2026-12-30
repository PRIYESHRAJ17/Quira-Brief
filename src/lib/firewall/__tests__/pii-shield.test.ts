import { describe, expect, it } from "vitest";
import { maskPii, rehydrateDeep, rehydrateText } from "../pii-shield";

describe("pii-shield", () => {
  it("masks emails, Indian & US phone numbers, and URLs while deduplicating identical emails", () => {
    const input =
      "Contact me at raj@acme.io or raj@acme.io, phone +91-98765-43210, US +1 (415) 555-0199, ref https://acme.io/deck.";
    const res = maskPii(input);

    expect(res.counts.email).toBe(1);
    expect(res.counts.phone).toBe(2);
    expect(res.counts.url).toBe(1);
    expect(res.totalMasked).toBe(4);
    expect(res.maskedText).not.toContain("raj@acme.io");
    expect(res.maskedText).not.toContain("98765");
    expect(res.maskedText).not.toContain("555-0199");
    expect(res.maskedText).not.toContain("https://acme.io/deck");
    expect(res.maskedText).toContain("[EMAIL_1] or [EMAIL_1]");
    expect(res.maskedText).toContain("[URL_1].");

    // Lossless byte-for-byte restoration
    expect(rehydrateText(res.maskedText, res.piiMap)).toBe(input);
  });

  it("deeply rehydrates nested analysis objects cleanly", () => {
    const raw = "Email priya@novacart.in or call +91 98450 12345";
    const { piiMap } = maskPii(raw);
    const obj = {
      title: "Email [EMAIL_1]",
      nested: { note: "Reach out at [PHONE_1]" },
      arr: ["Owner: [EMAIL_1]"],
    };
    const restored = rehydrateDeep(obj, piiMap);
    expect(restored.title).toBe("Email priya@novacart.in");
    expect(restored.nested.note).toBe("Reach out at +91 98450 12345");
    expect(restored.arr[0]).toBe("Owner: priya@novacart.in");
  });

  it("does not mask short budgets or calendar years", () => {
    const input = "Budget is ₹60000 and launch is 2027-01-20 for 2027.";
    const res = maskPii(input);
    expect(res.totalMasked).toBe(0);
    expect(res.maskedText).toBe(input);
  });
});
