export const runtime = "nodejs";
import { apiError, requireUser } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { certificateDto } from "@/lib/schreibwerkstatt/db/certificates";
import { certificateSchema, type Certificate } from "@/lib/schreibwerkstatt/domain/certificate";
export async function GET(request: Request) {
  try { const user = await requireUser(request); const rows = await (await getSwDatabase()).collection<Certificate>("sw_certificates").find({ userId: user._id }).sort({ issuedAt: -1 }).limit(100).toArray(); return Response.json({ certificates: rows.map((row) => certificateDto(certificateSchema.parse(row))) }, { headers: { "Cache-Control": "no-store" } }); } catch (error) { return apiError(error); }
}
