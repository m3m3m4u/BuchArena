export const runtime = "nodejs";
import { z } from "zod";
import { apiError, readBody, RequestError, requireOrigin, requireUser } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { publishDraft, withdrawPublication, PublicationError } from "@/lib/schreibwerkstatt/db/publications";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) throw new RequestError(404);
    const body = z.object({ revision: z.number().int().positive(), version: z.number().int().nonnegative(), category: z.string().trim().min(1).max(100) }).strict().safeParse(await readBody(request));
    if (!body.success) throw new RequestError(400);
    const publication = await publishDraft(await getSwDatabase(), { userId: user._id, roles: user.roles }, id, body.data);
    return Response.json({ publication }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof PublicationError) return Response.json({ error: getDictionary().account.publication.incomplete, issues: error.issues.slice(0, 100) }, { status: 422, headers: { "Cache-Control": "no-store" } });
    return apiError(error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) throw new RequestError(404);
    const body = z.object({ version: z.number().int().positive() }).strict().safeParse(await readBody(request));
    if (!body.success) throw new RequestError(400);
    await withdrawPublication(await getSwDatabase(), { userId: user._id, roles: user.roles }, id, body.data.version);
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
