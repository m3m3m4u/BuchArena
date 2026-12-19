export const runtime = "nodejs";
import { apiError, RequestError } from "@/lib/schreibwerkstatt/api";
import { requireAdmin } from "@/lib/schreibwerkstatt/admin-api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { adminQuerySchema } from "@/lib/schreibwerkstatt/domain/admin";
import { readAdminReport } from "@/lib/schreibwerkstatt/db/admin";

export async function GET(request: Request) {
  try {
    const identity = await requireAdmin(request);
    const input = adminQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!input.success) throw new RequestError(400);
    return Response.json(await readAdminReport(await getSwDatabase(), identity, input.data), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return apiError(error); }
}
