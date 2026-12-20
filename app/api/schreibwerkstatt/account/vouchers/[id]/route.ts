export const runtime = "nodejs";
import { z } from "zod";
import { apiError, readBody, RequestError, requireOrigin, requireUser } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { deleteCreatorVoucher, updateCreatorVoucher } from "@/lib/schreibwerkstatt/db/vouchers";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) throw new RequestError(404);
    const body = await readBody(request, 16_384);
    const voucher = await updateCreatorVoucher(
      await getSwDatabase(),
      { userId: user._id, roles: user.roles },
      id,
      body,
    );
    return Response.json({ voucher }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) throw new RequestError(404);
    await deleteCreatorVoucher(
      await getSwDatabase(),
      { userId: user._id, roles: user.roles },
      id,
    );
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
