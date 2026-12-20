import { ObjectId, type Db, type Document, type Filter } from "mongodb";
import { getUsersCollection } from "@/lib/mongodb";
import { AdminError, type AdminQuery, type AdminReport, type CreatorAccessInput, type ModerationInput } from "../domain/admin";
import { authorSaleSchema, reportDateRange, type AuthorSale } from "../domain/author-report";
import { escapedSearch } from "../domain/list-query";
import type { User } from "../domain/schemas";
import { localDraftSchema, type LocalDraft } from "../domain/local-draft";
import { publicationSchema } from "../domain/publication";
import { SW_COLLECTIONS } from "./collection-names";
import { activateCreator } from "./accounts";
import { adminTarget, auditAdmin, authorizeAdmin, type AdminIdentity } from "./admin-identity";

const pageSize = 25;
// Include accounts that registered before domain users were eagerly created.
const userStages: Document[] = [
  { $project: { _id: 1, name: 1, email: 1, roles: 1, disabledAt: 1, adminVersion: 1, createdAt: 1 } },
  ];
const courseStages: Document[] = [
  { $project: { _id: 1, source: { $literal: "workshop" }, title: "$draft.title", ownerUserId: 1, disabledAt: 1, deletedAt: 1, adminVersion: 1, status: { $ifNull: ["$publication.status", "draft"] }, slug: "$publication.slug", createdAt: 1, updatedAt: 1 } },
  { $unionWith: { coll: "sw_courses", pipeline: [
    { $lookup: { from: "sw_creators", localField: "creatorId", foreignField: "_id", as: "creator" } },
    { $project: { _id: 1, source: { $literal: "normalized" }, title: 1, ownerUserId: { $arrayElemAt: ["$creator.userId", 0] }, disabledAt: 1, deletedAt: { $literal: null }, adminVersion: 1, status: 1, slug: 1, createdAt: 1, updatedAt: 1 } },
  ] } },
  { $lookup: { from: "sw_users", localField: "ownerUserId", foreignField: "_id", as: "owner" } },
];
export async function readAdminReport(db: Db, identity: AdminIdentity, query: AdminQuery): Promise<AdminReport> {
  authorizeAdmin(identity);
  const range = reportDateRange(query);
  const saleFilter: Filter<AuthorSale> = { currency: "EUR", ...(range ? { purchasedAt: range } : {}) };
  const [users, drafts, normalized, amounts] = await Promise.all([
    db.collection("sw_users").aggregate([...userStages, { $count: "value" }]).toArray(),
    db.collection("sw_course_drafts").countDocuments(), db.collection("sw_courses").countDocuments(),
    db.collection<AuthorSale>("sw_sales").aggregate([{ $match: { ...saleFilter, paymentStatus: { $in: ["paid", "refunded"] } } }, { $group: {
      _id: null, paidSales: { $sum: 1 }, grossCents: { $sum: "$amountCents" }, refundedCents: { $sum: "$refundedCents" },
      feeCents: { $sum: { $ifNull: ["$feeCents", 0] } }, missingFees: { $sum: { $cond: [{ $eq: [{ $ifNull: ["$feeCents", null] }, null] }, 1, 0] } },
      pendingPayoutCents: { $sum: { $cond: [{ $eq: ["$payoutStatus", "pending"] }, { $ifNull: ["$payoutCents", 0] }, 0] } },
      paidOutCents: { $sum: { $cond: [{ $eq: ["$payoutStatus", "paid"] }, { $ifNull: ["$payoutCents", 0] }, 0] } },
      missingPayouts: { $sum: { $cond: [{ $and: [{ $ne: ["$payoutStatus", "not_applicable"] }, { $eq: [{ $ifNull: ["$payoutCents", null] }, null] }] }, 1, 0] } },
    } }]).toArray(),
  ]);
  const sum = amounts[0];
  const result: AdminReport = { view: query.view, page: query.page, pageSize, total: 0, users: [], courses: [], sales: [], summary: {
    users: users[0]?.value ?? 0, courses: drafts + normalized, paidSales: sum?.paidSales ?? 0, grossCents: sum?.grossCents ?? 0, refundedCents: sum?.refundedCents ?? 0,
    feeCents: sum?.missingFees ? null : sum?.feeCents ?? 0, pendingPayoutCents: sum?.missingPayouts ? null : sum?.pendingPayoutCents ?? 0, paidOutCents: sum?.missingPayouts ? null : sum?.paidOutCents ?? 0,
  } };
  const search = query.q ? escapedSearch(query.q) : null;
  const facet = { $facet: { rows: [{ $sort: { createdAt: -1, _id: -1 } }, { $skip: (query.page - 1) * pageSize }, { $limit: pageSize }], total: [{ $count: "value" }] } };
  if (query.view === "users") {
    const [page] = await db.collection("sw_users").aggregate([...userStages, ...(search ? [{ $match: { $or: ["name", "email"].map(field => ({ [field]: { $regex: search, $options: "i" } })) } }] : []), facet]).toArray();
    result.total = page?.total[0]?.value ?? 0;
    result.users = (page?.rows ?? []).map((row: Document) => ({ id: String(row._id), name: row.name, email: row.email, roles: row.roles ?? ["user"], disabled: Boolean(row.disabledAt), version: row.adminVersion ?? 0, createdAt: new Date(row.createdAt).toISOString() }));
  } else if (query.view === "courses") {
    const statusFilter: Document[] = query.courseStatus === "disabled"
      ? [{ $match: { disabledAt: { $exists: true, $ne: null } } }]
      : query.courseStatus && query.courseStatus !== "all"
        ? [{ $match: { status: query.courseStatus } }]
        : [];
    const [page] = await db.collection(SW_COLLECTIONS.courseDrafts).aggregate([
      ...courseStages,
      ...statusFilter,
      ...(search ? [{ $match: { $or: ["title", "owner.name", "owner.email"].map(field => ({ [field]: { $regex: search, $options: "i" } })) } }] : []),
      facet,
    ]).toArray();
    result.total = page?.total[0]?.value ?? 0;
    result.courses = (page?.rows ?? []).map((row: Document) => ({
      id: String(row._id),
      source: row.source,
      title: row.title || "Unbenannter Kurs",
      ownerName: row.owner[0]?.name ?? "Unbekanntes Konto",
      ownerEmail: row.owner[0]?.email ?? null,
      status: row.status,
      disabled: Boolean(row.disabledAt),
      deleted: Boolean(row.deletedAt),
      updatedAt: new Date(row.updatedAt ?? row.createdAt).toISOString(),
      version: row.adminVersion ?? 0,
      slug: row.slug ?? null,
    }));
  } else {
    const filter = { ...saleFilter, ...(search ? { $or: ["reference", "courseTitle", "invoiceNumber"].map(field => ({ [field]: { $regex: search, $options: "i" } })) } : {}) };
    result.total = await db.collection<AuthorSale>("sw_sales").countDocuments(filter);
    const rows = (await db.collection<AuthorSale>("sw_sales").find(filter).sort({ purchasedAt: -1, _id: -1 }).skip((query.page - 1) * pageSize).limit(pageSize).toArray()).map(row => authorSaleSchema.parse(row));
    const people = await db.collection<User>("sw_users").find({ _id: { $in: rows.flatMap(row => [row.userId, row.creatorId]) } }, { projection: { name: 1, email: 1 } }).toArray();
    const creators = await db.collection<{ _id: string; name: string }>("sw_creators").find({ _id: { $in: rows.map(row => row.creatorId) } }, { projection: { name: 1 } }).toArray();
    result.sales = rows.map(row => ({ id: row._id, reference: row.reference, courseTitle: row.courseTitle, buyerEmail: people.find(user => user._id === row.userId)?.email ?? null, creatorName: creators.find(creator => creator._id === row.creatorId)?.name ?? people.find(user => user._id === row.creatorId)?.name ?? "Unbekannter Anbieter", purchasedAt: row.purchasedAt.toISOString(), amountCents: row.amountCents, refundedCents: row.refundedCents, feeCents: row.feeCents, payoutCents: row.payoutCents, paymentStatus: row.paymentStatus, payoutStatus: row.payoutStatus }));
  }
  return result;
}

export async function moderateUser(db: Db, identity: AdminIdentity, id: string, input: ModerationInput) {
  const admin = authorizeAdmin(identity);
  const target = await adminTarget(db, id);
  // Administrators are protected from account lockout, including concurrent actions.
  if (target.roles.includes("admin") || id === admin._id) throw new AdminError(403);
  if ((target.adminVersion ?? 0) !== input.version) throw new AdminError(409);
  await auditAdmin(db, admin._id, input.disabled ? "user.disable" : "user.enable", id, input.reason, { expectedVersion: input.version });
  const update = await db.collection<User>("sw_users").updateOne({ _id: id, roles: { $ne: "admin" }, ...(input.version === 0 ? { $or: [{ adminVersion: 0 }, { adminVersion: { $exists: false } }] } : { adminVersion: input.version }) }, {
    $set: { updatedAt: new Date(), ...(input.disabled ? { disabledAt: new Date() } : {}) }, $inc: { adminVersion: 1 }, ...(!input.disabled ? { $unset: { disabledAt: "" as const } } : {}),
  });
  if (!update.matchedCount) throw new AdminError(409);
  if (input.disabled) {
  }
}

export async function setUserCreatorAccess(db: Db, identity: AdminIdentity, id: string, input: CreatorAccessInput) {
  const admin = authorizeAdmin(identity);
  const target = await adminTarget(db, id);
  if (target.roles.includes("admin")) throw new AdminError(403);
  if ((target.adminVersion ?? 0) !== input.version) throw new AdminError(409);
  await auditAdmin(
    db,
    admin._id,
    input.creator ? "user.creator.grant" : "user.creator.revoke",
    id,
    input.reason,
    { expectedVersion: input.version },
  );
  const versionFilter = input.version === 0
    ? { $or: [{ adminVersion: 0 }, { adminVersion: { $exists: false } }] }
    : { adminVersion: input.version };
  const update = await db.collection<User>("sw_users").updateOne(
    { _id: id, roles: { $ne: "admin" }, ...versionFilter },
    {
      $set: { updatedAt: new Date() },
      $inc: { adminVersion: 1 },
      ...(input.creator ? { $addToSet: { roles: "creator" } } : { $pull: { roles: "creator" } }),
    },
  );
  if (!update.matchedCount) throw new AdminError(409);
  if (input.creator) {
    await activateCreator(db, target);
  }
  const linked = await db
    .collection<{ _id: string; email: string; bucharenaUserId?: string; bucharenaUsername?: string }>("sw_users")
    .findOne({ _id: id }, { projection: { email: 1, bucharenaUserId: 1, bucharenaUsername: 1 } });
  const baUsers = await getUsersCollection();
  const baFilter =
    linked?.bucharenaUserId && ObjectId.isValid(linked.bucharenaUserId)
      ? { _id: new ObjectId(linked.bucharenaUserId) }
      : linked?.bucharenaUsername
        ? { username: linked.bucharenaUsername }
        : { email: (linked?.email ?? target.email).trim().toLowerCase() };
  await baUsers.updateOne(baFilter, { $set: { schreibwerkstattCreator: input.creator } });
}
export async function moderateCourse(db: Db, identity: AdminIdentity, id: string, source: "workshop" | "normalized", input: ModerationInput) {
  const admin = authorizeAdmin(identity);
  const collection = db.collection<{ _id: string; adminVersion?: number; disabledAt?: Date }>(source === "workshop" ? SW_COLLECTIONS.courseDrafts : SW_COLLECTIONS.courses);
  const row = await collection.findOne({ _id: id }, { projection: { adminVersion: 1 } });
  if (!row) throw new AdminError(404);
  if ((row.adminVersion ?? 0) !== input.version) throw new AdminError(409);
  await auditAdmin(db, admin._id, input.disabled ? "course.disable" : "course.enable", id, input.reason, { source, expectedVersion: input.version });
  const result = await collection.updateOne({ _id: id, ...(input.version === 0 ? { $or: [{ adminVersion: 0 }, { adminVersion: { $exists: false } }] } : { adminVersion: input.version }) }, {
    ...(input.disabled ? { $set: { disabledAt: new Date() } } : { $unset: { disabledAt: "" as const } }), $inc: { adminVersion: 1 },
  });
  if (!result.matchedCount) throw new AdminError(409);
}

export type AdminCoursePreviewData = {
  id: string;
  revision: number;
  draft: LocalDraft;
  status: "published" | "archived" | "draft";
  disabled: boolean;
  deleted: boolean;
  slug: string | null;
  category: string | null;
  publishedAt: string | null;
  updatedAt: string;
  createdAt: string;
  ownerName: string;
  ownerEmail: string | null;
  creatorSlug: string | null;
  hasUnpublishedChanges: boolean;
};

/** Read any course draft (including unpublished, archived, disabled, or trashed) for admin review. */
export async function readAdminCoursePreview(db: Db, identity: AdminIdentity, id: string): Promise<AdminCoursePreviewData> {
  authorizeAdmin(identity);
  const record = await db.collection<{
    _id: string;
    draft: unknown;
    publication?: unknown;
    ownerUserId?: string;
    revision?: number;
    disabledAt?: Date;
    deletedAt?: Date;
    createdAt?: Date;
    updatedAt?: Date;
  }>(SW_COLLECTIONS.courseDrafts).findOne({ _id: id });
  if (!record) throw new AdminError(404);
  const draft = localDraftSchema.parse(record.draft);
  const publication = record.publication ? publicationSchema.parse(record.publication) : null;
  const [owner, creator] = await Promise.all([
    record.ownerUserId ? db.collection<User>(SW_COLLECTIONS.users).findOne({ _id: String(record.ownerUserId) }, { projection: { name: 1, email: 1 } }) : null,
    record.ownerUserId ? db.collection<{ name: string; slug: string }>(SW_COLLECTIONS.creators).findOne({ userId: String(record.ownerUserId) }, { projection: { name: 1, slug: 1 } }) : null,
  ]);
  const revision = typeof record.revision === "number" ? record.revision : 1;
  const status = publication?.status ?? "draft";
  return {
    id: String(record._id),
    revision,
    draft,
    status,
    disabled: Boolean(record.disabledAt),
    deleted: Boolean(record.deletedAt),
    slug: publication?.slug ?? null,
    category: publication?.category ?? null,
    publishedAt: publication?.publishedAt ?? null,
    updatedAt: new Date(record.updatedAt ?? record.createdAt ?? Date.now()).toISOString(),
    createdAt: new Date(record.createdAt ?? Date.now()).toISOString(),
    ownerName: creator?.name ?? owner?.name ?? "Unbekanntes Konto",
    ownerEmail: owner?.email ?? null,
    creatorSlug: creator?.slug ?? null,
    hasUnpublishedChanges: Boolean(publication && publication.status === "published" && publication.sourceRevision !== revision),
  };
}
