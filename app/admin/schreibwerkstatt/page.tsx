import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/server-auth";
import { AdminDashboard } from "@/components/schreibwerkstatt/admin-dashboard";

export const dynamic = "force-dynamic";

export default async function AdminSchreibwerkstattPage() {
  if (!(await requireAdmin())) redirect("/auth?redirect=/admin/schreibwerkstatt");
  return <AdminDashboard />;
}
