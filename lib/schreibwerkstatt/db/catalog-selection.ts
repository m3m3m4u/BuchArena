import type { Db, Document } from "mongodb";
import { randomBytes } from "node:crypto";
import type { CatalogFilters } from "../domain/catalog";
import { defaultLocale, type SupportedLocale } from "../i18n/config";
import { activeCourseFilter, creatorIsActive } from "./moderation";
export type CatalogQuery = Partial<CatalogFilters> & { slug?: string; creatorSlug?: string; language?: SupportedLocale; offset?: number; selectionSeed?: string; hasYoutube?: boolean; title?: string };
export async function selectCatalog(db: Db, query: CatalogQuery) {
  const selectionSeed = query.selectionSeed ?? randomBytes(16).toString("hex");
  const mixed = !query.slug && (!query.sort || query.sort === "selection");
  const language = query.language ?? defaultLocale;
  // A public course URL identifies its content independently of a visitor's UI language.
  const filterLanguage = query.language !== undefined || !query.slug;
  let creator = query.creatorSlug ? await db.collection("sw_creators").findOne({ slug: query.creatorSlug }) : null;
  if (creator && !await creatorIsActive(db, String(creator._id))) creator = null;
  const youtubeFilter = query.hasYoutube ? { "publication.snapshot.lessons": { $elemMatch: { blocks: { $elemMatch: { type: "video", mediaId: { $exists: false }, url: { $regex: /^https:\/\/(?:youtube\.com|www\.youtube\.com|m\.youtube\.com|music\.youtube\.com|youtube-nocookie\.com|www\.youtube-nocookie\.com|youtu\.be|www\.youtu\.be)(?:\/|$)/i } } } } } } : {};
  const pipeline: Document[] = [
    { $match: { ...activeCourseFilter, "publication.status": "published", ...youtubeFilter, ...(filterLanguage ? { "publication.snapshot.language": language } : {}), ...(query.slug ? { "publication.slug": query.slug } : {}), ...(query.creatorSlug ? { "publication.creatorId": creator?._id ?? "missing" } : {}) } },
    { $project: { _id: 1, source: { $literal: "workshop" }, slug: "$publication.slug", title: "$publication.snapshot.title", summary: "$publication.snapshot.summary", category: "$publication.category", creatorId: "$publication.creatorId", priceCents: { $ifNull: ["$publication.snapshot.priceCents", 0] }, sortDate: "$publication.publishedAt" } },
    { $unionWith: { coll: "sw_courses", pipeline: [
      { $match: { ...activeCourseFilter, status: "published", ...(query.hasYoutube ? { _id: { $exists: false } } : {}), ...(filterLanguage ? { language } : {}), ...(query.slug ? { slug: query.slug } : {}), ...(query.creatorSlug ? { creatorId: creator?._id ?? "missing" } : {}) } },
      { $lookup: { from: "sw_products", let: { courseId: "$_id" }, pipeline: [{ $match: { status: "published", type: "course", $expr: { $in: ["$$courseId", "$courseIds"] } } }, { $limit: 1 }], as: "sale" } },
      { $project: { _id: 1, source: { $literal: "normalized" }, slug: 1, title: 1, summary: 1, category: 1, creatorId: 1, priceCents: { $ifNull: [{ $arrayElemAt: ["$sale.priceCents", 0] }, null] }, sortDate: { $dateToString: { date: "$createdAt", format: "%Y-%m-%dT%H:%M:%S.%LZ" } } } },
    ] } },
    { $lookup: { from: "sw_creators", localField: "creatorId", foreignField: "_id", as: "author" } }, { $match: { "author.0": { $exists: true }, ...(query.creatorSlug ? { creatorId: creator?._id ?? "missing" } : {}), ...(query.slug ? { slug: query.slug } : {}) } },
    { $lookup: { from: "sw_users", localField: "author.userId", foreignField: "_id", as: "owner" } }, { $match: { "owner.disabledAt": { $exists: false } } },
  ];
  const conditions: Document[] = [];
  if (query.title?.trim()) { const regex = query.title.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); conditions.push({ title: { $regex: regex, $options: "i" } }); }
  if (query.query?.trim()) { const regex = query.query.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); conditions.push({ $or: ["title", "summary", "category", "author.name"].map((field) => ({ [field]: { $regex: regex, $options: "i" } })) }); }
  if (query.category) conditions.push({ category: query.category });
  if (query.price === "free") conditions.push({ priceCents: 0 });
  if (query.price === "paid") conditions.push({ priceCents: { $gt: 0 } });
  const filtered = conditions.length ? [{ $match: { $and: conditions } }] : [];
  const order = query.sort === "title" ? { title: 1, _id: 1 } : query.sort === "price" ? { priceOrder: 1, _id: 1 } : { sortDate: -1, _id: -1 };
  const offset = query.offset ?? 0;
  // Keep one course per subject in each round, with a stable seeded order.
  // Rank and paginate in MongoDB so the application never receives all candidates.
  const ordering: Document[] = mixed ? [
    { $set: {
      selectionCategory: { $ifNull: ["$category", ""] },
      selectionRank: { hash: { $toHashedIndexKey: { $concat: [{ $literal: `${selectionSeed}:course:` }, "$_id"] } }, id: "$_id" },
    } },
    { $setWindowFields: {
      partitionBy: "$selectionCategory", sortBy: { selectionRank: 1 },
      output: { selectionRound: { $documentNumber: {} } },
    } },
    { $set: { subjectRank: { $toHashedIndexKey: { $concat: [{ $literal: `${selectionSeed}:subject:` }, "$selectionCategory"] } } } },
    { $sort: { selectionRound: 1, subjectRank: 1, selectionCategory: 1, _id: 1 } },
  ] : [{ $addFields: { priceOrder: { $ifNull: ["$priceCents", 1e15] } } }, { $sort: order }];
  pipeline.push({ $facet: {
    page: [...filtered, ...ordering, { $skip: offset }, { $limit: query.slug ? 1 : 25 }, { $project: { _id: 1, source: 1, slug: 1, category: 1, creatorSlug: { $arrayElemAt: ["$author.slug", 0] } } }],
    total: [...filtered, { $count: "value" }], categories: [{ $group: { _id: "$category", count: { $sum: 1 } } }, { $sort: { _id: 1 } }],
  } });
  const [result] = await db.collection("sw_course_drafts").aggregate(pipeline, { collation: { locale: "de", strength: 2 } }).toArray();
  const page = (result?.page ?? []) as { _id: string; source: string; slug: string; category?: string; creatorSlug: string }[];
  return { page: page.slice(0, 24), selectionSeed, total: result?.total[0]?.value ?? 0, nextOffset: page.length > 24 ? offset + 24 : null, categories: (result?.categories ?? []).map((row: { _id: string; count: number }) => ({ name: row._id, count: row.count })), creator };
}
