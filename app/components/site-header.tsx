"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState, useCallback, useRef } from "react";
import { usePathname } from "next/navigation";
import { getStoredAccount, ACCOUNT_CHANGED_EVENT } from "@/lib/client-account";
import { fetchUnreadCountShared } from "@/lib/client-unread-count";

export default function SiteHeader() {
  const [loggedIn, setLoggedIn] = useState(false);
  const [hasPublisherAccess, setHasPublisherAccess] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [impersonating, setImpersonating] = useState<string | null>(null);
  const [verlageCount, setVerlageCount] = useState(0);
  const headerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [headerHeight, setHeaderHeight] = useState(64);
  const pathname = usePathname();

  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const observer = new ResizeObserver(() => setHeaderHeight(header.getBoundingClientRect().height));
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const sync = () => {
      setLoggedIn(!!getStoredAccount());
      const match = document.cookie.match(/(?:^|;\s*)impersonating_as=([^;]+)/);
      setImpersonating(match ? decodeURIComponent(match[1]) : null);
    };
    sync();
    window.addEventListener(ACCOUNT_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(ACCOUNT_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  // Verlage count (cached)
  useEffect(() => {
    fetch("/api/stats")
      .then((r) => r.json())
      .then((d: { verlageCount?: number }) => setVerlageCount(d.verlageCount ?? 0))
      .catch(() => {});
  }, []);

  // Unread count polling & Social-Media-Planer access check
  useEffect(() => {
    if (!loggedIn) {
      setUnreadCount(0);
      setHasPublisherAccess(false);
      return;
    }
    let cancelled = false;
    fetch("/api/social-media/publisher/access", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : { hasAccess: false }))
      .then((d: { hasAccess?: boolean }) => {
        if (!cancelled) setHasPublisherAccess(Boolean(d.hasAccess));
      })
      .catch(() => {
        if (!cancelled) setHasPublisherAccess(false);
      });

    const fetchCount = (force = false) => {
      if (force && typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      fetchUnreadCountShared(force)
        .then((count) => {
          if (!cancelled) setUnreadCount(count);
        })
        .catch(() => {});
    };
    fetchCount(false);
    const interval = setInterval(() => fetchCount(true), 30_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [loggedIn]);

  // Menü bei Seitenwechsel schließen
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  // Der Inhalt scrollt im eigenen Container, nicht im Body.
  useEffect(() => {
    if (!menuOpen) return;
    const content = document.getElementById("main-content");
    const previousOverflow = content?.style.overflowY ?? "";
    if (content) content.style.overflowY = "hidden";
    function closeOutsideHeader(event: FocusEvent) {
      if (event.target instanceof Node && !headerRef.current?.contains(event.target)) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    }
    const desktop = window.matchMedia("(min-width: 1280px)");
    const closeOnDesktop = () => { if (desktop.matches) setMenuOpen(false); };
    desktop.addEventListener("change", closeOnDesktop);
    document.addEventListener("focusin", closeOutsideHeader);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      if (content) content.style.overflowY = previousOverflow;
      desktop.removeEventListener("change", closeOnDesktop);
      document.removeEventListener("focusin", closeOutsideHeader);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const toggle = useCallback(() => setMenuOpen((v) => !v), []);

  async function stopImpersonate() {
    try {
      const res = await fetch("/api/admin/users/stop-impersonate", { method: "POST" });
      if (!res.ok) {
        alert("Rückkehr zum Admin-Konto fehlgeschlagen.");
        return;
      }
      const data = await res.json() as { user?: { username: string; email: string; role: string } };
      if (data.user) {
        const { setStoredAccount } = await import("@/lib/client-account");
        setStoredAccount(data.user as import("@/lib/client-account").LoggedInAccount);
        setImpersonating(null);
        window.location.href = "/admin";
      }
    } catch {
      alert("Netzwerkfehler beim Beenden der Imitation.");
    }
  }

  function isActive(href: string, extraPrefixes: string[] = [], excludePrefixes: string[] = []) {
    if (excludePrefixes.some((p) => pathname === p || pathname.startsWith(p + "/"))) return false;
    if (pathname === href || pathname.startsWith(href + "/")) return true;
    return extraPrefixes.some((p) => pathname === p || pathname.startsWith(p + "/"));
  }

  function publicLinkProps(href: string, extraPrefixes: string[] = [], excludePrefixes: string[] = []) {
    const active = isActive(href, extraPrefixes, excludePrefixes);
    return {
      "aria-current": active ? ("page" as const) : undefined,
      className: `header-link-public w-full xl:w-auto ${active ? "bg-white/15 text-arena-yellow font-semibold" : ""}`,
    };
  }

  function memberLinkProps(href: string, extraPrefixes: string[] = [], excludePrefixes: string[] = []) {
    const active = isActive(href, extraPrefixes, excludePrefixes);
    return {
      "aria-current": active ? ("page" as const) : undefined,
      className: `header-link-member w-full xl:w-auto ${active ? "bg-arena-blue/10 text-arena-blue font-semibold" : ""}`,
    };
  }

  const publicLinks = (
    <>
      <Link href="/buecher" {...publicLinkProps("/buecher", ["/buch"])}>Bücher</Link>
      <Link href="/autoren" {...publicLinkProps("/autoren", ["/autor"])}>Autoren</Link>
      <Link href="/sprecher" {...publicLinkProps("/sprecher")}>Sprecher</Link>
      <Link href="/blogger" {...publicLinkProps("/blogger")}>Blogger</Link>
      <Link href="/testleser" {...publicLinkProps("/testleser")}>(Test)Leser</Link>
      <Link href="/lektoren" {...publicLinkProps("/lektoren")}>Lektoren</Link>
      {verlageCount > 0 && <Link href="/verlage" {...publicLinkProps("/verlage")}>Verlage</Link>}
      <Link href="/schreibwerkstatt" {...publicLinkProps("/schreibwerkstatt")}>Schreibwerkstatt</Link>
      <Link href="/blog" {...publicLinkProps("/blog")}>Blog</Link>
      <Link href="/podcast" {...publicLinkProps("/podcast")}>Podcast</Link>
      <Link href="/kalender" {...publicLinkProps("/kalender")}>Kalender</Link>
      {!loggedIn && <Link href="/auth" {...publicLinkProps("/auth")}>Anmelden</Link>}
    </>
  );

  const loggedInLinks = (
    <>
      <Link href="/lesezeichen" {...memberLinkProps("/lesezeichen")}>Lesezeichen</Link>
      <Link href="/diskussionen" {...memberLinkProps("/diskussionen")}>Treffpunkt</Link>
      <Link href="/buchzirkel" {...memberLinkProps("/buchzirkel")}>Buchzirkel</Link>
      <Link href="/gewinnspiel" {...memberLinkProps("/gewinnspiel")}>Gewinnspiele</Link>
      <Link href="/tipps" {...memberLinkProps("/tipps")}>Tipps</Link>
      <Link href="/nachrichten" {...memberLinkProps("/nachrichten")}>
        Nachrichten{unreadCount > 0 && <span className="ml-1 inline-flex items-center justify-center rounded-full bg-arena-blue text-arena-yellow text-[0.65rem] font-bold min-w-[18px] h-[18px] px-1 leading-none">{unreadCount}</span>}
      </Link>
      <Link href="/profil" {...memberLinkProps("/profil")}>Mein Profil</Link>
    </>
  );

  const socialMediaLink = (
    <>
      {hasPublisherAccess && (
        <Link href="/social-media/planer" {...memberLinkProps("/social-media/planer")}>Social-Media-Planer</Link>
      )}
      <Link
        href="/social-media"
        {...memberLinkProps("/social-media", [], hasPublisherAccess ? ["/social-media/planer"] : [])}
      >
        Reels und Beiträge für Social Media
      </Link>
    </>
  );

  return (
    <header ref={headerRef} className="flex-shrink-0 z-50">
      {/* Impersonation-Banner */}
      {impersonating && (
        <div className="flex items-center justify-between px-4 py-1.5 text-sm font-medium bg-arena-yellow text-arena-blue">
          <span>Du siehst die Seite als <strong>{impersonating}</strong></span>
          <button
            type="button"
            onClick={stopImpersonate}
            className="ml-4 px-3 py-0.5 rounded text-xs font-bold border border-arena-blue/30 hover:bg-arena-blue/10 transition-colors cursor-pointer"
          >
            ← Zurück zu Admin
          </button>
        </div>
      )}
      {/* Obere Zeile – für alle sichtbar (blau) */}
      <div className="border-b border-arena-blue-light bg-arena-blue text-white">
        <div className="site-shell flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 no-underline text-white">
            <Image src="/logo.png" alt="" width={32} height={32} className="rounded-full" />
            <strong>BuchArena</strong>
          </Link>

          {/* Desktop */}
          <nav aria-label="Hauptnavigation" className="hidden xl:flex gap-1">{publicLinks}</nav>

          {/* Hamburger (mobil) */}
          <button
            ref={menuButtonRef}
            type="button"
            className="xl:hidden flex flex-col justify-center items-center w-11 h-11 gap-[5px] bg-transparent border-none cursor-pointer"
            onClick={toggle}
            aria-label={menuOpen ? "Menü schließen" : "Menü öffnen"}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
          >
            <span className={`block w-5 h-0.5 bg-white rounded transition-transform ${menuOpen ? "translate-y-[7px] rotate-45" : ""}`} />
            <span className={`block w-5 h-0.5 bg-white rounded transition-opacity ${menuOpen ? "opacity-0" : ""}`} />
            <span className={`block w-5 h-0.5 bg-white rounded transition-transform ${menuOpen ? "-translate-y-[7px] -rotate-45" : ""}`} />
          </button>
        </div>
      </div>

      {/* Untere Zeile – nur für eingeloggte (weich/weiß) */}
      {loggedIn && (
        <div className="hidden xl:block border-b border-arena-border-light bg-white text-arena-blue">
          <div className="site-shell py-1.5">
            <nav aria-label="Mitgliedernavigation" className="flex gap-1 items-center">
              {loggedInLinks}
              <span className="flex-1" />
              {socialMediaLink}
            </nav>
          </div>
        </div>
      )}

      {/* Mobile-Drawer */}
      {menuOpen && (
        <>
          <div className="xl:hidden fixed inset-0 bg-black/30 z-40" style={{ top: headerHeight }} onClick={toggle} />
          <nav id="mobile-navigation" aria-label="Mobile Navigation" onClick={(event) => {
            if (event.target instanceof Element && event.target.closest("a")) setMenuOpen(false);
          }} className="xl:hidden fixed right-0 bottom-0 w-[320px] max-w-[90vw] z-50 border-l border-arena-border overflow-y-auto overscroll-contain flex flex-col gap-0 p-0 bg-white" style={{ top: headerHeight }}>
            <div className="flex flex-col gap-1 p-4 bg-arena-blue text-white">
              {publicLinks}
            </div>
            {loggedIn && (
              <div className="flex flex-col gap-1 p-4 border-t border-arena-border-light bg-white text-arena-blue">
                {loggedInLinks}
                {socialMediaLink}
              </div>
            )}
          </nav>
        </>
      )}
    </header>
  );
}
