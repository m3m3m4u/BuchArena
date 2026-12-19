export const runtime = "nodejs";
import { z } from "zod";
import { apiError, RequestError } from "@/lib/schreibwerkstatt/api";
import { searchPublicCourses } from "@/lib/schreibwerkstatt/public-course-api";
import { supportedLocales } from "@/lib/schreibwerkstatt/i18n/config";

const responseHeaders = {
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const booleanParameter = z.enum(["true", "false", "1", "0"]).transform((value) => value === "true" || value === "1");

function withHeaders(response: Response) {
  for (const [name, value] of Object.entries(responseHeaders)) response.headers.set(name, value);
  return response;
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: responseHeaders });
}

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const parsed = z.object({
      title: z.string().trim().max(200).optional(),
      hasYoutube: booleanParameter.optional(),
      language: z.enum(supportedLocales).optional(),
      offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
      limit: z.coerce.number().int().min(1).max(100).default(25),
    }).safeParse({
      title: params.get("title") ?? params.get("q") ?? params.get("query") ?? undefined,
      hasYoutube: params.get("hasYoutube") ?? params.get("youtube") ?? undefined,
      language: params.get("language") ?? undefined,
      offset: params.get("offset") ?? undefined,
      limit: params.get("limit") ?? undefined,
    });
    if (!parsed.success) throw new RequestError(400);
    return withHeaders(Response.json(await searchPublicCourses(parsed.data)));
  } catch (error) {
    return withHeaders(apiError(error));
  }
}
