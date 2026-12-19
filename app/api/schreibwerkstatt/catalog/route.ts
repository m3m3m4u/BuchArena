export const runtime = "nodejs";
import { z } from "zod";
import { getCatalog } from "@/lib/schreibwerkstatt/catalog";
import { apiError, RequestError } from "@/lib/schreibwerkstatt/api";
import { supportedLocales } from "@/lib/schreibwerkstatt/i18n/config";
export async function GET(request: Request) {
  try { const query = z.object({ offset: z.coerce.number().int().min(0).max(1_000_000).optional(), selectionSeed: z.string().regex(/^[a-f0-9]{32}$/).optional(), query: z.string().max(200).optional(), title: z.string().max(200).optional(), hasYoutube: z.enum(["true", "false", "1", "0"]).transform((value) => value === "true" || value === "1").optional(), category: z.string().max(100).optional(), price: z.enum(["all", "free", "paid"]).optional(), sort: z.enum(["selection", "price", "title"]).optional(), creatorSlug: z.string().max(200).optional(), language: z.enum(supportedLocales).optional() }).strict().safeParse(Object.fromEntries(new URL(request.url).searchParams)); if (!query.success) throw new RequestError(400);
    const catalog = await getCatalog(query.data); if (catalog.mode === "unavailable") throw new RequestError(503);
    return Response.json(catalog, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
