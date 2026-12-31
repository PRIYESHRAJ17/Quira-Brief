import { describe, expect, it } from "vitest";
import { containsUnmaskedSecret, maskPii, rehydrateDeep, rehydrateText } from "../pii-shield";

describe("pii-shield", () => {
  it("masks emails, Indian & US phone numbers, and URLs while deduplicating identical emails", () => {
    const input =
      "Contact me at raj@acme.io or raj@acme.io, phone +91-98765-43210, US +1 (415) 555-0199, ref https://acme.io/deck.";
    const res = maskPii(input);

    expect(res.counts.email).toBe(1);
    expect(res.counts.phone).toBe(2);
    expect(res.counts.url).toBe(1);
    expect(res.counts.secret).toBe(0);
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

  it("masks API keys, Bearer headers, and JWTs as [SECRET_N] and keeps them masked on default rehydrate", () => {
    const fakeOpenAi = "sk-proj-1234567890abcdefghij";
    const fakeGoogle = "AIzaSyDummyKey1234567890abcdefg";
    const fakeGh = "ghp_1234567890abcdefghijklmnop";
    const fakeGroq = "gsk_1234567890abcdefghij";
    const fakeSlack = "xoxb-1234567890-abcdef";
    const fakeJwt =
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U";
    const input = `keys: ${fakeOpenAi} ${fakeGoogle} ${fakeGh} ${fakeGroq} ${fakeSlack} Authorization: Bearer superSecretBearerToken1234 jwt=${fakeJwt} email=dev@acme.io`;

    const res = maskPii(input);
    expect(res.counts.secret).toBeGreaterThanOrEqual(7);
    expect(res.counts.email).toBe(1);
    expect(res.maskedText).not.toContain("sk-proj-");
    expect(res.maskedText).not.toContain("AIzaSy");
    expect(res.maskedText).not.toContain("ghp_");
    expect(res.maskedText).not.toContain("gsk_");
    expect(res.maskedText).not.toContain("xoxb-");
    expect(res.maskedText).not.toContain("superSecretBearerToken1234");
    expect(res.maskedText).not.toContain("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9");
    expect(containsUnmaskedSecret(res.maskedText)).toBe(false);
    expect(containsUnmaskedSecret(input)).toBe(true);

    // Default rehydrate restores email but keeps secrets masked!
    const safeRestored = rehydrateText(res.maskedText, res.piiMap);
    expect(safeRestored).toContain("dev@acme.io");
    expect(safeRestored).not.toContain(fakeOpenAi);
    expect(safeRestored).not.toContain(fakeJwt);

    // Explicit opt-in restores secrets when caller requests it
    const fullRestored = rehydrateText(res.maskedText, res.piiMap, { includeSecrets: true });
    expect(fullRestored).toBe(input);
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
