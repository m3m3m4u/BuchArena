import type { Db } from "mongodb";
import { randomUUID } from "node:crypto";
import { offerSchema, type Offer, type OfferInput, type PublicOffer } from "@/lib/schreibwerkstatt/domain/offers";
import { publicationSchema } from "@/lib/schreibwerkstatt/domain/publication";
import type { DraftRecord } from "./drafts";
import type { Creator } from "@/lib/schreibwerkstatt/domain/schemas";
import { RequestError } from "@/lib/schreibwerkstatt/api";
import { hasPermission, type Actor } from "@/lib/schreibwerkstatt/domain/access";
import { activeCourseFilter, creatorIsActive } from "./moderation";
import { paymentsAvailable } from "@/lib/schreibwerkstatt/domain/payments";
export const offerDto = (row: Offer) => ({ id: row._id, version: row.version, title: row.title, priceCents: row.priceCents, courseIds: row.courseIds, status: row.status });
export async function offerCreator(db: Db, actor: Actor) {
  if (!hasPermission(actor, "course:create")) throw new RequestError(403);
  const creator = await db.collection<Creator>("sw_creators").findOne({ userId: actor.userId });
  if (!creator) throw new RequestError(403);
  return creator._id;
}
export async function offerCourses(db: Db, creatorId: string) {
  if (!await creatorIsActive(db, creatorId)) return [];
  const records = await db.collection<DraftRecord>("sw_course_drafts").find({ ...activeCourseFilter, "publication.creatorId": creatorId, "publication.status": "published" }).toArray();
  return records.map((row) => { const publication = publicationSchema.parse(row.publication); return { id: row._id, title: publication.snapshot.title, slug: publication.slug }; });
}
export async function saveOffer(db: Db, creatorId: string, input: OfferInput, id?: string, version?: number) {
  const collection = db.collection<Offer>("sw_offers");
  if (id && !await collection.findOne({ _id: id, creatorId })) throw new RequestError(404);
  const courses = await offerCourses(db, creatorId);
  // Archiving also works after one of the included courses has been withdrawn.
  if (input.status !== "archived" && input.courseIds.some((id) => !courses.some((course) => course.id === id))) throw new RequestError(403);
  const now = new Date();
  if (id) {
    const saved = await collection.findOneAndUpdate({ _id: id, creatorId, version }, { $set: { ...input, updatedAt: now }, $inc: { version: 1 } }, { returnDocument: "after" });
    if (!saved) throw new RequestError(409);
    return offerDto(offerSchema.parse(saved));
  }
  const row = offerSchema.parse({ ...input, _id: randomUUID(), creatorId, version: 1, createdAt: now, updatedAt: now });
  await collection.insertOne(row); return offerDto(row);
}
export async function publicOffers(db: Db, courseId: string): Promise<PublicOffer[]> {
  const rows = await db.collection<Offer>("sw_offers").find({ status: "published", courseIds: courseId }).sort({ updatedAt: -1 }).limit(50).toArray();
  const result: PublicOffer[] = [];
  for (const raw of rows) {
    const offer = offerSchema.parse(raw); const all = await offerCourses(db, offer.creatorId);
    const courses = offer.courseIds.flatMap((id) => all.filter((course) => course.id === id));
    if (courses.length !== offer.courseIds.length) continue;
    result.push({ id: offer._id, title: offer.title, priceCents: offer.priceCents, currency: "EUR", checkoutAvailable: offer.priceCents >= 50 && paymentsAvailable(process.env), courses });
  }
  return result;
}
