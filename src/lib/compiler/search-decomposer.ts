import type { BriefSession } from "@/lib/firewall/schema";

export type ResearchAngle = "architecture" | "compliance" | "pricing" | "risks";

export interface DecomposedQuery {
  angle: ResearchAngle;
  label: string;
  query: string; // Strictly plain keywords, 2-5 words, NO quotes, NO AND/OR/NOT
}

export interface PerplexityApiFilterSpec {
  search_domain_filter: string[];
  search_after_date_filter: string;
  response_format: {
    type: "json_schema";
    json_schema: {
      name: string;
      schema: {
        type: "object";
        properties: Record<string, unknown>;
        required: string[];
      };
    };
  };
}

/**
 * Returns YYYY-MM-DD UTC date string for Line-1 date grounding (`Today is ${isoDate}.`).
 */
export function getIsoDateUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Distinguishes coding/engineering domains from non-coding domains (design, copy, legal, ops, etc.)
 * so `npm run typecheck/test/build` is NEVER emitted for non-coding briefs.
 */
export function isCodingDomain(domain: string, contextText = ""): boolean {
  const combined = `${domain} ${contextText}`.toLowerCase();
  if (
    /\b(copywriting|brand identity|logo design|graphic design|video editing|photography|event planning|social media campaign|content strategy|legal contract|hr policy|sales deck|pitch deck|marketing campaign|newsletter|pr strategy)\b/i.test(
      domain.toLowerCase()
    )
  ) {
    return false;
  }
  return /\b(web|website|app|software|saas|api|backend|frontend|mobile|ios|android|next\.?js|react|node|python|typescript|dashboard|portal|e-?commerce|storefront|marketplace|shopify|stripe|razorpay|database|cli|code|plugin|extension|cms|platform|full-?stack|engineering|devops)\b/i.test(
    combined
  );
}

const KNOWN_TECH_MATCHERS: Array<{ regex: RegExp; canonical: string }> = [
  { regex: /\bnext\.?js\b/i, canonical: "Next.js" },
  { regex: /\breact\b/i, canonical: "React" },
  { regex: /\btailwind(?:\s+css)?\b/i, canonical: "Tailwind CSS" },
  { regex: /\btypescript\b/i, canonical: "TypeScript" },
  { regex: /\bnode\.?js\b/i, canonical: "Node.js" },
  { regex: /\bpython\b/i, canonical: "Python" },
  { regex: /\bstripe\b/i, canonical: "Stripe Checkout" },
  { regex: /\brazorpay\b/i, canonical: "Razorpay gateway" },
  { regex: /\bshopify\b/i, canonical: "Shopify storefront" },
  { regex: /\bresend\b/i, canonical: "Resend email API" },
  { regex: /\bvercel\b/i, canonical: "Vercel hosting" },
  { regex: /\bsupabase\b/i, canonical: "Supabase" },
  { regex: /\bpostgres(?:ql)?\b/i, canonical: "PostgreSQL" },
  { regex: /\bwordpress\b/i, canonical: "WordPress" },
  { regex: /\bfigma\b/i, canonical: "Figma" },
  { regex: /\blighthouse\b/i, canonical: "Lighthouse performance" },
];

/**
 * Extracts crisp search-ready vocabulary strictly grounded in the brief.
 * ZERO invented versions: never fabricates "Next.js 15", "Tailwind v4", or unstated specs!
 */
export function buildSearchVocabulary(session: BriefSession): string[] {
  const terms = new Set<string>();
  if (session.detectedDomain.trim()) {
    terms.add(session.detectedDomain.trim());
  }

  const confirmedCorpus = session.claims
    .filter((c) => c.status === "confirmed")
    .map((c) => `${c.statement} ${c.evidence?.quote ?? ""}`)
    .join(" ");

  for (const matcher of KNOWN_TECH_MATCHERS) {
    if (matcher.regex.test(confirmedCorpus)) {
      terms.add(matcher.canonical);
    }
  }

  // Only include explicit version strings if literally present in the source text
  const explicitVersions = confirmedCorpus.match(
    /\b(?:Next\.?js|React|Tailwind|Node\.?js|Python|Vue|Angular)\s+v?\d+(?:\.\d+)?\b/gi
  );
  if (explicitVersions) {
    for (const v of explicitVersions) {
      terms.add(v.replace(/\s+/g, " ").trim());
    }
  }

  for (const trap of session.dependencyTraps) {
    if (trap.label.trim()) terms.add(trap.label.trim());
  }

  if (terms.size < 4) {
    terms.add("project scope specification");
    terms.add("acceptance criteria checklist");
    terms.add("implementation risk mitigation");
  }

  return Array.from(terms).slice(0, 8);
}

/**
 * Sanitizes any search query into plain 2-5 keywords:
 * explicitly strips quotes, boolean operators (AND/OR/NOT), parentheses, and punctuation.
 */
export function sanitizePlainKeywordQuery(raw: string): string {
  const cleaned = raw
    .replace(/["'`()[\]{}*?+~^/\\|:;,<>]/g, " ")
    .replace(/\b(?:AND|OR|NOT)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = cleaned.split(" ").filter((w) => w.length > 1);
  if (words.length <= 5) return words.join(" ");
  return words.slice(0, 5).join(" ");
}

/**
 * Decomposes a brief into 4 plain-keyword Perplexity RAG queries (2-5 words each,
 * zero quotes, zero boolean operators) across 4 complementary research angles.
 */
export function decomposeSearchQueries(session: BriefSession): DecomposedQuery[] {
  const vocab = buildSearchVocabulary(session);
  const coreDomain = sanitizePlainKeywordQuery(session.detectedDomain) || "software project";
  const primaryTech =
    vocab.find(
      (v) =>
        v !== session.detectedDomain &&
        !/scope specification|acceptance criteria|risk mitigation/i.test(v)
    ) ?? coreDomain;

  const hasPayment = /stripe|razorpay|payment|checkout/i.test(vocab.join(" ") + " " + session.maskedSource);
  const hasAuth = /auth|login|oauth|rbac|sso|account/i.test(
    session.dependencyTraps.map((t) => t.label).join(" ") + " " + session.maskedSource
  );
  const openTrap = session.dependencyTraps.find((t) => !t.resolved);

  const archQuery = sanitizePlainKeywordQuery(`${primaryTech} architecture best practices`);
  const complianceQuery = hasPayment
    ? sanitizePlainKeywordQuery(`${primaryTech} PCI KYC compliance`)
    : hasAuth
      ? sanitizePlainKeywordQuery(`${primaryTech} authentication security guide`)
      : sanitizePlainKeywordQuery(`${coreDomain} security privacy checklist`);
  const pricingQuery = sanitizePlainKeywordQuery(`${primaryTech} official pricing limits`);
  const risksQuery = openTrap
    ? sanitizePlainKeywordQuery(`${openTrap.label} common pitfalls`)
    : sanitizePlainKeywordQuery(`${coreDomain} scope failure risks`);

  return [
    { angle: "architecture", label: "Architecture", query: archQuery },
    { angle: "compliance", label: "Compliance & Auth", query: complianceQuery },
    { angle: "pricing", label: "Pricing & Limits", query: pricingQuery },
    { angle: "risks", label: "Pitfalls & Risks", query: risksQuery },
  ];
}

/**
 * Builds structured Perplexity Agent/Sonar API filter JSON separated cleanly from prose.
 */
export function buildPerplexityApiFilterJson(
  session: BriefSession,
  isoDate: string = getIsoDateUtc()
): PerplexityApiFilterSpec {
  const year = Number(isoDate.slice(0, 4)) || 2026;
  const searchAfterYear = Math.max(2024, year - 1);
  const coding = isCodingDomain(session.detectedDomain, session.maskedSource);
  const corpus = `${session.detectedDomain} ${session.maskedSource}`.toLowerCase();

  const domains = new Set<string>();
  if (coding) {
    domains.add("developer.mozilla.org");
    domains.add("owasp.org");
  }
  if (/next\.?js/.test(corpus)) domains.add("nextjs.org");
  if (/react\b/.test(corpus)) domains.add("react.dev");
  if (/tailwind/.test(corpus)) domains.add("tailwindcss.com");
  if (/stripe/.test(corpus)) domains.add("docs.stripe.com");
  if (/razorpay/.test(corpus)) domains.add("razorpay.com");
  if (/resend/.test(corpus)) domains.add("resend.com");
  if (/vercel/.test(corpus)) domains.add("vercel.com");
  if (/shopify/.test(corpus)) domains.add("shopify.dev");
  if (/supabase/.test(corpus)) domains.add("supabase.com");
  if (domains.size === 0) {
    domains.add("docs.perplexity.ai");
    domains.add("iso.org");
  }

  return {
    search_domain_filter: Array.from(domains).slice(0, 6),
    search_after_date_filter: `01/01/${searchAfterYear}`,
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "verified_research_report",
        schema: {
          type: "object",
          properties: {
            executive_verdict: { type: "string" },
            near_miss_disclosures: { type: "array", items: { type: "string" } },
            claims: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  statement: { type: "string" },
                  citation_tag: { type: "string" },
                  verified: { type: "boolean" },
                },
              },
            },
            unresolved_blockers: { type: "array", items: { type: "string" } },
          },
          required: ["executive_verdict", "claims", "unresolved_blockers"],
        },
      },
    },
  };
}
