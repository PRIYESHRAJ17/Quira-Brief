import { z } from "zod";
import type {
  ClientQuestion,
  ConflictPair,
  DependencyTrap,
  FirewallAudit,
  ReadinessBreakdown,
  ThreadMessage,
  VaguenessSpan,
  VerifiedClaim,
} from "@/lib/firewall/schema";

export const AnalyzeRequestSchema = z
  .object({
    text: z.string(),
    piiMaskedTokens: z.number().int().min(0).max(500).default(0),
    forceHeuristic: z.boolean().default(false),
    piiShieldEnabled: z.boolean().default(true),
  })
  .strict();

export type AnalyzeRequest = z.input<typeof AnalyzeRequestSchema>;
export type ParsedAnalyzeRequest = z.output<typeof AnalyzeRequestSchema>;

export type PipelineStageId =
  | "stage1_prescan"
  | "stage2a_miner"
  | "stage2b_skeptic"
  | "stage3_firewall";

export type PipelineStageStatus = "start" | "done" | "fallback";

export interface SseStageEvent {
  stage: PipelineStageId;
  status: PipelineStageStatus;
  durationMs?: number;
  detail: string;
  modelUsed?: string;
}

export interface AnalyzeCompletePayload {
  analyzedText: string;
  title: string;
  detectedDomain: string;
  wasTruncated: boolean;
  originalLength: number;
  threadMessages: ThreadMessage[];
  vaguenessSpans: VaguenessSpan[];
  claims: VerifiedClaim[];
  conflicts: ConflictPair[];
  dependencyTraps: DependencyTrap[];
  questions: ClientQuestion[];
  readiness: ReadinessBreakdown;
  audit: FirewallAudit;
}

export interface SseErrorEvent {
  error: string;
  code: string;
}

export interface AnalyzeErrorResponse {
  error: string;
  code:
    | "PAYLOAD_TOO_LARGE"
    | "INVALID_JSON"
    | "VALIDATION_ERROR"
    | "INVALID_SIGNAL"
    | "RATE_LIMITED"
    | "INTERNAL_ERROR";
  signalQuality?: "empty" | "gibberish";
}
