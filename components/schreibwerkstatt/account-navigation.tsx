"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { fetchAccountUser, type AccountUser } from "@/lib/schreibwerkstatt/account-client";
import { getInitials } from "@/lib/schreibwerkstatt/domain/catalog";
import { Icon } from "./icon";

export function AccountNavigation({ labels, roles }: { labels: Dictionary["navigation"]; roles: Dictionary["roles"] }) {
  const locale = ("de" as const);
  const sections = getDictionary(locale).workshop.overview.sections;
  const t = labels.accountMenu;
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AccountUser | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const requestVersion = useRef(0);
  const menuId = useId();

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const version = ++requestVersion.current;
      try {
        const next = await fetchAccountUser(controller.signal);
        if (!controller.signal.aborted && requestVersion.current === version) { setUser(next); setStatus("ready"); }
      } catch {
        if (!controller.signal.aborted && requestVersion.current === version) setStatus("error");
      }
    }
    const visible = () => { if (document.visibilityState === "visible") void load(); };
    void load();
    window.addEventListener("focus", visible);
    document.addEventListener("visibilitychange", visible);
    return () => { controller.abort(); window.removeEventListener("focus", visible); document.removeEventListener("visibilitychange", visible); };
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false); };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); }
    };
    const focusOutside = (event: FocusEvent) => { if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    document.addEventListener("focusin", focusOutside);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); document.removeEventListener("focusin", focusOutside); };
  }, [open]);

  async function signOut() {
    setPending(true); setError("");
    try {
      const response = await fetch("/api/schreibwerkstatt/auth/sign-out", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      if (!response.ok) throw new Error();
      requestVersion.current++;
      setUser(null); setStatus("ready"); setOpen(false);
      router.replace("/auth?redirect=/schreibwerkstatt"); router.refresh();
    } catch { setError(t.signOutFailed); }
    finally { setPending(false); }
  }

  if (status === "loading") return <span className="account-navigation account-loading" role="status"><Icon name="user" /><span className="sr-only">{t.loading}</span></span>;
  if (!user) return <Link className="account-navigation account-sign-in" href={status === "error" ? "/schreibwerkstatt/konto" : "/auth?redirect=/schreibwerkstatt"} title={status === "error" ? t.unavailable : undefined}><Icon name="user" />{status === "error" ? labels.account : labels.signIn}</Link>;
  const role = user.roles.includes("admin") ? roles.admin : user.roles.includes("creator") ? roles.creator : roles.user;
  return <div className="account-navigation" ref={container}>
    <button ref={trigger} type="button" className="account-trigger" aria-expanded={open} aria-controls={menuId} aria-label={`${t.signedInAs} ${user.name}`} title={`${user.name} · ${role}`} onClick={() => setOpen(!open)}>
      <span className="account-avatar" aria-hidden="true">{getInitials(user.name, locale)}</span>
      <span className="account-trigger-copy"><span>{user.name}</span><small>{role}</small></span>
      <Icon name="chevron" className={open ? "rotate-up" : "rotate-down"} />
    </button>
    {open && <div className="account-dropdown" id={menuId}>
      <div className="account-menu-identity"><small>{t.signedInAs}</small><strong>{user.name}</strong><span>{user.email}</span><small>{role}</small></div>
      <nav aria-label={t.label}>
        {user.roles.includes("admin") && <Link href="/admin/schreibwerkstatt" onClick={() => setOpen(false)}><Icon name="layers" />{roles.admin}</Link>}
        {!user.managedStudent && <Link href="/schreibwerkstatt/konto/profil" onClick={() => setOpen(false)}><Icon name="user" />{t.profile}</Link>}
        {!user.managedStudent && <Link href="/schreibwerkstatt/werkstatt" onClick={() => setOpen(false)}><Icon name="layers" />{labels.creators}</Link>}
        {!user.managedStudent && <Link href="/schreibwerkstatt/konto" onClick={() => setOpen(false)}><Icon name="user" />{sections.students}</Link>}
        <Link href="/schreibwerkstatt/konto" onClick={() => setOpen(false)}><Icon name="layers" />{labels.account}</Link>
        <Link href="/schreibwerkstatt/konto/nachrichten" onClick={() => setOpen(false)}><Icon name="message" />{sections.messages}</Link>
        {!user.managedStudent && <Link href="/schreibwerkstatt/konto/affiliates" onClick={() => setOpen(false)}><Icon name="layers" />{sections.affiliates}</Link>}
        <button type="button" onClick={signOut} disabled={pending}><Icon name="signOut" />{pending ? t.signingOut : t.signOut}</button>
      </nav>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>}
  </div>;
}
