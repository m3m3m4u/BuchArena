export const dynamic = "force-dynamic";
import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/schreibwerkstatt/auth";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import type { PaymentOrder } from "@/lib/schreibwerkstatt/db/payments";
import { getRequestDictionary } from "@/lib/schreibwerkstatt/i18n/server";

async function Invoices() {
  const user = await currentUser(await headers());
  if (!user) redirect("/auth?redirect=/schreibwerkstatt/konto/rechnungen");
  const t = (await getRequestDictionary()).platformUi.payments;
  const db = await getSwDatabase();
  const orders = await db.collection<PaymentOrder>("sw_payment_orders").find(
    { userId: user._id, fulfilledAt: { $exists: true }, paidAt: { $exists: true } },
    { projection: { title: 1, "invoice.number": 1 }, sort: { paidAt: -1 } },
  ).toArray();
  return <main className="container account-page"><h1>{t.invoices}</h1>
    {orders.length ? <ul>{orders.map(order => <li key={order._id}>
      <Link className="underlined-link" href={`/schreibwerkstatt/konto/rechnungen/${order._id}`}>{order.title}{order.invoice && ` · ${order.invoice.number}`}</Link>
    </li>)}</ul> : <p>{t.noInvoices}</p>}
  </main>;
}

export default function Page() {
  return <Suspense><Invoices /></Suspense>;
}
