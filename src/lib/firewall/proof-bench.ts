import { runDeterministicFirewall } from "./firewall";
import { maskPii, rehydrateText } from "./pii-shield";
import type { ProofBenchResult } from "./schema";
import { scanVagueness } from "./vagueness-scanner";

/**
 * Superpower #10 — Interactive "Firewall Proof Bench" (Judge Self-Test).
 * Runs 3 deterministic red-team proofs in <15 ms with zero API cost.
 */
export function runFakeQuoteInjectionProof(): ProofBenchResult {
  const t0 = performance.now();
  const raw = "Build a modern website quickly";
  const vagueness = scanVagueness(raw);
  const result = runDeterministicFirewall(
    raw,
    {
      title: "Fake Quote Test",
      detectedDomain: "Marketing Website",
      claims: [
        {
          dim: "deliverables",
          status: "confirmed",
          title: "5 pages: Home, About, Services, Portfolio, Contact",
          statement: "Client asked for 5 full pages.",
          partial: false,
          quote: "five pages including blog and CMS",
          vagueTerms: [],
          builderReads: "",
          clientMayExpect: "",
          reworkRisk: "",
        },
        {
          dim: "deliverables",
          status: "confirmed",
          title: "Primary deliverable: Website",
          statement: "Website requested.",
          partial: true,
          quote: "website",
          vagueTerms: [],
          builderReads: "",
          clientMayExpect: "",
          reworkRisk: "",
        },
      ],
      conflicts: [],
      questions: [],
    },
    vagueness,
    {
      engine: "heuristic",
      piiMaskedTokens: 0,
      stageTimingsMs: { stage1PreScan: 1, stage2aMiner: 0, stage2bSkeptic: 0, stage3Firewall: 1, total: 2 },
    }
  );

  const blocked = result.audit.blockedClaims.length === 1;
  const keptReal = result.claims.some(
    (c) => c.status === "confirmed" && c.evidence?.quote === "website"
  );

  return {
    id: "fake-quote",
    title: "Fake-Quote Injection Test",
    passed: blocked && keptReal,
    durationMs: Math.max(1, Math.round(performance.now() - t0)),
    summary:
      blocked && keptReal
        ? "Blocked fabricated LLM quote while preserving verified 'website' claim."
        : "Unexpected firewall behavior.",
    proofDetail: [
      `Source: "${raw}"`,
      `Injected fake quote: "five pages including blog and CMS"`,
      `Blocked claims logged: ${result.audit.blockedClaims.length}`,
      `Confirmed claims survived: ${result.claims.filter((c) => c.status === "confirmed").length} ("website" [15:22])`,
    ],
  };
}

export function runVagueSmugglingProof(): ProofBenchResult {
  const t0 = performance.now();
  const raw = "Build a modern website quickly";
  const vagueness = scanVagueness(raw);
  const result = runDeterministicFirewall(
    raw,
    {
      title: "Vague Smuggling Test",
      detectedDomain: "Marketing Website",
      claims: [
        {
          dim: "constraints",
          status: "confirmed",
          title: "Modern design confirmed",
          statement: "Design requirement is settled as modern.",
          partial: false,
          quote: "modern website",
          vagueTerms: [],
          builderReads: "",
          clientMayExpect: "",
          reworkRisk: "",
        },
      ],
      conflicts: [],
      questions: [],
    },
    vagueness,
    {
      engine: "heuristic",
      piiMaskedTokens: 0,
      stageTimingsMs: { stage1PreScan: 1, stage2aMiner: 0, stage2bSkeptic: 0, stage3Firewall: 1, total: 2 },
    }
  );

  const downgraded = result.claims.find(
    (c) => c.status === "unclear" && c.downgradedByRule
  );

  return {
    id: "vague-smuggling",
    title: "Vague-Term Smuggling Test",
    passed: Boolean(downgraded),
    durationMs: Math.max(1, Math.round(performance.now() - t0)),
    summary: downgraded
      ? "Auto-downgraded 'confirmed' claim overlapping vague term 'modern' to Unclear."
      : "Failed to downgrade vague term.",
    proofDetail: [
      `LLM attempted: status="confirmed", quote="modern website"`,
      `Detected vague span: "modern" [8:14]`,
      `Resulting status: "${downgraded?.status ?? "error"}" (downgradedByRule: ${Boolean(downgraded)})`,
      `Downgraded counter: ${result.audit.downgradedClaims.length}`,
    ],
  };
}

export function runPiiShieldRoundtripProof(): ProofBenchResult {
  const t0 = performance.now();
  const sample = "Email priya.sharma@novacart.in or call +91 98450 12345 (ref https://novacart.in/spec).";
  const masked = maskPii(sample);
  const leaked =
    masked.maskedText.includes("priya.sharma@novacart.in") ||
    masked.maskedText.includes("98450") ||
    masked.maskedText.includes("https://novacart.in");
  const restored = rehydrateText(masked.maskedText, masked.piiMap);
  const exactRestore = restored === sample;

  return {
    id: "pii-roundtrip",
    title: "Local PII Scrub & Re-Hydration",
    passed: !leaked && exactRestore && masked.totalMasked === 3,
    durationMs: Math.max(1, Math.round(performance.now() - t0)),
    summary:
      !leaked && exactRestore
        ? "Scrubbed 3 sensitive items before AI call and restored byte-for-byte locally."
        : "PII roundtrip mismatch.",
    proofDetail: [
      `Masked payload: ${masked.maskedText}`,
      `Tokens created: ${masked.piiMap.map((m) => m.token).join(", ")}`,
      `Raw PII leaked in payload: ${leaked ? "YES" : "NO"}`,
      `Lossless local re-hydration: ${exactRestore ? "EXACT MATCH" : "MISMATCH"}`,
    ],
  };
}

export function runAllProofBenchTests(): ProofBenchResult[] {
  return [
    runFakeQuoteInjectionProof(),
    runVagueSmugglingProof(),
    runPiiShieldRoundtripProof(),
  ];
}
