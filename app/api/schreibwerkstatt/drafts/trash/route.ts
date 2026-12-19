export const runtime = "nodejs";
import { apiError, RequestError, requireUser } from "@/lib/schreibwerkstatt/api";
import { listQuerySchema } from "@/lib/schreibwerkstatt/domain/list-query";
import { listDeletedDraftPage } from "@/lib/schreibwerkstatt/db/drafts";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const query = listQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) throw new RequestError(400);
    return Response.json(await listDeletedDraftPage(await getSwDatabase(), { userId: user._id, roles: user.roles }, query.data), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
