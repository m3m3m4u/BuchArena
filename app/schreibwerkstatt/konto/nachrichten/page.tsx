import { LocalizedLoading } from "@/components/schreibwerkstatt/localized-loading";
import { Suspense } from "react";
import { AccountPageContent } from "@/components/schreibwerkstatt/account-page";
import { getRequestDictionary } from "@/lib/schreibwerkstatt/i18n/server";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getRequestDictionary();
  return { title: t.workshop.overview.sections.messages };
}

export default function MessagesPage() {
  return (
    <Suspense
      fallback={
        <main className="container account-page">
          <LocalizedLoading kind="messages" />
        </main>
      }
    >
      <AccountPageContent section="messages" />
    </Suspense>
  );
}
