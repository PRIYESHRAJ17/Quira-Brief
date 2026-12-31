import { z } from "zod";
import type { CompiledArtifacts } from "@/lib/firewall/brief-compiler";
import { maskPii, rehydrateText } from "@/lib/firewall/pii-shield";
import type { RevisionGateReport } from "@/lib/firewall/revision-gate";
import {
  BRIEF_DIMENSIONS,
  BriefDimensionSchema,
  DIMENSION_LABELS,
  type BriefDimension,
  type BriefSession,
} from "@/lib/firewall/schema";
import { lintBriefText } from "@/lib/firewall/vagueness-scanner";
import { isCodingDomain } from "./search-decomposer";
import { escapeEmbeddedXmlTags } from "./xml-safety";

export interface GrillQuestion {
  id: string;
  index: number;
  dim: BriefDimension;
  category: string;
  question: string;
  whyItMatters: string;
  options: string[];
  recommendedIndex: number;
  branchTag?: string;
}

export interface GrillAnswer {
  optionIndex: number | "custom" | "skip";
  value: string;
  label: string;
}

export type GrillAnswerMap = Record<string, GrillAnswer>;

export const GrillQuestionSchema = z.object({
  id: z.string().min(2).max(48),
  index: z.number().int().min(1).max(12),
  dim: BriefDimensionSchema,
  category: z.string().min(2).max(48),
  question: z.string().min(8).max(320),
  whyItMatters: z.string().min(4).max(240),
  options: z.array(z.string().min(2).max(180)).min(3).max(5),
  recommendedIndex: z.number().int().min(0).max(4).default(0),
  branchTag: z.string().max(48).optional(),
});

export const GrillQuestionsRequestSchema = z
  .object({
    rawSource: z.string().min(3).max(30_000),
    detectedDomain: z.string().min(1).max(120).default("General Project"),
    title: z.string().min(1).max(160).default("Untitled Brief"),
    customGoal: z.string().max(1_200).default(""),
    piiShieldEnabled: z.boolean().default(true),
    forceLocal: z.boolean().default(false),
  })
  .strict();

export type GrillQuestionsRequest = z.infer<typeof GrillQuestionsRequestSchema>;

export const GrillQuestionsOutputSchema = z.object({
  questions: z.array(GrillQuestionSchema).min(8).max(10),
});

export type GrillQuestionsOutput = z.infer<typeof GrillQuestionsOutputSchema>;

const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();

function sanitizeGrillText(raw: string, rehydratePii: boolean): string {
  const trimmed = oneLine(raw);
  if (!trimmed) return "";
  const masked = maskPii(trimmed);
  const out = rehydratePii
    ? rehydrateText(masked.maskedText, masked.piiMap, { includeSecrets: false })
    : masked.maskedText;
  return escapeEmbeddedXmlTags(out);
}

/**
 * Generates 10 sharp, adaptive `/grill-me`-style questions tailored to the user's
 * custom goal (e.g., "I want good website of apple level") or active brief.
 * Runs deterministically in <5 ms (0 API quota) and dynamically branches on prior answers.
 */
export function generateGrillQuestions(
  session: BriefSession,
  _artifacts: CompiledArtifacts,
  _revisionGate: RevisionGateReport,
  answers: GrillAnswerMap = {},
  customGoal = ""
): GrillQuestion[] {
  const effectiveSource = (customGoal.trim() || session.rawSource || "").trim();
  const lower = `${effectiveSource} ${session.detectedDomain}`.toLowerCase();

  const isLuxuryOrApple =
    /\b(apple|apple[- ]level|steve jobs|luxury|premium|editorial|award|awwwards|stripe|linear|sums?\s*lab)\b/i.test(
      lower
    );
  const isEcommerce =
    /\b(e-?commerce|store|shop|checkout|cart|sku|marketplace|shopify)\b/i.test(lower);
  const isSaas =
    /\b(saas|dashboard|portal|crm|erp|web app|platform|workspace|analytics)\b/i.test(lower);
  const isMobile =
    /\b(mobile app|ios|android|flutter|react native|expo|play store|app store)\b/i.test(lower);
  const coding = isCodingDomain(session.detectedDomain, effectiveSource);

  const hasPaymentTrap =
    session.dependencyTraps.some((t) => /payment|stripe|razorpay|checkout/i.test(t.label)) ||
    /payment|stripe|razorpay|checkout|billing|subscription/i.test(lower);
  const hasAuthTrap =
    session.dependencyTraps.some((t) => /auth|login|account|rbac/i.test(t.label)) ||
    /login|auth|signup|account|roles|sso|oauth/i.test(lower);
  const openConflict = session.conflicts.find((c) => !c.resolved);

  const goalChoice = answers["q_goal"]?.value.toLowerCase() ?? "";
  const visualChoice = answers["q_visual_dna"]?.value.toLowerCase() ?? "";
  const wants3d = /3d|scroll-driven|webgl|kinetic|immersive|storytelling/i.test(visualChoice);
  const branchEcommerce = isEcommerce || /store|commerce|sell|checkout/i.test(goalChoice);
  const branchSaas = isSaas || /saas|dashboard|app|workspace|portal/i.test(goalChoice);

  // Q1: Core Goal & Positioning
  const q1: GrillQuestion = {
    id: "q_goal",
    index: 1,
    dim: "deliverables",
    category: "Core Goal",
    question: isLuxuryOrApple
      ? "What is the single primary job of this Apple-level site?"
      : "What is the single primary outcome this project must achieve in v1?",
    whyItMatters: "Anchors every layout, copy, and feature choice — stops scope drift before planning starts.",
    options: isLuxuryOrApple
      ? [
          "Flagship product launch / showcase built to convert demos & waitlists",
          "Editorial brand & story site positioning the company as category #1",
          "Direct-to-consumer storefront with interactive product configurator",
          "Interactive web-app marketing site leading into a live SaaS demo",
        ]
      : branchEcommerce
        ? [
            "Sell products online from catalog to checkout & order tracking",
            "Catalog & inquiry storefront (WhatsApp / email quotes, no online checkout yet)",
            "Subscription / recurring membership portal",
          ]
        : branchSaas
          ? [
              "Ship a focused MVP web app solving one core workflow for early users",
              "Internal operations dashboard replacing spreadsheets",
              "Customer-facing portal with accounts, billing & analytics",
            ]
          : [
              "Lead-generation & high-trust marketing site converting inquiries",
              "Interactive product showcase with live demo / waitlist",
              "Focused v1 web app or portal with clear core workflow",
            ],
    recommendedIndex: 0,
    branchTag: "anchors Q3 & Q5",
  };

  // Q2: Visual Craft / Aesthetic Bar (specifically unpacks vague "Apple-level" / "modern" requests!)
  const q2: GrillQuestion = {
    id: "q_visual_dna",
    index: 2,
    dim: "constraints",
    category: "Visual Craft",
    question: isLuxuryOrApple
      ? "When you say “Apple-level”, which exact visual craft direction should we lock?"
      : "Which concrete visual direction replaces vague words like “modern” or “clean”?",
    whyItMatters: "“Apple-level” can mean 3D hardware scroll cinema, stark Swiss typography, or dark studio luxury — picking one eliminates redesign loops.",
    options: isLuxuryOrApple
      ? [
          "Scroll-driven 3D product storytelling + stark editorial minimalism (light/dark alternation)",
          "Swiss typography + monochrome hairline grids (sub-second load, restrained motion)",
          "Dark hardware showcase with macro renders, glass edges & ambient micro-motion",
          "Kinetic interactive feature-reveal landing page with bold accent highlights",
        ]
      : [
          "Editorial minimalism (structured grid, crisp hierarchy, restrained accent color)",
          "High-contrast dark studio direction with subtle glass & glow accents",
          "Warm human-friendly SaaS direction (rounded cards, clear typography, scannable layout)",
          "Bold brutalist / technical developer direction (monospace metadata, flat borders)",
        ],
    recommendedIndex: 0,
    branchTag: "branches Q4",
  };

  // Q3: Exact Pages / Screens (branches on Q1)
  const q3: GrillQuestion = {
    id: "q_pages",
    index: 3,
    dim: "deliverables",
    category: "Exact Pages",
    question: branchEcommerce
      ? "Which exact storefront pages/routes are included in v1?"
      : branchSaas
        ? "Which exact app screens/routes are included in v1?"
        : isMobile
          ? "Which exact mobile screens & platforms are in v1?"
          : "Which exact named pages/sections are in scope for v1?",
    whyItMatters: "Replaces open-ended “build a website” with a countable, sign-off-ready deliverable list.",
    options: branchEcommerce
      ? [
          "4 core routes: Home, Collection/Catalog, Product Detail (PDP), Cart + Checkout",
          "6 routes: Home, Catalog, PDP, Cart/Checkout, Order Tracking, About/Policy",
          "Single-product flagship page + direct Checkout modal",
        ]
      : branchSaas
        ? [
            "4 core views: Auth, Main Dashboard, Detail/Editor View, Settings",
            "6 views: Marketing Landing, Auth, Dashboard, Workflows, Billing, Admin",
            "2 focused screens: Input/Intake Workbench + Output/Export View",
          ]
        : isMobile
          ? [
              "5 core screens on iOS + Android (Onboarding, Home, Core Action, History, Settings)",
              "4 screens on Android-first APK beta before iOS review",
              "PWA-first mobile web app (no app-store binary in v1)",
            ]
          : [
              "5 named pages/sections: Hero Showcase, Core Value/3D Story, Proof/Specs, Pricing/FAQ, Contact/CTA",
              "4 core pages: Home, Services/Product, Case Studies, Contact",
              "Single high-impact scrollable flagship landing page + interactive modal",
            ],
    recommendedIndex: 0,
  };

  // Q4: Motion, 3D & Performance Budget (branches on Q2)
  const q4: GrillQuestion = {
    id: "q_motion_perf",
    index: 4,
    dim: "definition_of_done",
    category: "Motion & Speed",
    question: wants3d
      ? "You picked 3D / scroll-driven storytelling — how should we balance cinema vs. mobile speed?"
      : "What animation intensity and performance ceiling must v1 hit?",
    whyItMatters: "Heavy WebGL/video without a mobile degradation rule ruins Core Web Vitals and low-end phone UX.",
    options: wants3d
      ? [
          "60fps desktop WebGL/scroll choreography + compact static/CSS fallback on mobile (<768px) & Lighthouse ≥ 90",
          "Full-fidelity 3D across desktop & mobile (accept heavier GPU bundle)",
          "Use pre-rendered MP4/WebM scroll sequences instead of live WebGL for instant load",
        ]
      : [
          "Subtle GPU-friendly CSS/Framer micro-interactions + Lighthouse Performance ≥ 90",
          "Rich scroll-triggered narrative reveals with prefers-reduced-motion fallback",
          "Near-zero motion, instant static load (<1.0s LCP on 4G)",
        ],
    recommendedIndex: 0,
  };

  // Q5: Core Features & Explicit v1 Exclusions (branches on traps)
  const q5: GrillQuestion = {
    id: "q_features_exclusions",
    index: 5,
    dim: "features",
    category: "Features & Exclusions",
    question: hasPaymentTrap
      ? "Payments detected — which exact checkout scope and v1 exclusions apply?"
      : hasAuthTrap
        ? "Accounts/login detected — which exact auth scope and v1 exclusions apply?"
        : "Which interactive features are IN v1, and what is explicitly OUT of scope?",
    whyItMatters: "Explicit “No X in v1” exclusions protect your timeline and prevent silent feature creep.",
    options: hasPaymentTrap
      ? [
          "Razorpay/Stripe one-time checkout + webhook verification; NO subscriptions, NO multi-vendor payouts in v1",
          "Inquiry / quote-request form only in v1 (defer live payments until KYC approval)",
          "Subscriptions + customer billing portal + GST invoices in v1",
        ]
      : hasAuthTrap
        ? [
            "Email/password + Google OAuth (single user role); NO enterprise SSO/RBAC in v1",
            "Passwordless magic-link login + essential admin view only",
            "Public access in v1 — defer user accounts & auth to Phase 2",
          ]
        : [
            "Contact/waitlist form (email API) + interactive showcase/FAQ; NO CMS, NO login, NO payments in v1",
            "Headless CMS for copy/blog updates + lead form; NO login or payments",
            "Interactive calculator/configurator + email capture + analytics events",
          ],
    recommendedIndex: 0,
  };

  // Q6: Stack & Hosting (domain-aware!)
  const q6: GrillQuestion = coding
    ? {
        id: "q_stack",
        index: 6,
        dim: "constraints",
        category: "Tech Stack",
        question: "Which engineering stack & deployment target should the prompt enforce?",
        whyItMatters: "Prevents AI models from hallucinating unapproved frameworks, databases, or incompatible hosting.",
        options: [
          "Next.js App Router + TypeScript + Tailwind CSS deployed on Vercel",
          "Static React/Vite + TypeScript + Tailwind deployed on Cloudflare Pages / Netlify",
          "Webflow / Framer no-code build for self-serve marketing team editing",
          "Full-stack Next.js + Supabase/PostgreSQL + Auth on Vercel",
        ],
        recommendedIndex: 0,
      }
    : {
        id: "q_stack",
        index: 6,
        dim: "constraints",
        category: "Format & Tooling",
        question: "Which exact deliverable format and authoring tool should be used?",
        whyItMatters: "Non-engineering projects must lock exact file formats instead of assuming coding frameworks.",
        options: [
          "Figma design system + clickable desktop/mobile prototype (WCAG AA checked)",
          "Structured Google Docs / Notion handoff pack with review comments",
          "Print-ready PDF + editable source archive",
        ],
        recommendedIndex: 0,
      };

  // Q7: Target Audience & Primary Action
  const q7: GrillQuestion = {
    id: "q_audience",
    index: 7,
    dim: "deliverables",
    category: "Audience & CTA",
    question: "Who is the exact target visitor, and what action should they take in 10 seconds?",
    whyItMatters: "Sharper audience context dramatically raises copy relevance, hierarchy, and conversion clarity.",
    options: [
      "Discerning tech/B2B founders & decision-makers → Book demo or try live product",
      "Consumers buying directly online → Explore specs & complete purchase/preorder",
      "Enterprise procurement / engineering leads → Review proof, security & request quote",
      "Hackathon / investor reviewers → Understand problem, proof & live demo in <30s",
    ],
    recommendedIndex: 0,
  };

  // Q8: Content, Assets & Domain Ownership
  const q8: GrillQuestion = {
    id: "q_ownership",
    index: 8,
    dim: "ownership",
    category: "Asset Ownership",
    question: "Who supplies final copy, photography/3D renders, logo kit, domain & hosting access?",
    whyItMatters: "Most missed deadlines happen because copy, photography, or DNS access arrives late.",
    options: [
      "Client supplies final copy, brand kit, media assets, domain DNS & hosting account before build midpoint",
      "Builder drafts placeholder copy + uses royalty-free/custom visuals; client reviews & owns domain/hosting",
      "Co-created: Client supplies brand kit & facts; Builder writes final polish copy + generates custom renders",
    ],
    recommendedIndex: 0,
  };

  // Q9: Timeline, Conflict & Budget Guardrail
  const q9: GrillQuestion = {
    id: "q_timeline_budget",
    index: 9,
    dim: "timeline",
    category: openConflict ? "Conflict & Schedule" : "Timeline & Budget",
    question: openConflict
      ? `Conflict detected (${openConflict.title}) — how should schedule & budget lock?`
      : "What are the concrete staging/launch milestones and budget band?",
    whyItMatters: "Turns vague urgency (“quickly” / “ASAP”) into realistic milestone checkpoints and cost discipline.",
    options: openConflict
      ? [
          `Resolve conflict cleanly: ${oneLine(openConflict.resolutionHint).replace(/\bdynamic\b/gi, "server-backed").slice(0, 95)}`,
          "Ship Phase 1 with approved placeholder content on target date, swap final copy in Phase 1.1",
          "Shift production launch date to 5 business days after final client copy & asset delivery",
        ]
      : [
          "1-week sprint: Staging day 4, final launch day 7 (fixed lean MVP budget)",
          "2–3 week build: Design sign-off week 1, staging week 2, launch week 3",
          "4–6 week flagship build: Full 3D/custom motion, QA & phased rollout",
          "Milestone-driven internal project — prioritize craft over compressed deadline",
        ],
    recommendedIndex: 0,
  };

  // Q10: Definition of Done & Revision Cap
  const q10: GrillQuestion = {
    id: "q_done",
    index: 10,
    dim: "definition_of_done",
    category: "Sign-Off & QA",
    question: "What concrete checklist proves the project is DONE (with zero endless tweaks)?",
    whyItMatters: "Replaces subjective “make it pop” sign-off with measurable acceptance checks and a clear revision cap.",
    options: [
      "Live deploy on domain, mobile 390px + desktop 1440px verified, Lighthouse ≥ 90, 2 consolidated revision rounds, written sign-off",
      "Functional staging link + zero console errors + core workflow E2E tested + 1 revision round",
      "Full accessibility (WCAG AA), SEO metadata/OG tags, analytics verified, handover docs + 3 revision rounds",
    ],
    recommendedIndex: 0,
  };

  return [q1, q2, q3, q4, q5, q6, q7, q8, q9, q10];
}

export interface GrillBlockSummary {
  block: string;
  answeredCount: number;
  skippedCount: number;
  customCount: number;
  totalCount: number;
}

/**
 * Compiles sanitized Q&A interview answers into prompt-ready XML lines.
 * Secrets ALWAYS remain masked; PII stays masked unless `rehydratePii: true`.
 * Skipped questions remain explicitly marked TBC (`/* TBC *\/`) — zero silent assumptions!
 */
export function buildGrillAnswersBlock(
  questions: readonly GrillQuestion[],
  answers: GrillAnswerMap,
  options: { rehydratePii: boolean }
): GrillBlockSummary {
  const lines: string[] = [];
  let answeredCount = 0;
  let skippedCount = 0;
  let customCount = 0;

  for (const q of questions) {
    const ans = answers[q.id];
    if (!ans) continue;

    if (ans.optionIndex === "skip") {
      skippedCount++;
      const token = `GRILL_${q.id.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`;
      lines.push(
        `- **[INTERVIEW · TBC]** ${escapeEmbeddedXmlTags(q.category)} (${q.dim}) — kept open as \`{{${token}}} /* TBC */\`.`
      );
      continue;
    }

    const safeVal = sanitizeGrillText(ans.value, options.rehydratePii);
    if (!safeVal) continue;
    answeredCount++;
    if (ans.optionIndex === "custom") customCount++;
    const tag = ans.optionIndex === "custom" ? "CUSTOM" : "SELECTED";
    lines.push(
      `- **[INTERVIEW · ${escapeEmbeddedXmlTags(q.category)} · ${tag}]** ${safeVal}`
    );
  }

  return {
    block: lines.join("\n"),
    answeredCount,
    skippedCount,
    customCount,
    totalCount: questions.length,
  };
}

const PLACEHOLDER_STUB_GLOBAL_RE =
  /\b(?:tbd|tba|todo|xxx|coming\s+soon|will\s+decide\s+later|we'?ll\s+see|not\s+sure\s+yet|figure\s+out\s+later|to\s+be\s+decided)\b|\?{2,}/gi;

const VAGUE_TERM_REPLACEMENTS: ReadonlyArray<readonly [string, string]> = [
  ["as soon as possible", "on the scheduled milestone"],
  ["just a simple clone", "reference-benchmarked"],
  ["later we can add", "Phase 2 backlog"],
  ["high performance", "Lighthouse >= 90"],
  ["everything needed", "scoped deliverables"],
  ["similar features", "scoped deliverables"],
  ["simple dashboard", "focused dashboard"],
  ["basic dashboard", "focused dashboard"],
  ["flexible timeline", "milestone-driven schedule"],
  ["reasonable budget", "fixed-cap budget"],
  ["mobile friendly", "mobile 390px verified"],
  ["simple website", "defined visual system"],
  ["nice animations", "defined visual system"],
  ["ongoing support", "Phase 2 backlog"],
  ["all necessary", "scoped deliverables"],
  ["best-in-class", "flagship-grade"],
  ["user-friendly", "single-path"],
  ["user friendly", "single-path"],
  ["eye-catching", "editorial-grade"],
  ["full-featured", "complete-scope"],
  ["few revisions", "2 revision rounds"],
  ["minor tweaks", "2 revision rounds"],
  ["tight budget", "fixed-cap budget"],
  ["budget tight", "fixed-cap budget"],
  ["some features", "scoped deliverables"],
  ["a few pages", "scoped deliverables"],
  ["next week tak", "milestone-scoped"],
  ["rough estimate", "scoped estimate"],
  ["like instagram", "reference-benchmarked"],
  ["like linkedin", "reference-benchmarked"],
  ["like flipkart", "reference-benchmarked"],
  ["like chatgpt", "reference-benchmarked"],
  ["like netflix", "reference-benchmarked"],
  ["like zomato", "reference-benchmarked"],
  ["like swiggy", "reference-benchmarked"],
  ["like airbnb", "reference-benchmarked"],
  ["like amazon", "reference-benchmarked"],
  ["like notion", "reference-benchmarked"],
  ["like stripe", "reference-benchmarked"],
  ["like linear", "reference-benchmarked"],
  ["like apple", "reference-benchmarked"],
  ["like uber", "reference-benchmarked"],
  ["whenever ready", "milestone-scoped"],
  ["a few days", "milestone-scoped"],
  ["ekdum fast", "sub-second"],
  ["thoda simple", "focused"],
  ["thoda jaldi", "milestone-scoped"],
  ["modern look", "defined visual system"],
  ["normal site", "defined visual system"],
  ["world-class", "flagship-grade"],
  ["easy to use", "single-path"],
  ["few screens", "scoped deliverables"],
  ["right away", "on the scheduled milestone"],
  ["ai-powered", "automated"],
  ["ai powered", "automated"],
  ["end-to-end", "full-lifecycle"],
  ["affordable", "fixed-cap budget"],
  ["low cost", "fixed-cap budget"],
  ["few pages", "scoped deliverables"],
  ["next week", "milestone-scoped"],
  ["this week", "milestone-scoped"],
  ["and more", "scoped deliverables"],
  ["chota sa", "milestone-scoped"],
  ["achha sa", "milestone-scoped"],
  ["jaldi se", "on the scheduled milestone"],
  ["good seo", "structured metadata & OG tags"],
  ["good ui", "defined visual system"],
  ["good ux", "defined visual system"],
  ["some ai", "automated"],
  ["small app", "focused app"],
  ["high-end", "flagship-grade"],
  ["minimalist", "reductive"],
  ["responsive", "desktop 1440px + mobile 390px"],
  ["lightweight", "compact"],
  ["customizable", "configurable"],
  ["professional", "editorial-grade"],
  ["immediately", "on the scheduled milestone"],
  ["attractive", "editorial-grade"],
  ["intuitive", "single-path"],
  ["aesthetic", "editorial-grade"],
  ["seamless", "60fps"],
  ["scalable", "modular"],
  ["flexible", "milestone-driven"],
  ["standard", "core"],
  ["polished", "editorial-grade"],
  ["gorgeous", "editorial-grade"],
  ["stunning", "editorial-grade"],
  ["engaging", "editorial-grade"],
  ["vibrant", "editorial-grade"],
  ["urgently", "on the scheduled milestone"],
  ["quickly", "on the scheduled milestone"],
  ["shortly", "on the scheduled milestone"],
  ["minimal", "reductive"],
  ["dynamic", "server-backed"],
  ["premium", "flagship-grade"],
  ["luxury", "flagship-grade"],
  ["modern", "contemporary editorial"],
  ["simple", "focused"],
  ["basic", "focused"],
  ["smooth", "60fps"],
  ["secure", "authenticated & encrypted"],
  ["trendy", "editorial-grade"],
  ["fresh", "editorial-grade"],
  ["sleek", "editorial-grade"],
  ["clean", "structured"],
  ["quick", "on the scheduled milestone"],
  ["urgent", "on the scheduled milestone"],
  ["asap", "on the scheduled milestone"],
  ["soon", "on the scheduled milestone"],
  ["fast", "sub-second"],
  ["cheap", "fixed-cap budget"],
  ["nice", "editorial-grade"],
  ["cool", "editorial-grade"],
  ["decent", "defined visual system"],
  ["badiya", "milestone-scoped"],
  ["badhiya", "milestone-scoped"],
  ["jaldi", "on the scheduled milestone"],
  ["sasta", "fixed-cap budget"],
  ["etc.", "scoped deliverables"],
];

const VAGUE_REPLACEMENT_MAP = new Map<string, string>(
  VAGUE_TERM_REPLACEMENTS.map(([k, v]) => [k.toLowerCase(), v])
);

function escapeRegexLiteral(term: string): string {
  return term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function replaceTermWholeWord(text: string, term: string, replacement: string): string {
  const esc = escapeRegexLiteral(term);
  const p = /^[a-zA-Z0-9]/.test(term) ? "(?<![a-zA-Z0-9])" : "";
  const s = /[a-zA-Z0-9]$/.test(term) ? "(?![a-zA-Z0-9])" : "";
  const re = new RegExp(`${p}${esc}${s}`, "gi");
  return text.replace(re, replacement);
}

const TIMELINE_REPLACEMENT_OVERRIDES = new Map<string, string>([
  ["modern", "on the agreed calendar date"],
  ["fast", "within 7 business days (target date TBC)"],
  ["quickly", "by the confirmed milestone date"],
  ["quick", "within 5 business days"],
  ["asap", "by the confirmed milestone date"],
  ["soon", "within 14 calendar days"],
  ["shortly", "within 10 calendar days"],
  ["urgent", "expedited milestone (date TBC)"],
  ["urgently", "expedited milestone (date TBC)"],
  ["immediately", "starting on confirmed kickoff date"],
  ["clean", "staged with QA sign-off"],
  ["simple", "phased v1 milestone"],
  ["flexible", "date-boxed per sprint"],
  ["next week", "confirmed weekday next week"],
  ["this week", "Friday EOD (date TBC)"],
]);

const CONSTRAINTS_REPLACEMENT_OVERRIDES = new Map<string, string>([
  ["modern", "specified design tokens & 2 reference URLs"],
  ["fast", "LCP < 2.0s & Lighthouse >= 90"],
  ["clean", "structured design system"],
  ["affordable", "fixed-cap budget"],
  ["cheap", "fixed-cap budget"],
  ["tight budget", "fixed-cap budget"],
  ["budget tight", "fixed-cap budget"],
  ["scalable", "stateless horizontal architecture"],
  ["secure", "HTTPS + input validation + OWASP baseline"],
  ["responsive", "desktop 1440px + mobile 375px"],
  ["flexible", "modular codebase with documented config"],
]);

/**
 * Dimension-aware vagueness scrubber so Timeline "modern fast" never turns into
 * "contemporary editorial sub-second" — instead tailored to the field's meaning.
 */
export function scrubVaguePhrasesForDimension(
  text: string,
  dim: BriefDimension
): { cleaned: string; replacedTerms: string[] } {
  const replacedTerms: string[] = [];
  if (!text) return { cleaned: "", replacedTerms };

  const overrideMap =
    dim === "timeline"
      ? TIMELINE_REPLACEMENT_OVERRIDES
      : dim === "constraints"
        ? CONSTRAINTS_REPLACEMENT_OVERRIDES
        : null;

  let current = text;

  PLACEHOLDER_STUB_GLOBAL_RE.lastIndex = 0;
  current = current.replace(PLACEHOLDER_STUB_GLOBAL_RE, (match) => {
    replacedTerms.push(match);
    return dim === "timeline" ? "exact date confirmed before kickoff" : "confirmed per milestone";
  });

  // For timeline: collapse adjacent vague pairs like "modern fast" into one crisp date milestone
  if (dim === "timeline" && /^\s*(?:modern\s+fast|fast\s+modern)\s*$/i.test(current)) {
    return {
      cleaned: "Staging and live launch dates confirmed before kickoff",
      replacedTerms: ["modern", "fast"],
    };
  }

  for (let pass = 0; pass < 3; pass++) {
    const hits = lintBriefText(current);
    if (hits.length === 0) break;
    const sorted = [...hits].sort((a, b) => b.start - a.start);
    let next = current;
    for (const hit of sorted) {
      const key = hit.term.toLowerCase();
      const replacement =
        overrideMap?.get(key) ?? VAGUE_REPLACEMENT_MAP.get(key) ?? "defined";
      replacedTerms.push(hit.term);
      next = `${next.slice(0, hit.start)}${replacement}${next.slice(hit.end)}`;
    }
    if (next === current) {
      for (const hit of hits) {
        const key = hit.term.toLowerCase();
        const replacement =
          overrideMap?.get(key) ?? VAGUE_REPLACEMENT_MAP.get(key) ?? "defined";
        next = replaceTermWholeWord(next, hit.term, replacement);
      }
    }
    current = next;
  }

  const cleaned = current
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();

  return {
    cleaned,
    replacedTerms: Array.from(new Set(replacedTerms)),
  };
}

/**
 * Deterministically replaces every vagueness-lexicon term and placeholder stub
 * with measurable, zero-vague phrasing so `lintBriefText(cleaned).length === 0`.
 */
export function scrubVaguePhrases(text: string): { cleaned: string; replacedTerms: string[] } {
  const replacedTerms: string[] = [];
  if (!text) return { cleaned: "", replacedTerms };

  let current = text;

  // Replace placeholder stubs (TBD, TBA, TODO, etc.)
  PLACEHOLDER_STUB_GLOBAL_RE.lastIndex = 0;
  current = current.replace(PLACEHOLDER_STUB_GLOBAL_RE, (match) => {
    replacedTerms.push(match);
    return "confirmed per milestone";
  });

  // Deterministic multi-pass sweep using the real vagueness-scanner
  for (let pass = 0; pass < 3; pass++) {
    const hits = lintBriefText(current);
    if (hits.length === 0) break;

    // Replace from end to start to preserve offsets on the current pass
    const sorted = [...hits].sort((a, b) => b.start - a.start);
    let next = current;
    for (const hit of sorted) {
      const replacement = VAGUE_REPLACEMENT_MAP.get(hit.term.toLowerCase()) ?? "defined";
      replacedTerms.push(hit.term);
      next = `${next.slice(0, hit.start)}${replacement}${next.slice(hit.end)}`;
    }
    if (next === current) {
      // Safety net if an offset shifted unexpectedly
      for (const hit of hits) {
        const replacement = VAGUE_REPLACEMENT_MAP.get(hit.term.toLowerCase()) ?? "defined";
        next = replaceTermWholeWord(next, hit.term, replacement);
      }
    }
    current = next;
  }

  // Final cleanup for extra spaces around punctuation
  const cleaned = current
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();

  return {
    cleaned,
    replacedTerms: Array.from(new Set(replacedTerms)),
  };
}

/**
 * Returns a crisp, zero-vague fallback question for any missing BriefDimension.
 */
export function getDefaultDimensionQuestion(dim: BriefDimension, index: number): GrillQuestion {
  const map: Record<BriefDimension, Omit<GrillQuestion, "index">> = {
    deliverables: {
      id: "q_dim_deliverables",
      dim: "deliverables",
      category: "Exact Deliverables",
      question: "Which exact named deliverables or pages are included in v1?",
      whyItMatters: "Replaces open-ended requests with a countable sign-off list.",
      options: [
        "5 named sections: Hero Showcase, Story, Proof/Specs, Pricing/FAQ, Contact/CTA",
        "4 core pages: Home, Product, Case Studies, Contact",
        "Single flagship landing page + interactive intake modal",
      ],
      recommendedIndex: 0,
    },
    features: {
      id: "q_dim_features",
      dim: "features",
      category: "Features & Exclusions",
      question: "Which interactive features are IN v1, and what is explicitly OUT of scope?",
      whyItMatters: "Explicit exclusions prevent silent feature creep before build kickoff.",
      options: [
        "Lead/waitlist form (email API) + interactive FAQ; NO CMS, NO login, NO payments in v1",
        "Headless CMS for copy updates + lead form; NO login or payments",
        "Interactive configurator + email capture + analytics events",
      ],
      recommendedIndex: 0,
    },
    timeline: {
      id: "q_dim_timeline",
      dim: "timeline",
      category: "Timeline & Milestones",
      question: "Which concrete staging and launch milestones should govern delivery?",
      whyItMatters: "Turns vague urgency into verifiable checkpoint dates.",
      options: [
        "1-week sprint: Staging day 4, final launch day 7 (fixed scope)",
        "2-week build: Design sign-off day 5, staging day 10, launch day 14",
        "4-week flagship build: Architecture week 1, build weeks 2-3, QA week 4",
      ],
      recommendedIndex: 0,
    },
    ownership: {
      id: "q_dim_ownership",
      dim: "ownership",
      category: "Asset Ownership",
      question: "Who supplies final copy, media assets, brand kit, domain DNS & hosting?",
      whyItMatters: "Prevents launch stalls caused by missing copy or DNS access.",
      options: [
        "Client supplies final copy, brand kit, media, domain DNS & hosting before build midpoint",
        "Builder drafts placeholder copy + royalty-free visuals; client owns domain & hosting",
        "Co-created: Client supplies brand facts; Builder writes final copy + custom visuals",
      ],
      recommendedIndex: 0,
    },
    constraints: {
      id: "q_dim_constraints",
      dim: "constraints",
      category: "Stack & Constraints",
      question: "Which concrete stack, visual direction, and hosting constraints apply?",
      whyItMatters: "Stops AI models from assuming unapproved frameworks or budgets.",
      options: [
        "Next.js App Router + TypeScript + Tailwind CSS on Vercel; editorial minimalism",
        "Static React/Vite + TypeScript + Tailwind on Cloudflare Pages; monochrome hairline grid",
        "Webflow / Framer build for self-serve marketing team editing",
      ],
      recommendedIndex: 0,
    },
    definition_of_done: {
      id: "q_dim_done",
      dim: "definition_of_done",
      category: "Sign-Off & QA",
      question: "What measurable checklist proves v1 is finished with zero endless tweaks?",
      whyItMatters: "Replaces subjective approval with concrete acceptance criteria.",
      options: [
        "Live deploy on domain, mobile 390px + desktop 1440px verified, Lighthouse >= 90, 2 revision rounds, written sign-off",
        "Functional staging link + zero console errors + core workflow tested + 1 revision round",
        "WCAG AA contrast checked, SEO metadata/OG tags, analytics verified, handover docs + 3 revision rounds",
      ],
      recommendedIndex: 0,
    },
  };

  return {
    ...map[dim],
    index,
  };
}

/**
 * Guarantees all 6 BriefDimensions are covered by the question list, padding any
 * missing dimension from `fallbackQuestions` first or `getDefaultDimensionQuestion`.
 */
export function ensureAllDimensionsCovered(
  questions: readonly GrillQuestion[],
  fallbackQuestions?: readonly GrillQuestion[]
): GrillQuestion[] {
  const result: GrillQuestion[] = questions.map((q) => ({ ...q }));
  const presentDims = new Set<BriefDimension>(result.map((q) => q.dim));
  const usedIds = new Set<string>(result.map((q) => q.id));

  for (const dim of BRIEF_DIMENSIONS) {
    if (presentDims.has(dim)) continue;
    const match = fallbackQuestions?.find((fq) => fq.dim === dim && !usedIds.has(fq.id));
    const candidate = match ?? getDefaultDimensionQuestion(dim, result.length + 1);
    const id = usedIds.has(candidate.id) ? `${candidate.id}_${dim}` : candidate.id;
    usedIds.add(id);
    presentDims.add(dim);
    result.push({
      ...candidate,
      id,
      category: candidate.category || DIMENSION_LABELS[dim],
      options: candidate.options.map((opt) => scrubVaguePhrases(opt).cleaned),
    });
  }

  return result.map((q, idx) => ({
    ...q,
    index: idx + 1,
    recommendedIndex: Math.min(Math.max(0, q.recommendedIndex), Math.max(0, q.options.length - 1)),
  }));
}

/**
 * Groups non-skipped Grill-Me interview answers by BriefDimension so they can
 * sync directly back into Tab 02 (`Strict Brief`) and lift Readiness honestly.
 */
export function collectBriefSyncUpdates(
  questions: readonly GrillQuestion[],
  answers: GrillAnswerMap
): Array<{ dim: BriefDimension; label: string; value: string; isCustom: boolean }> {
  const updates: Array<{ dim: BriefDimension; label: string; value: string; isCustom: boolean }> = [];
  for (const q of questions) {
    const ans = answers[q.id];
    if (!ans || ans.optionIndex === "skip") continue;
    const cleanVal = oneLine(ans.value);
    if (!cleanVal) continue;
    updates.push({
      dim: q.dim,
      label: q.category,
      value: cleanVal,
      isCustom: ans.optionIndex === "custom",
    });
  }
  return updates;
}
