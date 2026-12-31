import { handleGrillQuestionsPost } from "@/lib/ai/grill-questions-handler";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  return handleGrillQuestionsPost(request);
}
