export const runtime = "nodejs";
import { z } from "zod";
import { apiError, requireUser, requireOrigin, RequestError, readBody } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { enrollFree, getEnrollment } from "@/lib/schreibwerkstatt/db/learning";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(request);
    const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) throw new RequestError(404);
    return Response.json({ enrollment: await getEnrollment(await getSwDatabase(), user._id, id) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) throw new RequestError(404);
    const hasBody = request.headers.has("content-type") || request.headers.has("transfer-encoding") || Number(request.headers.get("content-length")) > 0;
    if (hasBody && !z.object({}).strict().safeParse(await readBody(request)).success) throw new RequestError(400);
    return Response.json({ enrollment: await enrollFree(await getSwDatabase(), user._id, id) }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
