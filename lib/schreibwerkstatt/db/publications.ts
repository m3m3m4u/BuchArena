import { claimTitle, ensureCourseAliases } from "./course-aliases";
import type { Db } from "mongodb";
import type { Actor } from "../domain/access";
import { publicationIssues, publicationSchema, type PublicationIssue } from "../domain/publication";
import { creatorSchema } from "../domain/schemas";
import { DraftError, draftRecordSchema, publicationInfo, type DraftRecord } from "./drafts";
import { hasPermission } from "../domain/access";
import { ownsDraftMedia } from "./media";
import { activeCourseFilter } from "./moderation";

export class PublicationError extends Error {
  issues: PublicationIssue[];
  constructor(issues: PublicationIssue[]) { super("PUBLICATION_INCOMPLETE"); this.issues = issues; }
}

/** One atomic document update also works on standalone MongoDB, without transactions.
 * Private edits and the last published snapshot deliberately have independent versions.
 */
export async function publishDraft(db: Db, actor: Actor, id: string, input: { revision: number; version: number; category: string }) {
  if (!hasPermission(actor, "course:create")) throw new DraftError(403);
  const records = db.collection<DraftRecord>("sw_course_drafts");
  const row = await records.findOne({ _id: id, ownerUserId: actor.userId, deletedAt: { $exists: false } });
  if (!row) throw new DraftError(404);
  const record = draftRecordSchema.parse(row);
  if (record.disabledAt) throw new DraftError(403);
  if (record.revision !== input.revision || (record.publication?.version ?? 0) !== input.version) throw new DraftError(409);
  const issues = publicationIssues(record.draft);
  if (issues.length) throw new PublicationError(issues);
  if (!(await ownsDraftMedia(db, actor.userId, record.draft))) throw new DraftError(403);
  const creatorDocument = await db.collection("sw_creators").findOne({ userId: actor.userId });
  if (!creatorDocument) throw new DraftError(403);
  const creator = creatorSchema.parse(creatorDocument);
  const publication = publicationSchema.parse({
    status: "published", version: input.version + 1, slug: record.publication?.slug ?? `kurs-${id}`,
    creatorId: creator._id, courseGroupId: id, category: input.category, sourceRevision: record.revision,
    publishedAt: new Date().toISOString(), snapshot: record.draft,
  });
  const updated = await records.updateOne({ _id: id, ...activeCourseFilter, ownerUserId: actor.userId, revision: input.revision, "publication.version": input.version || { $exists: false } }, { $set: { publication } });
  if (!updated.matchedCount) throw new DraftError(409);
  await ensureCourseAliases(db);
  await claimTitle(db, publication.slug, publication.snapshot.title);
  return publicationInfo(publication);
}

export async function withdrawPublication(db: Db, actor: Actor, id: string, version: number) {
  if (!hasPermission(actor, "course:create")) throw new DraftError(403);
  const records = db.collection<DraftRecord>("sw_course_drafts");
  const result = await records.updateOne({ _id: id, ownerUserId: actor.userId, deletedAt: { $exists: false }, "publication.version": version }, { $set: { "publication.status": "archived" }, $inc: { "publication.version": 1 } });
  if (!result.matchedCount) {
    const exists = await records.findOne({ _id: id, ownerUserId: actor.userId, deletedAt: { $exists: false } }, { projection: { _id: 1 } });
    throw new DraftError(exists ? 409 : 404);
  }
}
