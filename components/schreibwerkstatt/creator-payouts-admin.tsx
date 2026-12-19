"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  CREATOR_MONTHLY_PAYOUT_THRESHOLD_CENTS,
  type AdminCreatorPayoutRow,
  type AdminCreatorPayoutsReport,
  type CreatorPayoutFilter,
  type CreatorPayoutPeriod,
} from "@/lib/schreibwerkstatt/domain/creator-payouts";
import {
  formatScheduleNoteDe,
  parseEuroToCents,
  payoutDateShort,
  payoutEuro,
  payoutFiltersDe,
  payoutPeriodLabelDe,
  payoutStatusLabelDe,
} from "@/lib/schreibwerkstatt/payout-display";
import { RevenueSharing } from "./revenue-sharing";

export function CreatorPayoutsAdmin() {
  const [report, setReport] = useState<AdminCreatorPayoutsReport | null>(null);
  const [filter, setFilter] = useState<CreatorPayoutFilter>("all");
  const [search, setSearch] = useState("");
  const [q, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [epoch, setEpoch] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [selected, setSelected] = useState<AdminCreatorPayoutRow | null>(null);
  const [amountInput, setAmountInput] = useState("");
  const [periodKind, setPeriodKind] = useState<CreatorPayoutPeriod>("month_end");
  const [reference, setReference] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ filter, page: String(page), ...(q ? { q } : {}) });
    async function load() {
      setLoading(true);
      try {
        const response = await fetch(`/api/schreibwerkstatt/admin/payouts?${params}`, { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (!controller.signal.aborted) {
          setReport(data);
          setError("");
        }
      } catch (failure) {
        if (!controller.signal.aborted) {
          setError(failure instanceof Error ? failure.message : "Auszahlungsübersicht nicht verfügbar.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [filter, q, page, epoch]);

  function openForm(row: AdminCreatorPayoutRow) {
    setSelected(row);
    setAmountInput((row.balanceCents / 100).toFixed(2).replace(".", ","));
    setPeriodKind(row.schedule.status === "year_end_due" ? "year_end" : "month_end");
    setReference("");
    setIdempotencyKey(crypto.randomUUID());
    setError("");
    setMessage("");
  }

  async function submitPayout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || saving) return;
    const amountCents = parseEuroToCents(amountInput);
    if (amountCents === null || amountCents > selected.balanceCents) {
      setError(`Bitte einen gültigen Betrag zwischen 0,01 € und ${payoutEuro(selected.balanceCents)} eingeben.`);
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/schreibwerkstatt/admin/payouts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          creatorId: selected.creatorId,
          amountCents,
          periodKind,
          reference,
          idempotencyKey,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setMessage(`Auszahlung über ${payoutEuro(amountCents)} an ${selected.creatorName} wurde erfasst.`);
      setSelected(null);
      setReference("");
      setAmountInput("");
      setEpoch(value => value + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Auszahlung konnte nicht erfasst werden.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="affiliate-dashboard">
      <p>
        Auszahlungen an Kursersteller werden am Monatsende ab einem offenen Anteil von{" "}
        <strong>{payoutEuro(CREATOR_MONTHLY_PAYOUT_THRESHOLD_CENTS)}</strong> fällig – und spätestens am Jahresende
        (31.12.) unabhängig vom Betrag. Auszahlungen erfolgen extern; erfasse hier ausschließlich bereits durchgeführte
        Überweisungen mit ihrer Belegreferenz.
      </p>
      <RevenueSharing />

      {report && (
        <dl className="affiliate-stats">
          <div>
            <dt>Aktuell auszahlungsreif</dt>
            <dd>{payoutEuro(report.summary.dueTotalCents)}</dd>
            <small>{report.summary.dueCreatorsCount} Kursersteller</small>
          </div>
          <div>
            <dt>Offener Anteil gesamt</dt>
            <dd>{payoutEuro(report.summary.openTotalCents)}</dd>
            <small>davon unter 100 €: {payoutEuro(report.summary.belowThresholdTotalCents)}</small>
          </div>
          <div>
            <dt>Kursersteller-Anteil gesamt</dt>
            <dd>{payoutEuro(report.summary.earnedTotalCents)}</dd>
          </div>
          <div>
            <dt>Bereits ausgezahlt</dt>
            <dd>{payoutEuro(report.summary.paidOutTotalCents)}</dd>
          </div>
          <div>
            <dt>Plattform-Anteil</dt>
            <dd>{payoutEuro(report.summary.platformShareTotalCents)}</dd>
            <small>Affiliate-Anteil: {payoutEuro(report.summary.affiliateShareTotalCents)}</small>
          </div>
        </dl>
      )}

      <div className="author-tabs" role="group" aria-label="Auszahlungsfilter">
        {payoutFiltersDe.map(item => (
          <button
            key={item.id}
            type="button"
            aria-pressed={filter === item.id}
            onClick={() => {
              setFilter(item.id);
              setPage(1);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      <form
        className="admin-filters"
        onSubmit={event => {
          event.preventDefault();
          setPage(1);
          setQuery(search.trim());
          setEpoch(value => value + 1);
        }}
      >
        <label className="field-label">
          Kursersteller suchen
          <input
            type="search"
            value={search}
            maxLength={200}
            placeholder="Name, E-Mail oder Slug"
            onChange={event => setSearch(event.target.value)}
          />
        </label>
        <button className="button button-secondary" type="submit" disabled={loading || saving}>
          Suchen / aktualisieren
        </button>
      </form>

      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {loading && <p role="status">Auszahlungsübersicht wird geladen …</p>}

      {report && !report.creators.length && <p>Keine Kursersteller für diesen Filter gefunden.</p>}

      {report && report.creators.length > 0 && (
        <div className="author-table-wrap" role="region" aria-label="Kursersteller-Auszahlungen" tabIndex={0}>
          <table className="admin-table">
            <thead>
              <tr>
                <th>Kursersteller</th>
                <th>Netto-Basis</th>
                <th>Kursersteller-Anteil</th>
                <th>Bereits ausgezahlt</th>
                <th>Offener Saldo</th>
                <th>Fälligkeit</th>
                <th>Aktion</th>
              </tr>
            </thead>
            <tbody>
              {report.creators.map(row => (
                <tr key={row.creatorId}>
                  <td>
                    <strong>{row.creatorName}</strong>
                    {row.creatorEmail && <small>{row.creatorEmail}</small>}
                    <small>
                      {row.paidSalesCount} Verkäufe
                      {row.affiliateSalesCount > 0 ? ` (${row.affiliateSalesCount} über Affiliate)` : ""}
                    </small>
                  </td>
                  <td>
                    {payoutEuro(row.retainedCents)}
                    <small>
                      Brutto {payoutEuro(row.grossCents)}
                      {row.taxCents > 0 ? ` · USt −${payoutEuro(row.taxCents)}` : ""}
                      {row.refundedCents > 0 ? ` · Erstattet −${payoutEuro(row.refundedCents)}` : ""}
                    </small>
                  </td>
                  <td>
                    {payoutEuro(row.authorShareCents)}
                    <small>
                      Plattform {payoutEuro(row.platformShareCents)}
                      {row.affiliateShareCents > 0 ? ` · Affiliate ${payoutEuro(row.affiliateShareCents)}` : ""}
                    </small>
                  </td>
                  <td>
                    {payoutEuro(row.paidOutCents)}
                    {row.lastPayoutAt && <small>Zuletzt: {payoutDateShort(row.lastPayoutAt)}</small>}
                  </td>
                  <td>
                    <strong>{payoutEuro(row.balanceCents)}</strong>
                  </td>
                  <td>
                    <span
                      className={`payout-badge ${
                        row.schedule.dueNow
                          ? "payout-badge-due"
                          : row.schedule.status === "negative_balance"
                            ? "payout-badge-negative"
                            : ""
                      }`}
                    >
                      {payoutStatusLabelDe[row.schedule.status]}
                    </span>
                    <small>{formatScheduleNoteDe(row.schedule)}</small>
                  </td>
                  <td>
                    {row.balanceCents > 0 ? (
                      <button className="text-button" type="button" disabled={saving} onClick={() => openForm(row)}>
                        Auszahlung erfassen
                      </button>
                    ) : (
                      "Keine Auszahlung"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <form className="affiliate-panel" onSubmit={submitPayout}>
          <h2>Bereits erfolgte Auszahlung erfassen</h2>
          <p>
            <strong>{selected.creatorName}</strong> · Offener Saldo: {payoutEuro(selected.balanceCents)} ·{" "}
            {payoutStatusLabelDe[selected.schedule.status]}
          </p>
          <label className="field-label">
            Ausgezahlter Betrag (EUR)
            <input
              type="text"
              inputMode="decimal"
              required
              value={amountInput}
              disabled={saving}
              onChange={event => setAmountInput(event.target.value)}
            />
          </label>
          <label className="field-label">
            Abrechnungsart
            <select
              value={periodKind}
              disabled={saving}
              onChange={event => setPeriodKind(event.target.value as CreatorPayoutPeriod)}
            >
              {(Object.keys(payoutPeriodLabelDe) as CreatorPayoutPeriod[]).map(kind => (
                <option key={kind} value={kind}>
                  {payoutPeriodLabelDe[kind]}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Überweisungs- oder Belegreferenz
            <input
              autoFocus
              required
              minLength={3}
              maxLength={200}
              value={reference}
              disabled={saving}
              onChange={event => setReference(event.target.value)}
            />
          </label>
          <label className="affiliate-confirm">
            <input type="checkbox" required disabled={saving} />
            Ich bestätige, dass diese Auszahlung bereits extern an den Kursersteller erfolgt ist.
          </label>
          <div className="account-actions">
            <button type="submit" className="button button-primary" disabled={saving}>
              {saving ? "Wird erfasst …" : "Auszahlung verbindlich erfassen"}
            </button>
            <button
              type="button"
              className="button button-secondary"
              disabled={saving}
              onClick={() => setSelected(null)}
            >
              Abbrechen
            </button>
          </div>
        </form>
      )}

      {report && (
        <div className="account-actions">
          <button
            className="button button-secondary"
            type="button"
            disabled={loading || saving || page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Zurück
          </button>
          <span>
            Seite {page} · {report.total} Kursersteller
          </span>
          <button
            className="button button-secondary"
            type="button"
            disabled={loading || saving || page * report.pageSize >= report.total}
            onClick={() => setPage(page + 1)}
          >
            Weiter
          </button>
        </div>
      )}

      {report && (
        <section>
          <h2>Erfasste Auszahlungen</h2>
          {!report.recentPayouts.length ? (
            <p className="muted">Noch keine Auszahlungen an Kursersteller erfasst.</p>
          ) : (
            <div className="author-table-wrap" role="region" aria-label="Erfasste Kursersteller-Auszahlungen" tabIndex={0}>
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Datum</th>
                    <th>Kursersteller</th>
                    <th>Abrechnungsart</th>
                    <th>Betrag</th>
                    <th>Belegreferenz</th>
                    <th>Erfasst von</th>
                  </tr>
                </thead>
                <tbody>
                  {report.recentPayouts.map(item => (
                    <tr key={item.id}>
                      <td>{payoutDateShort(item.createdAt)}</td>
                      <td>{item.creatorName}</td>
                      <td>{payoutPeriodLabelDe[item.periodKind]}</td>
                      <td>{payoutEuro(item.amountCents)}</td>
                      <td>{item.reference}</td>
                      <td>{item.adminName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
