import { randomBytes, randomUUID } from "node:crypto";
import type { Db, IndexDescription } from "mongodb";
import type Stripe from "stripe";
import { allocateCents, allocateRefund, checkoutUrl, invoiceTaxConfigured, PaymentError, type CheckoutInput, type PaymentOrderStatus } from "../domain/payments";
import { authorSaleSchema, type AuthorSale } from "../domain/author-report";
import { enrollmentSchema, type Enrollment, type User } from "../domain/schemas";
import { publicationSchema } from "../domain/publication";
import { offerSchema, type Offer } from "../domain/offers";
import type { DraftRecord } from "./drafts";
import { activeCourseFilter, creatorIsActive } from "./moderation";
import { issueInvoice, type CustomerInvoice } from "./invoices";
import { normalizeVoucherCode, VoucherError } from "../domain/vouchers";
import {
  recordPaidOrderVoucherRedemption,
  releaseOrderVoucherReservation,
  reserveDiscountVoucherForCheckout,
} from "./vouchers";
import { resolveActiveAffiliateForPurchase } from "./affiliates";
import { SW_COLLECTIONS } from "./collection-names";

type Gateway = Pick<Stripe, "checkout" | "paymentIntents" | "refunds" | "charges">;
type OrderLine = { saleId: string; enrollmentId: string; courseId: string; creatorId: string; title: string; slug: string; amountCents: number };
export type PaymentOrder = CheckoutInput & {
  _id: string; userId: string; affiliateId?: string; title: string; amountCents: number; currency: "EUR"; lines: OrderLine[];
  createdAt: Date; expiresAt: Date; integrationIdentifier: string; origin: string;
  livemode?: boolean; // Orders predating live checkout were sandbox-only.
  collectBusinessTaxId?: boolean; buyerEmail?: string; invoiceTaxCode?: string; invoiceTaxNote?: string; invoice?: CustomerInvoice;
  stripeSessionId?: string; stripeUrl?: string; paymentIntentId?: string;
  paidAt?: Date; fulfilledAt?: Date; refundedCents: number; terminalState?: "failed" | "expired";
  voucherReservation?: {
    voucherId: string;
    code: string;
    originalCents: number;
    discountCents: number;
    slotHeld: boolean;
  };
};
type ProcessedEvent = { _id: string; processedAt: Date };
const duplicate = (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === 11000);

export const paymentIndexes: Record<string, IndexDescription[]> = {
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
};

export async function ensurePaymentIndexes(db: Db) {
  for (const [collection, indexes] of Object.entries(paymentIndexes)) {
    if (indexes.length) await db.collection(collection).createIndexes(indexes);
  }
  await db.collection<Enrollment>("sw_enrollments").createIndex({ userId: 1, courseId: 1 }, { unique: true });
  await db.collection<AuthorSale>("sw_sales").createIndex({ creatorId: 1, reference: 1, courseId: 1 }, { unique: true });
}

async function buyer(db: Db, userId: string) {
  const user = await db.collection<User>("sw_users").findOne({ _id: userId, disabledAt: { $exists: false }, deletedAt: { $exists: false } });
  if (!user || user.managedByUserId) throw new PaymentError(403);
  return user;
}

async function courseSnapshot(db: Db, id: string) {
  const record = await db.collection<DraftRecord>("sw_course_drafts").findOne({ _id: id, ...activeCourseFilter, "publication.status": "published" });
  if (!record) throw new PaymentError(404);
  const publication = publicationSchema.parse(record.publication);
  if (!await creatorIsActive(db, publication.creatorId)) throw new PaymentError(404);
  return { courseId: id, creatorId: publication.creatorId, title: publication.snapshot.title, slug: publication.slug, priceCents: publication.snapshot.priceCents ?? 0 };
}

async function snapshot(db: Db, input: CheckoutInput) {
  if (input.kind === "course") {
    const course = await courseSnapshot(db, input.productId);
    return { title: course.title, amountCents: course.priceCents, courses: [course] };
  }
  const raw = await db.collection<Offer>("sw_offers").findOne({ _id: input.productId, status: "published" });
  if (!raw) throw new PaymentError(404);
  const offer = offerSchema.parse(raw);
  const courses = await Promise.all(offer.courseIds.map(id => courseSnapshot(db, id)));
  if (courses.some(course => course.creatorId !== offer.creatorId)) throw new PaymentError(404);
  return { title: offer.title, amountCents: offer.priceCents, courses };
}

async function consumeCheckoutLimit(db: Db, userId: string) {
  const bucket = Math.floor(Date.now() / 60_000);
  const row = await db.collection<{ _id: string; count: number; expiresAt: Date }>("sw_payment_rate_limits").findOneAndUpdate(
    { _id: `${userId}:${bucket}` }, { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 2) * 60_000) } }, { upsert: true, returnDocument: "after" },
  );
  if (!row || row.count > 10) throw new PaymentError(429);
}

export async function createCheckout(
  db: Db,
  userId: string,
  input: CheckoutInput,
  stripe: Gateway,
  origin: string,
  livemode = false,
  referralCookieToken: string | null = null,
) {
  const purchaser = await buyer(db, userId);
  await ensurePaymentIndexes(db);
  const orders = db.collection<PaymentOrder>("sw_payment_orders");
  let order = await orders.findOne({ userId, requestId: input.requestId });
  if (!order) {
    const invoiceTaxCode = process.env.STRIPE_COURSE_TAX_CODE?.trim() || "";
    const invoiceTaxNote = process.env.INVOICE_TAX_EXEMPTION_NOTE?.trim() || "";
    if (!invoiceTaxConfigured(invoiceTaxCode, invoiceTaxNote, livemode)) throw new PaymentError(503);
    await consumeCheckoutLimit(db, userId);
    const product = await snapshot(db, input);
    // EUR's minimum charge is 50 cents. Free courses use the existing enrollment API.
    if (product.amountCents < 50) throw new PaymentError(400);
    const existing = await db.collection<Enrollment>("sw_enrollments").countDocuments({ userId, courseId: { $in: product.courses.map(course => course.courseId) } });
    if (existing === product.courses.length) throw new PaymentError(409);

    // Prevent concurrent open checkouts for the same product by the same user
    const openOrder = await orders.findOne(
      {
        userId,
        kind: input.kind,
        productId: input.productId,
        paidAt: { $exists: false },
        terminalState: { $exists: false },
        expiresAt: { $gt: new Date(Date.now() + 60_000) },
      },
      { projection: { _id: 1 } },
    );
    if (openOrder) throw new PaymentError(409);

    let title = product.title;
    let amountCents = product.amountCents;
    let voucherReservation: PaymentOrder["voucherReservation"] | undefined;
    if (input.voucherCode) {
      if (input.kind !== "course") {
        throw new VoucherError(400, "Gutscheincodes gelten für einzelne Kurse, nicht für Kursbündel.");
      }
      const reserved = await reserveDiscountVoucherForCheckout(db, userId, product.courses[0], input.voucherCode);
      amountCents = reserved.finalCents;
      title = `${product.title} (Gutschein ${reserved.code})`;
      voucherReservation = {
        voucherId: reserved.voucherId,
        code: reserved.code,
        originalCents: reserved.originalCents,
        discountCents: reserved.discountCents,
        slotHeld: true,
      };
    }

    const amounts = allocateCents(amountCents, product.courses.map(course => course.priceCents));
    const now = new Date();
    const affiliateId = await resolveActiveAffiliateForPurchase(db, userId, referralCookieToken, now);
    const candidate: PaymentOrder = {
      ...input, _id: randomUUID(), userId, ...(affiliateId ? { affiliateId } : {}), title, amountCents, currency: "EUR", origin, livemode,
      buyerEmail: purchaser.email,
      collectBusinessTaxId: true,
      invoiceTaxCode, invoiceTaxNote,
      ...(voucherReservation ? { voucherReservation } : {}),
      lines: product.courses.map((course, index) => ({ saleId: randomUUID(), enrollmentId: randomUUID(), courseId: course.courseId, creatorId: course.creatorId, title: course.title, slug: course.slug, amountCents: amounts[index] })),
      createdAt: now, expiresAt: new Date(now.getTime() + 60 * 60_000), refundedCents: 0,
      integrationIdentifier: `bucharena_sw_${Array.from(randomBytes(8), byte => String.fromCharCode(97 + byte % 26)).join("")}`,
    };
    try { await orders.insertOne(candidate); order = candidate; }
    catch (error) {
      if (voucherReservation) {
        await db.collection("sw_vouchers").updateOne(
          { _id: voucherReservation.voucherId, redeemedCount: { $gt: 0 } } as never,
          { $inc: { redeemedCount: -1 } },
        );
      }
      if (!duplicate(error)) throw error;
      order = await orders.findOne({ userId, requestId: input.requestId });
    }
  }
  const requestedCode = input.voucherCode ? normalizeVoucherCode(input.voucherCode) : undefined;
  if (
    !order ||
    order.kind !== input.kind ||
    order.productId !== input.productId ||
    order.voucherReservation?.code !== requestedCode ||
    order.paidAt ||
    order.expiresAt.getTime() <= Date.now() + 60_000
  ) throw new PaymentError(409);
  if ((order.livemode ?? false) !== livemode) throw new PaymentError(409);
  if (order.stripeUrl) return { orderId: order._id, url: checkoutUrl(order.stripeUrl) };
  let session: Stripe.Checkout.Session;
  try {
    session = await stripe.checkout.sessions.create({
      mode: "payment", ui_mode: "hosted_page", locale: "de", currency: "eur", adaptive_pricing: { enabled: false }, managed_payments: { enabled: false },
      ...(order.buyerEmail ? { billing_address_collection: "required", customer_email: order.buyerEmail } as const : {}),
      ...(order.collectBusinessTaxId ? { tax_id_collection: { enabled: true } } : {}),
      ...(order.invoiceTaxCode ? { automatic_tax: { enabled: true } } : {}),
      line_items: [{ price_data: { currency: "eur", unit_amount: order.amountCents,
        ...(order.invoiceTaxCode ? { tax_behavior: "inclusive" as const } : {}),
        product_data: { name: order.title, ...(order.invoiceTaxCode ? { tax_code: order.invoiceTaxCode } : {}) },
      }, quantity: 1 }],
      client_reference_id: order._id, metadata: { application: "bucharena_schreibwerkstatt", orderId: order._id },
      payment_intent_data: { metadata: { application: "bucharena_schreibwerkstatt", orderId: order._id } },
      success_url: `${order.origin}/schreibwerkstatt/kauf/${order._id}`, cancel_url: `${order.origin}/schreibwerkstatt/kauf/${order._id}?abgebrochen=1`,
      expires_at: Math.floor(order.expiresAt.getTime() / 1000), integration_identifier: order.integrationIdentifier,
    }, { idempotencyKey: `bucharena-sw-checkout-${order._id}` });
  } catch (error) {
    if (order.voucherReservation) {
      await orders.updateOne({ _id: order._id, paidAt: { $exists: false } }, { $set: { terminalState: "failed" } });
      await releaseOrderVoucherReservation(db, order._id);
    }
    throw error;
  }
  if (session.livemode !== livemode) throw new PaymentError(503);
  const url = checkoutUrl(session.url);
  await orders.updateOne({ _id: order._id }, { $set: { stripeSessionId: session.id, stripeUrl: url } });
  return { orderId: order._id, url };
}

/** Durable order first, repeatable projections second, receipt last. This works
 * on standalone MongoDB and repairs partial writes when Stripe retries an event. */
async function reconcileCheckout(db: Db, stripe: Gateway, sessionId: string, livemode: boolean, failed = false) {
  const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["payment_intent.latest_charge", "total_details.breakdown"] });
  if (session.metadata?.application !== "bucharena_schreibwerkstatt") return;
  const orders = db.collection<PaymentOrder>("sw_payment_orders");
  const order = await orders.findOne({ _id: session.metadata.orderId });
  if (!order) return;
  if ((order.livemode ?? false) !== livemode || session.livemode !== livemode || session.mode !== "payment" || session.client_reference_id !== order._id || session.currency !== "eur" || order.stripeSessionId && order.stripeSessionId !== session.id) throw new PaymentError(400);
  const reverseCharge =
    session.automatic_tax?.status === "complete" &&
    (session.total_details?.amount_tax ?? 0) === 0 &&
    (session.customer_details?.tax_exempt === "reverse" ||
      Boolean(session.total_details?.breakdown?.taxes?.some(tax => tax.taxability_reason === "reverse_charge")));
  const settledAmountCents = session.amount_total ?? -1;
  const amountValid = reverseCharge
    ? settledAmountCents > 0 && settledAmountCents <= order.amountCents
    : settledAmountCents === order.amountCents;
  if (!amountValid) throw new PaymentError(400);
  // A webhook may arrive before the session-creation response has been saved.
  await orders.updateOne({ _id: order._id }, { $set: { stripeSessionId: session.id } });
  if (session.payment_status !== "paid") {
    if (failed || session.status === "expired") {
      await orders.updateOne({ _id: order._id, paidAt: { $exists: false } }, { $set: { terminalState: failed ? "failed" : "expired" } });
      await releaseOrderVoucherReservation(db, order._id);
    }
    return;
  }
  const intent = session.payment_intent;
  if (!intent || typeof intent === "string" || session.status !== "complete" || intent.status !== "succeeded" || intent.amount_received !== settledAmountCents || intent.currency !== "eur" || intent.livemode !== livemode || intent.metadata.application !== "bucharena_schreibwerkstatt" || intent.metadata.orderId !== order._id) throw new PaymentError(400);
  let refundedCents = 0;
  for await (const refund of stripe.refunds.list({ payment_intent: intent.id, limit: 100 })) {
    if (refund.status === "succeeded") refundedCents += refund.amount;
  }
  if (refundedCents > settledAmountCents) throw new PaymentError(400);
  const settledLines = reverseCharge && settledAmountCents !== order.amountCents
    ? (() => {
        const allocated = allocateCents(settledAmountCents, order.lines.map(line => line.amountCents));
        return order.lines.map((line, index) => ({ ...line, amountCents: allocated[index] }));
      })()
    : order.lines;
  const charge = intent.latest_charge;
  const paidAt = new Date((charge && typeof charge !== "string" ? charge.created : session.created) * 1000);
  await orders.updateOne({ _id: order._id }, { $set: { paidAt, paymentIntentId: intent.id, amountCents: settledAmountCents, lines: settledLines }, $max: { refundedCents } });
  const current = await orders.findOne({ _id: order._id });
  if (!current) throw new PaymentError(503);
  const invoice = await issueInvoice(db, current, paidAt, session);
  const orderTaxCents = Math.max(0, Math.min(settledAmountCents, invoice.taxCents ?? 0));
  const taxes = allocateCents(orderTaxCents, settledLines.map(line => line.amountCents));
  const refunds = allocateRefund(current.refundedCents, settledLines.map(line => line.amountCents));
  const userExists = Boolean(await db.collection<User>("sw_users").findOne({ _id: order.userId, deletedAt: { $exists: false } }, { projection: { _id: 1 } }));
  for (const [index, line] of settledLines.entries()) {
    const sale = authorSaleSchema.parse({ _id: line.saleId, creatorId: line.creatorId, courseId: line.courseId, userId: order.userId, affiliateId: order.affiliateId ?? null, reference: session.id, purchasedAt: paidAt, currency: "EUR", courseTitle: line.title, amountCents: line.amountCents, taxCents: taxes[index], paymentStatus: "paid", payoutStatus: "pending" });
    try { await db.collection<AuthorSale>("sw_sales").updateOne({ _id: sale._id }, { $setOnInsert: sale }, { upsert: true }); }
    catch (error) { if (!duplicate(error)) throw error; }
    // Absolute, monotonic refund totals prevent stale deliveries from undoing a refund.
    await db.collection<AuthorSale>("sw_sales").updateOne({ _id: sale._id }, [
      { $set: { invoiceNumber: invoice.number, taxCents: taxes[index], refundedCents: { $max: ["$refundedCents", refunds[index]] } } },
      { $set: { paymentStatus: { $cond: [{ $and: [{ $gt: ["$refundedCents", 0] }, { $eq: ["$refundedCents", "$amountCents"] }] }, "refunded", "paid"] } } },
    ]);
    if (userExists) {
      const enrollment = enrollmentSchema.parse({ _id: line.enrollmentId, userId: order.userId, courseId: line.courseId, source: "purchase", sourceProductId: order.productId, completedLessonIds: [], createdAt: paidAt, updatedAt: paidAt });
      try { await db.collection<Enrollment>("sw_enrollments").updateOne({ userId: order.userId, courseId: line.courseId }, { $setOnInsert: enrollment }, { upsert: true }); }
      catch (error) { if (!duplicate(error)) throw error; }
    }
  }
  // Refunds never delete enrollments or progress: access changes require review.
  if (current.voucherReservation) {
    await recordPaidOrderVoucherRedemption(db, current, paidAt);
  }
  await orders.updateOne({ _id: order._id }, { $set: { fulfilledAt: new Date() } });
}

export const paymentEventTypes = ["checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.async_payment_failed", "checkout.session.expired", "charge.refunded", "refund.created", "refund.updated", "refund.failed"] as const;

export async function processPaymentEvent(db: Db, stripe: Gateway, event: Stripe.Event | ReturnType<Stripe["parseEventNotification"]>, livemode = false) {
  const thin = event.object === "v2.core.event";
  const type = thin && event.type.startsWith("v1.") ? event.type.slice(3) : event.type;
  if (!paymentEventTypes.includes(type as typeof paymentEventTypes[number])) return;
  if (event.livemode !== livemode) throw new PaymentError(400);
  const events = db.collection<ProcessedEvent>("sw_payment_events");
  if (await events.findOne({ _id: event.id })) return;
  await ensurePaymentIndexes(db);
  const resource = thin ? ("related_object" in event ? event.related_object : null) : event.data.object;
  if (!resource || !("id" in resource) || !resource.id) throw new PaymentError(400);
  if (type.startsWith("checkout.session.")) {
    await reconcileCheckout(db, stripe, resource.id, livemode, type === "checkout.session.async_payment_failed");
  } else {
    let object: Stripe.Charge | Stripe.Refund;
    if (!thin) object = event.data.object as Stripe.Charge | Stripe.Refund;
    else if (type === "charge.refunded") object = await stripe.charges.retrieve(resource.id);
    else object = await stripe.refunds.retrieve(resource.id);
    const intentId = typeof object.payment_intent === "string" ? object.payment_intent : object.payment_intent?.id;
    if (intentId) {
      const intent = await stripe.paymentIntents.retrieve(intentId);
      if (intent.metadata.application === "bucharena_schreibwerkstatt") {
        const order = await db.collection<PaymentOrder>("sw_payment_orders").findOne({ _id: intent.metadata.orderId });
        if (order) {
          const sessions = order.stripeSessionId ? [order.stripeSessionId] : (await stripe.checkout.sessions.list({ payment_intent: intentId, limit: 2 })).data.map(session => session.id);
          if (!sessions.length) throw new PaymentError(503);
          for (const id of sessions) await reconcileCheckout(db, stripe, id, livemode);
        }
      }
    }
  }
  await events.updateOne({ _id: event.id }, { $setOnInsert: { processedAt: new Date() } }, { upsert: true });
}

export async function paymentOrderStatus(db: Db, userId: string, id: string): Promise<PaymentOrderStatus> {
  const order = await db.collection<PaymentOrder>("sw_payment_orders").findOne({ _id: id, userId });
  if (!order) throw new PaymentError(404);
  const state = order.fulfilledAt ? order.refundedCents === order.amountCents ? "refunded" : "paid" : order.terminalState ?? "pending";
  return { id: order._id, title: order.title, amountCents: order.amountCents, refundedCents: order.refundedCents, state, courses: order.lines.map(line => ({ title: line.title, slug: line.slug })) };
}
