import { z } from "zod";

export const BRIEF_DIMENSIONS = [
  "deliverables",
  "features",
  "timeline",
  "ownership",
  "constraints",
  "definition_of_done",
] as const;

export const BriefDimensionSchema = z.enum(BRIEF_DIMENSIONS);
export type BriefDimension = z.infer<typeof BriefDimensionSchema>;

export const DIMENSION_LABELS: Record<BriefDimension, string> = {
  deliverables: "Deliverables",
  features: "Features",
  timeline: "Timeline",
  ownership: "Ownership",
  constraints: "Constraints",
  definition_of_done: "Def. of Done",
};

export const DIMENSION_WEIGHTS: Record<BriefDimension, number> = {
  deliverables: 20,
  features: 20,
  timeline: 15,
  ownership: 15,
  constraints: 15,
  definition_of_done: 15,
};

export const SourceSpanSchema = z.object({
  quote: z.string().min(1),
  start: z.number().int().min(0),
  end: z.number().int().min(1),
  turn: z.union([z.literal(1), z.literal(2)]).default(1),
  matchTier: z.union([z.literal(1), z.literal(2)]).default(1),
});
export type SourceSpan = z.infer<typeof SourceSpanSchema>;

export const ExpectationMismatchSchema = z.object({
  builderReads: z.string().min(1),
  clientMayExpect: z.string().min(1),
  reworkRisk: z.string().min(1),
});
export type ExpectationMismatch = z.infer<typeof ExpectationMismatchSchema>;

export const VaguenessCategorySchema = z.enum([
  "aesthetic",
  "temporal",
  "scope_quantifier",
  "analogy_trap",
]);
export type VaguenessCategory = z.infer<typeof VaguenessCategorySchema>;

export interface VaguenessSpan {
  id: string;
  term: string;
  matchedText: string;
  start: number;
  end: number;
  category: VaguenessCategory;
  severity: "high" | "medium";
  whyRisky: string;
  mismatch: ExpectationMismatch;
  clarifyingPrompt: string;
}

/**
 * Discriminated union enforcing zero-invention at the type level:
 * - A 'confirmed' claim CANNOT exist without either a verified SourceSpan (provenance: 'quote')
 *   or an explicit human verification note (provenance: 'human').
 */
export type VerifiedClaim =
  | {
      id: string;
      status: "confirmed";
      dim: BriefDimension;
      title: string;
      statement: string;
      partial: boolean;
      evidence: SourceSpan;
      provenance: "quote";
    }
  | {
      id: string;
      status: "confirmed";
      dim: BriefDimension;
      title: string;
      statement: string;
      partial: false;
      evidence: SourceSpan | null;
      provenance: "human";
      humanNote: string;
      resolvedAt: string;
    }
  | {
      id: string;
      status: "unclear";
      dim: BriefDimension;
      title: string;
      statement: string;
      evidence: SourceSpan;
      vagueTerms: string[];
      downgradedByRule: boolean;
      downgradeReason?: string;
      mismatch?: ExpectationMismatch;
      provenance: "quote" | "human";
      impactPoints: number;
    }
  | {
      id: string;
      status: "missing";
      dim: BriefDimension;
      title: string;
      statement: string;
      briefValue: "To be confirmed";
      impactPoints: number;
      promptHint: string;
    };

export interface ConflictPair {
  id: string;
  title: string;
  description: string;
  severity: "blocker" | "high";
  quoteA: SourceSpan;
  quoteB: SourceSpan;
  linkedDimensions: BriefDimension[];
  resolutionHint: string;
  mismatch: ExpectationMismatch;
  resolved: boolean;
  resolutionNote?: string;
}

export interface DependencyTrap {
  id: string;
  ruleId: string;
  label: string;
  dim: BriefDimension;
  evidence: SourceSpan;
  unsettledDecisions: string[];
  mismatch: ExpectationMismatch;
  questionPrompt: string;
  quickOptions: [string, string, string];
  resolved: boolean;
  resolutionNote?: string;
}

export interface ClientQuestion {
  id: string;
  priority: "blocker" | "high" | "medium";
  dim: BriefDimension;
  question: string;
  whyItMatters: string;
  options: [string, string, string];
  evidenceQuote?: string;
  linkedClaimId?: string;
  linkedConflictId?: string;
  linkedTrapId?: string;
  included: boolean;
  answered: boolean;
}

export interface BlockedClaimLog {
  id: string;
  dim: BriefDimension;
  attemptedStatus: "confirmed" | "unclear" | "conflict";
  statement: string;
  attemptedQuote: string;
  reason: string;
}

export interface DowngradedClaimLog {
  id: string;
  dim: BriefDimension;
  statement: string;
  quote: string;
  vagueTerms: string[];
  reason: string;
}

export interface FirewallAudit {
  engine: "gemini+ts" | "heuristic";
  modelUsed?: string;
  fallbackReason?: string;
  verifiedClaimsCount: number;
  totalQuotedChecked: number;
  verifiedQuoteRate: number; // 0..1
  blockedClaims: BlockedClaimLog[];
  downgradedClaims: DowngradedClaimLog[];
  piiMaskedTokens: number;
  stageTimingsMs: {
    stage1PreScan: number;
    stage2aMiner: number;
    stage2bSkeptic: number;
    stage3Firewall: number;
    total: number;
  };
  providerHealth?: Array<{
    id: string;
    tier: number;
    provider: string;
    hits: number;
    successes: number;
    errors: number;
    consecutiveFailures: number;
    avgLatencyMs: number;
    lastLatencyMs: number | null;
    cooldownRemainingSec: number;
    lastErrorKind: string | null;
    lastStatusAt: string | null;
  }>;
}

export type KickoffVerdict =
  | "DO_NOT_START"
  | "PROCEED_WITH_CAUTION"
  | "READY_FOR_SIGN_OFF";

export interface DimensionScore {
  dim: BriefDimension;
  label: string;
  weight: number;
  multiplier: number; // 1.0 | 0.5 | 0.35 | 0.0
  points: number;
  maxPoints: number;
  state: "confirmed" | "partial" | "unclear" | "missing";
}

export interface ReadinessBreakdown {
  score: number; // 0..100 integer
  rawSubtotal: number;
  conflictPenalty: number;
  unresolvedConflicts: number;
  trapPenalty?: number;
  unresolvedTraps?: number;
  vagueBlockedDims?: number;
  verdict: KickoffVerdict;
  verdictLabel: string;
  dimensions: DimensionScore[];
  formulaText: string;
}

export interface OutOfScopeClause {
  id: string;
  dim: BriefDimension;
  text: string;
  source: "missing" | "unclear" | "dependency" | "conflict";
  linkedId: string;
}

export interface DeliverableChecklistItem {
  id: string;
  dim: BriefDimension;
  label: string;
  lane: "safe" | "blocked";
  provenance: "quote" | "human" | "rule";
  evidenceQuote?: string;
  reason?: string;
  checked: boolean;
  linkedId?: string;
}

export interface StrictBriefField {
  dim: BriefDimension;
  label: string;
  value: string;
  isLockedTbc: boolean;
  provenance: "quote" | "human" | "missing";
  evidenceQuote?: string;
  editedByUser?: boolean;
}

export interface ThreadMessage {
  id: string;
  sender: string;
  timestamp?: string;
  headerMeta?: string;
  content: string;
  contentStartOffset: number;
  contentEndOffset: number;
  rawStartOffset: number;
  rawEndOffset: number;
}

export interface PiiEntry {
  token: string;
  kind: "EMAIL" | "PHONE" | "URL" | "SECRET";
  original: string;
}

export interface PiiMaskResult {
  maskedText: string;
  piiMap: PiiEntry[];
  counts: {
    email: number;
    phone: number;
    url: number;
    secret: number;
  };
  totalMasked: number;
}

export interface CachedOptimizedPromptState {
  cacheKey: string;
  prompt: string;
  engine: "cloud" | "local";
  modelUsed?: string;
  verifierStatus: "verified" | "repaired" | "rejected_hallucination";
  violations: string[];
  changelog: string[];
  estimatedScore?: number;
  createdAt: string;
  fallbackReason?: string;
  fromCache?: boolean;
}

export interface PromptStudioState {
  target: string;
  modelFamily: string;
  mode: string;
  includeQuotes: boolean;
  includeExclusions: boolean;
  includeAcceptanceChecks: boolean;
  includeFollowUps: boolean;
  rehydratePii: boolean;
  cursorGlobs: string;
  cursorAlwaysApply: boolean;
  variableBindings: Record<string, string>;
  wizardIds: string[];
  includeExamples: boolean;
  expectedResults: string;
  refinementNotes: string[];
  cachedOptimized?: CachedOptimizedPromptState | null;
  grillAnswers?: Record<
    string,
    { optionIndex: number | "custom" | "skip"; value: string; label: string }
  >;
  grillGoalOverride?: string;
  grillCustomQuestions?: Array<{
    id: string;
    index: number;
    dim: BriefDimension;
    category: string;
    question: string;
    whyItMatters: string;
    options: string[];
    recommendedIndex: number;
    branchTag?: string;
  }>;
}

export interface BriefVersionSnapshot {
  version: number;
  createdAt: string;
  label: string;
  reason:
    | "initial"
    | "resolve_claim"
    | "resolve_conflict"
    | "resolve_trap"
    | "tag_span"
    | "edit_brief"
    | "answer_question"
    | "grill_interview"
    | "rollback";
  readinessScore: number;
  verdict: KickoffVerdict;
  dimensionScores: Record<BriefDimension, number>;
  briefValues: Record<BriefDimension, string>;
  unresolvedConflicts: number;
  confirmedCount: number;
  unclearCount: number;
  missingCount: number;
  claims: VerifiedClaim[];
  conflicts: ConflictPair[];
  dependencyTraps: DependencyTrap[];
  questions: ClientQuestion[];
  briefEdits: Partial<Record<BriefDimension, string>>;
}

export interface BriefSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  rawSource: string;
  maskedSource: string;
  piiShieldEnabled: boolean;
  piiMap: PiiEntry[];
  detectedDomain: string;
  wasTruncated: boolean;
  originalLength: number;
  threadMessages: ThreadMessage[];
  vaguenessSpans: VaguenessSpan[];
  claims: VerifiedClaim[];
  conflicts: ConflictPair[];
  dependencyTraps: DependencyTrap[];
  questions: ClientQuestion[];
  briefEdits: Partial<Record<BriefDimension, string>>;
  checklistOverrides: Record<string, boolean>;
  readiness: ReadinessBreakdown;
  audit: FirewallAudit;
  versions?: BriefVersionSnapshot[];
  promptStudioState?: PromptStudioState;
}

/**
 * Zod v4 Schemas used with @google/genai `responseJsonSchema: z.toJSONSchema(...)`
 * Avoid exclusiveMinimum/exclusiveMaximum so Gemini accepts the schema cleanly.
 */
export const CandidateClaimSchema = z.object({
  dim: BriefDimensionSchema,
  status: z.enum(["confirmed", "unclear", "missing"]),
  title: z.string(),
  statement: z.string(),
  partial: z.boolean(),
  quote: z.string(),
  vagueTerms: z.array(z.string()),
  builderReads: z.string(),
  clientMayExpect: z.string(),
  reworkRisk: z.string(),
});

export const AgentAMinerOutputSchema = z.object({
  title: z.string(),
  detectedDomain: z.string(),
  claims: z.array(CandidateClaimSchema),
});
export type AgentAMinerOutput = z.infer<typeof AgentAMinerOutputSchema>;

export const CandidateConflictSchema = z.object({
  title: z.string(),
  description: z.string(),
  severity: z.enum(["blocker", "high"]),
  quoteA: z.string(),
  quoteB: z.string(),
  linkedDimensions: z.array(BriefDimensionSchema),
  resolutionHint: z.string(),
  builderReads: z.string(),
  clientMayExpect: z.string(),
});

export const CandidateQuestionSchema = z.object({
  priority: z.enum(["blocker", "high", "medium"]),
  dim: BriefDimensionSchema,
  question: z.string(),
  whyItMatters: z.string(),
  optionA: z.string(),
  optionB: z.string(),
  optionC: z.string(),
  evidenceQuote: z.string(),
});

export const AgentBSkepticOutputSchema = z.object({
  extraUnclearClaims: z.array(CandidateClaimSchema),
  conflicts: z.array(CandidateConflictSchema),
  questions: z.array(CandidateQuestionSchema),
});
export type AgentBSkepticOutput = z.infer<typeof AgentBSkepticOutputSchema>;

export interface CandidateDraft {
  title: string;
  detectedDomain: string;
  claims: z.infer<typeof CandidateClaimSchema>[];
  conflicts: z.infer<typeof CandidateConflictSchema>[];
  questions: z.infer<typeof CandidateQuestionSchema>[];
}

export interface ProofBenchResult {
  id: "fake-quote" | "vague-smuggling" | "pii-roundtrip";
  title: string;
  passed: boolean;
  durationMs: number;
  summary: string;
  proofDetail: string[];
}
