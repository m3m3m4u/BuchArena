export const runtime = "nodejs";
import { apiError, readBody, RequestError, requireOrigin, requireUser } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { messagePageSchema, newMessageSchema } from "@/lib/schreibwerkstatt/domain/messages";
import { createConversation, listConversations } from "@/lib/schreibwerkstatt/db/messages";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const query = messagePageSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) throw new RequestError(400);
    return Response.json(await listConversations(await getSwDatabase(), user, query.data.page), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
export async function POST(request: Request) {
  try {
    requireOrigin(request); const user = await requireUser(request);
    const body = newMessageSchema.safeParse(await readBody(request, 25000));
    if (!body.success) throw new RequestError(400);
    return Response.json(await createConversation(await getSwDatabase(), user, body.data), { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
