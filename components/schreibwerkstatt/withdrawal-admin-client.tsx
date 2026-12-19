"use client";

import { useEffect, useState } from "react";

type WithdrawalRow = {
  id: string;
  name: string;
  contract: string;
  email: string;
  receivedAt: string;
  processedAt: string | null;
  processedBy: string | null;
  sentAt: string | null;
  receipt: string;
};

export function WithdrawalAdminClient() {
  const [rows, setRows] = useState<WithdrawalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/schreibwerkstatt/admin/withdrawals", { cache: "no-store" });
      const data = (await res.json()) as { withdrawals?: WithdrawalRow[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Widerrufe konnten nicht geladen werden.");
      setRows(data.withdrawals ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Widerrufe konnten nicht geladen werden.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function toggleProcessed(row: WithdrawalRow) {
    setBusyId(row.id);
    setError("");
    try {
      const res = await fetch("/api/schreibwerkstatt/admin/withdrawals", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id, processed: !row.processedAt }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "Status konnte nicht aktualisiert werden.");
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status konnte nicht aktualisiert werden.");
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <p role="status">Widerrufe werden geladen …</p>;

  return (
    <div className="grid gap-4">
      {error && <p role="alert" className="text-arena-danger text-sm">{error}</p>}
      {rows.length === 0 ? (
        <p className="text-arena-muted text-sm">Derzeit liegen keine eingegangenen Widerrufe vor.</p>
      ) : (
        <div className="grid gap-3">
          {rows.map((row) => (
            <article key={row.id} className="rounded-xl border border-arena-border-light bg-white p-4 grid gap-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-arena-blue m-0">{row.name}</h3>
                  <p className="text-xs text-arena-muted m-0 mt-0.5">
                    Eingegangen: {new Date(row.receivedAt).toLocaleString("de-AT", { timeZone: "Europe/Vienna" })}
                    {row.email ? ` · ${row.email}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                      row.processedAt
                        ? "bg-green-100 text-green-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {row.processedAt ? "Erledigt" : "Offen"}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busyId === row.id}
                    onClick={() => void toggleProcessed(row)}
                  >
                    {row.processedAt ? "Als offen markieren" : "Als erledigt markieren"}
                  </button>
                </div>
              </div>
              <p className="text-sm text-arena-text m-0">{row.contract}</p>
              {row.processedAt && (
                <p className="text-xs text-arena-muted m-0">
                  Bearbeitet am {new Date(row.processedAt).toLocaleString("de-AT", { timeZone: "Europe/Vienna" })}
                  {row.processedBy ? ` von ${row.processedBy}` : ""}
                </p>
              )}
              <details className="text-xs">
                <summary className="cursor-pointer text-arena-blue font-semibold">Gespeicherte Bestätigung anzeigen</summary>
                <pre className="mt-2 p-3 rounded-lg bg-arena-bg overflow-x-auto whitespace-pre-wrap">{row.receipt}</pre>
              </details>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
