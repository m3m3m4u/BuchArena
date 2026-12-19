"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ACCOUNT_CHANGED_EVENT, getStoredAccount, type LoggedInAccount } from "@/lib/client-account";

const NAV_ITEMS = [
  { href: "/schreibwerkstatt", label: "Kurskatalog", exact: true },
  { href: "/schreibwerkstatt/werkstatt", label: "Kurswerkstatt", exact: false },
  { href: "/schreibwerkstatt/konto/lernen", label: "Lernen", exact: false },
  { href: "/schreibwerkstatt/medien", label: "Medien", exact: false },
  { href: "/schreibwerkstatt/konto", label: "Konto & Verkäufe", exact: true },
];

export function SchreibwerkstattNav() {
  const pathname = usePathname();
  const [account, setAccount] = useState<LoggedInAccount | null>(null);

  useEffect(() => {
    const sync = () => setAccount(getStoredAccount());
    sync();
    window.addEventListener(ACCOUNT_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(ACCOUNT_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  if (pathname.startsWith("/schreibwerkstatt/lernen/")) {
    return null;
  }

  const isAdmin = account?.role === "ADMIN" || account?.role === "SUPERADMIN";

  return (
    <div className="bg-white border-b border-arena-border-light">
      <div className="site-shell py-2.5 flex flex-wrap items-center gap-2 justify-between">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <Link
            href="/schreibwerkstatt"
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-arena-blue text-arena-yellow text-xs font-bold tracking-wide uppercase no-underline mr-1"
          >
            Schreibwerkstatt
          </Link>
          <nav aria-label="Schreibwerkstatt-Navigation" className="flex flex-wrap items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const active = item.exact
                ? pathname === item.href
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium no-underline transition-colors whitespace-nowrap ${
                    active
                      ? "bg-arena-blue/10 text-arena-blue font-semibold"
                      : "text-arena-muted hover:bg-arena-bg hover:text-arena-blue"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            {isAdmin && (
              <Link
                href="/admin/schreibwerkstatt"
                className="px-3 py-1.5 rounded-lg text-sm font-medium no-underline text-arena-muted hover:bg-arena-bg hover:text-arena-blue whitespace-nowrap"
              >
                Admin
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2 text-sm">
          {account ? (
            <Link
              href="/schreibwerkstatt/konto/nachrichten"
              className="px-3 py-1.5 rounded-lg border border-arena-border text-arena-blue no-underline hover:bg-arena-bg text-xs font-semibold whitespace-nowrap"
            >
              Kurs-Nachrichten
            </Link>
          ) : (
            <Link
              href={`/auth?redirect=${encodeURIComponent(pathname || "/schreibwerkstatt")}`}
              className="btn btn-primary btn-sm no-underline whitespace-nowrap"
            >
              Anmelden
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
