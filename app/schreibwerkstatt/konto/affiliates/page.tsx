import { AccountPageContent } from "@/components/schreibwerkstatt/account-page";
import { getRequestDictionary } from "@/lib/schreibwerkstatt/i18n/server";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getRequestDictionary();
  return { title: t.platformUi.pageTitles.affiliates };
}

export default function Page() {
  return <AccountPageContent section="affiliates" />;
}
