import { createHash, randomBytes } from "node:crypto";
import type { Db, Document } from "mongodb";
import {
  AFFILIATE_DAYS,
  AFFILIATE_RATE_BPS,
  AffiliateError,
  STANDARD_PLATFORM_RATE_BPS,
  affiliateAliasSchema,
  affiliateCodeSchema,
  pickLatestAffiliateCandidate,
  saleRevenueSplit,
  type AdminAffiliatePayoutHistoryRow,
  type AdminAffiliatePayoutRow,
  type AdminAffiliatePayoutsReport,
  type AdminAffiliatePayoutsSummary,
  type Affiliate,
  type AffiliateAdminQuery,
  type AffiliateAlias,
  type AffiliateBatchPayoutInput,
  type AffiliatePayout,
  type AffiliatePayoutEntry,
  type AffiliateReferral,
  type AffiliateReport,
  type ReferralVisit,
} from "../domain/affiliates";
import {
  evaluateCreatorPayoutSchedule,
  viennaDateParts,
  viennaYearStart,
} from "../domain/creator-payouts";
import type { User } from "../domain/schemas";
import { auditAdmin } from "./admin-identity";

const PAGE_SIZE = 25;
const duplicate = (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === 11000);

export const referralHash = (token: string) => createHash("sha256").update(token).digest("hex");
export async function ensureAffiliateIndexes(db: Db) {
  await Promise.all([
    db.collection("sw_affiliates").createIndex({ code: 1 }, { unique: true }),
    db.collection("sw_affiliate_visits").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection("sw_affiliate_referrals").createIndex({ affiliateId: 1, createdAt: -1 }),
    db.collection("sw_affiliate_payouts").createIndexes([
      { key: { affiliateId: 1, createdAt: -1 } },
      { key: { createdAt: -1 } },
      { key: { affiliateId: 1, reference: 1 }, unique: true, partialFilterExpression: { periodKind: { $exists: true } } },
    ]),
    db.collection("sw_affiliate_payout_locks").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]);
}
export function requireAffiliateUser(user: User) {
  if (user.disabledAt || user.deletedAt || user.managedByUserId) throw new AffiliateError(403, "Dieses Konto kann nicht am Affiliate-Programm teilnehmen.");
}
export async function setAffiliateActive(db: Db, user: User, active: boolean) {
  requireAffiliateUser(user);
  await ensureAffiliateIndexes(db);
  const now = new Date();
  const affiliates = db.collection<Affiliate>("sw_affiliates");
  // New opaque codes use a namespace that cannot collide with user-chosen names.
  await affiliates.updateOne({ _id: user._id }, { $setOnInsert: { code: `_${randomBytes(12).toString("base64url")}`, createdAt: now }, $set: { active, updatedAt: now } }, { upsert: true });
}
export async function setAffiliateAlias(db: Db, user: User, value: string) {
  requireAffiliateUser(user);
  const parsed = affiliateAliasSchema.safeParse(value);
  if (!parsed.success) throw new AffiliateError(400, "Verwende 3–32 Kleinbuchstaben, Zahlen oder einzelne Bindestriche zwischen Wörtern.");
  const alias = parsed.data;
  const affiliates = db.collection<Affiliate>("sw_affiliates");
  if (!await affiliates.findOne({ _id: user._id })) throw new AffiliateError(400, "Aktiviere zuerst deinen Empfehlungslink.");
  // Legacy opaque codes remain reserved, even when their owner pauses the program.
  if (await affiliates.findOne({ code: { $regex: `^${alias}$`, $options: "i" } })) throw new AffiliateError(409, "Dieser Linkname ist bereits vergeben. Wähle bitte einen anderen.");
  const aliases = db.collection<AffiliateAlias>("sw_affiliate_aliases");
  const existingAlias = await aliases.findOne({ _id: alias });
  if (existingAlias && existingAlias.affiliateId !== user._id) {
    throw new AffiliateError(409, "Dieser Linkname ist bereits vergeben. Wähle bitte einen anderen.");
  }
  if (!existingAlias) {
    const ownedCount = await aliases.countDocuments({ affiliateId: user._id });
    if (ownedCount >= 10) {
      throw new AffiliateError(409, "Du kannst höchstens 10 Linknamen anlegen.");
    }
    try { await aliases.insertOne({ _id: alias, affiliateId: user._id, createdAt: new Date() }); }
    catch (error) {
      if (!duplicate(error)) throw error;
      if (!(await aliases.findOne({ _id: alias, affiliateId: user._id }))) throw new AffiliateError(409, "Dieser Linkname ist bereits vergeben. Wähle bitte einen anderen.");
    }
  }
  // Keep previous names permanently assigned so already shared links keep their owner.
  await affiliates.updateOne({ _id: user._id }, { $set: { alias, updatedAt: new Date() } });
}
export async function findAffiliate(db: Db, code: string) {
  const parsed = affiliateCodeSchema.safeParse(code);
  if (!parsed.success) return null;
  const affiliates = db.collection<Affiliate>("sw_affiliates");
  let row = await affiliates.findOne({ code: parsed.data });
  if (!row) {
    const alias = await db.collection<AffiliateAlias>("sw_affiliate_aliases").findOne({ _id: parsed.data.toLowerCase() });
    if (alias) row = await affiliates.findOne({ _id: alias.affiliateId });
  }
  if (!row?.active || !await db.collection<User>("sw_users").findOne({ _id: row._id, disabledAt: { $exists: false }, deletedAt: { $exists: false }, managedByUserId: { $exists: false } })) return null;
  return row;
}
export async function acceptReferral(
  db: Db,
  code: string,
  existingToken: string | null,
  userId: string | null = null,
  now = new Date(),
) {
  const affiliate = await findAffiliate(db, code);
  if (!affiliate) throw new AffiliateError(404, "Dieser Empfehlungslink ist nicht mehr aktiv.");
  if (userId && userId === affiliate._id) {
    throw new AffiliateError(400, "Du kannst deinen eigenen Empfehlungslink nicht für dich selbst annehmen.");
  }
  await ensureAffiliateIndexes(db);
  // Last-Touch: replace any prior visit with the newly accepted recommendation.
  if (existingToken) {
    await db.collection<ReferralVisit>("sw_affiliate_visits").deleteOne({ _id: referralHash(existingToken) });
  }
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + AFFILIATE_DAYS * 86400000);
  await db.collection<ReferralVisit>("sw_affiliate_visits").insertOne({
    _id: referralHash(token),
    affiliateId: affiliate._id,
    createdAt: now,
    expiresAt,
    ...(userId ? { userId } : {}),
  });
  if (userId) {
    await db.collection<AffiliateReferral>("sw_affiliate_referrals").updateOne(
      { _id: userId },
      { $set: { affiliateId: affiliate._id, createdAt: now, expiresAt } },
      { upsert: true },
    );
  }
  return { token, expiresAt };
}

export async function revokeReferral(db: Db, token: string | null, userId: string | null = null) {
  const ops: Promise<unknown>[] = [];
  if (token) {
    ops.push(db.collection<ReferralVisit>("sw_affiliate_visits").deleteOne({ _id: referralHash(token) }));
  }
  if (userId) {
    ops.push(db.collection<AffiliateReferral>("sw_affiliate_referrals").deleteOne({ _id: userId }));
  }
  await Promise.all(ops);
}

/** Called by the server's successful account-creation hook. Uses Last-Touch
 * so the latest accepted visit before registration is stored on the account. */
export async function attributeAffiliateRegistration(db: Db, user: User, token: string | null) {
  if (!token || user.disabledAt || user.managedByUserId || !/^[a-zA-Z0-9_-]{43}$/.test(token)) return;
  const visits = db.collection<ReferralVisit>("sw_affiliate_visits");
  const visit = await visits.findOne({ _id: referralHash(token), createdAt: { $lte: user.createdAt }, expiresAt: { $gt: user.createdAt }, affiliateId: { $ne: user._id } });
  if (!visit || !await db.collection<Affiliate>("sw_affiliates").findOne({ _id: visit.affiliateId, active: true }) || !await db.collection<User>("sw_users").findOne({ _id: visit.affiliateId, disabledAt: { $exists: false }, managedByUserId: { $exists: false } })) return;
  const claimed = await visits.findOneAndUpdate({ _id: visit._id, $or: [{ userId: { $exists: false } }, { userId: user._id }] }, { $set: { userId: user._id } }, { returnDocument: "after" });
  if (!claimed) return;
  await db.collection<AffiliateReferral>("sw_affiliate_referrals").updateOne(
    { _id: user._id },
    { $set: { affiliateId: visit.affiliateId, createdAt: visit.createdAt, expiresAt: visit.expiresAt } },
    { upsert: true },
  );
}

/** Resolves the active Last-Touch affiliate for a purchase from either the
 * current referral cookie visit or the buyer's saved referral record. */
export async function resolveActiveAffiliateForPurchase(
  db: Db,
  userId: string,
  token: string | null,
  now = new Date(),
): Promise<string | null> {
  const validToken = token && /^[a-zA-Z0-9_-]{43}$/.test(token) ? token : null;
  const [visit, referral] = await Promise.all([
    validToken
      ? db.collection<ReferralVisit>("sw_affiliate_visits").findOne({
        _id: referralHash(validToken),
        $or: [{ userId: { $exists: false } }, { userId }],
      })
      : Promise.resolve(null),
    db.collection<AffiliateReferral>("sw_affiliate_referrals").findOne({ _id: userId }),
  ]);
  const winner = pickLatestAffiliateCandidate([visit, referral], userId, now);
  if (!winner) return null;
  const [affiliate, owner] = await Promise.all([
    db.collection<Affiliate>("sw_affiliates").findOne({ _id: winner.affiliateId, active: true }, { projection: { _id: 1 } }),
    db.collection<User>("sw_users").findOne(
      { _id: winner.affiliateId, disabledAt: { $exists: false }, deletedAt: { $exists: false }, managedByUserId: { $exists: false } },
      { projection: { _id: 1 } },
    ),
  ]);
  if (!affiliate || !owner) return null;
  return winner.affiliateId;
}

/** Derive money exclusively from the authoritative sales ledger using net
 * (after tax and proportional refunds) and the program's fixed 50% rate.
 * Refunds reduce the balance even after a manually recorded payment. No buyer data leaves here. */
function saleStages(affiliateId?: string, saleId?: string): Document[] {
  return [
    { $match: { ...(saleId ? { _id: saleId } : {}), currency: "EUR", paymentStatus: { $in: ["paid", "refunded", "cancelled"] } } },
    { $lookup: { from: "sw_affiliate_referrals", localField: "userId", foreignField: "_id", as: "referralDocs" } },
    { $set: { legacyReferral: { $arrayElemAt: ["$referralDocs", 0] } } },
    { $set: {
      effectiveAffiliateId: {
        $cond: [
          { $ne: [{ $type: "$affiliateId" }, "missing"] },
          "$affiliateId",
          {
            $cond: [
              {
                $and: [
                  { $gt: [{ $size: "$referralDocs" }, 0] },
                  { $gte: ["$purchasedAt", "$legacyReferral.createdAt"] },
                  { $lt: ["$purchasedAt", "$legacyReferral.expiresAt"] },
                ],
              },
              "$legacyReferral.affiliateId",
              null,
            ],
          },
        ],
      },
    } },
    { $match: {
      ...(affiliateId ? { effectiveAffiliateId: affiliateId } : { effectiveAffiliateId: { $type: "string" } }),
      $expr: { $and: [
        { $ne: ["$userId", "$effectiveAffiliateId"] }, { $ne: ["$creatorId", "$effectiveAffiliateId"] },
        { $gte: ["$amountCents", 0] }, { $lte: ["$amountCents", 10000000] },
        { $gte: [{ $ifNull: ["$refundedCents", 0] }, 0] }, { $lte: [{ $ifNull: ["$refundedCents", 0] }, "$amountCents"] },
      ] },
    } },
    { $lookup: { from: "sw_creators", localField: "creatorId", foreignField: "_id", as: "seller" } },
    { $match: { $expr: { $not: [{ $in: ["$effectiveAffiliateId", "$seller.userId"] }] } } },
    { $set: { referral: { affiliateId: "$effectiveAffiliateId" } } },
    { $lookup: { from: "sw_affiliate_payouts", localField: "_id", foreignField: "_id", as: "payout" } },
    { $match: { $or: [{ paymentStatus: { $in: ["paid", "refunded"] } }, { "payout.0": { $exists: true } }] } },
    { $set: {
      refundSafe: { $ifNull: ["$refundedCents", 0] },
      taxSafe: { $min: [{ $max: [{ $ifNull: ["$taxCents", 0] }, 0] }, "$amountCents"] },
      retainedGrossCents: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, { $subtract: ["$amountCents", { $ifNull: ["$refundedCents", 0] }] }, 0] },
    } },
    { $set: {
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
    } },
    { $set: {
      retainedTaxCents: { $subtract: ["$retainedGrossCents", "$retainedCents"] },
    } },
    { $set: {
      commissionCents: { $floor: { $divide: [{ $add: [{ $multiply: ["$retainedCents", AFFILIATE_RATE_BPS] }, 5000] }, 10000] } },
      paidCents: { $ifNull: [{ $arrayElemAt: ["$payout.amountCents", 0] }, 0] },
    } },
    { $set: {
      afterAffiliateCents: { $subtract: ["$retainedCents", "$commissionCents"] },
      balanceCents: { $subtract: ["$commissionCents", "$paidCents"] },
    } },
    { $set: {
      platformShareCents: { $floor: { $divide: [{ $add: [{ $multiply: ["$afterAffiliateCents", STANDARD_PLATFORM_RATE_BPS] }, 5000] }, 10000] } },
    } },
    { $set: {
      authorShareCents: { $subtract: ["$afterAffiliateCents", "$platformShareCents"] },
    } },
  ];
}

type Sale = {
  _id: string;
  courseTitle: string;
  purchasedAt: Date;
  amountCents: number;
  taxCents?: number;
  refundedCents?: number;
  retainedCents: number;
  retainedTaxCents: number;
  paymentStatus: string;
  commissionCents: number;
  paidCents: number;
  balanceCents: number;
  referral: { affiliateId: string };
  payout: AffiliatePayout[];
};

function saleDto(row: Sale) {
  const split = saleRevenueSplit(
    row.paymentStatus === "paid" ? row.amountCents : 0,
    row.paymentStatus === "paid" ? row.refundedCents ?? 0 : 0,
    AFFILIATE_RATE_BPS,
    row.paymentStatus === "paid" ? row.taxCents ?? 0 : 0,
  );
  return { id: row._id, courseTitle: row.courseTitle, purchasedAt: row.purchasedAt.toISOString(), amountCents: row.amountCents, taxCents: split.taxCents, netCents: split.retainedCents, commissionCents: row.commissionCents, authorShareCents: split.authorCents, platformShareCents: split.platformCents, paidCents: row.paidCents, balanceCents: row.balanceCents, rateBps: AFFILIATE_RATE_BPS, reference: row.payout[0]?.reference ?? null };
}

function payoutEntry(row: AffiliatePayout): AffiliatePayoutEntry {
  return {
    id: row._id,
    amountCents: row.amountCents,
    periodKind: row.periodKind ?? "manual",
    reference: row.reference,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function readAffiliateReport(db: Db, user: User, page = 1, now = new Date()): Promise<AffiliateReport> {
  requireAffiliateUser(user);
  const yearStart = viennaYearStart(viennaDateParts(now).year);
  const [affiliate, registrations, [result], [paidTotals], payoutDocs] = await Promise.all([
    db.collection<Affiliate>("sw_affiliates").findOne({ _id: user._id }),
    db.collection<AffiliateReferral>("sw_affiliate_referrals").countDocuments({ affiliateId: user._id }),
    db.collection("sw_sales").aggregate<{
      rows: Sale[];
      summary: { total: number; commissionCents: number; priorYearCommissionCents: number }[];
    }>([
      ...saleStages(user._id),
      {
        $facet: {
          rows: [{ $sort: { purchasedAt: -1, _id: -1 } }, { $skip: (page - 1) * 20 }, { $limit: 20 }],
          summary: [
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                commissionCents: { $sum: "$commissionCents" },
                priorYearCommissionCents: {
                  $sum: { $cond: [{ $lt: ["$purchasedAt", yearStart] }, "$commissionCents", 0] },
                },
              },
            },
          ],
        },
      },
    ]).toArray(),
    db.collection<AffiliatePayout>("sw_affiliate_payouts").aggregate<{ paidCents: number }>([
      { $match: { affiliateId: user._id } },
      { $group: { _id: null, paidCents: { $sum: "$amountCents" } } },
    ]).toArray(),
    db.collection<AffiliatePayout>("sw_affiliate_payouts")
      .find({ affiliateId: user._id })
      .sort({ createdAt: -1, _id: -1 })
      .limit(50)
      .toArray(),
  ]);

  const summary = result?.summary[0];
  const commissionCents = summary?.commissionCents ?? 0;
  const paidCents = paidTotals?.paidCents ?? 0;
  const balanceCents = commissionCents - paidCents;
  const priorYearUnpaidCents = Math.max(0, (summary?.priorYearCommissionCents ?? 0) - paidCents);

  return {
    affiliate: affiliate ? { code: affiliate.code, ...(affiliate.alias ? { alias: affiliate.alias } : {}), active: affiliate.active } : null,
    registrations,
    commissionCents,
    paidCents,
    balanceCents,
    schedule: evaluateCreatorPayoutSchedule({ balanceCents, priorYearUnpaidCents, now }),
    payouts: payoutDocs.map(payoutEntry),
    total: summary?.total ?? 0,
    sales: (result?.rows ?? []).map(saleDto),
    page,
  };
}

export async function readAffiliateAdmin(db: Db, page = 1) {
  const [result] = await db.collection("sw_sales").aggregate<{ rows: (Sale & { affiliateName: string })[]; count: { total: number }[] }>([
    ...saleStages(),
    { $lookup: { from: "sw_users", localField: "referral.affiliateId", foreignField: "_id", as: "affiliateUser" } },
    { $set: { affiliateName: { $ifNull: [{ $arrayElemAt: ["$affiliateUser.name", 0] }, "Entferntes Konto"] } } },
    { $facet: { rows: [{ $sort: { purchasedAt: -1, _id: -1 } }, { $skip: (page - 1) * 20 }, { $limit: 20 }], count: [{ $count: "total" }] } },
  ]).toArray();
  return { sales: (result?.rows ?? []).map(row => ({ ...saleDto(row), affiliateName: row.affiliateName })), total: result?.count[0]?.total ?? 0, page };
}

export async function readAffiliatePayoutsAdmin(
  db: Db,
  query: AffiliateAdminQuery,
  now = new Date(),
): Promise<AdminAffiliatePayoutsReport> {
  const yearStart = viennaYearStart(viennaDateParts(now).year);
  const [salesByAffiliate, payoutsByAffiliate, registrationsByAffiliate, recentPayoutDocs, recentSales] = await Promise.all([
    db.collection("sw_sales").aggregate<{
      _id: string;
      salesCount: number;
      grossCents: number;
      taxCents: number;
      refundedCents: number;
      retainedCents: number;
      commissionCents: number;
      authorShareCents: number;
      platformShareCents: number;
      priorYearCommissionCents: number;
      lastSaleAt: Date | null;
    }>([
      ...saleStages(),
      {
        $group: {
          _id: "$referral.affiliateId",
          salesCount: { $sum: 1 },
          grossCents: { $sum: "$amountCents" },
          taxCents: { $sum: "$retainedTaxCents" },
          refundedCents: { $sum: "$refundSafe" },
          retainedCents: { $sum: "$retainedCents" },
          commissionCents: { $sum: "$commissionCents" },
          authorShareCents: { $sum: "$authorShareCents" },
          platformShareCents: { $sum: "$platformShareCents" },
          priorYearCommissionCents: {
            $sum: { $cond: [{ $lt: ["$purchasedAt", yearStart] }, "$commissionCents", 0] },
          },
          lastSaleAt: { $max: "$purchasedAt" },
        },
      },
    ]).toArray(),
    db.collection<AffiliatePayout>("sw_affiliate_payouts").aggregate<{
      _id: string;
      paidCents: number;
      lastPayoutAt: Date | null;
    }>([
      {
        $group: {
          _id: "$affiliateId",
          paidCents: { $sum: "$amountCents" },
          lastPayoutAt: { $max: "$createdAt" },
        },
      },
    ]).toArray(),
    db.collection<AffiliateReferral>("sw_affiliate_referrals").aggregate<{
      _id: string;
      registrations: number;
    }>([
      { $group: { _id: "$affiliateId", registrations: { $sum: 1 } } },
    ]).toArray(),
    db.collection<AffiliatePayout>("sw_affiliate_payouts")
      .find({})
      .sort({ createdAt: -1, _id: -1 })
      .limit(25)
      .toArray(),
    readAffiliateAdmin(db, 1),
  ]);

  const affiliateIds = Array.from(new Set([
    ...salesByAffiliate.map(row => row._id),
    ...payoutsByAffiliate.map(row => row._id),
  ]));
  const allUserIds = Array.from(new Set([
    ...affiliateIds,
    ...recentPayoutDocs.map(doc => doc.affiliateId),
    ...recentPayoutDocs.map(doc => doc.adminId),
  ]));

  const [affiliateDocs, userDocs] = await Promise.all([
    affiliateIds.length
      ? db.collection<Affiliate>("sw_affiliates")
        .find({ _id: { $in: affiliateIds } }, { projection: { _id: 1, active: 1 } })
        .toArray()
      : [],
    allUserIds.length
      ? db.collection<User>("sw_users")
        .find({ _id: { $in: allUserIds } }, { projection: { _id: 1, name: 1, email: 1 } })
        .toArray()
      : [],
  ]);

  const affiliateMap = new Map(affiliateDocs.map(doc => [doc._id, doc]));
  const userMap = new Map(userDocs.map(doc => [doc._id, doc]));
  const salesMap = new Map(salesByAffiliate.map(row => [row._id, row]));
  const payoutMap = new Map(payoutsByAffiliate.map(row => [row._id, row]));
  const regMap = new Map(registrationsByAffiliate.map(row => [row._id, row.registrations]));

  const resolveName = (id: string) => userMap.get(id)?.name ?? "Entferntes Konto";

  const allRows: AdminAffiliatePayoutRow[] = affiliateIds.map(affiliateId => {
    const userDoc = userMap.get(affiliateId);
    const sales = salesMap.get(affiliateId);
    const payouts = payoutMap.get(affiliateId);
    const commissionCents = sales?.commissionCents ?? 0;
    const paidCents = payouts?.paidCents ?? 0;
    const balanceCents = commissionCents - paidCents;
    const priorYearUnpaidCents = Math.max(0, (sales?.priorYearCommissionCents ?? 0) - paidCents);
    return {
      affiliateId,
      affiliateName: resolveName(affiliateId),
      affiliateEmail: userDoc?.email ?? null,
      active: Boolean(affiliateMap.get(affiliateId)?.active),
      registrations: regMap.get(affiliateId) ?? 0,
      salesCount: sales?.salesCount ?? 0,
      grossCents: sales?.grossCents ?? 0,
      taxCents: sales?.taxCents ?? 0,
      refundedCents: sales?.refundedCents ?? 0,
      retainedCents: sales?.retainedCents ?? 0,
      commissionCents,
      authorShareCents: sales?.authorShareCents ?? 0,
      platformShareCents: sales?.platformShareCents ?? 0,
      paidCents,
      balanceCents,
      lastSaleAt: sales?.lastSaleAt ? sales.lastSaleAt.toISOString() : null,
      lastPayoutAt: payouts?.lastPayoutAt ? payouts.lastPayoutAt.toISOString() : null,
      schedule: evaluateCreatorPayoutSchedule({ balanceCents, priorYearUnpaidCents, now }),
    };
  });

  const summary: AdminAffiliatePayoutsSummary = {
    totalAffiliates: allRows.length,
    dueAffiliatesCount: 0,
    dueTotalCents: 0,
    openTotalCents: 0,
    belowThresholdTotalCents: 0,
    negativeTotalCents: 0,
    earnedTotalCents: 0,
    paidOutTotalCents: 0,
    authorShareTotalCents: 0,
    platformShareTotalCents: 0,
  };

  for (const row of allRows) {
    summary.earnedTotalCents += row.commissionCents;
    summary.paidOutTotalCents += row.paidCents;
    summary.authorShareTotalCents += row.authorShareCents;
    summary.platformShareTotalCents += row.platformShareCents;
    if (row.schedule.dueNow) {
      summary.dueAffiliatesCount += 1;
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
        row.affiliateName.toLowerCase().includes(needle)
        || (row.affiliateEmail?.toLowerCase().includes(needle) ?? false)
      );
    })
    .sort((a, b) => {
      if (a.schedule.dueNow !== b.schedule.dueNow) return a.schedule.dueNow ? -1 : 1;
      const aOpen = a.balanceCents > 0 ? 1 : 0;
      const bOpen = b.balanceCents > 0 ? 1 : 0;
      if (aOpen !== bOpen) return bOpen - aOpen;
      if (a.balanceCents !== b.balanceCents) return b.balanceCents - a.balanceCents;
      return a.affiliateName.localeCompare(b.affiliateName, "de");
    });

  const skip = (query.page - 1) * PAGE_SIZE;
  const affiliates = filtered.slice(skip, skip + PAGE_SIZE);

  const recentPayouts: AdminAffiliatePayoutHistoryRow[] = recentPayoutDocs.map(doc => ({
    ...payoutEntry(doc),
    affiliateId: doc.affiliateId,
    affiliateName: resolveName(doc.affiliateId),
    adminName: userMap.get(doc.adminId)?.name ?? "Administration",
  }));

  return {
    filter: query.filter,
    page: query.page,
    pageSize: PAGE_SIZE,
    total: filtered.length,
    summary,
    affiliates,
    recentPayouts,
    sales: recentSales.sales,
    salesTotal: recentSales.total,
  };
}

/** Records a transfer already performed outside BuchArena Schreibwerkstatt; never initiates one.
 * Legacy per-sale entry kept for backwards compatibility with existing records/tests. */
export async function recordAffiliatePayout(db: Db, adminId: string, saleId: string, reference: string) {
  const [sale] = await db.collection("sw_sales").aggregate<Sale>(saleStages(undefined, saleId)).toArray();
  if (!sale) throw new AffiliateError(404, "Verkauf mit Affiliate-Zuordnung nicht gefunden.");
  if (sale.commissionCents <= 0 || sale.paidCents > 0) throw new AffiliateError(409, "Dieser Verkauf ist bereits abgerechnet oder hat keine offene Provision.");
  try {
    await db.collection<AffiliatePayout>("sw_affiliate_payouts").insertOne({ _id: saleId, affiliateId: sale.referral.affiliateId, amountCents: sale.commissionCents, reference, adminId, createdAt: new Date() });
  } catch (error) {
    if (duplicate(error)) throw new AffiliateError(409, "Diese Auszahlung wurde bereits erfasst.");
    throw error;
  }
}

/** Records a lump-sum transfer already performed outside BuchArena Schreibwerkstatt; never initiates one. */
export async function recordAffiliateBatchPayout(
  db: Db,
  adminId: string,
  input: AffiliateBatchPayoutInput,
): Promise<AffiliatePayoutEntry> {
  await ensureAffiliateIndexes(db);
  const [affiliateDoc, hasReferral, hasPayout] = await Promise.all([
    db.collection<Affiliate>("sw_affiliates").findOne({ _id: input.affiliateId }, { projection: { _id: 1 } }),
    db.collection<AffiliateReferral>("sw_affiliate_referrals").findOne({ affiliateId: input.affiliateId }, { projection: { _id: 1 } }),
    db.collection<AffiliatePayout>("sw_affiliate_payouts").findOne({ affiliateId: input.affiliateId }, { projection: { _id: 1 } }),
  ]);
  if (!affiliateDoc && !hasReferral && !hasPayout) {
    throw new AffiliateError(404, "Affiliate-Konto nicht gefunden.");
  }

  const locks = db.collection<{ _id: string; expiresAt: Date }>("sw_affiliate_payout_locks");
  try {
    await locks.insertOne({ _id: input.affiliateId, expiresAt: new Date(Date.now() + 30_000) });
  } catch (error) {
    if (duplicate(error)) {
      throw new AffiliateError(
        409,
        "Für diesen Affiliate wird gerade bereits eine Auszahlung erfasst. Bitte kurz warten und erneut versuchen.",
      );
    }
    throw error;
  }

  try {
    const existing = await db.collection<AffiliatePayout>("sw_affiliate_payouts").findOne({ _id: input.idempotencyKey });
    if (existing) throw new AffiliateError(409, "Diese Auszahlung wurde bereits erfasst.");

    const [[earned], [paid]] = await Promise.all([
      db.collection("sw_sales").aggregate<{ commissionCents: number }>([
        ...saleStages(input.affiliateId),
        { $group: { _id: null, commissionCents: { $sum: "$commissionCents" } } },
      ]).toArray(),
      db.collection<AffiliatePayout>("sw_affiliate_payouts").aggregate<{ paidCents: number }>([
        { $match: { affiliateId: input.affiliateId } },
        { $group: { _id: null, paidCents: { $sum: "$amountCents" } } },
      ]).toArray(),
    ]);

    const balanceCents = (earned?.commissionCents ?? 0) - (paid?.paidCents ?? 0);
    if (balanceCents <= 0) {
      throw new AffiliateError(409, "Für diesen Affiliate ist derzeit kein offener Provisionsbetrag vorhanden.");
    }
    if (input.amountCents > balanceCents) {
      throw new AffiliateError(409, "Der Auszahlungsbetrag übersteigt den aktuell offenen Saldo des Affiliates.");
    }

    const record: AffiliatePayout = {
      _id: input.idempotencyKey,
      affiliateId: input.affiliateId,
      amountCents: input.amountCents,
      periodKind: input.periodKind,
      reference: input.reference,
      adminId,
      createdAt: new Date(),
    };
    try {
      await db.collection<AffiliatePayout>("sw_affiliate_payouts").insertOne(record);
    } catch (error) {
      if (duplicate(error)) {
        throw new AffiliateError(409, "Diese Auszahlung oder Belegreferenz wurde bereits erfasst.");
      }
      throw error;
    }

    await auditAdmin(db, adminId, "affiliate.payout.record", input.affiliateId, input.reference, {
      payoutId: input.idempotencyKey,
      amountCents: input.amountCents,
      periodKind: input.periodKind,
    });

    return payoutEntry(record);
  } finally {
    await locks.deleteOne({ _id: input.affiliateId }).catch(() => {});
  }
}
