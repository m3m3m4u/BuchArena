export const runtime = "nodejs";
import { z } from "zod";
import { apiError, readBody, RequestError, requireOrigin, requireUser } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { messagePageSchema, readMessageSchema, replyMessageSchema } from "@/lib/schreibwerkstatt/domain/messages";
import { markConversationRead, readConversation, replyToConversation } from "@/lib/schreibwerkstatt/db/messages";

type Context = { params: Promise<{ id: string }> };
async function threadId(context: Context) {
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) throw new RequestError(404);
  return id;
}
export async function GET(request: Request, context: Context) {
  try {
    const user = await requireUser(request); const id = await threadId(context);
    const query = messagePageSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) throw new RequestError(400);
    return Response.json(await readConversation(await getSwDatabase(), user, id, query.data.page), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
export async function POST(request: Request, context: Context) {
  try {
    requireOrigin(request); const user = await requireUser(request); const id = await threadId(context);
    const body = replyMessageSchema.safeParse(await readBody(request, 25000));
    if (!body.success) throw new RequestError(400);
    return Response.json(await replyToConversation(await getSwDatabase(), user, id, body.data), { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
export async function PATCH(request: Request, context: Context) {
  try {
    requireOrigin(request); const user = await requireUser(request); const id = await threadId(context);
    const body = readMessageSchema.safeParse(await readBody(request, 1000));
    if (!body.success) throw new RequestError(400);
    await markConversationRead(await getSwDatabase(), user, id, body.data.messageId);
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
