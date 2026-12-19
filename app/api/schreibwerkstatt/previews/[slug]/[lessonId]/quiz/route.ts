export const runtime = "nodejs";
import { apiError, readBody, requireOrigin, RequestError } from "@/lib/schreibwerkstatt/api";
import { getCatalog, getPreviewLesson, requireAvailableCatalog } from "@/lib/schreibwerkstatt/catalog";
import { previewQuizRequestSchema, previewQuizSession } from "@/lib/schreibwerkstatt/domain/preview-quiz";
import { QuizAnswerError } from "@/lib/schreibwerkstatt/domain/learning-quiz";

export async function POST(request: Request, context: { params: Promise<{ slug: string; lessonId: string }> }) {
  try {
    requireOrigin(request);
    const { slug, lessonId } = await context.params;
    const input = previewQuizRequestSchema.safeParse(await readBody(request, 200_000));
    if (!input.success || input.data.command.action === "aiGrade") throw new RequestError(400);
    const catalog = requireAvailableCatalog(await getCatalog({ slug }));
    const course = catalog.courses.find((item) => item.slug === slug);
    if (!course?.lessons.some((item) => item.id === lessonId && item.isPreview)) throw new RequestError(404);
    const lesson = await getPreviewLesson(course, lessonId);
    if (!lesson?.questions.length) throw new RequestError(404);
    return Response.json(previewQuizSession(lesson.questions, lesson.publicationVersion, input.data.session, input.data.command), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error instanceof QuizAnswerError ? new RequestError(400) : error); }
}
