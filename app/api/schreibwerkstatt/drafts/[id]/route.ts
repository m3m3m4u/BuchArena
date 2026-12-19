export const runtime = "nodejs";
import { DRAFT_REQUEST_MAX_BYTES } from "@/lib/schreibwerkstatt/domain/draft-limits";
import { z } from "zod";
import { apiError, readBody, RequestError, requireOrigin, requireUser } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { deleteSavedDraft, readDraft, updateSavedDraft } from "@/lib/schreibwerkstatt/db/drafts";
import { localDraftSchema } from "@/lib/schreibwerkstatt/domain/local-draft";
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(request);
    const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) throw new RequestError(404);
    return Response.json(await readDraft(await getSwDatabase(), { userId: user._id, roles: user.roles }, id), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) throw new RequestError(404);
    const body = z.object({ draft: localDraftSchema, revision: z.number().int().positive() }).strict().safeParse(await readBody(request, DRAFT_REQUEST_MAX_BYTES));
    if (!body.success) throw new RequestError(400);
    return Response.json(await updateSavedDraft(await getSwDatabase(), { userId: user._id, roles: user.roles }, id, body.data.revision, body.data.draft), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) throw new RequestError(404);
    const body = z.object({ revision: z.number().int().positive(), version: z.number().int().nonnegative() }).strict().safeParse(await readBody(request, 1024));
    if (!body.success) throw new RequestError(400);
    await deleteSavedDraft(await getSwDatabase(), { userId: user._id, roles: user.roles }, id, body.data);
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
