import type { Db, Document } from "mongodb";
import { AFFILIATE_RATE_BPS, STANDARD_PLATFORM_RATE_BPS } from "../domain/affiliates";
import {
  CreatorPayoutError,
  evaluateCreatorPayoutSchedule,
  viennaDateParts,
  viennaYearStart,
  type AdminCreatorPayoutHistoryRow,
  type AdminCreatorPayoutRow,
  type AdminCreatorPayoutsReport,
  type AdminCreatorPayoutsSummary,
  type CreatorPayoutAdminQuery,
  type CreatorPayoutEntry,
  type CreatorPayoutInput,
  type CreatorPayoutOverview,
  type CreatorPayoutRecord,
} from "../domain/creator-payouts";
import type { AuthorSale } from "../domain/author-report";
import type { User } from "../domain/schemas";
import { auditAdmin } from "./admin-identity";

const PAGE_SIZE = 25;
const duplicate = (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === 11000);

export type SaleRevenueShare = {
  hasAffiliate: boolean;
  netCents: number;
  retainedTaxCents: number;
  authorShareCents: number;
  affiliateShareCents: number;
  platformShareCents: number;
};

export async function ensureCreatorPayoutIndexes(db: Db) {
  await Promise.all([
    db.collection("sw_creator_payouts").createIndexes([
      { key: { creatorId: 1, createdAt: -1 } },
      { key: { createdAt: -1 } },
      { key: { creatorId: 1, reference: 1 }, unique: true },
    ]),
    db.collection("sw_creator_payout_locks").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]);
}

export function saleShareStages(match: Document = {}): Document[] {
  return [
    { $match: { ...match, currency: "EUR", paymentStatus: { $in: ["paid", "refunded"] } } },
    { $lookup: { from: "sw_affiliate_referrals", localField: "userId", foreignField: "_id", as: "referralDocs" } },
    { $lookup: { from: "sw_creators", localField: "creatorId", foreignField: "_id", as: "sellerDocs" } },
    {
      $set: {
        referral: { $arrayElemAt: ["$referralDocs", 0] },
        refundSafe: { $ifNull: ["$refundedCents", 0] },
        taxSafe: { $min: [{ $max: [{ $ifNull: ["$taxCents", 0] }, 0] }, "$amountCents"] },
      },
    },
    {
      $set: {
        effectiveAffiliateId: {
          $cond: [
            { $ne: [{ $type: "$affiliateId" }, "missing"] },
            "$affiliateId",
            {
              $cond: [
                {
                  $and: [
                    { $gt: [{ $size: "$referralDocs" }, 0] },
                    { $gte: ["$purchasedAt", "$referral.createdAt"] },
                    { $lt: ["$purchasedAt", "$referral.expiresAt"] },
                  ],
                },
                "$referral.affiliateId",
                null,
              ],
            },
          ],
        },
        validAmounts: {
          $and: [
            { $gte: ["$amountCents", 0] },
            { $lte: ["$amountCents", 10_000_000] },
            { $gte: ["$refundSafe", 0] },
            { $lte: ["$refundSafe", "$amountCents"] },
          ],
        },
      },
    },
    {
      $set: {
        retainedGrossCents: {
          $cond: [
            { $and: ["$validAmounts", { $eq: ["$paymentStatus", "paid"] }] },
            { $subtract: ["$amountCents", "$refundSafe"] },
            0,
          ],
        },
        hasAffiliate: {
          $and: [
            { $eq: [{ $type: "$effectiveAffiliateId" }, "string"] },
            "$validAmounts",
            { $ne: ["$userId", "$effectiveAffiliateId"] },
            { $ne: ["$creatorId", "$effectiveAffiliateId"] },
            { $not: [{ $in: ["$effectiveAffiliateId", "$sellerDocs.userId"] }] },
          ],
        },
      },
    },
    {
      $set: {
        retainedCents: {
          $cond: [
            { $or: [{ $lte: ["$retainedGrossCents", 0] }, { $lte: ["$amountCents", 0] }] },
            0,
            {
              $cond: [
                { $eq: ["$refundSafe", 0] },
                { $subtract: ["$amountCents", "$taxSafe"] },
                {
                  $floor: {
                    $divide: [
                      {
                        $add: [
                          { $multiply: [2, { $subtract: ["$amountCents", "$taxSafe"] }, "$retainedGrossCents"] },
                          "$amountCents",
                        ],
                      },
                      { $cond: [{ $gt: ["$amountCents", 0] }, { $multiply: [2, "$amountCents"] }, 1] },
                    ],
                  },
                },
              ],
            },
          ],
        },
      },
    },
    {
      $set: {
        retainedTaxCents: { $subtract: ["$retainedGrossCents", "$retainedCents"] },
      },
    },
    {
      $set: {
        affiliateShareCents: {
          $cond: [
            "$hasAffiliate",
            { $floor: { $divide: [{ $add: [{ $multiply: ["$retainedCents", AFFILIATE_RATE_BPS] }, 5000] }, 10000] } },
            0,
          ],
        },
      },
    },
    {
      $set: {
        afterAffiliateCents: { $subtract: ["$retainedCents", "$affiliateShareCents"] },
      },
    },
    {
      $set: {
        platformShareCents: {
          $floor: { $divide: [{ $add: [{ $multiply: ["$afterAffiliateCents", STANDARD_PLATFORM_RATE_BPS] }, 5000] }, 10000] },
        },
      },
    },
    {
      $set: {
        authorShareCents: { $subtract: ["$afterAffiliateCents", "$platformShareCents"] },
      },
    },
  ];
}

export async function readSaleSplitsByIds(db: Db, saleIds: string[]): Promise<Map<string, SaleRevenueShare>> {
  const result = new Map<string, SaleRevenueShare>();
  if (!saleIds.length) return result;
  const rows = await db.collection<AuthorSale>("sw_sales").aggregate<{
    _id: string;
    hasAffiliate: boolean;
    retainedCents: number;
    retainedTaxCents: number;
    authorShareCents: number;
    affiliateShareCents: number;
    platformShareCents: number;
  }>([
    ...saleShareStages({ _id: { $in: saleIds } }),
    { $project: { hasAffiliate: 1, retainedCents: 1, retainedTaxCents: 1, authorShareCents: 1, affiliateShareCents: 1, platformShareCents: 1 } },
  ]).toArray();
  for (const row of rows) {
    result.set(row._id, {
      hasAffiliate: Boolean(row.hasAffiliate),
      netCents: row.retainedCents,
      retainedTaxCents: row.retainedTaxCents,
      authorShareCents: row.authorShareCents,
      affiliateShareCents: row.affiliateShareCents,
      platformShareCents: row.platformShareCents,
    });
  }
  return result;
}

export async function readAuthorShareTotal(db: Db, filter: Document): Promise<number> {
  const [row] = await db.collection<AuthorSale>("sw_sales").aggregate<{ total: number }>([
    ...saleShareStages(filter),
    { $group: { _id: null, total: { $sum: "$authorShareCents" } } },
  ]).toArray();
  return row?.total ?? 0;
}

function payoutEntry(row: CreatorPayoutRecord): CreatorPayoutEntry {
  return {
    id: row._id,
    amountCents: row.amountCents,
    periodKind: row.periodKind,
    reference: row.reference,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function readCreatorPayoutOverview(db: Db, creatorId: string, now = new Date()): Promise<CreatorPayoutOverview> {
  const yearStart = viennaYearStart(viennaDateParts(now).year);
  const [salesRows, paidRows, history] = await Promise.all([
    db.collection<AuthorSale>("sw_sales").aggregate<{
      paidSalesCount: number;
      affiliateSalesCount: number;
      earnedCents: number;
      priorYearEarnedCents: number;
    }>([
      ...saleShareStages({ creatorId }),
      {
        $group: {
          _id: null,
          paidSalesCount: { $sum: 1 },
          affiliateSalesCount: { $sum: { $cond: ["$hasAffiliate", 1, 0] } },
          earnedCents: { $sum: "$authorShareCents" },
          priorYearEarnedCents: {
            $sum: { $cond: [{ $lt: ["$purchasedAt", yearStart] }, "$authorShareCents", 0] },
          },
        },
      },
    ]).toArray(),
    db.collection<CreatorPayoutRecord>("sw_creator_payouts").aggregate<{ paidOutCents: number }>([
      { $match: { creatorId } },
      { $group: { _id: null, paidOutCents: { $sum: "$amountCents" } } },
    ]).toArray(),
    db.collection<CreatorPayoutRecord>("sw_creator_payouts")
      .find({ creatorId })
      .sort({ createdAt: -1, _id: -1 })
      .limit(50)
      .toArray(),
  ]);

  const earnedCents = salesRows[0]?.earnedCents ?? 0;
  const paidOutCents = paidRows[0]?.paidOutCents ?? 0;
  const balanceCents = earnedCents - paidOutCents;
  const priorYearUnpaidCents = Math.max(0, (salesRows[0]?.priorYearEarnedCents ?? 0) - paidOutCents);

  return {
    earnedCents,
    paidOutCents,
    balanceCents,
    paidSalesCount: salesRows[0]?.paidSalesCount ?? 0,
    affiliateSalesCount: salesRows[0]?.affiliateSalesCount ?? 0,
    schedule: evaluateCreatorPayoutSchedule({ balanceCents, priorYearUnpaidCents, now }),
    payouts: history.map(payoutEntry),
  };
}

export async function readCreatorPayoutsAdmin(
  db: Db,
  query: CreatorPayoutAdminQuery,
  now = new Date(),
): Promise<AdminCreatorPayoutsReport> {
  const yearStart = viennaYearStart(viennaDateParts(now).year);
  const [salesByCreator, payoutsByCreator, recentPayoutDocs] = await Promise.all([
    db.collection<AuthorSale>("sw_sales").aggregate<{
      _id: string;
      paidSalesCount: number;
      affiliateSalesCount: number;
      grossCents: number;
      taxCents: number;
      refundedCents: number;
      retainedCents: number;
      authorShareCents: number;
      affiliateShareCents: number;
      platformShareCents: number;
      priorYearEarnedCents: number;
      lastSaleAt: Date | null;
    }>([
      ...saleShareStages({}),
      {
        $group: {
          _id: "$creatorId",
          paidSalesCount: { $sum: 1 },
          affiliateSalesCount: { $sum: { $cond: ["$hasAffiliate", 1, 0] } },
          grossCents: { $sum: "$amountCents" },
          taxCents: { $sum: "$retainedTaxCents" },
          refundedCents: { $sum: "$refundSafe" },
          retainedCents: { $sum: "$retainedCents" },
          authorShareCents: { $sum: "$authorShareCents" },
          affiliateShareCents: { $sum: "$affiliateShareCents" },
          platformShareCents: { $sum: "$platformShareCents" },
          priorYearEarnedCents: {
            $sum: { $cond: [{ $lt: ["$purchasedAt", yearStart] }, "$authorShareCents", 0] },
          },
          lastSaleAt: { $max: "$purchasedAt" },
        },
      },
    ]).toArray(),
    db.collection<CreatorPayoutRecord>("sw_creator_payouts").aggregate<{
      _id: string;
      paidOutCents: number;
      lastPayoutAt: Date | null;
    }>([
      {
        $group: {
          _id: "$creatorId",
          paidOutCents: { $sum: "$amountCents" },
          lastPayoutAt: { $max: "$createdAt" },
        },
      },
    ]).toArray(),
    db.collection<CreatorPayoutRecord>("sw_creator_payouts")
      .find({})
      .sort({ createdAt: -1, _id: -1 })
      .limit(25)
      .toArray(),
  ]);

  const creatorIds = Array.from(new Set([
    ...salesByCreator.map(row => row._id),
    ...payoutsByCreator.map(row => row._id),
    ...recentPayoutDocs.map(row => row.creatorId),
  ]));

  const creatorDocs = creatorIds.length
    ? await db.collection<{ _id: string; userId?: string; name?: string; slug?: string }>("sw_creators")
      .find({ _id: { $in: creatorIds } }, { projection: { _id: 1, userId: 1, name: 1, slug: 1 } })
      .toArray()
    : [];

  const userIds = Array.from(new Set([
    ...creatorIds,
    ...creatorDocs.map(doc => doc.userId).filter((value): value is string => Boolean(value)),
    ...recentPayoutDocs.map(doc => doc.adminId),
  ]));

  const userDocs = userIds.length
    ? await db.collection<User>("sw_users")
      .find({ _id: { $in: userIds } }, { projection: { _id: 1, name: 1, email: 1 } })
      .toArray()
    : [];

  const creatorById = new Map(creatorDocs.map(doc => [doc._id, doc]));
  const userById = new Map(userDocs.map(doc => [doc._id, doc]));
  const salesMap = new Map(salesByCreator.map(row => [row._id, row]));
  const payoutMap = new Map(payoutsByCreator.map(row => [row._id, row]));

  const resolveCreatorIdentity = (creatorId: string) => {
    const creator = creatorById.get(creatorId);
    const owner = userById.get(creator?.userId ?? creatorId);
    return {
      name: creator?.name ?? owner?.name ?? "Unbekannter Kursersteller",
      email: owner?.email ?? null,
      slug: creator?.slug ?? null,
    };
  };

  const allCreatorIds = Array.from(new Set([
    ...salesByCreator.map(row => row._id),
    ...payoutsByCreator.map(row => row._id),
  ]));

  const allRows: AdminCreatorPayoutRow[] = allCreatorIds.map(creatorId => {
    const identity = resolveCreatorIdentity(creatorId);
    const sales = salesMap.get(creatorId);
    const payouts = payoutMap.get(creatorId);
    const authorShareCents = sales?.authorShareCents ?? 0;
    const paidOutCents = payouts?.paidOutCents ?? 0;
    const balanceCents = authorShareCents - paidOutCents;
    const priorYearUnpaidCents = Math.max(0, (sales?.priorYearEarnedCents ?? 0) - paidOutCents);
    return {
      creatorId,
      creatorName: identity.name,
      creatorEmail: identity.email,
      creatorSlug: identity.slug,
      paidSalesCount: sales?.paidSalesCount ?? 0,
      affiliateSalesCount: sales?.affiliateSalesCount ?? 0,
      grossCents: sales?.grossCents ?? 0,
      taxCents: sales?.taxCents ?? 0,
      refundedCents: sales?.refundedCents ?? 0,
      retainedCents: sales?.retainedCents ?? 0,
      authorShareCents,
      affiliateShareCents: sales?.affiliateShareCents ?? 0,
      platformShareCents: sales?.platformShareCents ?? 0,
      paidOutCents,
      balanceCents,
      lastSaleAt: sales?.lastSaleAt ? sales.lastSaleAt.toISOString() : null,
      lastPayoutAt: payouts?.lastPayoutAt ? payouts.lastPayoutAt.toISOString() : null,
      schedule: evaluateCreatorPayoutSchedule({ balanceCents, priorYearUnpaidCents, now }),
    };
  });

  const summary: AdminCreatorPayoutsSummary = {
    totalCreators: allRows.length,
    dueCreatorsCount: 0,
    dueTotalCents: 0,
    openTotalCents: 0,
    belowThresholdTotalCents: 0,
    negativeTotalCents: 0,
    earnedTotalCents: 0,
    paidOutTotalCents: 0,
    platformShareTotalCents: 0,
    affiliateShareTotalCents: 0,
  };

  for (const row of allRows) {
    summary.earnedTotalCents += row.authorShareCents;
    summary.paidOutTotalCents += row.paidOutCents;
    summary.platformShareTotalCents += row.platformShareCents;
    summary.affiliateShareTotalCents += row.affiliateShareCents;
    if (row.schedule.dueNow) {
      summary.dueCreatorsCount += 1;
      summary.dueTotalCents += row.balanceCents;
    }
    if (row.balanceCents > 0) {
      summary.openTotalCents += row.balanceCents;
      if (!row.schedule.dueNow) summary.belowThresholdTotalCents += row.balanceCents;
    } else if (row.balanceCents < 0) {
      summary.negativeTotalCents += row.balanceCents;
    }
  }

  const needle = query.q.trim().toLowerCase();
  const filtered = allRows
    .filter(row => {
      if (query.filter === "due" && !row.schedule.dueNow) return false;
      if (query.filter === "open" && row.balanceCents <= 0) return false;
      if (query.filter === "settled" && row.balanceCents > 0) return false;
      if (!needle) return true;
      return (
        row.creatorName.toLowerCase().includes(needle)
        || (row.creatorEmail?.toLowerCase().includes(needle) ?? false)
        || (row.creatorSlug?.toLowerCase().includes(needle) ?? false)
      );
    })
    .sort((a, b) => {
      if (a.schedule.dueNow !== b.schedule.dueNow) return a.schedule.dueNow ? -1 : 1;
      const aOpen = a.balanceCents > 0 ? 1 : 0;
      const bOpen = b.balanceCents > 0 ? 1 : 0;
      if (aOpen !== bOpen) return bOpen - aOpen;
      if (a.balanceCents !== b.balanceCents) return b.balanceCents - a.balanceCents;
      return a.creatorName.localeCompare(b.creatorName, "de");
    });

  const skip = (query.page - 1) * PAGE_SIZE;
  const creators = filtered.slice(skip, skip + PAGE_SIZE);

  const recentPayouts: AdminCreatorPayoutHistoryRow[] = recentPayoutDocs.map(doc => ({
    ...payoutEntry(doc),
    creatorId: doc.creatorId,
    creatorName: resolveCreatorIdentity(doc.creatorId).name,
    adminName: userById.get(doc.adminId)?.name ?? "Administration",
  }));

  return {
    filter: query.filter,
    page: query.page,
    pageSize: PAGE_SIZE,
    total: filtered.length,
    summary,
    creators,
    recentPayouts,
  };
}

export async function recordCreatorPayout(db: Db, adminId: string, input: CreatorPayoutInput): Promise<CreatorPayoutEntry> {
  await ensureCreatorPayoutIndexes(db);
  const [creatorDoc, hasSale, hasPayout] = await Promise.all([
    db.collection<{ _id: string }>("sw_creators").findOne({ _id: input.creatorId }, { projection: { _id: 1 } }),
    db.collection<AuthorSale>("sw_sales").findOne({ creatorId: input.creatorId }, { projection: { _id: 1 } }),
    db.collection<CreatorPayoutRecord>("sw_creator_payouts").findOne({ creatorId: input.creatorId }, { projection: { _id: 1 } }),
  ]);
  if (!creatorDoc && !hasSale && !hasPayout) {
    throw new CreatorPayoutError(404, "Kursersteller nicht gefunden.");
  }

  const locks = db.collection<{ _id: string; expiresAt: Date }>("sw_creator_payout_locks");
  try {
    await locks.insertOne({ _id: input.creatorId, expiresAt: new Date(Date.now() + 30_000) });
  } catch (error) {
    if (duplicate(error)) {
      throw new CreatorPayoutError(
        409,
        "Für diesen Kursersteller wird gerade bereits eine Auszahlung erfasst. Bitte kurz warten und erneut versuchen.",
      );
    }
    throw error;
  }

  try {
    const existing = await db.collection<CreatorPayoutRecord>("sw_creator_payouts").findOne({ _id: input.idempotencyKey });
    if (existing) throw new CreatorPayoutError(409, "Diese Auszahlung wurde bereits erfasst.");

    const overview = await readCreatorPayoutOverview(db, input.creatorId);
    if (overview.balanceCents <= 0) {
      throw new CreatorPayoutError(409, "Für diesen Kursersteller ist derzeit kein offener Auszahlungsbetrag vorhanden.");
    }
    if (input.amountCents > overview.balanceCents) {
      throw new CreatorPayoutError(409, "Der Auszahlungsbetrag übersteigt den aktuell offenen Saldo des Kurserstellers.");
    }

    const record: CreatorPayoutRecord = {
      _id: input.idempotencyKey,
      creatorId: input.creatorId,
      amountCents: input.amountCents,
      periodKind: input.periodKind,
      reference: input.reference,
      adminId,
      createdAt: new Date(),
    };
    try {
      await db.collection<CreatorPayoutRecord>("sw_creator_payouts").insertOne(record);
    } catch (error) {
      if (duplicate(error)) {
        throw new CreatorPayoutError(409, "Diese Auszahlung oder Belegreferenz wurde bereits erfasst.");
      }
      throw error;
    }

    await auditAdmin(db, adminId, "creator.payout.record", input.creatorId, input.reference, {
      payoutId: input.idempotencyKey,
      amountCents: input.amountCents,
      periodKind: input.periodKind,
    });

    return payoutEntry(record);
  } finally {
    await locks.deleteOne({ _id: input.creatorId }).catch(() => {});
  }
}
