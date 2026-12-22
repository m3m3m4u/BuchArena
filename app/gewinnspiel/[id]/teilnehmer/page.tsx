"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useStoredAccount } from "@/lib/client-state";

type Teilnehmer = {
  username: string;
  displayName: string;
  angemeldetAt: string;
  adresse?: string;
};

type GewinnspielInfo = {
  buchTitel: string;
  autorName: string;
  status: string;
  gewinnerName?: string;
  teilnehmerAnzahl: number;
};

export default function TeilnehmerPage() {
  const { id } = useParams() as { id: string };
  return <TeilnehmerContent key={id} id={id} />;
}

function TeilnehmerContent({ id }: { id: string }) {
  const [liste, setListe] = useState<Teilnehmer[]>([]);
  const [info, setInfo] = useState<GewinnspielInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const account = useStoredAccount();

  useEffect(() => {
    Promise.all([
      fetch(`/api/gewinnspiele/${id}`).then((r) => r.json()),
      fetch(`/api/gewinnspiele/${id}/teilnehmer`).then((r) => r.json()),
    ]).then(([gInfo, tList]) => {
      setInfo(gInfo as GewinnspielInfo);
      if (Array.isArray(tList)) setListe(tList as Teilnehmer[]);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, [id]);

  function fmtDt(iso: string) {
    return new Date(iso).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  }

  if (loading) return <main className="top-centered-main"><section className="card text-center py-8"><p className="text-sm text-arena-muted m-0">Lade…</p></section></main>;

  const isAdmin = account?.role === "ADMIN" || account?.role === "SUPERADMIN";

  return (
    <main className="top-centered-main">
      <section className="card">
        <div>
          <Link
            href={isAdmin ? "/admin/gewinnspiele" : "/gewinnspiel/autor"}
            className="text-sm text-arena-muted hover:text-arena-blue no-underline inline-block"
          >
            ← {isAdmin ? "Admin-Übersicht" : "Meine Gewinnspiele"}
          </Link>
        </div>

        <div>
          <h1 className="page-title mb-1">Teilnehmer</h1>
          {info && (
            <p className="text-sm text-arena-muted m-0">{info.buchTitel} · {liste.length} Teilnehmer</p>
          )}
        </div>

      {info?.gewinnerName && (
        <div className="mb-4 card-tip border-arena-yellow/45 p-3 font-bold text-center text-arena-blue">
          Gewinner: {info.gewinnerName}
        </div>
      )}

      {liste.length === 0 ? (
        <p className="text-sm opacity-60">Noch keine Teilnehmer.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border" style={{ borderColor: "var(--color-arena-border)" }}>
          <table className="w-full text-sm min-w-[520px]">
            <thead>
              <tr style={{ background: "var(--color-arena-blue)", color: "white" }}>
                <th className="text-left px-3 py-2 font-medium">#</th>
                <th className="text-left px-3 py-2 font-medium">Name</th>
                <th className="text-left px-3 py-2 font-medium">Username</th>
                <th className="text-left px-3 py-2 font-medium">Angemeldet</th>
                <th className="text-left px-3 py-2 font-medium">Adresse</th>
              </tr>
            </thead>
            <tbody>
              {liste.map((t, i) => (
                <tr key={t.username} className={`${i % 2 === 0 ? "bg-white" : "bg-gray-50"} ${info?.gewinnerName === t.displayName ? "!bg-yellow-50 font-bold" : ""}`}>
                  <td className="px-3 py-2 opacity-50">{i + 1}</td>
                  <td className="px-3 py-2">{t.displayName}</td>
                  <td className="px-3 py-2 opacity-60">@{t.username}</td>
                  <td className="px-3 py-2 opacity-60">{fmtDt(t.angemeldetAt)}</td>
                  <td className="px-3 py-2 opacity-70 text-xs">{t.adresse ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </section>
    </main>
  );
}
