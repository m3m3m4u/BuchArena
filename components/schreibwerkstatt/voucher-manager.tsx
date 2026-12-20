"use client";

import { useCallback, useEffect, useState } from "react";
import { euroCents } from "@/lib/schreibwerkstatt/domain/offers";
import {
  generateRandomVoucherCode,
  type VoucherCourseOption,
  type VoucherDto,
  type VoucherKind,
} from "@/lib/schreibwerkstatt/domain/vouchers";
import { formatMoney } from "@/lib/schreibwerkstatt/i18n/config";

function describeVoucher(voucher: VoucherDto): string {
  if (voucher.kind === "free") return "100 % Geschenkcode (kostenlos)";
  if (voucher.kind === "percent") return `${voucher.percentOff ?? 0} % Rabatt`;
  return `${formatMoney(voucher.amountOffCents ?? 0, "de")} Rabatt`;
}

function voucherStatusInfo(voucher: VoucherDto): { label: string; className: string } {
  if (!voucher.active) return { label: "Deaktiviert", className: "admin-status-badge" };
  if (voucher.expiresOn && voucher.expiresOn < new Date().toISOString().slice(0, 10)) {
    return { label: "Abgelaufen", className: "admin-status-badge is-archived" };
  }
  if (voucher.maxRedemptions !== null && voucher.redeemedCount >= voucher.maxRedemptions) {
    return { label: "Vollständig eingelöst", className: "admin-status-badge is-draft" };
  }
  return { label: "Aktiv", className: "admin-status-badge is-published" };
}

export function VoucherManager() {
  const [vouchers, setVouchers] = useState<VoucherDto[]>([]);
  const [courses, setCourses] = useState<VoucherCourseOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  // Create form state
  const [kind, setKind] = useState<VoucherKind>("free");
  const [code, setCode] = useState("");
  const [percentOff, setPercentOff] = useState("20");
  const [amountOff, setAmountOff] = useState("5,00");
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([]);
  const [limitMode, setLimitMode] = useState<"once" | "fixed" | "unlimited">("once");
  const [maxRedemptions, setMaxRedemptions] = useState("10");
  const [expiresOn, setExpiresOn] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback((signal?: AbortSignal) => {
    setLoading(true);
    return fetch("/api/schreibwerkstatt/account/vouchers", { cache: "no-store", signal })
      .then(async (response) => {
        const result = await response.json().catch(() => null);
        if (!response.ok) throw new Error(result?.error || "Gutscheincodes konnten nicht geladen werden.");
        if (!signal?.aborted) {
          setVouchers(result.vouchers ?? []);
          setCourses(result.courses ?? []);
          setError("");
        }
      })
      .catch((err) => {
        if (!signal?.aborted) {
          setError(err instanceof Error ? err.message : "Gutscheincodes konnten nicht geladen werden.");
        }
      })
      .finally(() => {
        if (!signal?.aborted) setLoading(false);
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  function toggleCourse(id: string) {
    setSelectedCourseIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setMessage(label);
      setError("");
    } catch {
      setError("Kopieren nicht möglich. Bitte markiere den Text und kopiere ihn manuell.");
    }
  }

  async function createVoucher(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError("");
    setMessage("");

    if (selectedCourseIds.length === 0) {
      setError("Bitte wähle mindestens einen Kurs aus, für den der Code gelten soll.");
      return;
    }

    const parsedPercent = kind === "percent" ? Number.parseInt(percentOff, 10) : null;
    if (kind === "percent" && (!Number.isInteger(parsedPercent) || (parsedPercent ?? 0) < 1 || (parsedPercent ?? 0) > 100)) {
      setError("Bitte gib einen gültigen Prozentsatz zwischen 1 und 100 ein.");
      return;
    }

    const parsedAmountCents = kind === "amount" ? euroCents(amountOff) : null;
    if (kind === "amount" && (parsedAmountCents === null || parsedAmountCents < 50)) {
      setError("Bitte gib einen Rabattbetrag ab 0,50 € ein (z. B. 5,00).");
      return;
    }

    let resolvedLimit: number | null = null;
    if (limitMode === "once") resolvedLimit = 1;
    else if (limitMode === "fixed") {
      const num = Number.parseInt(maxRedemptions, 10);
      if (!Number.isInteger(num) || num < 1) {
        setError("Bitte gib eine gültige maximale Einlöse-Anzahl (mindestens 1) ein.");
        return;
      }
      resolvedLimit = num;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/schreibwerkstatt/account/vouchers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: code.trim(),
          kind,
          percentOff: parsedPercent,
          amountOffCents: parsedAmountCents,
          courseIds: selectedCourseIds,
          maxRedemptions: resolvedLimit,
          expiresOn: expiresOn.trim() || null,
          note: note.trim(),
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(result?.error || "Der Gutscheincode konnte nicht erstellt werden.");
      }
      setVouchers((current) => [result.voucher, ...current]);
      setCode("");
      setNote("");
      setExpiresOn("");
      setSelectedCourseIds([]);
      setMessage(`Code „${result.voucher.code}“ wurde angelegt.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Der Gutscheincode konnte nicht erstellt werden.");
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleActive(voucher: VoucherDto) {
    if (busyId) return;
    setBusyId(voucher.id);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/schreibwerkstatt/account/vouchers/${voucher.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version: voucher.version, active: !voucher.active }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error || "Status konnte nicht geändert werden.");
      setVouchers((current) =>
        current.map((item) => (item.id === voucher.id ? result.voucher : item)),
      );
      setMessage(
        result.voucher.active
          ? `Code „${voucher.code}“ wurde wieder aktiviert.`
          : `Code „${voucher.code}“ wurde deaktiviert.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status konnte nicht geändert werden.");
    } finally {
      setBusyId(null);
    }
  }

  async function removeVoucher(voucher: VoucherDto) {
    if (busyId) return;
    setBusyId(voucher.id);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/schreibwerkstatt/account/vouchers/${voucher.id}`, {
        method: "DELETE",
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error || "Code konnte nicht gelöscht werden.");
      setVouchers((current) => current.filter((item) => item.id !== voucher.id));
      setMessage(`Code „${voucher.code}“ wurde gelöscht.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Code konnte nicht gelöscht werden.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="voucher-manager" aria-label="Geschenk- und Gutscheincodes">
      <p className="muted">
        Erstelle Geschenkcodes (100 % kostenlos, sofortige Freischaltung ohne Zahlung) oder
        Rabattcodes (% oder €) für ausgewählte Kurse.
      </p>

      {message && <p role="status" className="voucher-status-msg">{message}</p>}
      {error && <p role="alert" className="form-error">{error}</p>}

      {loading ? (
        <p role="status">Gutscheincodes werden geladen …</p>
      ) : (
        <>
          {courses.length === 0 ? (
            <p className="muted">
              Lege zuerst einen Kurs an, bevor du Geschenk- oder Gutscheincodes ausstellen kannst.
            </p>
          ) : (
            <form className="voucher-form" onSubmit={(event) => void createVoucher(event)}>
              <h3>Neuen Code ausstellen</h3>
              <div className="voucher-form-grid">
                <label className="field-label">
                  Art des Codes
                  <select
                    value={kind}
                    onChange={(event) => setKind(event.target.value as VoucherKind)}
                  >
                    <option value="free">100 % Geschenkcode (kostenlos freischalten)</option>
                    <option value="percent">Prozent-Rabatt (%)</option>
                    <option value="amount">Euro-Rabatt (€)</option>
                  </select>
                </label>

                {kind === "percent" && (
                  <label className="field-label">
                    Rabatt in % (1–100)
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={percentOff}
                      onChange={(event) => setPercentOff(event.target.value)}
                    />
                  </label>
                )}

                {kind === "amount" && (
                  <label className="field-label">
                    Rabatt in € (ab 0,50 €)
                    <input
                      inputMode="decimal"
                      placeholder="z. B. 5,00"
                      value={amountOff}
                      onChange={(event) => setAmountOff(event.target.value)}
                    />
                  </label>
                )}

                <div className="field-label">
                  <span>Code (leer lassen für Zufallscode)</span>
                  <div className="voucher-code-input-row">
                    <input
                      type="text"
                      maxLength={40}
                      placeholder="z. B. LESER-2026"
                      value={code}
                      onChange={(event) => setCode(event.target.value.toUpperCase())}
                    />
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() => setCode(generateRandomVoucherCode())}
                    >
                      Zufallscode
                    </button>
                  </div>
                </div>

                <label className="field-label">
                  Wie oft einlösbar?
                  <select
                    value={limitMode}
                    onChange={(event) => setLimitMode(event.target.value as typeof limitMode)}
                  >
                    <option value="once">Einmalig (1×)</option>
                    <option value="fixed">Feste Anzahl</option>
                    <option value="unlimited">Unbegrenzt</option>
                  </select>
                </label>

                {limitMode === "fixed" && (
                  <label className="field-label">
                    Maximale Einlösungen
                    <input
                      type="number"
                      min={1}
                      max={100000}
                      value={maxRedemptions}
                      onChange={(event) => setMaxRedemptions(event.target.value)}
                    />
                  </label>
                )}

                <label className="field-label">
                  Gültig bis (optional)
                  <input
                    type="date"
                    value={expiresOn}
                    onChange={(event) => setExpiresOn(event.target.value)}
                  />
                </label>

                <label className="field-label">
                  Eigene Notiz (optional)
                  <input
                    type="text"
                    maxLength={200}
                    placeholder="z. B. Gewinnspiel Dezember"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                </label>
              </div>

              <fieldset className="voucher-course-choices">
                <legend>
                  Für welche Kurse gilt der Code?{" "}
                  {courses.length > 1 && (
                    <button
                      type="button"
                      className="text-button"
                      onClick={() =>
                        setSelectedCourseIds((current) =>
                          current.length === courses.length ? [] : courses.map((c) => c.id),
                        )
                      }
                    >
                      {selectedCourseIds.length === courses.length
                        ? "Alle abwählen"
                        : "Alle auswählen"}
                    </button>
                  )}
                </legend>
                {courses.map((course) => (
                  <label className="offer-choice" key={course.id}>
                    <input
                      type="checkbox"
                      checked={selectedCourseIds.includes(course.id)}
                      onChange={() => toggleCourse(course.id)}
                    />
                    <span>
                      {course.title}{" "}
                      <span className="muted">
                        ({course.priceCents > 0 ? formatMoney(course.priceCents, "de") : "kostenlos"} ·{" "}
                        {course.published ? "Veröffentlicht" : "Entwurf"})
                      </span>
                    </span>
                  </label>
                ))}
              </fieldset>

              <div>
                <button className="button button-primary" type="submit" disabled={submitting}>
                  {submitting ? "Wird erstellt …" : "Code erstellen"}
                </button>
              </div>
            </form>
          )}

          <div className="voucher-list-wrap">
            <h3>Deine ausgestellten Codes ({vouchers.length})</h3>
            {vouchers.length === 0 ? (
              <p className="muted">Du hast noch keine Geschenk- oder Gutscheincodes erstellt.</p>
            ) : (
              <ul className="voucher-list">
                {vouchers.map((voucher) => {
                  const status = voucherStatusInfo(voucher);
                  const assignedCourses = voucher.courseIds.map(
                    (cid) => courses.find((c) => c.id === cid) ?? null,
                  );
                  const firstPublished = assignedCourses.find((c) => c?.published && c.slug);
                  const limitLabel =
                    voucher.maxRedemptions === null
                      ? `${voucher.redeemedCount} eingelöst · unbegrenzt`
                      : `${voucher.redeemedCount} / ${voucher.maxRedemptions} eingelöst`;
                  return (
                    <li key={voucher.id} className="voucher-card">
                      <div className="voucher-card-main">
                        <div className="voucher-card-header">
                          <code className="voucher-code-badge">{voucher.code}</code>
                          <span className={status.className}>{status.label}</span>
                          <strong>{describeVoucher(voucher)}</strong>
                        </div>
                        <p className="muted">
                          Kurse:{" "}
                          {assignedCourses
                            .map((c) => c?.title ?? "Gelöschter Kurs")
                            .join(", ")}
                        </p>
                        <p className="muted">
                          {limitLabel}
                          {voucher.expiresOn
                            ? ` · gültig bis ${voucher.expiresOn.split("-").reverse().join(".")}`
                            : " · unbefristet"}
                          {voucher.note ? ` · Notiz: ${voucher.note}` : ""}
                        </p>
                      </div>
                      <div className="account-actions">
                        <button
                          type="button"
                          className="button button-secondary"
                          onClick={() =>
                            void copyText(voucher.code, `Code „${voucher.code}“ kopiert.`)
                          }
                        >
                          Code kopieren
                        </button>
                        {firstPublished?.slug && (
                          <button
                            type="button"
                            className="button button-secondary"
                            onClick={() =>
                              void copyText(
                                `${window.location.origin}/schreibwerkstatt/kurse/${firstPublished.slug}?code=${encodeURIComponent(voucher.code)}`,
                                `Einlöse-Link für „${firstPublished.title}“ kopiert.`,
                              )
                            }
                          >
                            Link kopieren
                          </button>
                        )}
                        <button
                          type="button"
                          className="text-button"
                          disabled={busyId === voucher.id}
                          onClick={() => void toggleActive(voucher)}
                        >
                          {voucher.active ? "Deaktivieren" : "Aktivieren"}
                        </button>
                        {voucher.redeemedCount === 0 && (
                          <button
                            type="button"
                            className="text-button"
                            disabled={busyId === voucher.id}
                            onClick={() => void removeVoucher(voucher)}
                          >
                            Löschen
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
