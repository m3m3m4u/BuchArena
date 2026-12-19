import type { Db } from "mongodb";
import type Stripe from "stripe";
import { resolveLegalDetails } from "../domain/legal";
import type { PaymentOrder } from "./payments";

export type CustomerInvoice = {
  series: string;
  sequence: number;
  number: string;
  issuedAt: Date;
  seller: string;
  sellerAddress: string;
  sellerVatId: string;
  recipient: string;
  recipientVatId?: string;
  address: string;
  taxCents: number | null;
  taxes: { label: string; percentage: number | null; cents: number }[];
  taxNote: string;
};

// Order title, course lines, currency and gross amount are already immutable
// purchase snapshots. Store the invoice alongside them, not in the mutable profile.
export async function issueInvoice(db: Db, order: PaymentOrder, paidAt: Date, session?: Stripe.Checkout.Session) {
  if (order.invoice) return order.invoice;
  const details = session?.customer_details;
  const addr = details?.address;
  const legal = resolveLegalDetails();
  const issuedAt = new Date();
  const year = new Intl.DateTimeFormat("de-AT", { year: "numeric", timeZone: "Europe/Vienna" }).format(issuedAt);
  const prefix = (order.livemode ? "BA-SW-" : "TEST-BA-SW-") + year;
  const totals = session?.total_details;
  const calculated = session?.automatic_tax?.status === "complete" && totals != null;
  const reverseCharge = calculated && totals.amount_tax === 0 && (
    totals.breakdown?.taxes.some(tax => tax.taxability_reason === "reverse_charge") ||
    details?.tax_exempt === "reverse"
  );
  const snapshot = {
    issuedAt,
    seller: process.env.LEGAL_OPERATOR?.trim() || "Matthias Gmeiner",
    sellerAddress: [legal.address, legal.country].join("\n"), sellerVatId: legal.vat || "ATU79208545",
    recipientVatId: details?.tax_ids?.find(id => id.type === "eu_vat")?.value ?? "",
    recipient: details?.business_name || details?.name || details?.email || order.buyerEmail || "",
    address: [addr?.line1, addr?.line2, [addr?.postal_code, addr?.city].filter(Boolean).join(" "), addr?.state, addr?.country].filter(Boolean).join("\n"),
    taxCents: calculated ? totals.amount_tax : null,
    taxes: calculated ? (totals.breakdown?.taxes ?? []).map(tax => ({
      label: tax.rate.display_name, percentage: tax.rate.effective_percentage ?? tax.rate.percentage, cents: tax.amount,
    })) : [],
    taxNote: reverseCharge ? "Reverse Charge: Steuerschuldnerschaft des Leistungsempfängers." : order.invoiceTaxNote || "",
  };
  const orders = db.collection<PaymentOrder>("sw_payment_orders");
  // The unique series/sequence index arbitrates concurrent issuers. Number
  // allocation and snapshot persistence are one write even on standalone Mongo.
  while (true) {
    const last = await orders.findOne({ "invoice.series": prefix }, { sort: { "invoice.sequence": -1 }, projection: { "invoice.sequence": 1 } });
    const sequence = (last?.invoice?.sequence ?? 0) + 1;
    const invoice = { ...snapshot, series: prefix, sequence, number: prefix + "-" + String(sequence).padStart(6, "0") };
    try {
      const result = await orders.updateOne({ _id: order._id, paidAt, invoice: { $exists: false } }, { $set: { invoice } });
      if (result.modifiedCount) return invoice;
      break;
    } catch (error) {
      if (!(error && typeof error === "object" && "code" in error && error.code === 11000)) throw error;
    }
  }
  const saved = await orders.findOne({ _id: order._id }, { projection: { invoice: 1 } });
  if (!saved?.invoice) throw new Error("Paid order missing when issuing invoice");
  return saved.invoice;
}
