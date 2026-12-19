"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  CREATOR_MONTHLY_PAYOUT_THRESHOLD_CENTS,
  type AdminAffiliatePayoutRow,
  type AdminAffiliatePayoutsReport,
} from "@/lib/schreibwerkstatt/domain/affiliates";
import type { CreatorPayoutFilter, CreatorPayoutPeriod } from "@/lib/schreibwerkstatt/domain/creator-payouts";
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

export function AffiliateAdmin() {
  const [report, setReport] = useState<AdminAffiliatePayoutsReport | null>(null);
  const [filter, setFilter] = useState<CreatorPayoutFilter>("all");
  const [search, setSearch] = useState("");
  const [q, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [epoch, setEpoch] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [selected, setSelected] = useState<AdminAffiliatePayoutRow | null>(null);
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
        const response = await fetch(`/api/schreibwerkstatt/admin/affiliates?${params}`, { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (!controller.signal.aborted) {
          setReport(data);
          setError("");
        }
      } catch (failure) {
        if (!controller.signal.aborted) {
          setError(failure instanceof Error ? failure.message : "Abrechnung nicht verfügbar.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [filter, q, page, epoch]);

  function openForm(row: AdminAffiliatePayoutRow) {
    setSelected(row);
    setAmountInput((row.balanceCents / 100).toFixed(2).replace(".", ","));
    setPeriodKind(row.schedule.status === "year_end_due" ? "year_end" : "month_end");
    setReference("");
    setIdempotencyKey(crypto.randomUUID());
    setError("");
    setMessage("");
  }

  async function record(event: FormEvent<HTMLFormElement>) {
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
      const response = await fetch("/api/schreibwerkstatt/admin/affiliates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          affiliateId: selected.affiliateId,
          amountCents,
          periodKind,
          reference,
          idempotencyKey,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setMessage(`Die bereits erfolgte Auszahlung über ${payoutEuro(amountCents)} an ${selected.affiliateName} wurde erfasst.`);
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
        Provisionen aus bestätigten Kursverkäufen werden am Monatsende ab einem offenen Saldo von{" "}
        <strong>{payoutEuro(CREATOR_MONTHLY_PAYOUT_THRESHOLD_CENTS)}</strong> fällig – und spätestens am Jahresende
        (31.12.) unabhängig vom Betrag. Auszahlungen erfolgen extern; erfasse hier ausschließlich bereits durchgeführte
        Überweisungen mit ihrer Belegreferenz. Bei Erstattungen bleibt die Auszahlung sichtbar und der Saldo kann negativ werden.
      </p>
      <RevenueSharing />

      {report && (
        <dl className="affiliate-stats">
          <div>
            <dt>Aktuell auszahlungsreif</dt>
            <dd>{payoutEuro(report.summary.dueTotalCents)}</dd>
            <small>{report.summary.dueAffiliatesCount} Affiliates</small>
          </div>
          <div>
            <dt>Offene Provision gesamt</dt>
            <dd>{payoutEuro(report.summary.openTotalCents)}</dd>
            <small>davon unter 100 €: {payoutEuro(report.summary.belowThresholdTotalCents)}</small>
          </div>
          <div>
            <dt>Verdiente Provision gesamt</dt>
            <dd>{payoutEuro(report.summary.earnedTotalCents)}</dd>
          </div>
          <div>
            <dt>Bereits ausgezahlt</dt>
            <dd>{payoutEuro(report.summary.paidOutTotalCents)}</dd>
          </div>
          <div>
            <dt>Autor- / Plattform-Anteil</dt>
            <dd>{payoutEuro(report.summary.authorShareTotalCents)}</dd>
            <small>Plattform: {payoutEuro(report.summary.platformShareTotalCents)}</small>
          </div>
        </dl>
      )}

      <div className="author-tabs" role="group" aria-label="Affiliate-Auszahlungsfilter">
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
          Affiliate suchen
          <input
            type="search"
            value={search}
            maxLength={200}
            placeholder="Name oder E-Mail"
            onChange={event => setSearch(event.target.value)}
          />
        </label>
        <button className="button button-secondary" type="submit" disabled={loading || saving}>
          Suchen / aktualisieren
        </button>
      </form>

      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {loading && <p role="status">Abrechnung wird geladen …</p>}

      {report && !report.affiliates.length && <p>Noch keine abrechenbaren Affiliates für diesen Filter vorhanden.</p>}

      {report && report.affiliates.length > 0 && (
        <div className="author-table-wrap" role="region" aria-label="Affiliate-Abrechnung" tabIndex={0}>
          <table className="admin-table">
            <thead>
              <tr>
                <th>Affiliate</th>
                <th>Netto-Basis</th>
                <th>Affiliate-Anteil</th>
                <th>Bereits ausgezahlt</th>
                <th>Offener Saldo</th>
                <th>Fälligkeit</th>
                <th>Aktion</th>
              </tr>
            </thead>
            <tbody>
              {report.affiliates.map(row => (
                <tr key={row.affiliateId}>
                  <td>
                    <strong>{row.affiliateName}</strong>
                    {row.affiliateEmail && <small>{row.affiliateEmail}</small>}
                    <small>
                      {row.registrations} Registrierungen · {row.salesCount} Verkäufe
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
                    {payoutEuro(row.commissionCents)}
                    <small>
                      Autor {payoutEuro(row.authorShareCents)} · Plattform {payoutEuro(row.platformShareCents)}
                    </small>
                  </td>
                  <td>
                    {payoutEuro(row.paidCents)}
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
        <form className="affiliate-panel" onSubmit={record}>
          <h2>Bereits erfolgte Auszahlung erfassen</h2>
          <p>
            <strong>{selected.affiliateName}</strong> · Offener Saldo: {payoutEuro(selected.balanceCents)} ·{" "}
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
            Ich bestätige, dass diese Auszahlung bereits extern erfolgt ist.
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
            Seite {page} · {report.total} Affiliates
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
            <p className="muted">Noch keine Auszahlungen an Affiliates erfasst.</p>
          ) : (
            <div className="author-table-wrap" role="region" aria-label="Erfasste Affiliate-Auszahlungen" tabIndex={0}>
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Datum</th>
                    <th>Affiliate</th>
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
                      <td>{item.affiliateName}</td>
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

      {report && report.sales.length > 0 && (
        <section>
          <h2>Provisionierte Einzelverkäufe ({report.salesTotal})</h2>
          <div className="author-table-wrap" role="region" aria-label="Provisionierte Einzelverkäufe" tabIndex={0}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Affiliate / Kurs</th>
                  <th>Affiliate-Anteil</th>
                  <th>Autor-Anteil</th>
                  <th>Plattform-Anteil</th>
                </tr>
              </thead>
              <tbody>
                {report.sales.map(sale => (
                  <tr key={sale.id}>
                    <td>
                      {sale.affiliateName}
                      <small>{sale.courseTitle}</small>
                      <small>{payoutDateShort(sale.purchasedAt)}</small>
                    </td>
                    <td>{payoutEuro(sale.commissionCents)}</td>
                    <td>{payoutEuro(sale.authorShareCents)}</td>
                    <td>{payoutEuro(sale.platformShareCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
