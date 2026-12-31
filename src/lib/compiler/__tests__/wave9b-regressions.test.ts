import { describe, expect, it } from "vitest";
import { JUDGE_PRESETS } from "@/data/presets";
import dependencyRules from "@/data/dependency-graph.json";
import {
  compileBriefArtifacts,
  computeReadiness,
  detectDependencyTraps,
  detectProjectDomain,
  extractClientNameFromSession,
  formatQuestionsForChannel,
  lintBriefText,
  maskPii,
  normalizeSourceText,
  parseThreadMessages,
  runOfflineHeuristicAnalysis,
  verifyRevisionAgainstFindings,
  type BriefSession,
} from "@/lib/firewall";
import {
  compileVerifiedPrompt,
  extractPromptVariables,
  getTargetFamilyCompatibilityWarning,
  runLocalMetaOptimizer,
  scrubVaguePhrasesForDimension,
} from "@/lib/compiler";

function makeSessionFromText(raw: string): BriefSession {
  const norm = normalizeSourceText(raw);
  const pii = maskPii(norm.text);
  const res = runOfflineHeuristicAnalysis(norm.text, {
    piiMaskedTokens: pii.totalMasked,
  });
  return {
    id: "w9b-test",
    title: res.title,
    createdAt: "2026-12-31T12:00:00.000Z",
    updatedAt: "2026-12-31T12:00:00.000Z",
    rawSource: norm.text,
    maskedSource: pii.maskedText,
    piiShieldEnabled: true,
    piiMap: pii.piiMap,
    detectedDomain: res.detectedDomain,
    wasTruncated: norm.wasTruncated,
    originalLength: norm.originalLength,
    threadMessages: parseThreadMessages(norm.text),
    vaguenessSpans: res.vaguenessSpans,
    claims: res.claims,
    conflicts: res.conflicts,
    dependencyTraps: res.dependencyTraps,
    questions: res.questions,
    briefEdits: {},
    checklistOverrides: {},
    readiness: computeReadiness(res.claims, res.conflicts, {
      dependencyTraps: res.dependencyTraps,
      briefEdits: {},
    }),
    audit: res.audit,
  };
}

const WHATSAPP_12_TURN = `[28/12/26, 9:01 AM] Amit Shah: Hey team, quick kickoff for our B2B portal
[28/12/26, 9:02 AM] Amit Shah: Make sure we use Razorpay and launch by Jan 15
[28/12/26, 9:03 AM] Amit Shah: Sent figma link in voice note earlier, check it
[28/12/26, 9:05 AM] Amit Shah: Actually scrap Razorpay — Stripe only!
[28/12/26, 9:07 AM] Amit Shah: Also Jan 15 is impossible, push go-live to Feb 10, 2027
[28/12/26, 9:09 AM] Amit Shah: Stripe + Feb 10 confirmed
[28/12/26, 9:10 AM] Amit Shah: Okay cool
[28/12/26, 9:12 AM] Amit Shah: Budget is ₹3,50,000 fixed. No mobile app in v1, web only.
[28/12/26, 9:14 AM] Amit Shah: We need GST PDF invoices and multi-currency USD/INR
[28/12/26, 9:16 AM] Amit Shah: Tally sync in Phase 2, NOT v1!
[28/12/26, 9:18 AM] Amit Shah: Send staging URL to me once ready
[28/12/26, 9:19 AM] Amit Shah: sounds good`;

const PAYLOAD_B_EXEC =
  "🔥 Q3 Mobile Checkout Redesign — “Project Phoenix”\r\n" +
  "•\tOwner:\tPriya Mehta (PM) — delivers Figma + copy by 12 Aug 2027\r\n" +
  "•\tBudget:\t₹4,50,000 – ₹5,00,000 (excl. GST)\r\n" +
  "•\tDeliverables:\t1) Cart screen, 2) UPI + Card checkout, 3) Order confirmation + WhatsApp receipt\r\n" +
  "•\tOut of scope:\tNO loyalty points, NO international currencies, NO admin dashboard\r\n" +
  "•\tDone when:\tCheckout completion ≥ 72%, Lighthouse mobile ≥ 90, zero P0 bugs on iOS Safari & Android Chrome";

const PAYLOAD_A_BACKEND = `Build a Stripe webhook microservice in Node.js 22 with HMAC-SHA256 signature verification and idempotent webhook handlers.
Budget: $12,000 fixed.
Sarah owns API credentials and staging environment.
Deliverables: 4 API endpoints for invoice sync, payment retry queue, dead-letter replay, and health check.
Timeline: Staging ready Feb 20, 2027; production cutover Mar 10, 2027.
Definition of Done: p99 latency under 120ms for 500 req/s, zero dropped Stripe events, HMAC-SHA256 verified.`;

const BRAND_CREATIVE_BRIEF = `We need a brand identity package: logo suite, color palette, 20-slide pitch deck, 12 Instagram templates, and a 60s reel. Budget: ₹2,50,000 fixed.`;

const GOA_OFFSITE_BRIEF = `Corporate 3-day Goa offsite for 80 employees covering venue booking, hotel room block, catering, keynote AV setup, and team building itinerary. Budget: ₹18L fixed.`;

const SCENARIO_4_SINGLE_PARA =
  "Build FinPulse Landing Page with 5 named pages: Home, Features, Pricing, FAQ, and Contact. Features: Resend contact form and pricing toggle; no CMS, no login, and no payments. Timeline: Staging preview Jan 20, 2027 and production launch Jan 28, 2027. Constraints: Next.js, Tailwind CSS, fixed budget of ₹75,000. Definition of Done: Lighthouse >= 90, 2 revision rounds included, and written sign-off email.";

describe("Wave 9 Batch B · Real-World Parser Accuracy", () => {
  it("handles 12-turn WhatsApp self-corrections: detects deadline + gateway conflicts, extracts concrete features/budget/exclusions/voice-note", () => {
    const s = makeSessionFromText(WHATSAPP_12_TURN);
    // Must detect BOTH conflicts instead of blindly confirming Jan 15!
    const titles = s.conflicts.map((c) => c.title.toLowerCase());
    expect(titles.some((t) => t.includes("deadline"))).toBe(true);
    expect(titles.some((t) => t.includes("gateway"))).toBe(true);
    // Overridden Jan 15 must NOT be confirmed PASS on timeline
    const tlConfirmed = s.claims.find((c) => c.dim === "timeline" && c.status === "confirmed");
    expect(tlConfirmed).toBeUndefined();
    // Extracts budget, features/exclusions & voice-note dependency
    const allStatements = s.claims.map((c) => `${c.title} ${c.statement}`).join(" | ");
    expect(allStatements).toMatch(/3,50,000/);
    expect(allStatements).toMatch(/GST PDF invoices/i);
    expect(allStatements).toMatch(/multi-currency/i);
    expect(allStatements).toMatch(/No mobile app in v1/i);
    expect(allStatements).toMatch(/Tally sync in Phase 2/i);
    expect(allStatements).toMatch(/voice note/i);
    // Conversational "Okay cool" must NOT trigger a WebGL/neon constraint penalty
    expect(s.vaguenessSpans.some((v) => v.term.toLowerCase() === "cool")).toBe(false);
    // "Tally sync in Phase 2" & "No mobile app in v1" must NOT trigger false mobile trap
    expect(s.dependencyTraps.some((t) => t.ruleId === "mobile")).toBe(false);
  });

  it("parses Word/Slack/Jira executive paste (Payload B) with smart quotes, bullet+tab, CRLF, emojis & zero false mobile/admin traps", () => {
    const s = makeSessionFromText(PAYLOAD_B_EXEC);
    expect(s.title).toContain("Project Phoenix");
    // All 6 dimensions extracted cleanly!
    expect(s.readiness.rawSubtotal).toBe(100);
    // Zero false mobile trap on iOS Safari & Android Chrome
    expect(s.dependencyTraps.some((t) => t.ruleId === "mobile")).toBe(false);
    // Zero false admin trap on NO admin dashboard
    expect(s.dependencyTraps.some((t) => t.ruleId === "admin")).toBe(false);
    // Real tight quotes — never the entire multi-line paste
    for (const c of s.claims) {
      if (c.status === "confirmed" && c.evidence) {
        expect(c.evidence.quote.length).toBeLessThan(180);
      }
    }
    // Honest payments trap detection when gateway isn't named -> capped <= 79
    expect(s.dependencyTraps.some((t) => t.ruleId === "payments")).toBe(true);
    expect(s.readiness.score).toBe(79);
  });

  it("scores Payload B >= 90 READY_FOR_SIGN_OFF once payment gateway is explicitly named", () => {
    const settled = PAYLOAD_B_EXEC.replace("UPI + Card checkout", "UPI + Card checkout via Razorpay");
    const s = makeSessionFromText(settled);
    expect(s.dependencyTraps.some((t) => t.ruleId === "payments")).toBe(false);
    expect(s.readiness.score).toBe(100);
    expect(s.readiness.verdict).toBe("READY_FOR_SIGN_OFF");
  });

  it("classifies Backend/API brief (Payload A) properly and extracts Node.js 22, $12,000, Sarah & DoD", () => {
    const s = makeSessionFromText(PAYLOAD_A_BACKEND);
    expect(s.detectedDomain).toBe("Backend / API Service");
    const text = s.claims.map((c) => `${c.title} ${c.statement}`).join(" | ");
    expect(text).toMatch(/Node\.js 22/i);
    expect(text).toMatch(/\$12,000 fixed/i);
    expect(text).toMatch(/Sarah owns API credentials and staging environment/i);
    expect(text).toMatch(/p99 latency under 120ms/i);
    expect(text).toMatch(/zero dropped Stripe events/i);
    expect(text).toMatch(/HMAC-SHA256/i);
  });

  it("classifies Brand & Creative and Events & Operations outside Marketing Website and gates software-only jargon", () => {
    const brand = makeSessionFromText(BRAND_CREATIVE_BRIEF);
    expect(brand.detectedDomain).toBe("Brand & Creative");
    expect(brand.dependencyTraps.length).toBe(0);

    const offsite = makeSessionFromText(GOA_OFFSITE_BRIEF);
    expect(offsite.detectedDomain).toBe("Events & Operations");
    expect(offsite.dependencyTraps.length).toBe(0);

    const art = compileBriefArtifacts(offsite);
    const gate = verifyRevisionAgainstFindings(offsite, art);
    const prompt = compileVerifiedPrompt(offsite, art, gate, {
      target: "universal",
      mode: "strict",
      modelFamily: "standard_chat",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
      includeExamples: true,
      isoDate: "2026-12-31",
    });
    expect(prompt.content).not.toMatch(/Typecheck, unit tests, and production build exit 0/i);
    expect(prompt.content).not.toMatch(/Login flow \| OAuth provider/i);
    expect(prompt.content).not.toMatch(/Clean modular code/i);
    expect(prompt.content).not.toMatch(/staging preview/i);
    expect(offsite.questions.map((q) => q.question).join(" ")).not.toMatch(/2 sites|staging preview/i);
  });

  it("eliminates false-positive traps and catches HIPAA/BAA, SAML/OIDC SSO, Razorpay Route & absurd budget conflict", () => {
    expect(detectDependencyTraps("Must work on iOS Safari and Android Chrome").map((t) => t.ruleId)).not.toContain("mobile");
    expect(detectDependencyTraps("Build delivery boy tracking screen").map((t) => t.ruleId)).not.toContain("analytics");
    expect(detectDependencyTraps("Dashboard for regional business units").map((t) => t.ruleId)).not.toContain("multilingual");

    expect(detectDependencyTraps("Need HIPAA compliance and signed BAA for patient records").map((t) => t.ruleId)).toContain("hipaa_compliance");
    expect(detectDependencyTraps("Enterprise login with SAML and OIDC SSO via Okta").map((t) => t.ruleId)).toContain("enterprise_sso");
    expect(detectDependencyTraps("Use Razorpay Route for vendor split payments").map((t) => t.ruleId)).toContain("split_payments");

    const absurd = makeSessionFromText("Build iOS + Android mobile apps with admin dashboard and AI chatbot. Budget: ₹25k fixed.");
    expect(absurd.conflicts.some((c) => c.title.toLowerCase().includes("budget"))).toBe(true);
  });

  it("anchors tight labeled clauses and extracts concise project title on Scenario 4", () => {
    const s = makeSessionFromText(SCENARIO_4_SINGLE_PARA);
    expect(s.title).toBe("FinPulse Landing Page");
    expect(s.title.length).toBeLessThan(40);
    // Quotes MUST be tight labeled clauses, NOT the entire 398-char paragraph repeated 4x!
    const quotes = s.claims
      .flatMap((c) => (c.status === "confirmed" && c.evidence ? [c.evidence.quote] : []));
    expect(quotes.length).toBeGreaterThanOrEqual(4);
    for (const q of quotes) {
      expect(q.length).toBeLessThan(140);
    }
    // Missing only Ownership (85/100) must NOT contradict itself with green READY_FOR_SIGN_OFF!
    expect(s.readiness.score).toBe(85);
    expect(s.readiness.verdict).toBe("PROCEED_WITH_CAUTION");
    expect(s.readiness.verdictLabel).toContain("PENDING TBC");
  });

  it("makes Auto-Tighten Vague Words dimension-aware", () => {
    const timeline = scrubVaguePhrasesForDimension("modern fast", "timeline");
    expect(timeline.cleaned.toLowerCase()).not.toContain("editorial");
    expect(timeline.cleaned.toLowerCase()).not.toContain("sub-second");
    expect(lintBriefText(timeline.cleaned).length).toBe(0);

    const constraints = scrubVaguePhrasesForDimension("modern fast", "constraints");
    expect(constraints.cleaned).toMatch(/LCP|design tokens|reference/i);
    expect(lintBriefText(constraints.cleaned).length).toBe(0);
  });
});

describe("Wave 9 Batch B · Prompt Pack Cleanliness & Model Differentiation", () => {
  it("keeps repo-config files clean, sets real Cursor globs, and preserves wrappers in Compact mode", () => {
    const s = makeSessionFromText(JUDGE_PRESETS[4]!.text);
    const art = compileBriefArtifacts(s);
    const gate = verifyRevisionAgainstFindings(s, art);

    for (const target of ["claude-code", "cursor", "codex-gemini", "antigravity"] as const) {
      const compiled = compileVerifiedPrompt(s, art, gate, {
        target,
        mode: "strict",
        modelFamily: "coding_agent",
        includeQuotes: true,
        includeExclusions: true,
        includeAcceptanceChecks: true,
        includeFollowUps: true,
        rehydratePii: false,
        wizardIds: ["role", "evidence", "reasoning", "output", "guardrails"],
        isoDate: "2026-12-31",
      });
      expect(compiled.content).not.toContain("Chain & Drill Follow-Up Prompts");
      expect(compiled.content).not.toContain("<evaluation>PASS | NEEDS_IMPROVEMENT | FAIL</evaluation>");
      expect(compiled.content.toLowerCase()).not.toContain("executive verdict");
      if (target === "cursor") {
        expect(compiled.content).toContain('globs: "src/**/*.{ts,tsx}"');
      }
    }

    // Compact mode preserves YAML frontmatter for Cursor
    const compactCursor = compileVerifiedPrompt(s, art, gate, {
      target: "cursor",
      mode: "compact",
      modelFamily: "coding_agent",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: false,
      rehydratePii: false,
      isoDate: "2026-12-31",
    });
    expect(compactCursor.evalReport.assertions.find((a) => a.id === "yaml_valid")?.passed).toBe(true);
    expect(compactCursor.content).toContain('globs: "src/**/*.{ts,tsx}"');

    // Compact mode preserves CLAUDE.md header & Universal XML wrapper
    const compactClaude = compileVerifiedPrompt(s, art, gate, {
      target: "claude-code",
      mode: "compact",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: false,
      rehydratePii: false,
      isoDate: "2026-12-31",
    });
    expect(compactClaude.content).toContain("# CLAUDE.md —");

    const compactUni = compileVerifiedPrompt(s, art, gate, {
      target: "universal",
      mode: "compact",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: false,
      rehydratePii: false,
      isoDate: "2026-12-31",
    });
    expect(compactUni.content).toContain("<instructions>");
    expect(compactUni.content).toContain("<input>");
  });

  it("cleans Perplexity prompt: no PCI KYC on no-payments briefs, no [web:1][file:2], no npm run build, no mid-word truncation", () => {
    const s = makeSessionFromText(JUDGE_PRESETS[4]!.text); // "no payments in v1"
    const art = compileBriefArtifacts(s);
    const gate = verifyRevisionAgainstFindings(s, art);
    const pplx = compileVerifiedPrompt(s, art, gate, {
      target: "perplexity",
      mode: "strict",
      modelFamily: "deep_research",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
      isoDate: "2026-12-31",
    });
    expect(pplx.content).not.toContain("[web:1][file:2]");
    expect(pplx.content).not.toMatch(/PCI KYC/i);
    expect(pplx.content).not.toMatch(/Typecheck, unit tests, and production build exit 0/i);
    for (const q of pplx.decomposedQueries) {
      expect(q.query).not.toMatch(/\b(?:best|official|common)$/i);
    }
  });

  it("fixes double prefixes, duplicate deliverables wording, mid-word variable keys, tighten shrinking & JSON/Table conflict", () => {
    const s = makeSessionFromText(JUDGE_PRESETS[1]!.text);
    const art = compileBriefArtifacts(s);
    const gate = verifyRevisionAgainstFindings(s, art);
    const vars = extractPromptVariables(s, art, gate);
    for (const v of vars) {
      expect(v.key).not.toMatch(/CONTRA$/);
    }

    const compiled = compileVerifiedPrompt(s, art, gate, {
      target: "universal",
      mode: "strict",
      modelFamily: "standard_chat",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
      includeExamples: true,
      isoDate: "2026-12-31",
    });
    expect(compiled.content).not.toContain("Out of scope until confirmed: Not included until confirmed:");
    expect(compiled.content).not.toMatch(/Deliverables deliverables/i);

    // Tighten -30% actually shrinks line count and char count!
    const tightened = runLocalMetaOptimizer({
      compiledPrompt: compiled.content,
      rawSource: s.rawSource,
      verifiedQuotes: [],
      targetId: "universal",
      modelFamily: "standard_chat",
      mode: "strict",
      isLockedStopMode: compiled.isLockedStopMode,
      refinementInstruction: "Tighten wording by ~30% while keeping anchors.",
    });
    expect(tightened.optimizedPrompt.split("\n").length).toBeLessThan(
      compiled.content.split("\n").length
    );
    expect(tightened.optimizedPrompt.length).toBeLessThan(compiled.content.length);

    // Never stack contradictory Executive Table + strict JSON
    const combo = runLocalMetaOptimizer({
      compiledPrompt: compiled.content,
      rawSource: s.rawSource,
      verifiedQuotes: [],
      targetId: "universal",
      modelFamily: "standard_chat",
      mode: "strict",
      isLockedStopMode: compiled.isLockedStopMode,
      refinementInstruction: "Executive Table then strict JSON output.",
    });
    expect(combo.optimizedPrompt).toContain("JSON Output Contract");
    expect(combo.optimizedPrompt).not.toContain("Executive Table Layout");
  });

  it("genuinely differentiates Model Families and warns on incompatible Perplexity + Coding Agent", () => {
    const s = makeSessionFromText(JUDGE_PRESETS[4]!.text);
    const art = compileBriefArtifacts(s);
    const gate = verifyRevisionAgainstFindings(s, art);

    const std = compileVerifiedPrompt(s, art, gate, {
      target: "universal",
      mode: "strict",
      modelFamily: "standard_chat",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
      isoDate: "2026-12-31",
    });
    const reas = compileVerifiedPrompt(s, art, gate, {
      target: "universal",
      mode: "strict",
      modelFamily: "reasoning",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
      isoDate: "2026-12-31",
    });
    const resch = compileVerifiedPrompt(s, art, gate, {
      target: "universal",
      mode: "strict",
      modelFamily: "deep_research",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
      isoDate: "2026-12-31",
    });
    const code = compileVerifiedPrompt(s, art, gate, {
      target: "universal",
      mode: "strict",
      modelFamily: "coding_agent",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
      isoDate: "2026-12-31",
    });

    expect(std.content).toContain("<role>");
    expect(reas.content).toContain("<goal>");
    expect(resch.content).toContain("<research_brief>");
    expect(code.content).toContain("<workspace_rules>");
    // Meaningful size differentiation (reasoning leaner than standard chat)
    expect(reas.content.length).toBeLessThan(std.content.length - 100);
    // Incompatible combo warning
    expect(getTargetFamilyCompatibilityWarning("perplexity", "coding_agent")).toMatch(/incompatible/i);
  });
});

describe("Wave 9 Batch B · Tab 03 Checklist & Tab 04 Client Questions", () => {
  it("keeps partial/vague/bundle items out of Safe lane and deduplicates trap+bundle cards", () => {
    const s = makeSessionFromText(JUDGE_PRESETS[1]!.text);
    const art = compileBriefArtifacts(s);
    const safeLabels = art.checklist.filter((i) => i.lane === "safe").map((i) => i.label);
    expect(safeLabels.every((l) => lintBriefText(l).length === 0)).toBe(true);
    expect(safeLabels.some((l) => /login\s*\+\s*payments/i.test(l))).toBe(false);
    // No double parens `((...))`
    for (const item of art.checklist) {
      expect(item.label).not.toContain("((");
      expect(item.label).not.toContain("))");
    }
  });

  it("ensures 100% of built-in quick replies pass our own vagueness linter and email extracts client name", () => {
    for (const rule of dependencyRules) {
      for (const opt of rule.quickOptions) {
        expect(lintBriefText(opt), `Rule ${rule.id} option "${opt}"`).toEqual([]);
      }
    }
    for (const preset of JUDGE_PRESETS) {
      const s = makeSessionFromText(preset.text);
      for (const q of s.questions) {
        for (const opt of q.options) {
          expect(lintBriefText(opt), `Preset ${preset.id} Q "${q.question}" opt "${opt}"`).toEqual([]);
        }
      }
      // Must NOT spam "10-min call" repeatedly
      const callOpts = s.questions.flatMap((q) => q.options).filter((o) => /10-min call/i.test(o));
      expect(callOpts.length).toBe(0);
    }

    const emailSess = makeSessionFromText(JUDGE_PRESETS[1]!.text);
    expect(extractClientNameFromSession(emailSess)).toBe("Priya");
    const emailMsg = formatQuestionsForChannel(
      emailSess.questions,
      "email",
      emailSess.title,
      extractClientNameFromSession(emailSess)
    );
    expect(emailMsg).toContain("Hi Priya,");
    expect(emailMsg).not.toContain("\nHi,\n");
    expect(emailMsg).toContain("The Delivery Team");

    const mdMsg = formatQuestionsForChannel(emailSess.questions, "markdown", emailSess.title);
    expect(mdMsg).toContain("### Scope Confirmation —");
    expect(mdMsg).toContain("Once confirmed");

    // Excluding a question immediately removes it from composed message
    const withOneExcluded = emailSess.questions.map((q, i) =>
      i === 0 ? { ...q, included: false } : q
    );
    const filteredMsg = formatQuestionsForChannel(withOneExcluded, "whatsapp", emailSess.title);
    expect(filteredMsg).not.toContain(emailSess.questions[0]!.question);
  });

  it("detects domain properly via detectProjectDomain helper", () => {
    expect(detectProjectDomain(PAYLOAD_A_BACKEND).label).toBe("Backend / API Service");
    expect(detectProjectDomain(BRAND_CREATIVE_BRIEF).label).toBe("Brand & Creative");
    expect(detectProjectDomain(GOA_OFFSITE_BRIEF).label).toBe("Events & Operations");
  });
});
