import { LocalizedLoading } from "@/components/schreibwerkstatt/localized-loading";
import { Suspense } from "react";
import { PaymentReturn } from "@/components/schreibwerkstatt/payment-return";
import { getRequestDictionary } from "@/lib/schreibwerkstatt/i18n/server";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const dict = await getRequestDictionary();
  return { title: dict.platformUi.payments.pageTitle, robots: { index: false, follow: false } };
}

async function Order({ params }: Pick<{ params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }, "params">) {
  const { id } = await params;
  const dict = await getRequestDictionary();
  return (
    <>
      <h1>{dict.platformUi.payments.pageTitle}</h1>
      <PaymentReturn id={id} />
    </>
  );
}

export default function PaymentPage({ params }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <main tabIndex={-1} className="container detail-page">
      <Suspense fallback={<LocalizedLoading kind="payment" />}>
        <Order params={params} />
      </Suspense>
    </main>
  );
}
