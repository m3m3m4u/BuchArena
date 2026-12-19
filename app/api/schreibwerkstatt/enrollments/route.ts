export const runtime = "nodejs";
import { apiError, requireUser, RequestError } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { listLearningPage } from "@/lib/schreibwerkstatt/db/learning";
import { listQuerySchema } from "@/lib/schreibwerkstatt/domain/list-query";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const query = listQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) throw new RequestError(400);
    return Response.json(await listLearningPage(await getSwDatabase(), user._id, query.data), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
