import { handleOptimizePromptPost } from "@/lib/ai/optimize-prompt-handler";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  return handleOptimizePromptPost(request);
}
