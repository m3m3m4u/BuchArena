export const runtime = "nodejs";
import { DRAFT_REQUEST_MAX_BYTES } from "@/lib/schreibwerkstatt/domain/draft-limits";
import { z } from "zod";
import { apiError, readBody, RequestError, requireOrigin, requireUser } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { createSavedDraft, listDraftPage } from "@/lib/schreibwerkstatt/db/drafts";
import { draftListQuerySchema } from "@/lib/schreibwerkstatt/domain/draft-list";
import { localDraftSchema } from "@/lib/schreibwerkstatt/domain/local-draft";
export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const query = draftListQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) throw new RequestError(400);
    return Response.json(await listDraftPage(await getSwDatabase(), { userId: user._id, roles: user.roles }, query.data), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
export async function POST(request: Request) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    const body = z.object({ draft: localDraftSchema, clientId: z.uuid().optional() }).strict().safeParse(await readBody(request, DRAFT_REQUEST_MAX_BYTES));
    if (!body.success) throw new RequestError(400);
    const saved = await createSavedDraft(await getSwDatabase(), { userId: user._id, roles: user.roles }, body.data.draft, body.data.clientId);
    return Response.json(saved, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
