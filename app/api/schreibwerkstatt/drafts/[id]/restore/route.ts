export const runtime = "nodejs";
import { z } from "zod";
import { apiError, readBody, RequestError, requireOrigin, requireUser } from "@/lib/schreibwerkstatt/api";
import { restoreSavedDraft } from "@/lib/schreibwerkstatt/db/drafts";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) throw new RequestError(404);
    const body = z.object({ revision: z.number().int().positive(), version: z.number().int().nonnegative() }).strict().safeParse(await readBody(request, 1024));
    if (!body.success) throw new RequestError(400);
    await restoreSavedDraft(await getSwDatabase(), { userId: user._id, roles: user.roles }, id, body.data);
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
