export const runtime = "nodejs";
import { apiError, RequestError, requireUser } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { messageCoursesQuerySchema } from "@/lib/schreibwerkstatt/domain/messages";
import { listMessageCourses } from "@/lib/schreibwerkstatt/db/messages";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const query = messageCoursesQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) throw new RequestError(400);
    return Response.json(await listMessageCourses(await getSwDatabase(), user, query.data), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
