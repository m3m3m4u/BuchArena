export const runtime = "nodejs";
import { z } from "zod";
import { apiError, requireUser, requireOrigin, readBody, RequestError } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { readCreatorProfile, updateCreatorProfile } from "@/lib/schreibwerkstatt/db/creator-profile";
import { creatorProfileInputSchema } from "@/lib/schreibwerkstatt/domain/creator-profile";
import { DraftError } from "@/lib/schreibwerkstatt/db/drafts";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    return Response.json({ profile: await readCreatorProfile(await getSwDatabase(), { userId: user._id, roles: user.roles }) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
export async function PUT(request: Request) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    const body = z.object({ profile: creatorProfileInputSchema, updatedAt: z.iso.datetime() }).strict().safeParse(await readBody(request));
    if (!body.success) throw new RequestError(400);
    const profile = await updateCreatorProfile(await getSwDatabase(), { userId: user._id, roles: user.roles }, body.data.profile, body.data.updatedAt);
    return Response.json({ profile }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof DraftError && error.status === 409) return Response.json({ error: getDictionary().account.profile.conflict }, { status: 409, headers: { "Cache-Control": "no-store" } });
    if (error instanceof RequestError && [400, 413, 415].includes(error.status)) return Response.json({ error: getDictionary().account.profile.invalid }, { status: error.status, headers: { "Cache-Control": "no-store" } });
    return apiError(error);
  }
}
