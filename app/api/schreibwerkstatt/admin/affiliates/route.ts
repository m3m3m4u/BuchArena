export const runtime = "nodejs";
import { apiError, readBody, requireOrigin, RequestError } from "@/lib/schreibwerkstatt/api";
import { requireAdmin } from "@/lib/schreibwerkstatt/admin-api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { affiliateAdminQuerySchema, affiliateBatchPayoutSchema } from "@/lib/schreibwerkstatt/domain/affiliates";
import { readAffiliatePayoutsAdmin, recordAffiliateBatchPayout } from "@/lib/schreibwerkstatt/db/affiliates";

export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    const query = affiliateAdminQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) throw new RequestError(400);
    return Response.json(await readAffiliatePayoutsAdmin(await getSwDatabase(), query.data), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    requireOrigin(request);
    const identity = await requireAdmin(request);
    const input = affiliateBatchPayoutSchema.safeParse(await readBody(request, 2048));
    if (!input.success) throw new RequestError(400);
    const payout = await recordAffiliateBatchPayout(await getSwDatabase(), identity.principal._id, input.data);
    return Response.json({ recorded: true, payout }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
