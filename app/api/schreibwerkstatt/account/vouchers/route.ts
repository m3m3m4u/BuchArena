export const runtime = "nodejs";
import { apiError, readBody, requireOrigin, requireUser } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { createCreatorVoucher, listCreatorVouchers } from "@/lib/schreibwerkstatt/db/vouchers";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const data = await listCreatorVouchers(await getSwDatabase(), {
      userId: user._id,
      roles: user.roles,
    });
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    const body = await readBody(request, 16_384);
    const voucher = await createCreatorVoucher(
      await getSwDatabase(),
      { userId: user._id, roles: user.roles },
      body,
    );
    return Response.json({ voucher }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
