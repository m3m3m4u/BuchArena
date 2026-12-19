export const runtime = "nodejs";
import { apiError, RequestError, requireUser } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { authorReportQuerySchema } from "@/lib/schreibwerkstatt/domain/author-report";
import { exportAuthorSales, readAuthorReport } from "@/lib/schreibwerkstatt/db/author-report";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const input = authorReportQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!input.success || (input.data.format && input.data.view !== "sales")) throw new RequestError(400);
    const actor = { userId: user._id, roles: user.roles };
    const db = await getSwDatabase();
    if (input.data.format) return new Response(await exportAuthorSales(db, actor, input.data), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="verkaeufe.csv"', "Cache-Control": "private, no-store" } });
    return Response.json(await readAuthorReport(db, actor, input.data), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return apiError(error); }
}
