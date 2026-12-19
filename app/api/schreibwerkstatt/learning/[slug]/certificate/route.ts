export const runtime = "nodejs";
import { apiError, requireUser, requireOrigin, readBody, RequestError } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { certificateStatus, issueCertificate, certificateDto } from "@/lib/schreibwerkstatt/db/certificates";
import { z } from "zod";
export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  try { const user = await requireUser(request); const { slug } = await context.params; const status = await certificateStatus(await getSwDatabase(), user._id, slug); return Response.json({ eligible: status.eligible, certificate: status.certificate ? certificateDto(status.certificate) : null }, { headers: { "Cache-Control": "no-store" } }); } catch (error) { return apiError(error); }
}
export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  try { requireOrigin(request); const user = await requireUser(request); if (!z.object({}).strict().safeParse(await readBody(request)).success) throw new RequestError(400); const { slug } = await context.params; return Response.json({ certificate: certificateDto(await issueCertificate(await getSwDatabase(), user._id, slug)) }, { status: 201, headers: { "Cache-Control": "no-store" } }); } catch (error) { return apiError(error); }
}
