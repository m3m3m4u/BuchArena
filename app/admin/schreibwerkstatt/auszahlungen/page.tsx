import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/server-auth";
import { CreatorPayoutsAdmin } from "@/components/schreibwerkstatt/creator-payouts-admin";

export const dynamic = "force-dynamic";

export default async function AdminSchreibwerkstattAuszahlungenPage() {
  if (!(await requireAdmin())) redirect("/auth?redirect=/admin/schreibwerkstatt/auszahlungen");
  return <CreatorPayoutsAdmin />;
}
