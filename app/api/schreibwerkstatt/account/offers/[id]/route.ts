export const runtime = "nodejs";
import { z } from "zod";
import { apiError, readBody, RequestError, requireOrigin, requireUser } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { offerInputSchema } from "@/lib/schreibwerkstatt/domain/offers";
import { offerCreator, saveOffer } from "@/lib/schreibwerkstatt/db/offers";
export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  try { requireOrigin(request); const user = await requireUser(request); const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) throw new RequestError(404);
    const input = z.object({ offer: offerInputSchema, version: z.number().int().positive() }).strict().safeParse(await readBody(request)); if (!input.success) throw new RequestError(400);
    const db = await getSwDatabase(); const creatorId = await offerCreator(db, { userId: user._id, roles: user.roles });
    return Response.json({ offer: await saveOffer(db, creatorId, input.data.offer, id, input.data.version) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
