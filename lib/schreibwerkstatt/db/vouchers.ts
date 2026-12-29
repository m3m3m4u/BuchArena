import { randomBytes, randomUUID } from "node:crypto";
import type { Db } from "mongodb";
import { hasPermission, type Actor } from "../domain/access";
import { publicationSchema } from "../domain/publication";
import { enrollmentSchema, type Creator, type Enrollment, type User } from "../domain/schemas";
import {
  calculateVoucherPricing,
  checkVoucherEligibility,
  generateRandomVoucherCode,
  normalizeVoucherCode,
  viennaEndOfDay,
  voucherCreateInputSchema,
  VoucherError,
  voucherRedemptionSchema,
  voucherSchema,
  voucherUpdateInputSchema,
  type Voucher,
  type VoucherCourseOption,
  type VoucherDto,
  type VoucherPreviewDto,
  type VoucherRedemption,
} from "../domain/vouchers";
import { SW_COLLECTIONS } from "./collection-names";
import type { DraftRecord } from "./drafts";
import { ensureLearningIndexes } from "./learning";
import { activeCourseFilter, creatorIsActive } from "./moderation";

const duplicate = (error: unknown) =>
  Boolean(error && typeof error === "object" && "code" in error && error.code === 11000);

type PendingVoucherOrder = {
  _id: string;
  userId: string;
  lines: { courseId: string; creatorId: string }[];
  paidAt?: Date;
  expiresAt: Date;
  terminalState?: "failed" | "expired";
  voucherReservation?: {
    voucherId: string;
    code: string;
    originalCents: number;
    discountCents: number;
    slotHeld: boolean;
  };
};

export async function ensureVoucherIndexes(db: Db) {
  await Promise.all([
    db.collection<Voucher>(SW_COLLECTIONS.vouchers).createIndexes([
      { key: { creatorId: 1, code: 1 }, unique: true },
      { key: { creatorId: 1, createdAt: -1 } },
      { key: { courseIds: 1, active: 1 } },
    ]),
    db.collection<VoucherRedemption>(SW_COLLECTIONS.voucherRedemptions).createIndexes([
      { key: { voucherId: 1, userId: 1, courseId: 1 }, unique: true },
      { key: { voucherId: 1, createdAt: -1 } },
      { key: { userId: 1, createdAt: -1 } },
    ]),
  ]);
}

function toVoucherDto(row: Voucher): VoucherDto {
  return {
    id: row._id,
    code: row.code,
    kind: row.kind,
    percentOff: row.percentOff,
    amountOffCents: row.amountOffCents,
    courseIds: row.courseIds,
    maxRedemptions: row.maxRedemptions,
    redeemedCount: row.redeemedCount,
    expiresOn: row.expiresOn,
    note: row.note,
    active: row.active,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function consumeVoucherRateLimit(db: Db, key: string) {
  const bucket = Math.floor(Date.now() / 60_000);
  const row = await db
    .collection<{ _id: string; count: number; expiresAt: Date }>(SW_COLLECTIONS.paymentRateLimits)
    .findOneAndUpdate(
      { _id: `voucher:${key}:${bucket}` },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 2) * 60_000) } },
      { upsert: true, returnDocument: "after" },
    );
  if (!row || row.count > 15) {
    throw new VoucherError(429, "Zu viele Versuche. Bitte warte eine Minute und versuche es erneut.");
  }
}

async function requireVoucherCreator(db: Db, actor: Actor): Promise<string> {
  if (!hasPermission(actor, "course:create")) {
    throw new VoucherError(403, "Nur freigeschaltete Kursersteller können Gutscheincodes verwalten.");
  }
  const creator = await db.collection<Creator>(SW_COLLECTIONS.creators).findOne({ userId: actor.userId });
  if (!creator) {
    throw new VoucherError(403, "Kein Kursersteller-Profil gefunden.");
  }
  return creator._id;
}

export async function creatorOwnedCourses(
  db: Db,
  actor: Actor,
): Promise<{ creatorId: string; courses: VoucherCourseOption[] }> {
  const creatorId = await requireVoucherCreator(db, actor);
  const records = await db
    .collection<DraftRecord>(SW_COLLECTIONS.courseDrafts)
    .find({ ownerUserId: actor.userId, deletedAt: { $exists: false } })
    .sort({ updatedAt: -1 })
    .toArray();

  const courses: VoucherCourseOption[] = records.map((row) => {
    const pub = row.publication ? publicationSchema.safeParse(row.publication) : null;
    const isPublished = Boolean(pub?.success && pub.data.status === "published" && !row.disabledAt);
    const title = (pub?.success ? pub.data.snapshot.title : row.draft.title).trim() || "Unbenannter Kurs";
    const priceCents = pub?.success ? pub.data.snapshot.priceCents ?? 0 : row.draft.priceCents ?? 0;
    return {
      id: row._id,
      title,
      slug: pub?.success ? pub.data.slug : null,
      priceCents,
      published: isPublished,
    };
  });

  return { creatorId, courses };
}

function validateDiscountAgainstCourses(
  voucher: Pick<Voucher, "kind" | "percentOff" | "amountOffCents">,
  courseIds: string[],
  courses: VoucherCourseOption[],
) {
  for (const courseId of courseIds) {
    const course = courses.find((item) => item.id === courseId);
    if (!course) {
      throw new VoucherError(403, "Du kannst Gutscheincodes nur für deine eigenen Kurse ausstellen.");
    }
    if (course.priceCents <= 0) continue;
    const pricing = calculateVoucherPricing(voucher, course.priceCents);
    if (!pricing.ok && pricing.reason === "below_stripe_minimum") {
      throw new VoucherError(
        400,
        `Bei „${course.title}“ bliebe ein Restbetrag von ${(pricing.finalCents! / 100).toFixed(2).replace(".", ",")} € übrig. Bitte wähle entweder 0,00 € (Geschenkcode / 100 %) oder mindestens 0,50 € Restbetrag.`,
      );
    }
  }
}

export async function releaseExpiredVoucherReservations(
  db: Db,
  filter: { voucherId: string } | { creatorId: string },
  now = new Date(),
) {
  const orders = db.collection<PendingVoucherOrder>(SW_COLLECTIONS.paymentOrders);
  const vouchers = db.collection<Voucher>(SW_COLLECTIONS.vouchers);
  const match =
    "voucherId" in filter
      ? { "voucherReservation.voucherId": filter.voucherId }
      : { "lines.creatorId": filter.creatorId };
  const expired = await orders
    .find(
      {
        ...match,
        "voucherReservation.slotHeld": true,
        paidAt: { $exists: false },
        $or: [{ expiresAt: { $lte: now } }, { terminalState: { $in: ["failed", "expired"] } }],
      },
      { projection: { _id: 1, voucherReservation: 1 } },
    )
    .limit(100)
    .toArray();

  for (const order of expired) {
    const released = await orders.findOneAndUpdate(
      { _id: order._id, "voucherReservation.slotHeld": true, paidAt: { $exists: false } },
      { $set: { "voucherReservation.slotHeld": false } },
      { returnDocument: "before" },
    );
    const voucherId = released?.voucherReservation?.voucherId;
    if (voucherId) {
      await vouchers.updateOne(
        { _id: voucherId, redeemedCount: { $gt: 0 } },
        { $inc: { redeemedCount: -1 } },
      );
    }
  }
}

export async function releaseOrderVoucherReservation(db: Db, orderId: string) {
  const orders = db.collection<PendingVoucherOrder>(SW_COLLECTIONS.paymentOrders);
  const released = await orders.findOneAndUpdate(
    { _id: orderId, "voucherReservation.slotHeld": true, paidAt: { $exists: false } },
    { $set: { "voucherReservation.slotHeld": false } },
    { returnDocument: "before" },
  );
  const voucherId = released?.voucherReservation?.voucherId;
  if (voucherId) {
    await db
      .collection<Voucher>(SW_COLLECTIONS.vouchers)
      .updateOne({ _id: voucherId, redeemedCount: { $gt: 0 } }, { $inc: { redeemedCount: -1 } });
  }
}

export async function listCreatorVouchers(db: Db, actor: Actor) {
  await ensureVoucherIndexes(db);
  const { creatorId, courses } = await creatorOwnedCourses(db, actor);
  await releaseExpiredVoucherReservations(db, { creatorId });
  const rows = await db
    .collection<Voucher>(SW_COLLECTIONS.vouchers)
    .find({ creatorId })
    .sort({ createdAt: -1 })
    .limit(200)
    .toArray();
  return {
    vouchers: rows.map((row) => toVoucherDto(voucherSchema.parse(row))),
    courses,
  };
}

export async function createCreatorVoucher(db: Db, actor: Actor, rawInput: unknown) {
  const parsed = voucherCreateInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new VoucherError(400, parsed.error.issues[0]?.message || "Bitte prüfe deine Eingaben.");
  }
  await ensureVoucherIndexes(db);
  const { creatorId, courses } = await creatorOwnedCourses(db, actor);
  const data = parsed.data;
  const percentOff = data.kind === "percent" ? (data.percentOff ?? null) : null;
  const amountOffCents = data.kind === "amount" ? (data.amountOffCents ?? null) : null;

  validateDiscountAgainstCourses(
    { kind: data.kind, percentOff, amountOffCents },
    data.courseIds,
    courses,
  );

  const expiresOn = data.expiresOn?.trim() ? data.expiresOn.trim() : null;
  const expiresAt = expiresOn ? viennaEndOfDay(expiresOn) : null;
  const maxRedemptions = data.maxRedemptions ?? null;
  const note = data.note?.trim() ?? "";
  const vouchers = db.collection<Voucher>(SW_COLLECTIONS.vouchers);
  const customCode = data.code?.trim() ? normalizeVoucherCode(data.code) : null;
  const attempts = customCode ? 1 : 6;

  for (let attempt = 0; attempt < attempts; attempt++) {
    const code = customCode ?? generateRandomVoucherCode((size) => randomBytes(size));
    const now = new Date();
    const record = voucherSchema.parse({
      _id: randomUUID(),
      creatorId,
      code,
      kind: data.kind,
      percentOff,
      amountOffCents,
      courseIds: data.courseIds,
      maxRedemptions,
      redeemedCount: 0,
      expiresOn,
      expiresAt,
      note,
      active: true,
      version: 1,
      createdAt: now,
      updatedAt: now,
    });
    try {
      await vouchers.insertOne(record);
      return toVoucherDto(record);
    } catch (error) {
      if (!duplicate(error)) throw error;
      if (customCode) {
        throw new VoucherError(409, `Den Code „${code}“ verwendest du bereits. Bitte wähle einen anderen.`);
      }
    }
  }
  throw new VoucherError(409, "Es konnte kein freier Zufallscode erzeugt werden. Bitte versuche es erneut.");
}

export async function updateCreatorVoucher(db: Db, actor: Actor, id: string, rawInput: unknown) {
  const parsed = voucherUpdateInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new VoucherError(400, parsed.error.issues[0]?.message || "Bitte prüfe deine Eingaben.");
  }
  await ensureVoucherIndexes(db);
  const { creatorId, courses } = await creatorOwnedCourses(db, actor);
  await releaseExpiredVoucherReservations(db, { voucherId: id });
  const vouchers = db.collection<Voucher>(SW_COLLECTIONS.vouchers);
  const existingRaw = await vouchers.findOne({ _id: id, creatorId });
  if (!existingRaw) throw new VoucherError(404, "Gutscheincode nicht gefunden.");
  const existing = voucherSchema.parse(existingRaw);
  const data = parsed.data;
  if (existing.version !== data.version) {
    throw new VoucherError(409, "Dieser Code wurde zwischenzeitlich geändert. Bitte lade die Liste neu.");
  }

  const nextCourseIds = data.courseIds ?? existing.courseIds;
  if (data.courseIds) {
    validateDiscountAgainstCourses(existing, nextCourseIds, courses);
  }
  const nextMaxRedemptions =
    data.maxRedemptions === undefined ? existing.maxRedemptions : data.maxRedemptions;
  if (nextMaxRedemptions !== null && nextMaxRedemptions < existing.redeemedCount) {
    throw new VoucherError(
      400,
      `Dieser Code wurde bereits ${existing.redeemedCount}× eingelöst. Das Limit darf nicht kleiner sein.`,
    );
  }

  const nextExpiresOn =
    data.expiresOn === undefined
      ? existing.expiresOn
      : data.expiresOn?.trim()
        ? data.expiresOn.trim()
        : null;
  const nextExpiresAt = nextExpiresOn ? viennaEndOfDay(nextExpiresOn) : null;

  const updated = await vouchers.findOneAndUpdate(
    { _id: id, creatorId, version: data.version },
    {
      $set: {
        active: data.active ?? existing.active,
        courseIds: nextCourseIds,
        maxRedemptions: nextMaxRedemptions,
        expiresOn: nextExpiresOn,
        expiresAt: nextExpiresAt,
        note: data.note ?? existing.note,
        updatedAt: new Date(),
      },
      $inc: { version: 1 },
    },
    { returnDocument: "after" },
  );
  if (!updated) {
    throw new VoucherError(409, "Dieser Code wurde zwischenzeitlich geändert. Bitte lade die Liste neu.");
  }
  return toVoucherDto(voucherSchema.parse(updated));
}

export async function deleteCreatorVoucher(db: Db, actor: Actor, id: string) {
  await ensureVoucherIndexes(db);
  const creatorId = await requireVoucherCreator(db, actor);
  await releaseExpiredVoucherReservations(db, { voucherId: id });
  const vouchers = db.collection<Voucher>(SW_COLLECTIONS.vouchers);
  const existingRaw = await vouchers.findOne({ _id: id, creatorId });
  if (!existingRaw) throw new VoucherError(404, "Gutscheincode nicht gefunden.");
  const existing = voucherSchema.parse(existingRaw);
  const redemptions = await db
    .collection<VoucherRedemption>(SW_COLLECTIONS.voucherRedemptions)
    .countDocuments({ voucherId: id });
  if (existing.redeemedCount > 0 || redemptions > 0) {
    throw new VoucherError(
      409,
      "Bereits eingelöste oder reservierte Codes können nicht gelöscht werden. Du kannst den Code stattdessen deaktivieren.",
    );
  }
  const deleted = await vouchers.deleteOne({ _id: id, creatorId, redeemedCount: 0 });
  if (deleted.deletedCount === 0) {
    throw new VoucherError(
      409,
      "Bereits eingelöste oder reservierte Codes können nicht gelöscht werden. Du kannst den Code stattdessen deaktivieren.",
    );
  }
}

async function publishedCourseForVoucher(db: Db, courseId: string) {
  const record = await db
    .collection<DraftRecord>(SW_COLLECTIONS.courseDrafts)
    .findOne({ _id: courseId, ...activeCourseFilter, "publication.status": "published" });
  if (!record) throw new VoucherError(404, "Kurs nicht gefunden.");
  const publication = publicationSchema.parse(record.publication);
  if (!(await creatorIsActive(db, publication.creatorId))) {
    throw new VoucherError(404, "Kurs nicht gefunden.");
  }
  return {
    courseId,
    creatorId: publication.creatorId,
    title: publication.snapshot.title,
    slug: publication.slug,
    priceCents: publication.snapshot.priceCents ?? 0,
  };
}

function buildEligibilityFilter(voucherId: string, courseId: string, now: Date) {
  return {
    _id: voucherId,
    active: true,
    courseIds: courseId,
    $and: [
      { $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] },
      {
        $or: [
          { maxRedemptions: null },
          { $expr: { $lt: ["$redeemedCount", "$maxRedemptions"] } },
        ],
      },
    ],
  };
}

export async function previewCourseVoucher(
  db: Db,
  userId: string | null,
  input: { courseId: string; code: string },
  rateKey: string,
): Promise<VoucherPreviewDto> {
  await consumeVoucherRateLimit(db, rateKey);
  await ensureVoucherIndexes(db);
  const course = await publishedCourseForVoucher(db, input.courseId);
  if (course.priceCents <= 0) {
    throw new VoucherError(400, "Dieser Kurs ist bereits kostenlos – du brauchst keinen Gutscheincode.");
  }
  const code = normalizeVoucherCode(input.code);
  const vouchers = db.collection<Voucher>(SW_COLLECTIONS.vouchers);
  const foundRaw = await vouchers.findOne({ creatorId: course.creatorId, code });
  if (!foundRaw || !foundRaw.courseIds.includes(course.courseId)) {
    throw new VoucherError(404, "Ungültiger Gutscheincode für diesen Kurs.");
  }
  await releaseExpiredVoucherReservations(db, { voucherId: foundRaw._id });
  const freshRaw = await vouchers.findOne({ _id: foundRaw._id });
  if (!freshRaw) throw new VoucherError(404, "Ungültiger Gutscheincode für diesen Kurs.");
  const voucher = voucherSchema.parse(freshRaw);

  const eligibility = checkVoucherEligibility(voucher, course.courseId);
  if (!eligibility.ok) throw new VoucherError(409, eligibility.message);

  if (userId) {
    const enrolled = await db
      .collection<Enrollment>(SW_COLLECTIONS.enrollments)
      .findOne({ userId, courseId: course.courseId }, { projection: { _id: 1 } });
    if (enrolled) throw new VoucherError(409, "Du bist für diesen Kurs bereits freigeschaltet.");

    const redeemed = await db
      .collection<VoucherRedemption>(SW_COLLECTIONS.voucherRedemptions)
      .findOne({ voucherId: voucher._id, userId, courseId: course.courseId }, { projection: { _id: 1 } });
    if (redeemed) {
      throw new VoucherError(409, "Du hast diesen Gutscheincode für diesen Kurs bereits eingelöst.");
    }
  }

  const pricing = calculateVoucherPricing(voucher, course.priceCents);
  if (!pricing.ok) {
    if (pricing.reason === "below_stripe_minimum") {
      throw new VoucherError(
        400,
        "Dieser Rabatt ergibt einen Restbetrag unter 0,50 €, der nicht per Karte gezahlt werden kann. Bitte kontaktiere den Kursanbieter.",
      );
    }
    throw new VoucherError(400, "Dieser Kurs ist bereits kostenlos.");
  }

  return {
    code: voucher.code,
    kind: voucher.kind,
    percentOff: voucher.percentOff,
    amountOffCents: voucher.amountOffCents,
    originalCents: pricing.originalCents,
    discountCents: pricing.discountCents,
    finalCents: pricing.finalCents,
    isFree: pricing.isFree,
  };
}

export async function redeemFreeCourseVoucher(
  db: Db,
  userId: string,
  input: { courseId: string; code: string },
) {
  await consumeVoucherRateLimit(db, userId);
  await ensureVoucherIndexes(db);
  const user = await db
    .collection<User>(SW_COLLECTIONS.users)
    .findOne({ _id: userId, disabledAt: { $exists: false }, deletedAt: { $exists: false } });
  if (!user || user.managedByUserId) {
    throw new VoucherError(403, "Dieses Konto kann keinen Gutscheincode einlösen.");
  }

  const course = await publishedCourseForVoucher(db, input.courseId);
  if (course.priceCents <= 0) {
    throw new VoucherError(400, "Dieser Kurs ist bereits kostenlos – du kannst dich direkt einschreiben.");
  }

  const enrollments = db.collection<Enrollment>(SW_COLLECTIONS.enrollments);
  if (await enrollments.findOne({ userId, courseId: course.courseId }, { projection: { _id: 1 } })) {
    throw new VoucherError(409, "Du bist für diesen Kurs bereits freigeschaltet.");
  }

  const code = normalizeVoucherCode(input.code);
  const vouchers = db.collection<Voucher>(SW_COLLECTIONS.vouchers);
  const redemptions = db.collection<VoucherRedemption>(SW_COLLECTIONS.voucherRedemptions);
  const foundRaw = await vouchers.findOne({ creatorId: course.creatorId, code });
  if (!foundRaw || !foundRaw.courseIds.includes(course.courseId)) {
    throw new VoucherError(404, "Ungültiger Gutscheincode für diesen Kurs.");
  }
  await releaseExpiredVoucherReservations(db, { voucherId: foundRaw._id });
  const freshRaw = await vouchers.findOne({ _id: foundRaw._id });
  if (!freshRaw) throw new VoucherError(404, "Ungültiger Gutscheincode für diesen Kurs.");
  const voucher = voucherSchema.parse(freshRaw);

  const eligibility = checkVoucherEligibility(voucher, course.courseId);
  if (!eligibility.ok) throw new VoucherError(409, eligibility.message);

  const pricing = calculateVoucherPricing(voucher, course.priceCents);
  if (!pricing.ok || !pricing.isFree) {
    throw new VoucherError(
      400,
      "Dieser Code gewährt einen Teilrabatt. Bitte nutze den Kauf-Button mit dem angewendeten Gutscheincode.",
    );
  }

  if (
    await redemptions.findOne(
      { voucherId: voucher._id, userId, courseId: course.courseId },
      { projection: { _id: 1 } },
    )
  ) {
    throw new VoucherError(409, "Du hast diesen Gutscheincode für diesen Kurs bereits eingelöst.");
  }

  const now = new Date();
  const claimed = await vouchers.findOneAndUpdate(
    buildEligibilityFilter(voucher._id, course.courseId, now),
    { $inc: { redeemedCount: 1 }, $set: { updatedAt: now } },
    { returnDocument: "after" },
  );
  if (!claimed) {
    throw new VoucherError(409, "Dieser Gutscheincode kann derzeit nicht mehr eingelöst werden.");
  }

  const redemption = voucherRedemptionSchema.parse({
    _id: randomUUID(),
    voucherId: voucher._id,
    creatorId: course.creatorId,
    userId,
    courseId: course.courseId,
    code: voucher.code,
    source: "free",
    originalCents: pricing.originalCents,
    discountCents: pricing.discountCents,
    finalCents: 0,
    createdAt: now,
  });

  try {
    await redemptions.insertOne(redemption);
  } catch (error) {
    await vouchers.updateOne(
      { _id: voucher._id, redeemedCount: { $gt: 0 } },
      { $inc: { redeemedCount: -1 } },
    );
    if (duplicate(error)) {
      throw new VoucherError(409, "Du hast diesen Gutscheincode für diesen Kurs bereits eingelöst.");
    }
    throw error;
  }

  await enrollments.createIndex({ userId: 1, courseId: 1 }, { unique: true });
  await ensureLearningIndexes(db);
  const enrollment = enrollmentSchema.parse({
    _id: randomUUID(),
    userId,
    courseId: course.courseId,
    source: "voucher",
    voucherId: voucher._id,
    completedLessonIds: [],
    createdAt: now,
    updatedAt: now,
  });

  try {
    const result = await enrollments.updateOne(
      { userId, courseId: course.courseId },
      { $setOnInsert: enrollment },
      { upsert: true },
    );
    if (!result.upsertedCount) {
      await redemptions.deleteOne({ _id: redemption._id });
      await vouchers.updateOne(
        { _id: voucher._id, redeemedCount: { $gt: 0 } },
        { $inc: { redeemedCount: -1 } },
      );
      throw new VoucherError(409, "Du bist für diesen Kurs bereits freigeschaltet.");
    }
  } catch (error) {
    if (error instanceof VoucherError) throw error;
    await redemptions.deleteOne({ _id: redemption._id });
    await vouchers.updateOne(
      { _id: voucher._id, redeemedCount: { $gt: 0 } },
      { $inc: { redeemedCount: -1 } },
    );
    throw error;
  }

  return { enrolled: true, slug: course.slug, courseTitle: course.title };
}

export async function reserveDiscountVoucherForCheckout(
  db: Db,
  userId: string,
  course: { courseId: string; creatorId: string; priceCents: number },
  rawCode: string,
) {
  await ensureVoucherIndexes(db);
  const code = normalizeVoucherCode(rawCode);
  const vouchers = db.collection<Voucher>(SW_COLLECTIONS.vouchers);
  const foundRaw = await vouchers.findOne({ creatorId: course.creatorId, code });
  if (!foundRaw || !foundRaw.courseIds.includes(course.courseId)) {
    throw new VoucherError(404, "Ungültiger Gutscheincode für diesen Kurs.");
  }
  await releaseExpiredVoucherReservations(db, { voucherId: foundRaw._id });
  const freshRaw = await vouchers.findOne({ _id: foundRaw._id });
  if (!freshRaw) throw new VoucherError(404, "Ungültiger Gutscheincode für diesen Kurs.");
  const voucher = voucherSchema.parse(freshRaw);

  const eligibility = checkVoucherEligibility(voucher, course.courseId);
  if (!eligibility.ok) throw new VoucherError(409, eligibility.message);

  const redeemed = await db
    .collection<VoucherRedemption>(SW_COLLECTIONS.voucherRedemptions)
    .findOne({ voucherId: voucher._id, userId, courseId: course.courseId }, { projection: { _id: 1 } });
  if (redeemed) {
    throw new VoucherError(409, "Du hast diesen Gutscheincode für diesen Kurs bereits eingelöst.");
  }

  const activeReservation = await db
    .collection<PendingVoucherOrder>(SW_COLLECTIONS.paymentOrders)
    .findOne(
      {
        userId,
        "voucherReservation.voucherId": voucher._id,
        "voucherReservation.slotHeld": true,
        paidAt: { $exists: false },
        terminalState: { $exists: false },
        expiresAt: { $gt: new Date() },
      },
      { projection: { _id: 1 } },
    );
  if (activeReservation) {
    throw new VoucherError(409, "Für diesen Gutscheincode läuft bereits ein offener Bezahlvorgang.");
  }

  const pricing = calculateVoucherPricing(voucher, course.priceCents);
  if (!pricing.ok) {
    if (pricing.reason === "below_stripe_minimum") {
      throw new VoucherError(400, "Der Restbetrag liegt unter 0,50 € und kann nicht per Karte gezahlt werden.");
    }
    throw new VoucherError(400, "Dieser Kurs ist bereits kostenlos.");
  }
  if (pricing.isFree) {
    throw new VoucherError(400, "100-%-Geschenkcodes schalten den Kurs direkt kostenlos frei – kein Bezahlvorgang nötig.");
  }

  const now = new Date();
  const claimed = await vouchers.findOneAndUpdate(
    buildEligibilityFilter(voucher._id, course.courseId, now),
    { $inc: { redeemedCount: 1 }, $set: { updatedAt: now } },
    { returnDocument: "after" },
  );
  if (!claimed) {
    throw new VoucherError(409, "Dieser Gutscheincode kann derzeit nicht mehr eingelöst werden.");
  }

  return {
    voucherId: voucher._id,
    code: voucher.code,
    originalCents: pricing.originalCents,
    discountCents: pricing.discountCents,
    finalCents: pricing.finalCents,
  };
}

export async function recordPaidOrderVoucherRedemption(
  db: Db,
  order: PendingVoucherOrder,
  paidAt: Date,
) {
  const reservation = order.voucherReservation;
  const line = order.lines[0];
  if (!reservation || !line) return;
  await ensureVoucherIndexes(db);
  const redemptions = db.collection<VoucherRedemption>(SW_COLLECTIONS.voucherRedemptions);
  const record = voucherRedemptionSchema.parse({
    _id: randomUUID(),
    voucherId: reservation.voucherId,
    creatorId: line.creatorId,
    userId: order.userId,
    courseId: line.courseId,
    code: reservation.code,
    source: "purchase",
    orderId: order._id,
    originalCents: reservation.originalCents,
    discountCents: reservation.discountCents,
    finalCents: Math.max(0, reservation.originalCents - reservation.discountCents),
    createdAt: paidAt,
  });
  try {
    await redemptions.updateOne(
      { voucherId: reservation.voucherId, userId: order.userId, courseId: line.courseId },
      { $setOnInsert: record },
      { upsert: true },
    );
  } catch (error) {
    if (!duplicate(error)) throw error;
  }
  const orders = db.collection<PendingVoucherOrder & { voucherReservation?: NonNullable<PendingVoucherOrder["voucherReservation"]> & { redemptionCounted?: boolean } }>(SW_COLLECTIONS.paymentOrders);
  const previous = await orders.findOneAndUpdate(
    { _id: order._id, "voucherReservation.redemptionCounted": { $ne: true } },
    { $set: { "voucherReservation.slotHeld": false, "voucherReservation.redemptionCounted": true } },
    { returnDocument: "before" },
  );
  // If reservation expired before async payment settled, re-increment redeemedCount so maxRedemptions stays accurate.
  if (previous?.voucherReservation && previous.voucherReservation.slotHeld === false) {
    await db
      .collection<Voucher>(SW_COLLECTIONS.vouchers)
      .updateOne(
        { _id: reservation.voucherId },
        { $inc: { redeemedCount: 1 }, $set: { updatedAt: paidAt } },
      );
  }
}
