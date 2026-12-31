import { describe, expect, it } from "vitest";
import { JUDGE_PRESETS } from "@/data/presets";
import {
  compileBriefArtifacts,
  computeReadiness,
  detectDependencyTraps,
  detectProjectDomain,
  formatQuestionsForChannel,
  maskPii,
  normalizeSourceText,
  parseThreadMessages,
  runOfflineHeuristicAnalysis,
  verifyRevisionAgainstFindings,
  type BriefSession,
} from "@/lib/firewall";
import {
  buildDomainDerivedExamplesBlock,
  compileVerifiedPrompt,
  generateGrillQuestions,
  isCodingDomain,
  runLocalMetaOptimizer,
} from "@/lib/compiler";

function makeSession(raw: string): BriefSession {
  const norm = normalizeSourceText(raw);
  const pii = maskPii(norm.text);
  const res = runOfflineHeuristicAnalysis(pii.maskedText, {
    piiMaskedTokens: pii.totalMasked,
  });
  return {
    id: "w9f-test",
    title: res.title,
    createdAt: "2026-12-31T14:00:00.000Z",
    updatedAt: "2026-12-31T14:00:00.000Z",
    rawSource: norm.text,
    maskedSource: pii.maskedText,
    piiShieldEnabled: true,
    piiMap: pii.piiMap,
    detectedDomain: res.detectedDomain,
    wasTruncated: norm.wasTruncated,
    originalLength: norm.originalLength,
    threadMessages: parseThreadMessages(pii.maskedText),
    vaguenessSpans: res.vaguenessSpans,
    claims: res.claims,
    conflicts: res.conflicts,
    dependencyTraps: res.dependencyTraps,
    questions: res.questions,
    briefEdits: {},
    checklistOverrides: {},
    readiness: res.readiness,
    audit: res.audit,
  };
}

describe("Wave 9F · All 10 Final Audit Fixes", () => {
  it("P0 #1: treats human-confirmed /grill-me calendar dates as grounded (no <=64 No Invented Dates cap)", () => {
    const s = makeSession(JUDGE_PRESETS[0]!.text); // Preset 01 "Build a modern website quickly"
    const art = compileBriefArtifacts(s);
    const gate = verifyRevisionAgainstFindings(s, art);
    const questions = generateGrillQuestions(s, art, gate, {}, "");
    const answers = Object.fromEntries(
      questions.map((q) => [
        q.id,
        {
          optionIndex: q.id === "q_deadline" ? ("custom" as const) : 0,
          value:
            q.id === "q_deadline"
              ? "Staging launch Jan 12, production launch Jan 19, fixed $4,500 MVP budget"
              : q.options[0]!,
          label: q.category,
        },
      ])
    );

    const syncedEdits = {
      deliverables: "4 core pages (Home, Services, Pricing, Contact)",
      features: "Contact form via Resend API and pricing calculator; no login, no CMS",
      timeline: "Staging launch Jan 12, production launch Jan 19",
      ownership: "Client supplies copy, logo, domain DNS; builder deploys",
      constraints: "Next.js + Tailwind CSS, fixed $4,500 MVP budget, custom editorial tokens, LCP < 1.8s",
      definition_of_done: "Lighthouse >= 90, 2 revision rounds, written sign-off email",
    };
    const settledClaims = Object.entries(syncedEdits).map(([dim, statement]) => ({
      id: `grill-${dim}`,
      status: "confirmed" as const,
      dim: dim as keyof typeof syncedEdits,
      title: `Grill-Me · ${dim}`,
      statement,
      partial: false as const,
      evidence: null,
      provenance: "human" as const,
      humanNote: statement,
      resolvedAt: "2026-12-31T14:00:00.000Z",
    }));
    const settledSession: BriefSession = {
      ...s,
      claims: settledClaims,
      conflicts: [],
      dependencyTraps: [],
      briefEdits: syncedEdits,
      readiness: computeReadiness(settledClaims, [], {
        dependencyTraps: [],
        briefEdits: syncedEdits,
      }),
    };
    const sArt = compileBriefArtifacts(settledSession);
    const sGate = verifyRevisionAgainstFindings(settledSession, sArt);
    const compiled = compileVerifiedPrompt(settledSession, sArt, sGate, {
      target: "universal",
      modelFamily: "standard_chat",
      mode: "strict",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
      wizardIds: ["role", "evidence", "reasoning", "output", "guardrails"],
      includeExamples: true,
      variableBindings: { TARGET_AUDIENCE: "B2B agency founders (10-50 seats)" },
      expectedResults:
        "Executive table with confirmed claims, dates, open TBC items, and verification checks.",
      grillAnswersBlock: Object.values(answers)
        .map((a) => `- ${a.label}: ${a.value}`)
        .join("\n"),
      grillAnsweredCount: questions.length,
      grillTotalCount: questions.length,
      isoDate: "2026-12-31",
    });

    const dateAssertion = compiled.evalReport.assertions.find((a) => a.id === "no_invented_dates");
    expect(dateAssertion?.passed).toBe(true);
    expect(compiled.quality.totalScore).toBeGreaterThanOrEqual(80);
  });

  it("P0 #2: initial readiness matches mutated readiness exactly when traps exist (Brief 4 stays 10/100)", () => {
    const s = makeSession("Need an AI dashboard for my business asap");
    const recomputed = computeReadiness(s.claims, s.conflicts, {
      dependencyTraps: s.dependencyTraps,
      briefEdits: s.briefEdits,
    });
    expect(s.readiness.score).toBe(recomputed.score);
  });

  it("P0 #3a: classifies Podcast Production as Media & Content Production, extracts deliverables & -16 LUFS DoD, zero software leaks", () => {
    const podcast =
      "Looking for a full podcast launch package: 12 episodes audio editing, intro/outro jingle, Spotify + Apple Podcasts distribution, 24 YouTube Shorts clips, and show notes. Launch date April 1, 2027. Budget ₹90,000 fixed. Host provides raw WAV recordings every Monday. Done when all 12 episodes are published with < -16 LUFS audio loudness.";
    const s = makeSession(podcast);
    expect(s.detectedDomain).toBe("Media & Content Production");
    expect(isCodingDomain(s.detectedDomain, podcast)).toBe(false);
    expect(s.dependencyTraps).toHaveLength(0);

    const joinedClaims = s.claims
      .filter((c) => c.status === "confirmed")
      .map((c) => `${c.dim}: ${c.statement}`)
      .join(" | ");
    expect(joinedClaims).toMatch(/12 episodes audio editing/i);
    expect(joinedClaims).toMatch(/90,000/);
    expect(joinedClaims).toMatch(/16 LUFS/i);

    const allQ = s.questions.map((q) => `${q.question} ${q.options.join(" ")}`).join(" ");
    expect(allQ).not.toMatch(/Lighthouse|375px|pages or screens/i);

    const art = compileBriefArtifacts(s);
    const gate = verifyRevisionAgainstFindings(s, art);
    const prompt = compileVerifiedPrompt(s, art, gate, {
      target: "universal",
      mode: "strict",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
      includeExamples: true,
      isoDate: "2026-12-31",
    });
    expect(prompt.content).not.toMatch(/Typecheck, unit tests, and production build exit 0/i);
  });

  it("P0 #3b: handles negated mobile app ('No iOS app needed yet, just mobile web') + ₹1.5L budget + Done when DoD", () => {
    const startup =
      "Hey bro we need an MVP for our pet-sitting marketplace app like Rover by March 20, 2027. Budget is around ₹1.5L max. Needs sitter profiles, booking calendar, UPI payments via Razorpay, and WhatsApp reminders. Also make sure it looks super clean and fast. No iOS app needed yet, just mobile web. Done when 50 test bookings pass without errors and client signs off.";
    expect(detectProjectDomain(startup).label).not.toBe("Mobile App (iOS / Android)");
    const s = makeSession(startup);
    expect(detectDependencyTraps(startup).map((t) => t.ruleId)).not.toContain("mobile");
    const confirmedStatements = s.claims
      .filter((c) => c.status === "confirmed")
      .map((c) => `${c.dim}:${c.statement}`)
      .join(" | ");
    expect(confirmedStatements).toMatch(/1\.5L max/i);
    expect(confirmedStatements).toMatch(/50 test bookings pass/i);
    expect(confirmedStatements).toMatch(/sitter profiles/i);
  });

  it("P0 #4: detects single-email deadline vs asset-delivery contradiction & gives scalability options for 'scalable'", () => {
    const agencyEmail = `From: ananya.k@bloomstudio.in
Phone: +91 98765 43210
Subject: Re: Website Revamp
We need 6 pages (Home, Work, About, Pricing, Blog, Contact) live by Feb 14, 2027. Actually wait — our photographer won't deliver product photos until Feb 25, 2027. Keep it modern and scalable.`;
    const s = makeSession(agencyEmail);
    expect(s.conflicts.some((c) => /Feb 14/i.test(c.quoteA.quote) && /Feb 25/i.test(c.quoteB.quote))).toBe(true);
    expect(s.claims.find((c) => c.dim === "timeline" && c.status === "confirmed")).toBeUndefined();

    const scalableQ = s.questions.find((q) => /concurrent users|scalable/i.test(q.question));
    expect(scalableQ).toBeDefined();
    expect(scalableQ!.options.join(" ")).toMatch(/concurrent users/i);
    expect(scalableQ!.options.join(" ")).not.toMatch(/named deliverables/i);
  });

  it("P1 #7 & #8: fixes stray backtick & settled <examples>, plus clean Kickoff Summary without '(partial — details TBC)'", () => {
    const exSettled = buildDomainDerivedExamplesBlock({
      domain: "Marketing / Company Website",
      codingDomain: true,
      allDimsSettled: true,
      sampleItem: "4 named pages",
    });
    expect(exSettled).not.toContain("Exact count & owner TBC");
    expect(exSettled.match(/`/g)?.length ?? 0).toBe(4);

    const exPending = buildDomainDerivedExamplesBlock({
      domain: "SaaS / Web Application",
      codingDomain: true,
      allDimsSettled: false,
      sampleItem: "Core workflow",
    });
    expect(exPending.match(/`/g)?.length ?? 0).toBe(4);

    const s = makeSession("Need an AI dashboard for my business asap");
    const art = compileBriefArtifacts(s);
    const allAnswered = s.questions.map((q) => ({ ...q, answered: true }));
    const summary = formatQuestionsForChannel(
      allAnswered,
      "whatsapp",
      "AI Dashboard",
      null,
      art.briefFields
    );
    expect(summary).not.toMatch(/\(partial\s*[—–-]\s*details\s+TBC\)/i);
  });

  it("retains local meta-optimizer line shrinkage cleanly", () => {
    const s = makeSession(JUDGE_PRESETS[4]!.text);
    const art = compileBriefArtifacts(s);
    const gate = verifyRevisionAgainstFindings(s, art);
    const base = compileVerifiedPrompt(s, art, gate, {
      target: "universal",
      mode: "strict",
      includeQuotes: true,
      includeExclusions: true,
      includeAcceptanceChecks: true,
      includeFollowUps: true,
      rehydratePii: false,
      isoDate: "2026-12-31",
    });
    const opt = runLocalMetaOptimizer({
      compiledPrompt: base.content,
      rawSource: s.maskedSource,
      verifiedQuotes: [],
      targetId: "universal",
      modelFamily: "standard_chat",
      mode: "strict",
      isLockedStopMode: base.isLockedStopMode,
      refinementInstruction: "Tighten wording by ~30%",
    });
    expect(opt.optimizedPrompt.split("\n").length).toBeLessThan(base.content.split("\n").length);
  });
});
