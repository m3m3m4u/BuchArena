export const runtime = "nodejs";
import { z } from "zod";
import { siteOrigin } from "@/lib/schreibwerkstatt/domain/site-url";
import { apiError, requireUser, RequestError } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { SW_COLLECTIONS } from "@/lib/schreibwerkstatt/db/collection-names";
import { certificateSchema, type Certificate } from "@/lib/schreibwerkstatt/domain/certificate";
import { certificatePdf } from "@/lib/schreibwerkstatt/certificate-pdf";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(request);
    const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) throw new RequestError(404);
    const row = await (await getSwDatabase())
      .collection<Certificate>(SW_COLLECTIONS.certificates)
      .findOne({ _id: id, userId: user._id, active: true, revokedAt: { $exists: false } });
    if (!row) throw new RequestError(404);
    const bytes = await certificatePdf(certificateSchema.parse(row), siteOrigin(), getDictionary().certificates);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="bucharena-schreibwerkstatt-abschlussnachweis.pdf"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
