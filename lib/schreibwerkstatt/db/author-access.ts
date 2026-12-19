import type { Db } from "mongodb";
import { hasPermission, type Actor } from "../domain/access";
import { AuthorDataError } from "../domain/author-report";
import { publicationSchema } from "../domain/publication";
import type { Creator } from "../domain/schemas";
import type { DraftRecord } from "./drafts";

export async function authorCreatorId(db: Db, actor: Actor): Promise<string> {
  if (!hasPermission(actor, "course:create")) throw new AuthorDataError(403);
  const creator = await db.collection<Creator>("sw_creators").findOne({ userId: actor.userId }, { projection: { _id: 1 } });
  if (!creator) throw new AuthorDataError(403);
  return creator._id;
}
export async function authorCourses(db: Db, actor: Actor) {
  const creatorId = await authorCreatorId(db, actor);
  const records = await db.collection<DraftRecord>("sw_course_drafts").find({ ownerUserId: actor.userId, "publication.creatorId": creatorId }, { projection: { _id: 1, publication: 1 } }).toArray();
  return { creatorId, courses: records.map(row => ({ id: row._id, publication: publicationSchema.parse(row.publication) })) };
}
