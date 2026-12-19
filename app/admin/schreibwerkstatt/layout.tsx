import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/server-auth";
import { AdminSubpageHeader } from "../AdminNav";
import { ConfirmationProvider } from "@/components/schreibwerkstatt/confirmation-overlay";
import "@/app/schreibwerkstatt/schreibwerkstatt.css";

export const dynamic = "force-dynamic";

const SUB_LINKS = [
  { href: "/admin/schreibwerkstatt", label: "Übersicht & Kurse" },
  { href: "/admin/schreibwerkstatt/auszahlungen", label: "Autorenauszahlungen" },
  { href: "/admin/schreibwerkstatt/affiliates", label: "Affiliates" },
  { href: "/admin/schreibwerkstatt/widerrufe", label: "Widerrufe" },
];

export default async function AdminSchreibwerkstattLayout({ children }: { children: ReactNode }) {
  if (!(await requireAdmin())) {
    redirect("/auth?redirect=/admin/schreibwerkstatt");
  }
  return (
    <main className="top-centered-main">
      <section className="card font-sans">
        <AdminSubpageHeader
          title="Schreibwerkstatt"
          subtitle="Kurse, Nutzer, Auszahlungen, Affiliates & Widerrufe verwalten"
          actions={
            <Link href="/schreibwerkstatt" className="btn btn-sm no-underline">
              Zur Schreibwerkstatt ↗
            </Link>
          }
        />
        <nav aria-label="Schreibwerkstatt-Admin" className="flex flex-wrap gap-2 mb-4 pb-3 border-b border-arena-border-light">
          {SUB_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-arena-blue hover:bg-arena-blue hover:text-white transition-colors no-underline"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <ConfirmationProvider>
          <div className="sw-scope" style={{ background: "transparent", padding: 0 }}>
            {children}
          </div>
        </ConfirmationProvider>
      </section>
    </main>
  );
}
