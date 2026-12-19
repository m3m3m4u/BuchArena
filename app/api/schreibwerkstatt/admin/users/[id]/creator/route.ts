export const runtime = "nodejs";
import { z } from "zod";
import { apiError, readBody, requireOrigin, RequestError } from "@/lib/schreibwerkstatt/api";
import { requireAdmin } from "@/lib/schreibwerkstatt/admin-api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { creatorAccessInputSchema } from "@/lib/schreibwerkstatt/domain/admin";
import { setUserCreatorAccess } from "@/lib/schreibwerkstatt/db/admin";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireOrigin(request);
    const identity = await requireAdmin(request);
    const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) throw new RequestError(404);
    const input = creatorAccessInputSchema.safeParse(await readBody(request, 8192));
    if (!input.success) throw new RequestError(400);
    await setUserCreatorAccess(await getSwDatabase(), identity, id, input.data);
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
