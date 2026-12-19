export const runtime = "nodejs";
import { z } from "zod";
import { apiError, readBody, RequestError, requireOrigin, requireUser } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { feedbackReplySchema } from "@/lib/schreibwerkstatt/domain/course-feedback";
import { replyToCourseFeedback } from "@/lib/schreibwerkstatt/db/course-feedback";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    const { id } = await context.params;
    const input = feedbackReplySchema.safeParse(await readBody(request, 30000));
    if (!z.uuid().safeParse(id).success || !input.success) throw new RequestError(400);
    const feedback = await replyToCourseFeedback(await getSwDatabase(), { userId: user._id, roles: user.roles }, id, input.data);
    return Response.json({ feedback }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return apiError(error); }
}
