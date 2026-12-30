"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isFullscreenCourseStudyPath } from "@/lib/schreibwerkstatt/fullscreen-study";
import { useEffect, useState, useRef } from "react";
import {
  ACCOUNT_CHANGED_EVENT,
  clearStoredAccount,
  getStoredAccount,
  type LoggedInAccount,
} from "@/lib/client-account";
import { openCookieSettings } from "@/lib/cookie-consent";

export default function SiteFooter() {
  const pathname = usePathname();
  const [account, setAccount] = useState<LoggedInAccount | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Support compose overlay
  const [showSupport, setShowSupport] = useState(false);
  const [supportSubject, setSupportSubject] = useState("");
  const [supportBody, setSupportBody] = useState("");
  const [supportMsg, setSupportMsg] = useState("");
  const [supportSending, setSupportSending] = useState(false);

  async function handleSupportSend() {
    if (!supportBody.trim()) return;
    setSupportSending(true);
    try {
      const res = await fetch("/api/messages/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipientUsername: "Kopernikus", subject: supportSubject.trim() || "Support-Anfrage", body: supportBody }),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) throw new Error(data.message ?? "Senden fehlgeschlagen.");
      setSupportMsg("Nachricht gesendet!");
      setSupportSubject("");
      setSupportBody("");
      setTimeout(() => { setShowSupport(false); setSupportMsg(""); }, 1500);
    } catch (err) {
      setSupportMsg(err instanceof Error ? err.message : "Fehler beim Senden.");
    } finally {
      setSupportSending(false);
    }
  }

  useEffect(() => {
    function updateFromStorage() {
      const acc = getStoredAccount();
      setAccount(acc);
    }
    updateFromStorage();
    window.addEventListener("storage", updateFromStorage);
    window.addEventListener(ACCOUNT_CHANGED_EVENT, updateFromStorage);
    return () => {
      window.removeEventListener("storage", updateFromStorage);
      window.removeEventListener(ACCOUNT_CHANGED_EVENT, updateFromStorage);
    };
  }, []);

  /* Das mobile Menü beim Verlassen oder Wechsel zur Desktopansicht schließen. */
  useEffect(() => {
    if (!menuOpen) return;
    const desktop = window.matchMedia("(min-width: 1024px)");
    function closeOnDesktop() {
      if (desktop.matches) setMenuOpen(false);
    }
    function closeOutsideMenu(e: Event) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuRef.current?.querySelector("button")?.focus();
      }
    }
    desktop.addEventListener("change", closeOnDesktop);
    document.addEventListener("pointerdown", closeOutsideMenu);
    document.addEventListener("focusin", closeOutsideMenu);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      desktop.removeEventListener("change", closeOnDesktop);
      document.removeEventListener("pointerdown", closeOutsideMenu);
      document.removeEventListener("focusin", closeOutsideMenu);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  async function onLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Abmelden fehlgeschlagen. Bitte erneut versuchen.");
      clearStoredAccount();
      window.location.assign("/");
    } catch {
      setLogoutError("Abmelden fehlgeschlagen. Bitte erneut versuchen.");
    } finally {
      setLoggingOut(false);
    }
  }

  if (isFullscreenCourseStudyPath(pathname)) {
    return null;
  }

  const footerLinkCls =
    "text-xs sm:text-sm text-arena-muted hover:text-arena-blue hover:bg-arena-bg px-2 py-1 rounded-md transition-colors no-underline whitespace-nowrap cursor-pointer bg-transparent border-0";

  return (
    <>
    <footer className="flex-shrink-0 border-t border-arena-border-light bg-white relative z-30">
      {logoutError && <p role="alert" className="site-shell text-sm text-arena-danger">{logoutError}</p>}
      <div className="site-shell py-2 flex flex-wrap items-center justify-between gap-2 lg:gap-4">
        <div className="flex flex-wrap items-center gap-1 lg:gap-1.5 text-xs sm:text-sm">
          {/* Social media icons */}
          <div className="footer-social flex items-center gap-1 lg:gap-1.5 mr-1 lg:mr-2">
            <a href="https://www.instagram.com/bucharena365/" target="_blank" rel="noopener noreferrer" aria-label="Instagram" className="text-arena-muted hover:text-arena-blue transition-colors">
              <svg className="w-[18px] h-[18px]" fill="currentColor" viewBox="0 0 24 24"><path d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2Zm0 1.5A4.25 4.25 0 0 0 3.5 7.75v8.5A4.25 4.25 0 0 0 7.75 20.5h8.5a4.25 4.25 0 0 0 4.25-4.25v-8.5A4.25 4.25 0 0 0 16.25 3.5h-8.5ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 1.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Zm5.25-2.5a1 1 0 1 1 0 2 1 1 0 0 1 0-2Z"/></svg>
            </a>
            <a href="https://www.facebook.com/profile.php?id=61582857106661" target="_blank" rel="noopener noreferrer" aria-label="Facebook" className="text-arena-muted hover:text-arena-blue transition-colors">
              <svg className="w-[18px] h-[18px]" fill="currentColor" viewBox="0 0 24 24"><path d="M22 12a10 10 0 1 0-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.5 1.49-3.89 3.78-3.89 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.78l-.44 2.89h-2.34v6.99A10 10 0 0 0 22 12Z"/></svg>
            </a>
            <a href="https://www.youtube.com/channel/UClRXr_luGtkJwoVK2N-pWHQ/" target="_blank" rel="noopener noreferrer" aria-label="YouTube" className="text-arena-muted hover:text-arena-blue transition-colors">
              <svg className="w-[18px] h-[18px]" fill="currentColor" viewBox="0 0 24 24"><path d="M23.5 6.19a3.02 3.02 0 0 0-2.12-2.14C19.54 3.5 12 3.5 12 3.5s-7.54 0-9.38.55A3.02 3.02 0 0 0 .5 6.19 31.6 31.6 0 0 0 0 12a31.6 31.6 0 0 0 .5 5.81 3.02 3.02 0 0 0 2.12 2.14c1.84.55 9.38.55 9.38.55s7.54 0 9.38-.55a3.02 3.02 0 0 0 2.12-2.14A31.6 31.6 0 0 0 24 12a31.6 31.6 0 0 0-.5-5.81ZM9.75 15.02V8.98L15.5 12l-5.75 3.02Z"/></svg>
            </a>
            <a href="https://www.reddit.com/user/BuchArena/" target="_blank" rel="noopener noreferrer" aria-label="Reddit" className="text-arena-muted hover:text-arena-blue transition-colors">
              <svg className="w-[18px] h-[18px]" fill="currentColor" viewBox="0 0 24 24"><path d="M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24Zm6.34 13.2a1.8 1.8 0 0 1-.27.95 4.46 4.46 0 0 1-1.8 1.6c-1.1.6-2.6.95-4.27.95s-3.16-.35-4.27-.95a4.46 4.46 0 0 1-1.8-1.6 1.8 1.8 0 0 1-.27-.95c0-.45.17-.87.46-1.2a1.65 1.65 0 0 1-.18-.75 1.7 1.7 0 0 1 2.9-1.2c1-.6 2.22-.96 3.55-1.01l.8-3.7a.34.34 0 0 1 .4-.27l2.64.56a1.18 1.18 0 1 1-.13.6l-2.36-.5-.7 3.28c1.28.07 2.46.43 3.43 1.01a1.7 1.7 0 0 1 2.9 1.2c0 .27-.06.52-.18.75.3.33.46.75.46 1.2h-.1ZM9.5 12.5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4Zm5 0a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4Zm-4.92 3.38a.33.33 0 0 1 .46 0c.47.47 1.34.7 1.96.7s1.49-.23 1.96-.7a.33.33 0 0 1 .46.47c-.6.6-1.6.9-2.42.9s-1.82-.3-2.42-.9a.33.33 0 0 1 0-.47Z"/></svg>
            </a>
            <a href="https://www.linkedin.com/company/112014980/" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn" className="text-arena-muted hover:text-arena-blue transition-colors">
              <svg className="w-[18px] h-[18px]" fill="currentColor" viewBox="0 0 24 24"><path d="M20.45 20.45h-3.55v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.36V9h3.41v1.56h.05a3.74 3.74 0 0 1 3.37-1.85c3.6 0 4.27 2.37 4.27 5.46v6.28ZM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13ZM7.12 20.45H3.56V9h3.56v11.45ZM22.22 0H1.77A1.75 1.75 0 0 0 0 1.73v20.54A1.75 1.75 0 0 0 1.77 24h20.45A1.75 1.75 0 0 0 24 22.27V1.73A1.75 1.75 0 0 0 22.22 0Z"/></svg>
            </a>
            <a href="https://www.tiktok.com/@bucharena" target="_blank" rel="noopener noreferrer" aria-label="TikTok" className="text-arena-muted hover:text-arena-blue transition-colors">
              <svg className="w-[18px] h-[18px]" fill="currentColor" viewBox="0 0 24 24"><path d="M19.32 6.95A4.46 4.46 0 0 1 16.5 4.5V4h-3.23v11.25a2.62 2.62 0 1 1-1.78-2.48V9.45a5.94 5.94 0 1 0 5.05 5.88V9.9a7.65 7.65 0 0 0 4.46 1.43V8.1a4.46 4.46 0 0 1-1.68-1.15Z"/></svg>
            </a>
          </div>

          {/* Desktop only links */}
          <div className="hidden lg:contents">
            {(account?.role === "SUPERADMIN" || account?.role === "ADMIN") && (
              <Link href="/admin" className={footerLinkCls}>Admin</Link>
            )}
            {account && (
              <Link href="/profil" className={footerLinkCls}>Mein Profil</Link>
            )}
            <Link href="/info" className={footerLinkCls}>FAQ</Link>
          </div>

          {/* Always visible on mobile and desktop */}
          <Link href="/impressum" className={footerLinkCls}>Impressum &amp; Datenschutz</Link>
          <Link href="/nutzungsbedingungen" className={`${footerLinkCls} hidden sm:inline-flex`}>Nutzungsbedingungen</Link>

          {/* Desktop only links */}
          <div className="hidden lg:contents">
            <button type="button" className={footerLinkCls} onClick={openCookieSettings}>Cookies</button>
            {account && (
              <button type="button" className={footerLinkCls} onClick={() => { setSupportMsg(""); setShowSupport(true); }}>Support</button>
            )}
          </div>

          {/* Mobile: 3-dot menu */}
          <div className="lg:hidden" ref={menuRef}>
            <button
              type="button"
              className="btn btn-sm flex items-center gap-1"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label={menuOpen ? "Fußmenü schließen" : "Fußmenü öffnen"}
              aria-expanded={menuOpen}
              aria-controls="footer-menu"
            >
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20"><circle cx="4" cy="10" r="2"/><circle cx="10" cy="10" r="2"/><circle cx="16" cy="10" r="2"/></svg>
            </button>
            {menuOpen && (
              <div id="footer-menu" className="footer-menu absolute bottom-full right-2 mb-2 w-[min(20rem,calc(100%-1rem))] max-h-[60dvh] overflow-y-auto overscroll-contain rounded-xl border border-arena-border-light bg-white shadow-lg py-1.5 z-50">
                {(account?.role === "SUPERADMIN" || account?.role === "ADMIN") && (
                  <Link href="/admin" className="block px-4 py-2 text-sm hover:bg-gray-50" onClick={() => setMenuOpen(false)}>Admin</Link>
                )}
                {account && (
                  <Link href="/profil" className="block px-4 py-2 text-sm hover:bg-gray-50" onClick={() => setMenuOpen(false)}>Mein Profil</Link>
                )}
                <Link href="/info" className="block px-4 py-2 text-sm hover:bg-gray-50" onClick={() => setMenuOpen(false)}>FAQ</Link>
                <Link href="/impressum" className="block px-4 py-2 text-sm hover:bg-gray-50" onClick={() => setMenuOpen(false)}>Impressum &amp; Datenschutz</Link>
                <Link href="/nutzungsbedingungen" className="block px-4 py-2 text-sm hover:bg-gray-50" onClick={() => setMenuOpen(false)}>Nutzungsbedingungen</Link>
                <button type="button" className="block w-full text-left px-4 py-2 text-sm hover:bg-gray-50" onClick={() => { openCookieSettings(); setMenuOpen(false); }}>Cookies</button>
                {account && (
                  <button type="button" className="block w-full text-left px-4 py-2 text-sm hover:bg-gray-50" onClick={() => { setSupportMsg(""); setShowSupport(true); setMenuOpen(false); }}>Support</button>
                )}
                {account && (
                  <>
                    <div className="my-1 border-t border-gray-100" />
                    <div className="px-4 py-1.5 text-xs text-arena-muted wrap-anywhere"><strong>{account.username}</strong></div>
                    <button type="button" disabled={loggingOut} className="block w-full text-left px-4 py-2 text-sm hover:bg-gray-50" onClick={() => { void onLogout(); setMenuOpen(false); }}>{loggingOut ? "Wird abgemeldet…" : "Ausloggen"}</button>
                  </>
                )}
                {!account && (
                  <>
                    <div className="my-1 border-t border-gray-100" />
                    <Link href="/auth" className="block px-4 py-2 text-sm font-semibold text-arena-accent hover:bg-gray-50" onClick={() => setMenuOpen(false)}>
                      Jetzt kostenlos registrieren
                    </Link>
                    <div className="px-4 pb-1.5 text-xs text-arena-muted">oder <Link href="/auth" className="underline hover:text-arena-accent" onClick={() => setMenuOpen(false)}>einloggen</Link></div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Desktop: account status */}
        <div className="hidden lg:flex min-w-0 items-center gap-2.5 text-sm">
          {account ? (
            <>
              <span className="text-xs sm:text-sm text-arena-muted wrap-anywhere">Online als <strong className="text-arena-blue">{account.username}</strong></span>
              <button type="button" className="btn btn-sm" disabled={loggingOut} onClick={() => void onLogout()}>{loggingOut ? "Wird abgemeldet…" : "Ausloggen"}</button>
            </>
          ) : (
            <Link href="/auth" className="btn btn-primary btn-sm whitespace-nowrap">
              Kostenlos registrieren
            </Link>
          )}
        </div>
      </div>
    </footer>

    {showSupport && (
      <div className="overlay-backdrop" onClick={() => setShowSupport(false)}>
        <div className="card max-w-[480px]" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-between">
            <h2 className="text-lg m-0">Support-Nachricht</h2>
            <button className="btn btn-sm" onClick={() => setShowSupport(false)}>✕</button>
          </div>
          <p className="text-sm text-arena-muted mt-1 mb-3">Schreib uns eine Nachricht – wir melden uns so schnell wie möglich.</p>
          <label className="block">
            <span className="text-sm font-semibold">Betreff</span>
            <input
              className="input-base w-full mt-1"
              value={supportSubject}
              onChange={(e) => setSupportSubject(e.target.value)}
              placeholder="z.B. Problem mit meinem Profil"
              maxLength={200}
            />
          </label>
          <label className="block mt-2">
            <span className="text-sm font-semibold">Nachricht</span>
            <textarea
              className="input-base w-full mt-1"
              rows={6}
              value={supportBody}
              onChange={(e) => setSupportBody(e.target.value)}
              placeholder="Beschreibe dein Anliegen ..."
              maxLength={5000}
            />
          </label>
          {supportMsg && (
            <p className={`text-sm mt-1 ${supportMsg.includes("gesendet") ? "text-green-700" : "text-red-700"}`}>
              {supportMsg}
            </p>
          )}
          <div className="flex gap-2 mt-3">
            <button className="btn btn-primary" disabled={supportSending || !supportBody.trim()} onClick={() => void handleSupportSend()}>
              {supportSending ? "Wird gesendet …" : "Senden"}
            </button>
            <button className="btn" onClick={() => setShowSupport(false)}>Abbrechen</button>
          </div>
        </div>
      </div>
    )}
    </>
  );
}
