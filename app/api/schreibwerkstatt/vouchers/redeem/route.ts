export const runtime = "nodejs";
import { apiError, readBody, RequestError, requireOrigin, requireUser } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { redeemFreeCourseVoucher } from "@/lib/schreibwerkstatt/db/vouchers";
import { voucherRedeemInputSchema } from "@/lib/schreibwerkstatt/domain/vouchers";

export async function POST(request: Request) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    const parsed = voucherRedeemInputSchema.safeParse(await readBody(request, 2048));
    if (!parsed.success) throw new RequestError(400);
    const result = await redeemFreeCourseVoucher(
      await getSwDatabase(),
      user._id,
      parsed.data,
    );
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
