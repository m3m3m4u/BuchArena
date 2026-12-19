export const runtime = "nodejs";
import { z } from "zod";
import { apiError, RequestError } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { publicOffers } from "@/lib/schreibwerkstatt/db/offers";
export async function GET(request: Request) {
  try { const query = z.object({ courseId: z.uuid() }).strict().safeParse(Object.fromEntries(new URL(request.url).searchParams)); if (!query.success) throw new RequestError(400);
    return Response.json({ offers: await publicOffers(await getSwDatabase(), query.data.courseId) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
