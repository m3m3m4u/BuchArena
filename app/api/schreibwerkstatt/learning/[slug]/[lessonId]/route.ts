export const runtime = "nodejs";
import { z } from "zod";
import { apiError, requireUser, requireOrigin, RequestError, readBody } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { readLearningLesson, saveLearningProgress } from "@/lib/schreibwerkstatt/db/learning";
import { progressUpdateSchema } from "@/lib/schreibwerkstatt/domain/learning";

export async function GET(request: Request, context: { params: Promise<{ slug: string; lessonId: string }> }) {
  try {
    const user = await requireUser(request);
    const { slug, lessonId } = await context.params;
    if (!z.uuid().safeParse(lessonId).success) throw new RequestError(404);
    return Response.json(await readLearningLesson(await getSwDatabase(), user._id, slug, lessonId), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}

export async function PUT(request: Request, context: { params: Promise<{ slug: string; lessonId: string }> }) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    const { slug, lessonId } = await context.params;
    if (!z.uuid().safeParse(lessonId).success) throw new RequestError(404);
    const input = progressUpdateSchema.safeParse(await readBody(request));
    if (!input.success) throw new RequestError(400);
    return Response.json({ progress: await saveLearningProgress(await getSwDatabase(), user._id, slug, lessonId, input.data) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
