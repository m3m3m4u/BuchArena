export const runtime = "nodejs";
import { z } from "zod";
import { apiError, requireUser, RequestError } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { paymentOrderStatus } from "@/lib/schreibwerkstatt/db/payments";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(request);
    const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) throw new RequestError(404);
    return Response.json(await paymentOrderStatus(await getSwDatabase(), user._id, id), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
