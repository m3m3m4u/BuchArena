import Link from "next/link";
import type { Metadata } from "next";
import { getSocialDeletionLogsCollection } from "@/lib/social-publisher-db";

export const metadata: Metadata = {
  title: "Datenlöschung – BuchArena Social-Media-Integration",
  description:
    "Status und Anleitung zur Löschung verknüpfter Meta-/Instagram-Kontodaten und OAuth-Zugriffstoken bei BuchArena.",
};

export const dynamic = "force-dynamic";

export default async function PublicSocialMediaDataDeletionPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const { code: rawCode } = await searchParams;
  const code = (rawCode ?? "").trim().toUpperCase();

  let record: {
    confirmationCode: string;
    status: string;
    requestedAt: Date;
    completedAt: Date;
  } | null = null;

  if (code) {
    const col = await getSocialDeletionLogsCollection();
    record = await col.findOne(
      { confirmationCode: code },
      {
        projection: {
          confirmationCode: 1,
          status: 1,
          requestedAt: 1,
          completedAt: 1,
        },
      },
    );
  }

  return (
    <main className="top-centered-main">
      <section className="card max-w-2xl">
        <h1 className="font-sans text-2xl font-extrabold text-arena-blue">
          Datenlöschung – Social-Media-Integration (Meta / Instagram)
        </h1>

        {code ? (
          record ? (
            <div className="rounded-lg border border-green-300 bg-green-50 p-4 grid gap-2 text-sm text-green-900">
              <strong className="text-base">
                Datenlöschung abgeschlossen / Data Deletion Completed
              </strong>
              <p className="m-0">
                Alle mit deinem Meta-/Instagram-Konto verknüpften OAuth-Zugriffstoken,
                Kontoverknüpfungen, geplanten Beiträge und zugehörigen Zeitslots wurden
                vollständig gelöscht (einschließlich nicht anderweitig genutzter Mediendateien).
              </p>
              <p className="m-0 text-xs text-green-800">
                All linked Meta/Instagram OAuth tokens, account connections, scheduled posts,
                and associated time slots have been permanently deleted.
              </p>
              <div className="grid gap-1 pt-1 text-xs">
                <span>
                  Bestätigungscode / Confirmation Code:{" "}
                  <strong className="font-mono">{record.confirmationCode}</strong>
                </span>
                <span>
                  Status: <strong>Abgeschlossen / Completed</strong>
                </span>
                <span>
                  Durchgeführt am:{" "}
                  <strong>{new Date(record.completedAt).toLocaleString("de-AT")}</strong>
                </span>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
              Für den Bestätigungscode <strong className="font-mono">{code}</strong> liegt aktuell
              kein Löschprotokoll vor (Protokolle werden aus Datenschutzgründen nach 180 Tagen
              automatisch entfernt).
            </div>
          )
        ) : (
          <div className="grid gap-4 text-sm text-arena-text leading-relaxed">
            <p className="m-0">
              Nutzerinnen und Nutzer der BuchArena können ihre verknüpften Instagram- bzw.
              Meta-Kontodaten und OAuth-Zugriffstoken jederzeit vollständig entfernen:
            </p>
            <ol className="m-0 list-decimal pl-5 space-y-2">
              <li>
                <strong>Direkt in der BuchArena (sofortige Löschung):</strong> Öffne den
                Social-Media-Planer, wechsle zum Tab <em>Konten</em> und klicke bei dem
                betreffenden Konto auf <em>„Konto trennen &amp; alle zugehörigen Daten löschen“</em>.
                Dabei werden der verschlüsselte OAuth-Token bei uns gelöscht, die Berechtigung bei
                Meta widerrufen und alle verknüpften Beiträge sowie Zeitslots entfernt.
              </li>
              <li>
                <strong>Über Facebook / Instagram:</strong> Entferne die App „BuchArena“ in deinen
                Meta-Kontoeinstellungen unter <em>Einstellungen → Apps und Websites</em> und wähle
                dort <em>„Daten löschen“</em>. Meta ruft daraufhin automatisch unseren
                Datenlöschungs-Callback auf und zeigt dir einen Bestätigungscode sowie den Link zu
                dieser Statusseite an.
              </li>
              <li>
                <strong>Per E-Mail (DSGVO-Anfrage):</strong> Sende eine formlose Löschanfrage unter
                Angabe deines BuchArena-Benutzernamens an{" "}
                <a href="mailto:info@erklaerung-und-mehr.org" className="text-arena-link underline">
                  info@erklaerung-und-mehr.org
                </a>
                . Die Löschung erfolgt unverzüglich, spätestens innerhalb von 7 Tagen.
              </li>
            </ol>

            <div className="rounded-lg border border-arena-border bg-gray-50 p-3 text-xs text-arena-muted grid gap-1">
              <strong className="text-arena-blue">
                Data Deletion Instructions (English Summary for Meta App Review)
              </strong>
              <p className="m-0">
                To delete your connected Instagram/Facebook data from BuchArena: (1) Open the
                Social-Media-Planer → Accounts tab and click &ldquo;Konto trennen &amp; alle
                zugehörigen Daten löschen&rdquo;, or (2) remove BuchArena under Facebook/Instagram
                Settings → Apps and Websites and trigger Data Deletion (our automated callback
                immediately purges tokens, account links, posts, and slots and returns a
                confirmation code), or (3) email{" "}
                <a href="mailto:info@erklaerung-und-mehr.org" className="text-arena-link underline">
                  info@erklaerung-und-mehr.org
                </a>
                .
              </p>
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-3 pt-2">
          <Link href="/impressum#social-media-api" className="btn no-underline">
            Datenschutzerklärung
          </Link>
          <Link href="/" className="btn btn-primary no-underline">
            Zur Startseite
          </Link>
        </div>
      </section>
    </main>
  );
}
