import type { Db, IndexDescription } from "mongodb";
import { SW_COLLECTIONS } from "./collection-names";
import { platformSettingsSchema, type PlatformSettings } from "../domain/schemas";
import { STANDARD_PLATFORM_RATE_BPS, AFFILIATE_PLATFORM_RATE_BPS } from "../domain/affiliates";

export const swCollectionIndexes: Record<string, IndexDescription[]> = {
  [SW_COLLECTIONS.paymentOrders]: [
    { key: { userId: 1, requestId: 1 }, unique: true },
    { key: { stripeSessionId: 1 }, unique: true, sparse: true },
    { key: { paymentIntentId: 1 }, unique: true, sparse: true },
    { key: { userId: 1, createdAt: -1 } },
    { key: { "invoice.series": 1, "invoice.sequence": -1 }, unique: true, partialFilterExpression: { "invoice.series": { $exists: true } } },
    { key: { "voucherReservation.voucherId": 1, "voucherReservation.slotHeld": 1 }, partialFilterExpression: { "voucherReservation.slotHeld": true } },
  ],
  [SW_COLLECTIONS.paymentEvents]: [],
  [SW_COLLECTIONS.paymentRateLimits]: [{ key: { expiresAt: 1 }, expireAfterSeconds: 0 }],
  [SW_COLLECTIONS.users]: [
    { key: { email: 1 }, unique: true },
    { key: { bucharenaUserId: 1 }, unique: true, sparse: true },
  ],
  [SW_COLLECTIONS.messageThreads]: [
    { key: { initiatorId: 1 } },
    { key: { target: 1, recipientId: 1 } },
  ],
  [SW_COLLECTIONS.messageReplies]: [
    { key: { threadId: 1, sequence: -1 }, unique: true },
  ],
  [SW_COLLECTIONS.adminAudit]: [
    { key: { adminId: 1, createdAt: -1 } },
    { key: { targetId: 1, createdAt: -1 } },
  ],
  [SW_COLLECTIONS.courseDrafts]: [
    { key: { ownerUserId: 1, updatedAt: -1 } },
    { key: { ownerUserId: 1, deletedAt: -1, _id: -1 } },
    { key: { "publication.status": 1, "publication.publishedAt": -1 } },
    { key: { "publication.slug": 1 }, sparse: true },
    { key: { "publication.creatorId": 1, "publication.status": 1 }, sparse: true },
  ],
  [SW_COLLECTIONS.courseTitleAliases]: [
    { key: { slug: 1, base: 1 } },
  ],
  [SW_COLLECTIONS.creators]: [
    { key: { userId: 1 }, unique: true },
    { key: { slug: 1 }, unique: true },
    { key: { affiliateCode: 1 }, unique: true },
  ],
  [SW_COLLECTIONS.courses]: [
    { key: { slug: 1, language: 1 }, unique: true },
    { key: { courseGroupId: 1, language: 1 }, unique: true },
    { key: { creatorId: 1, status: 1 } },
    { key: { status: 1, language: 1, category: 1 } },
  ],
  [SW_COLLECTIONS.chapters]: [
    { key: { courseId: 1, order: 1 } },
  ],
  [SW_COLLECTIONS.lessons]: [
    { key: { courseId: 1, order: 1 } },
    { key: { courseId: 1 } },
  ],
  [SW_COLLECTIONS.media]: [
    { key: { creatorId: 1, reviewStatus: 1 } },
    { key: { creatorId: 1, archived: 1, createdAt: -1, _id: -1 } },
  ],
  [SW_COLLECTIONS.mediaUploadQuotas]: [],
  [SW_COLLECTIONS.imageReplicas]: [{ key: { mediaId: 1 } }],
  [SW_COLLECTIONS.imageReplicaChunks]: [{ key: { imageKey: 1, sha256: 1, index: 1 }, unique: true }],
  [SW_COLLECTIONS.imageVariants]: [{ key: { mediaId: 1 } }],
  [SW_COLLECTIONS.videoDurations]: [],
  [SW_COLLECTIONS.offers]: [
    { key: { creatorId: 1, updatedAt: -1 } },
    { key: { status: 1, courseIds: 1, updatedAt: -1 } },
  ],
  [SW_COLLECTIONS.vouchers]: [
    { key: { creatorId: 1, code: 1 }, unique: true },
    { key: { creatorId: 1, createdAt: -1 } },
    { key: { courseIds: 1, active: 1 } },
  ],
  [SW_COLLECTIONS.voucherRedemptions]: [
    { key: { voucherId: 1, userId: 1, courseId: 1 }, unique: true },
    { key: { voucherId: 1, createdAt: -1 } },
    { key: { userId: 1, createdAt: -1 } },
  ],
  [SW_COLLECTIONS.affiliates]: [{ key: { code: 1 }, unique: true }],
  [SW_COLLECTIONS.affiliateAliases]: [],
  [SW_COLLECTIONS.affiliateVisits]: [{ key: { expiresAt: 1 }, expireAfterSeconds: 0 }],
  [SW_COLLECTIONS.affiliateReferrals]: [{ key: { affiliateId: 1, createdAt: -1 } }],
  [SW_COLLECTIONS.affiliatePayouts]: [
    { key: { affiliateId: 1, createdAt: -1 } },
    { key: { createdAt: -1 } },
    { key: { affiliateId: 1, reference: 1 }, unique: true, partialFilterExpression: { periodKind: { $exists: true } } },
  ],
  [SW_COLLECTIONS.affiliatePayoutLocks]: [{ key: { expiresAt: 1 }, expireAfterSeconds: 0 }],
  [SW_COLLECTIONS.creatorPayouts]: [
    { key: { creatorId: 1, createdAt: -1 } },
    { key: { createdAt: -1 } },
    { key: { creatorId: 1, reference: 1 }, unique: true },
  ],
  [SW_COLLECTIONS.creatorPayoutLocks]: [{ key: { expiresAt: 1 }, expireAfterSeconds: 0 }],
  [SW_COLLECTIONS.withdrawals]: [
    { key: { receivedAt: -1 } },
    { key: { nextMailAt: 1 } },
  ],
  [SW_COLLECTIONS.withdrawalLimits]: [{ key: { expiresAt: 1 }, expireAfterSeconds: 0 }],
  [SW_COLLECTIONS.certificates]: [
    { key: { userId: 1, issuedAt: -1 } },
    { key: { token: 1 }, unique: true },
    { key: { userId: 1, courseId: 1, publicationVersion: 1 }, unique: true, partialFilterExpression: { active: true } },
  ],
  [SW_COLLECTIONS.glossaryTerms]: [{ key: { courseId: 1, term: 1 }, unique: true }],
  [SW_COLLECTIONS.questions]: [{ key: { courseId: 1, lessonId: 1 } }],
  [SW_COLLECTIONS.products]: [
    { key: { slug: 1 }, unique: true },
    { key: { creatorId: 1, status: 1 } },
    { key: { courseIds: 1, status: 1 } },
  ],
  [SW_COLLECTIONS.enrollments]: [
    { key: { userId: 1, courseId: 1 }, unique: true },
    { key: { courseId: 1, createdAt: -1, _id: -1 } },
  ],
  [SW_COLLECTIONS.sales]: [
    { key: { creatorId: 1, courseId: 1, purchasedAt: -1 } },
    { key: { creatorId: 1, reference: 1, courseId: 1 }, unique: true },
    { key: { userId: 1, courseId: 1 } },
    { key: { affiliateId: 1, purchasedAt: -1 } },
    { key: { purchasedAt: -1, _id: -1 } },
  ],
  [SW_COLLECTIONS.courseFeedback]: [
    { key: { courseId: 1, userId: 1, lessonId: 1 }, unique: true },
    { key: { creatorId: 1, status: 1, createdAt: -1 } },
  ],
  [SW_COLLECTIONS.courseEvaluations]: [
    { key: { courseId: 1, userId: 1, formId: 1 }, unique: true },
    { key: { creatorId: 1, createdAt: -1 } },
  ],
  [SW_COLLECTIONS.lessonProgress]: [
    { key: { userId: 1, courseId: 1, lessonId: 1 }, unique: true },
    { key: { userId: 1, courseId: 1 } },
  ],
  [SW_COLLECTIONS.platformSettings]: [],
};

/** Additive idempotent bootstrap for all sw_* collections and indexes. */
export async function initializeSwDatabase(db: Db) {
  await Promise.all(
    Object.entries(swCollectionIndexes).map(async ([name, indexes]) => {
      try {
        await db.createCollection(name);
      } catch (error) {
        if (!(error && typeof error === "object" && "code" in error && error.code === 48)) throw error;
      }
      if (indexes.length) {
        await db.collection(name).createIndexes(indexes);
      }
    }),
  );

  const now = new Date();
  const defaults = platformSettingsSchema.parse({
    _id: "platform",
    defaultCommissionBps: STANDARD_PLATFORM_RATE_BPS,
    creatorReferralCommissionBps: AFFILIATE_PLATFORM_RATE_BPS,
    currency: "EUR",
    createdAt: now,
    updatedAt: now,
  });
  await db.collection<{ _id: string }>(SW_COLLECTIONS.platformSettings).updateOne(
    { _id: "platform" },
    { $setOnInsert: defaults },
    { upsert: true },
  );
  await db.collection<PlatformSettings>(SW_COLLECTIONS.platformSettings).updateOne(
    { _id: "platform", defaultCommissionBps: { $in: [1000, 1500] }, creatorReferralCommissionBps: 500 },
    { $set: { defaultCommissionBps: STANDARD_PLATFORM_RATE_BPS, creatorReferralCommissionBps: AFFILIATE_PLATFORM_RATE_BPS, updatedAt: now } },
  );
}
