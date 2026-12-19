import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/server-auth";
import { AffiliateAdmin } from "@/components/schreibwerkstatt/affiliate-admin";

export const dynamic = "force-dynamic";

export default async function AdminSchreibwerkstattAffiliatesPage() {
  if (!(await requireAdmin())) redirect("/auth?redirect=/admin/schreibwerkstatt/affiliates");
  return <AffiliateAdmin />;
}
