export const runtime = "nodejs";
import { apiError, readBody, RequestError, requireOrigin } from "@/lib/schreibwerkstatt/api";
import { currentSwUser } from "@/lib/schreibwerkstatt/auth";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { previewCourseVoucher } from "@/lib/schreibwerkstatt/db/vouchers";
import { voucherPreviewInputSchema } from "@/lib/schreibwerkstatt/domain/vouchers";

export async function POST(request: Request) {
  try {
    requireOrigin(request);
    const parsed = voucherPreviewInputSchema.safeParse(await readBody(request, 2048));
    if (!parsed.success) throw new RequestError(400);
    const user = await currentSwUser(request.headers);
    const ipHeader = process.env.AUTH_TRUSTED_IP_HEADER;
    const forwarded = ipHeader ? request.headers.get(ipHeader)?.split(",")[0]?.trim() : undefined;
    const rateKey = user?._id ?? (forwarded ? `ip:${forwarded.slice(0, 64)}` : "anon");
    const voucher = await previewCourseVoucher(
      await getSwDatabase(),
      user?._id ?? null,
      parsed.data,
      rateKey,
    );
    return Response.json({ voucher }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
