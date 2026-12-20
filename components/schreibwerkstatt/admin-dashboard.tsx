"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { AdminReport, AdminQuery } from "@/lib/schreibwerkstatt/domain/admin";
import { adminEuro as euro, AdminUsersTable, AdminCoursesTable, AdminSalesTable, type AdminAction as Action } from "./admin-tables";

export function AdminDashboard() {
  const [view, setView] = useState<AdminQuery["view"]>("users");
  const [search, setSearch] = useState("");
  const [q, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [courseStatus, setCourseStatus] = useState<AdminQuery["courseStatus"]>("all");
  const [page, setPage] = useState(1);
  const [epoch, setEpoch] = useState(0);
  const [report, setReport] = useState<AdminReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({
      view,
      q,
      page: String(page),
      ...(view === "courses" && courseStatus !== "all" ? { courseStatus } : {}),
      ...(view === "sales" && from ? { from } : {}),
      ...(view === "sales" && to ? { to } : {}),
    });
    async function load() {
      setLoading(true); setError("");
      try {
        const response = await fetch(`/api/schreibwerkstatt/admin?${query}`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error(response.status === 401 ? "Bitte als Administrator anmelden." : response.status === 403 ? "Für diesen Bereich fehlen die Administrationsrechte." : "Die Daten konnten nicht geladen werden. Prüfe den Zeitraum und versuche es erneut.");
        const next: AdminReport = await response.json();
        if (!controller.signal.aborted) setReport(next);
      } catch (failure) { if (!controller.signal.aborted) { setError(failure instanceof Error ? failure.message : "Die Daten konnten nicht geladen werden."); setReport(null); } }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load();
    return () => controller.abort();
  }, [view, q, courseStatus, from, to, page, epoch]);

  function selectView(next: AdminQuery["view"]) { setView(next); setPage(1); setSearch(""); setQuery(""); setCourseStatus("all"); setMessage(""); }
  function openAction(next: Action) { setAction(next); setReason(""); setError(""); dialog.current?.showModal(); }
  function closeAction() { if (!saving) { dialog.current?.close(); setAction(null); } }
  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || saving) return;
    setSaving(true); setError("");
    try {
      const path = action.kind === "creator"
        ? `/api/schreibwerkstatt/admin/users/${action.id}/creator`
        : action.kind === "user"
          ? `/api/schreibwerkstatt/admin/users/${action.id}`
          : `/api/schreibwerkstatt/admin/courses/${action.id}?source=${action.source}`;
      const payload = action.kind === "creator"
        ? { creator: !action.creatorEnabled, version: action.version, reason }
        : { disabled: !action.disabled, version: action.version, reason };
      const response = await fetch(path, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      if (!response.ok) throw new Error(response.status === 409 ? "Der Eintrag wurde inzwischen geändert. Aktualisiere die Liste und versuche es erneut." : "Die Aktion konnte nicht ausgeführt werden. Prüfe deine Berechtigung und lade die Liste neu.");
      dialog.current?.close(); setAction(null); setEpoch(value => value + 1);
      setMessage(
        action.kind === "creator"
          ? `Kurserstellung für ${action.name} wurde ${action.creatorEnabled ? "entzogen" : "freigeschaltet"}.`
          : `${action.name} wurde ${action.disabled ? "wieder aktiviert" : "deaktiviert"}.`,
      );
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Die Aktion ist fehlgeschlagen."); }
    finally { setSaving(false); }
  }
  const current = report?.view === view ? report : null;
  const title = action?.kind === "creator"
    ? (action.creatorEnabled ? "Kurserstellung entziehen" : "Kurserstellung freischalten")
    : action?.disabled ? "Wieder aktivieren" : "Deaktivieren";
  return <div className="admin-dashboard">
    <p>Verwalte alle Nutzer, Kurse und erfassten Verkäufe der Plattform.</p>
    <p><Link className="underlined-link" href="/schreibwerkstatt/konto/nachrichten">Nachrichten von Kurserstellern lesen und beantworten</Link></p>
    <nav className="account-section-nav" aria-label="Administrationsbereiche">{([ ["users", "Alle Nutzer"], ["courses", "Alle Kurse"], ["sales", "Alle Verkaufszahlen"] ] as const).map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => selectView(id)}>{label}</button>)}</nav>
    {report && <dl className="admin-metrics">
      <div><dt>Nutzer gesamt</dt><dd>{report.summary.users}</dd></div><div><dt>Kurse gesamt</dt><dd>{report.summary.courses}</dd></div>
      <div><dt>Bezahlte Kursverkäufe</dt><dd>{report.summary.paidSales}</dd></div><div><dt>Verkaufsvolumen</dt><dd>{euro(report.summary.grossCents)}</dd></div>
      <div><dt>Erstattungen</dt><dd>{euro(report.summary.refundedCents)}</dd></div><div><dt>Nach Erstattungen</dt><dd>{euro(report.summary.grossCents - report.summary.refundedCents)}</dd></div>
      <div><dt>Erfasste Gebühren</dt><dd>{euro(report.summary.feeCents)}</dd></div><div><dt>Auszahlungen offen</dt><dd>{euro(report.summary.pendingPayoutCents)}</dd></div><div><dt>Ausgezahlt</dt><dd>{euro(report.summary.paidOutCents)}</dd></div>
    </dl>}
    <form className="admin-filters" onSubmit={event => { event.preventDefault(); setPage(1); setQuery(search.trim()); setEpoch(value => value + 1); }}>
      <label className="field-label">{view === "users" ? "Name oder E-Mail suchen" : view === "courses" ? "Kurs oder Anbieter suchen" : "Kurs, Bestellung oder Rechnung suchen"}<input type="search" value={search} maxLength={200} onChange={event => setSearch(event.target.value)} /></label>
      {view === "courses" && <label className="field-label">Status<select value={courseStatus} onChange={event => { setCourseStatus(event.target.value as AdminQuery["courseStatus"]); setPage(1); }}><option value="all">Alle Status</option><option value="draft">Nur Entwürfe</option><option value="published">Veröffentlicht</option><option value="archived">Zurückgezogen</option><option value="disabled">Deaktiviert</option></select></label>}
      {view === "sales" && <><label className="field-label">Von<input type="date" value={from} max={to || undefined} onChange={event => { setFrom(event.target.value); setPage(1); }} /></label><label className="field-label">Bis<input type="date" value={to} min={from || undefined} onChange={event => { setTo(event.target.value); setPage(1); }} /></label></>}
      <button className="button button-secondary" type="submit" disabled={loading || saving}>Suchen / aktualisieren</button>
    </form>
    {view === "users" && <p className="muted">Hier erscheinen alle Konten, die die Schreibwerkstatt bereits geöffnet haben. Weitere BuchArena-Konten kannst du direkt in der <Link className="underlined-link" href="/admin?tab=users">BuchArena-User-Übersicht</Link> freischalten.</p>}
    {view === "sales" && <p className="muted">Kennzahlen zählen bezahlte und erstattete Kurspositionen aller Anbieter im gewählten Zeitraum (Europe/Vienna). Bündel können mehrere Kurspositionen enthalten. Die Suche filtert die Liste. Fehlende Zahlungs- oder Abrechnungsdaten werden nicht geschätzt.</p>}
    {message && <p role="status">{message}</p>}{error && !action && <p className="form-error" role="alert">{error}</p>}
    {loading && <p role="status">Daten werden geladen …</p>}
    {current && <>
      <p>{current.total} {view === "users" ? "Nutzer" : view === "courses" ? "Kurse" : "Verkaufspositionen"}</p>
      <div className="admin-table-scroll" role="region" aria-label={view === "users" ? "Nutzerliste" : view === "courses" ? "Kursliste" : "Verkaufsliste"} tabIndex={0}>
        {view === "users" && <AdminUsersTable users={current.users} busy={loading || saving} onAction={openAction} />}
        {view === "courses" && <AdminCoursesTable courses={current.courses} busy={loading || saving} onAction={openAction} />}
        {view === "sales" && <AdminSalesTable sales={current.sales} />}
        {!current.total && <p>Keine Einträge gefunden.</p>}
      </div>
      <nav className="admin-pagination" aria-label="Seitennavigation"><button className="button button-secondary" type="button" disabled={page <= 1 || loading} onClick={() => setPage(value => value - 1)}>Zurück</button><span>Seite {page} von {Math.max(1, Math.ceil(current.total / current.pageSize))}</span><button className="button button-secondary" type="button" disabled={page * current.pageSize >= current.total || loading} onClick={() => setPage(value => value + 1)}>Weiter</button></nav>
    </>}
    <dialog ref={dialog} className="admin-dialog" aria-labelledby="admin-action-title" onCancel={event => { if (saving) event.preventDefault(); else setAction(null); }}>
      <form onSubmit={apply}><h2 id="admin-action-title">{title}</h2><p><strong>{action?.name}</strong></p>
        <p>{action?.kind === "creator"
          ? (action.creatorEnabled
            ? "Dieses Konto kann keine neuen Kurse oder Entwürfe mehr erstellen, bearbeiten oder veröffentlichen. Bereits veröffentlichte Kurse und Abrechnungen bleiben erhalten."
            : "Dieses Konto darf ab sofort in der Schreibwerkstatt eigene Kurse erstellen, Medien hochladen, Entwürfe speichern und Kurse veröffentlichen.")
          : action?.disabled
            ? "Der Zugang wird wieder freigegeben. Veröffentlichte Kurse sind anschließend wieder verfügbar, sofern das zugehörige Konto aktiv ist."
            : action?.kind === "user"
              ? "Das Schreibwerkstatt-Konto und seine Kurse werden bis zur Reaktivierung gesperrt."
              : "Der Kurs ist bis zur Reaktivierung im Katalog und für Lernende gesperrt. Inhalte und Lernfortschritte bleiben erhalten."}</p>
        <label className="field-label">Begründung<textarea value={reason} onChange={event => setReason(event.target.value)} minLength={3} maxLength={500} required disabled={saving} autoFocus /></label>
        {error && action && <p className="form-error" role="alert">{error}</p>}
        <div className="account-actions"><button className="button button-primary" type="submit" disabled={saving || reason.trim().length < 3}>{saving ? "Wird ausgeführt …" : title}</button><button className="button button-secondary" type="button" disabled={saving} onClick={closeAction}>Abbrechen</button></div>
      </form>
    </dialog>
  </div>;
}
