export const runtime = "nodejs";
import { z } from "zod";
import { apiError, readBody, requireOrigin, requireUser, RequestError } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { affiliateSettingsSchema, affiliateAliasSettingsSchema, AffiliateError } from "@/lib/schreibwerkstatt/domain/affiliates";
import { readAffiliateReport, setAffiliateActive, setAffiliateAlias } from "@/lib/schreibwerkstatt/db/affiliates";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const query = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1) }).strict().safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) throw new RequestError(400);
    return Response.json(await readAffiliateReport(await getSwDatabase(), user, query.data.page), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return apiError(error); }
}
export async function POST(request: Request) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    const input = affiliateSettingsSchema.safeParse(await readBody(request, 1024));
    if (!input.success) throw new RequestError(400);
    const db = await getSwDatabase();
    await setAffiliateActive(db, user, input.data.active);
    return Response.json(await readAffiliateReport(db, user), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return apiError(error); }
}

export async function PATCH(request: Request) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    const input = affiliateAliasSettingsSchema.safeParse(await readBody(request, 1024));
    if (!input.success) throw new AffiliateError(400, "Verwende für deinen Linknamen 3–32 Kleinbuchstaben, Zahlen oder Bindestriche zwischen Wörtern.");
    const db = await getSwDatabase();
    await setAffiliateAlias(db, user, input.data.alias);
    return Response.json(await readAffiliateReport(db, user), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return apiError(error); }
}
