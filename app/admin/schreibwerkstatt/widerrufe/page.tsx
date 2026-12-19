import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/server-auth";
import { WithdrawalAdminClient } from "@/components/schreibwerkstatt/withdrawal-admin-client";

export const dynamic = "force-dynamic";

export default async function AdminSchreibwerkstattWiderrufePage() {
  if (!(await requireAdmin())) redirect("/auth?redirect=/admin/schreibwerkstatt/widerrufe");
  return <WithdrawalAdminClient />;
}
