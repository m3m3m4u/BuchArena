export const runtime = "nodejs";
import { z } from "zod";
import { apiError, requireUser, requireOrigin, RequestError } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import type { Certificate } from "@/lib/schreibwerkstatt/domain/certificate";
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try { requireOrigin(request); const user = await requireUser(request); const { id } = await context.params; if (!z.uuid().safeParse(id).success) throw new RequestError(404); const result = await (await getSwDatabase()).collection<Certificate>("sw_certificates").updateOne({ _id: id, userId: user._id }, { $set: { revokedAt: new Date(), active: false } }); if (!result.matchedCount) throw new RequestError(404); return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } }); } catch (error) { return apiError(error); }
}
