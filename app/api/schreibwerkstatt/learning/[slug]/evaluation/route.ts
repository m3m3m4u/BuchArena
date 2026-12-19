export const runtime = "nodejs";
import { apiError, readBody, requireOrigin, requireUser } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { evaluationInputSchema, EvaluationError } from "@/lib/schreibwerkstatt/domain/course-evaluation";
import { readCourseEvaluation, saveCourseEvaluation } from "@/lib/schreibwerkstatt/db/course-evaluations";

type Context = { params: Promise<{ slug: string }> };
export async function GET(request: Request, context: Context) {
  try {
    const user = await requireUser(request); const { slug } = await context.params;
    return Response.json(await readCourseEvaluation(await getSwDatabase(), user._id, slug), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
export async function PUT(request: Request, context: Context) {
  try {
    requireOrigin(request); const user = await requireUser(request); const { slug } = await context.params;
    const body = evaluationInputSchema.safeParse(await readBody(request, 350000));
    if (!body.success) throw new EvaluationError(400, "Bitte prüfe deine Antworten. Freitext darf höchstens 4.000 Zeichen enthalten.");
    return Response.json({ response: await saveCourseEvaluation(await getSwDatabase(), user._id, slug, body.data) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
