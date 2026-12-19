import type { Db } from "mongodb";
import { z } from "zod";
import { localDraftSchema, type LocalDraft } from "../domain/local-draft";
import { hasPermission, type Actor } from "../domain/access";
import { publicationSchema, type PublicationInfo } from "../domain/publication";
import { ownsDraftMedia } from "./media";
import { listQuerySchema, escapedSearch, type ListQuery } from "../domain/list-query";
import type { DraftStatus } from "../domain/draft-list";
import type { SupportedLocale } from "../i18n/config";

export const draftRecordSchema = z.object({ _id: z.uuid(), ownerUserId: z.uuid(), revision: z.number().int().positive(), draft: localDraftSchema, publication: publicationSchema.optional(), deletedAt: z.date().optional(), disabledAt: z.date().optional(), adminVersion: z.number().int().nonnegative().optional(), createdAt: z.date(), updatedAt: z.date() });
export type DraftRecord = z.infer<typeof draftRecordSchema>;
export type SavedDraft = { id: string; revision: number; draft: LocalDraft; updatedAt: string };
export function publicationInfo(value: DraftRecord["publication"]): PublicationInfo | null {
  if (!value) return null;
  const { status, version, slug, category, sourceRevision, publishedAt } = value;
  return { status, version, slug, category, sourceRevision, publishedAt };
}
export class DraftError extends Error {
  status: 403 | 404 | 409;
  constructor(status: 403 | 404 | 409) { super("DRAFT_REQUEST_FAILED"); this.status = status; }
}
const dto = (record: DraftRecord): SavedDraft => ({ id: record._id, revision: record.revision, draft: record.draft, updatedAt: record.updatedAt.toISOString() });
function authorize(actor: Actor) { if (!hasPermission(actor, "course:create")) throw new DraftError(403); }

export async function listDraftPage(db: Db, actor: Actor, query: ListQuery & { status?: DraftStatus; language?: SupportedLocale } = listQuerySchema.parse({})) {
  authorize(actor);
  const collection = db.collection<DraftRecord>("sw_course_drafts");
  const languageFilter = query.language === "de"
    ? { $or: [{ "draft.language": "de" }, { "draft.language": { $exists: false } }] }
    : query.language ? { "draft.language": query.language } : {};
  const owned = { ownerUserId: actor.userId, deletedAt: { $exists: false }, ...languageFilter };
  const status = query.status ?? "all";
  const statusFilter = status === "working" ? { $or: [{ "publication.status": { $nin: ["published", "archived"] } }, { "publication.status": "published", $expr: { $ne: ["$revision", "$publication.sourceRevision"] } }] } : status === "all" ? {} : { "publication.status": status };
  const filter = { ...owned, ...statusFilter, ...(query.q ? { "draft.title": { $regex: escapedSearch(query.q), $options: "i" } } : {}) };
  const [total, rows, statistics] = await Promise.all([
    collection.countDocuments(filter),
    collection.find(filter, { projection: { _id: 1, revision: 1, "draft.title": 1, updatedAt: 1, "publication.status": 1, "publication.version": 1, "publication.slug": 1, "publication.category": 1, "publication.sourceRevision": 1, "publication.publishedAt": 1 } }).sort({ updatedAt: -1, _id: -1 }).skip(query.offset).limit(query.limit).toArray(),
    collection.aggregate<{ all: number; working: number; published: number; archived: number }>([
      { $match: owned },
      { $group: { _id: null, all: { $sum: 1 },
        published: { $sum: { $cond: [{ $eq: ["$publication.status", "published"] }, 1, 0] } },
        archived: { $sum: { $cond: [{ $eq: ["$publication.status", "archived"] }, 1, 0] } },
        working: { $sum: { $cond: [{ $or: [{ $not: [{ $in: [{ $ifNull: ["$publication.status", ""] }, ["published", "archived"]] }] }, { $and: [{ $eq: ["$publication.status", "published"] }, { $ne: ["$revision", "$publication.sourceRevision"] }] }] }, 1, 0] } },
      } }, { $project: { _id: 0 } },
    ]).toArray(),
  ]);
  const drafts = rows.map(row => ({ id: row._id, revision: row.revision, title: row.draft.title, updatedAt: row.updatedAt.toISOString(), publication: publicationInfo(row.publication) }));
  return { drafts, total, nextOffset: query.offset + rows.length < total ? query.offset + rows.length : null, counts: statistics[0] ?? { all: 0, working: 0, published: 0, archived: 0 } };
}
export async function listDrafts(db: Db, actor: Actor) { return (await listDraftPage(db, actor)).drafts; }
export async function listDeletedDraftPage(db: Db, actor: Actor, query: ListQuery = listQuerySchema.parse({})) {
  authorize(actor);
  const collection = db.collection<DraftRecord>("sw_course_drafts");
  const filter = { ownerUserId: actor.userId, deletedAt: { $exists: true }, ...(query.q ? { "draft.title": { $regex: escapedSearch(query.q), $options: "i" } } : {}) };
  const [total, rows] = await Promise.all([
    collection.countDocuments(filter),
    collection.find(filter, { projection: { _id: 1, revision: 1, "draft.title": 1, updatedAt: 1, deletedAt: 1, "publication.version": 1 } }).sort({ deletedAt: -1, _id: -1 }).skip(query.offset).limit(query.limit).toArray(),
  ]);
  const drafts = rows.map(row => ({ id: row._id, revision: row.revision, title: row.draft.title, deletedAt: row.deletedAt!.toISOString(), version: row.publication?.version ?? 0 }));
  return { drafts, total, nextOffset: query.offset + rows.length < total ? query.offset + rows.length : null };
}
export async function readDraft(db: Db, actor: Actor, id: string): Promise<SavedDraft> {
  authorize(actor);
  const row = await db.collection<DraftRecord>("sw_course_drafts").findOne({ _id: id, ownerUserId: actor.userId, deletedAt: { $exists: false } });
  if (!row) throw new DraftError(404);
  return dto(draftRecordSchema.parse(row));
}
export async function createSavedDraft(db: Db, actor: Actor, input: unknown, clientId?: string): Promise<SavedDraft> {
  authorize(actor);
  const now = new Date();
  const record = draftRecordSchema.parse({ _id: clientId ?? crypto.randomUUID(), ownerUserId: actor.userId, revision: 1, draft: input, createdAt: now, updatedAt: now });
  if (!(await ownsDraftMedia(db, actor.userId, record.draft))) throw new DraftError(403);
  const collection = db.collection<DraftRecord>("sw_course_drafts");
  await collection.createIndex({ ownerUserId: 1, updatedAt: -1 });
  try { await collection.insertOne(record); }
  catch (error) {
    if (!clientId || !(error && typeof error === "object" && "code" in error && error.code === 11000)) throw error;
    // A retried create returns the existing owned record and never overwrites it.
    return readDraft(db, actor, clientId);
  }
  return dto(record);
}
export async function updateSavedDraft(db: Db, actor: Actor, id: string, revision: number, input: unknown): Promise<SavedDraft> {
  authorize(actor);
  const draft = localDraftSchema.parse(input);
  if (!(await ownsDraftMedia(db, actor.userId, draft))) throw new DraftError(403);
  const row = await db.collection<DraftRecord>("sw_course_drafts").findOneAndUpdate({ _id: id, ownerUserId: actor.userId, revision, deletedAt: { $exists: false } }, { $set: { draft, updatedAt: new Date() }, $inc: { revision: 1 } }, { returnDocument: "after" });
  if (row) return dto(draftRecordSchema.parse(row));
  const exists = await db.collection<DraftRecord>("sw_course_drafts").findOne({ _id: id, ownerUserId: actor.userId, deletedAt: { $exists: false } }, { projection: { _id: 1 } });
  throw new DraftError(exists ? 409 : 404);
}

/** Retain snapshots and financial/learning references, but revoke every live course entry point. */
export async function deleteSavedDraft(db: Db, actor: Actor, id: string, input: { revision: number; version: number }) {
  authorize(actor);
  const records = db.collection<DraftRecord>("sw_course_drafts");
  const owned = { _id: id, ownerUserId: actor.userId, deletedAt: { $exists: false } };
  const row = await records.findOne(owned);
  if (!row) throw new DraftError(404);
  if (row.revision !== input.revision || (row.publication?.version ?? 0) !== input.version) throw new DraftError(409);
  const now = new Date();
  const result = await records.updateOne({ ...owned, revision: input.revision, "publication.version": input.version || { $exists: false } }, {
    $set: { deletedAt: now, updatedAt: now, ...(row.publication ? { "publication.status": "archived" as const } : {}) },
    $inc: { revision: 1, ...(row.publication ? { "publication.version": 1 } : {}) },
  });
  if (!result.matchedCount) throw new DraftError(await records.findOne(owned, { projection: { _id: 1 } }) ? 409 : 404);
}

/** Restore the same course identity privately; publishing always remains an explicit action. */
export async function restoreSavedDraft(db: Db, actor: Actor, id: string, input: { revision: number; version: number }) {
  authorize(actor);
  const records = db.collection<DraftRecord>("sw_course_drafts");
  const owned = { _id: id, ownerUserId: actor.userId, deletedAt: { $exists: true } };
  const row = await records.findOne(owned);
  if (!row) throw new DraftError(404);
  if (row.revision !== input.revision || (row.publication?.version ?? 0) !== input.version) throw new DraftError(409);
  const result = await records.updateOne({ ...owned, revision: input.revision, "publication.version": input.version || { $exists: false } }, {
    $unset: { deletedAt: "" },
    $set: { updatedAt: new Date(), ...(row.publication ? { "publication.status": "archived" as const } : {}) },
    $inc: { revision: 1, ...(row.publication ? { "publication.version": 1 } : {}) },
  });
  if (!result.matchedCount) throw new DraftError(await records.findOne(owned, { projection: { _id: 1 } }) ? 409 : 404);
}
