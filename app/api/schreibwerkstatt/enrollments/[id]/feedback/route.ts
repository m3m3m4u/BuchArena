export const runtime = "nodejs";
import { z } from "zod";
import { apiError, readBody, RequestError, requireOrigin, requireUser } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { feedbackInputSchema } from "@/lib/schreibwerkstatt/domain/course-feedback";
import { readCourseFeedback, saveCourseFeedback } from "@/lib/schreibwerkstatt/db/course-feedback";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(request);
    const { id } = await context.params;
    const query = z.object({ lessonId: z.uuid().optional() }).strict().safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!z.uuid().safeParse(id).success || !query.success) throw new RequestError(400);
    const feedback = await readCourseFeedback(await getSwDatabase(), { userId: user._id, roles: user.roles }, id, query.data.lessonId ?? null);
    return Response.json({ feedback }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return apiError(error); }
}
export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    const { id } = await context.params;
    const input = feedbackInputSchema.safeParse(await readBody(request, 30000));
    if (!z.uuid().safeParse(id).success || !input.success) throw new RequestError(400);
    const feedback = await saveCourseFeedback(await getSwDatabase(), { userId: user._id, roles: user.roles }, id, input.data);
    return Response.json({ feedback }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return apiError(error); }
}
