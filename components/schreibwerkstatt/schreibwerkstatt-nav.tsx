"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ACCOUNT_CHANGED_EVENT, getStoredAccount, type LoggedInAccount } from "@/lib/client-account";

type NavItem = {
  href: string;
  label: string;
  match: (pathname: string) => boolean;
};

const NAV_ITEMS: NavItem[] = [
  {
    href: "/schreibwerkstatt",
    label: "Kurskatalog",
    match: (p) => p === "/schreibwerkstatt",
  },
  {
    href: "/schreibwerkstatt/werkstatt",
    label: "Kurswerkstatt",
    match: (p) => p === "/schreibwerkstatt/werkstatt" || p.startsWith("/schreibwerkstatt/werkstatt/"),
  },
  {
    href: "/schreibwerkstatt/konto/lernen",
    label: "Lernen",
    match: (p) => p === "/schreibwerkstatt/konto/lernen" || p.startsWith("/schreibwerkstatt/konto/lernen/"),
  },
  {
    href: "/schreibwerkstatt/medien",
    label: "Medien",
    match: (p) => p === "/schreibwerkstatt/medien" || p.startsWith("/schreibwerkstatt/medien/"),
  },
  {
    href: "/schreibwerkstatt/konto",
    label: "Konto & Verkäufe",
    match: (p) =>
      p === "/schreibwerkstatt/konto" ||
      (p.startsWith("/schreibwerkstatt/konto/") &&
        !p.startsWith("/schreibwerkstatt/konto/lernen") &&
        !p.startsWith("/schreibwerkstatt/konto/nachrichten")),
  },
];

export function SchreibwerkstattNav() {
  const pathname = usePathname();
  const [account, setAccount] = useState<LoggedInAccount | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(56);
  const headerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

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

  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const observer = new ResizeObserver(() => setHeaderHeight(header.getBoundingClientRect().height));
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const content = document.getElementById("main-content");
    const previousOverflow = content?.style.overflowY ?? "";
    if (content) content.style.overflowY = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    }
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => {
      if (desktop.matches) setMenuOpen(false);
    };
    desktop.addEventListener("change", closeOnDesktop);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      if (content) content.style.overflowY = previousOverflow;
      desktop.removeEventListener("change", closeOnDesktop);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const toggle = useCallback(() => setMenuOpen((v) => !v), []);

  if (pathname.startsWith("/schreibwerkstatt/lernen/")) {
    return null;
  }

  const isAdmin = account?.role === "ADMIN" || account?.role === "SUPERADMIN";
  const authRedirect = `/auth?redirect=${encodeURIComponent(pathname || "/schreibwerkstatt")}`;

  const renderLinks = (mobile = false) => (
    <>
      {NAV_ITEMS.map((item) => {
        const active = item.match(pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`header-link-public whitespace-nowrap ${mobile ? "w-full py-2.5 px-3 flex items-center min-h-[44px]" : "w-full lg:w-auto"} ${
              active ? "bg-white/15 text-[var(--color-arena-yellow)] font-semibold" : "text-white"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
      {account && (
        <Link
          href="/schreibwerkstatt/konto/nachrichten"
          aria-current={
            pathname === "/schreibwerkstatt/konto/nachrichten" ||
            pathname.startsWith("/schreibwerkstatt/konto/nachrichten/")
              ? "page"
              : undefined
          }
          className={`header-link-public whitespace-nowrap ${mobile ? "w-full py-2.5 px-3 flex items-center min-h-[44px]" : "w-full lg:w-auto"} ${
            pathname === "/schreibwerkstatt/konto/nachrichten" ||
            pathname.startsWith("/schreibwerkstatt/konto/nachrichten/")
              ? "bg-white/15 text-[var(--color-arena-yellow)] font-semibold"
              : "text-white"
          }`}
        >
          Nachrichten
        </Link>
      )}
      {isAdmin && (
        <Link
          href="/admin/schreibwerkstatt"
          className={`header-link-public whitespace-nowrap text-white ${mobile ? "w-full py-2.5 px-3 flex items-center min-h-[44px]" : "w-full lg:w-auto"}`}
        >
          Admin
        </Link>
      )}
    </>
  );

  return (
    <header ref={headerRef} className="flex-shrink-0 z-50">
      <div
        className="border-b border-[var(--color-arena-blue-light)]"
        style={{ background: "var(--color-arena-blue)", color: "#fff" }}
      >
        <div className="w-[min(1600px,100%)] mx-auto px-[0.65rem] sm:px-6 py-[0.6rem] sm:py-[0.9rem] box-border flex items-center justify-between gap-3">
          <Link href="/schreibwerkstatt" className="flex items-center gap-2 no-underline text-white shrink-0">
            <Image src="/logo.png" alt="BuchArena" width={32} height={32} className="rounded-full" />
            <strong>Schreibwerkstatt</strong>
          </Link>

          <nav aria-label="Schreibwerkstatt-Navigation" className="hidden lg:flex items-center gap-1">
            {renderLinks(false)}
          </nav>

          <div className="hidden lg:flex items-center gap-2 shrink-0">
            {!account && (
              <Link
                href={authRedirect}
                className="header-link-public font-bold text-[var(--color-arena-yellow)] whitespace-nowrap"
              >
                Anmelden
              </Link>
            )}
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold border border-white/30 text-white no-underline hover:bg-[var(--color-arena-yellow)] hover:text-[var(--color-arena-blue)] hover:border-[var(--color-arena-yellow)] transition-colors whitespace-nowrap"
            >
              <span aria-hidden="true">←</span>
              <span>Zurück zur BuchArena</span>
            </Link>
          </div>

          <div className="lg:hidden flex items-center gap-2 shrink-0">
            <Link
              href="/"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold border border-white/30 text-white no-underline hover:bg-[var(--color-arena-yellow)] hover:text-[var(--color-arena-blue)] hover:border-[var(--color-arena-yellow)] transition-colors whitespace-nowrap"
            >
              <span aria-hidden="true">←</span>
              <span>BuchArena</span>
            </Link>
            <button
              ref={menuButtonRef}
              type="button"
              className="flex flex-col justify-center items-center w-11 h-11 gap-[5px] bg-transparent border-none cursor-pointer"
              onClick={toggle}
              aria-label={menuOpen ? "Menü schließen" : "Menü öffnen"}
              aria-expanded={menuOpen}
              aria-controls="sw-mobile-navigation"
            >
              <span
                className={`block w-5 h-0.5 bg-white rounded transition-transform ${menuOpen ? "translate-y-[7px] rotate-45" : ""}`}
              />
              <span className={`block w-5 h-0.5 bg-white rounded transition-opacity ${menuOpen ? "opacity-0" : ""}`} />
              <span
                className={`block w-5 h-0.5 bg-white rounded transition-transform ${menuOpen ? "-translate-y-[7px] -rotate-45" : ""}`}
              />
            </button>
          </div>
        </div>
      </div>

      {menuOpen && (
        <>
          <div
            className="lg:hidden fixed inset-0 bg-black/30 z-40"
            style={{ top: headerHeight }}
            onClick={toggle}
          />
          <nav
            id="sw-mobile-navigation"
            aria-label="Mobile Schreibwerkstatt-Navigation"
            className="lg:hidden fixed right-0 bottom-0 w-[300px] max-w-[90vw] z-50 border-l border-arena-border overflow-y-auto overscroll-contain flex flex-col p-4 gap-1.5"
            style={{ top: headerHeight, background: "var(--color-arena-blue)", color: "#fff" }}
          >
            {renderLinks(true)}
            {!account && (
              <Link
                href={authRedirect}
                className="header-link-public w-full py-2.5 px-3 flex items-center min-h-[44px] font-bold text-[var(--color-arena-yellow)] whitespace-nowrap"
              >
                Anmelden
              </Link>
            )}
            <div className="my-2 border-t border-white/20" />
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 w-full py-2.5 px-3 min-h-[44px] rounded-md text-sm font-semibold border border-white/30 text-white no-underline hover:bg-[var(--color-arena-yellow)] hover:text-[var(--color-arena-blue)] hover:border-[var(--color-arena-yellow)] transition-colors whitespace-nowrap"
            >
              <span aria-hidden="true">←</span>
              <span>Zurück zur BuchArena</span>
            </Link>
          </nav>
        </>
      )}
    </header>
  );
}
