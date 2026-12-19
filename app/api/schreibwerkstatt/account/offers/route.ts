export const runtime = "nodejs";
import { apiError, readBody, RequestError, requireOrigin, requireUser } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { offerInputSchema, type Offer } from "@/lib/schreibwerkstatt/domain/offers";
import { offerCreator, offerCourses, offerDto, saveOffer } from "@/lib/schreibwerkstatt/db/offers";
export async function GET(request: Request) {
  try { const user = await requireUser(request); const db = await getSwDatabase(); const creatorId = await offerCreator(db, { userId: user._id, roles: user.roles });
    const offers = await db.collection<Offer>("sw_offers").find({ creatorId }).sort({ updatedAt: -1 }).limit(100).toArray();
    return Response.json({ offers: offers.map(offerDto), courses: await offerCourses(db, creatorId) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
export async function POST(request: Request) {
  try { requireOrigin(request); const user = await requireUser(request); const db = await getSwDatabase(); const creatorId = await offerCreator(db, { userId: user._id, roles: user.roles });
    const input = offerInputSchema.safeParse(await readBody(request)); if (!input.success) throw new RequestError(400);
    return Response.json({ offer: await saveOffer(db, creatorId, input.data) }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
