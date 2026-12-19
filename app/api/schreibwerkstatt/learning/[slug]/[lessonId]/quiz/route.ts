export const runtime = "nodejs";
import { z } from "zod";
import { apiError, requireUser, requireOrigin, RequestError, readBody } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { saveLearningQuiz } from "@/lib/schreibwerkstatt/db/learning";
import { quizActionSchema } from "@/lib/schreibwerkstatt/domain/learning-quiz";

export async function POST(request: Request, context: { params: Promise<{ slug: string; lessonId: string }> }) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    const { slug, lessonId } = await context.params;
    if (!z.uuid().safeParse(lessonId).success) throw new RequestError(404);
    const input = quizActionSchema.safeParse(await readBody(request));
    if (!input.success) throw new RequestError(400);
    return Response.json(await saveLearningQuiz(await getSwDatabase(), user._id, slug, lessonId, input.data), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
