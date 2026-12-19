import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Nutzungsbedingungen – BuchArena",
  description:
    "Nutzungsbedingungen der Plattform BuchArena einschließlich Community-Regeln, Nutzerinhalten, Social-Media-Anbindung und Schreibwerkstatt.",
};

export default function NutzungsbedingungenPage() {
  return (
    <main className="centered-main">
      <section className="w-full max-w-[1100px] rounded-[14px] bg-white px-12 py-10 box-border max-sm:px-5 max-sm:py-6">
        <h1 className="mb-8 border-b-2 border-gray-200 pb-4 text-3xl max-sm:text-2xl">
          Nutzungsbedingungen
        </h1>

        <div className="mb-8">
          <h2 className="mb-3 text-xl text-arena-text">1. Geltungsbereich und Anbieter</h2>
          <p className="my-2 leading-relaxed text-[#444]">
            Diese Nutzungsbedingungen regeln die Nutzung der Plattform <strong>BuchArena</strong>{" "}
            (<code>bucharena.org</code>), betrieben von:
          </p>
          <div className="my-2 space-y-0.5 text-[#444]">
            <p className="m-0">Matthias Gmeiner</p>
            <p className="m-0">Herrengutgasse 16b</p>
            <p className="m-0">6923 Lauterach, Österreich</p>
            <p className="m-0">
              E-Mail:{" "}
              <a
                href="mailto:info@erklaerung-und-mehr.org"
                className="text-arena-link no-underline hover:underline"
              >
                info@erklaerung-und-mehr.org
              </a>
            </p>
          </div>
          <p className="my-2 leading-relaxed text-[#444]">
            Mit der Registrierung oder Nutzung von BuchArena erklären Sie sich mit diesen
            Nutzungsbedingungen einverstanden.
          </p>
        </div>

        <div className="mb-8">
          <h2 className="mb-3 text-xl text-arena-text">2. Registrierung, Nutzerkonto und Pflichten</h2>
          <ul className="my-3 space-y-1.5 pl-6 leading-relaxed text-[#444] list-disc">
            <li>
              Bestimmte Funktionen (z.&nbsp;B. Autoren-, Sprecher-, Blogger-, Testleser- oder
              Verlagsprofile, Buchverwaltung, Nachrichten und Social-Media-Tools) setzen ein
              registriertes Benutzerkonto voraus.
            </li>
            <li>
              Bei der Registrierung sind wahrheitsgemäße Angaben zu machen. Zugangsdaten und
              Passwörter sind vertraulich zu behandeln und vor dem Zugriff Dritter zu schützen.
            </li>
            <li>
              Untersagt sind automatisiertes Auslesen (Scraping), Spam, das Umgehen von
              Zugriffsbeschränkungen sowie jede Nutzung, die den technischen Betrieb der Plattform
              beeinträchtigt.
            </li>
          </ul>
        </div>

        <div className="mb-8">
          <h2 className="mb-3 text-xl text-arena-text">3. Community- und Verlagsrichtlinien</h2>
          <p className="my-2 leading-relaxed text-[#444]">
            Die BuchArena ist eine freundliche und positive Plattform für den literarischen
            Austausch. Beleidigungen, Diskriminierung, Hassrede, Belästigung oder sonstige
            rechtswidrige Inhalte werden nicht toleriert und führen zur sofortigen Deaktivierung
            des Kontos.
          </p>
          <p className="my-2 leading-relaxed text-[#444]">
            Die Registrierung und Präsentation als Verlag richtet sich ausschließlich an seriöse
            Publikumsverlage, bei denen für Autorinnen und Autoren keine Kosten anfallen.
            Druckkostenzuschussverlage oder Dienstleister mit finanzieller Beteiligung von Autoren
            sind nicht zulässig.
          </p>
        </div>

        <div className="mb-8">
          <h2 className="mb-3 text-xl text-arena-text">
            4. Nutzerinhalte, Urheberrechte und Nutzungsrechte
          </h2>
          <ul className="my-3 space-y-1.5 pl-6 leading-relaxed text-[#444] list-disc">
            <li>
              Sie behalten sämtliche Urheber- und Eigentumsrechte an Ihren eigenen Texten,
              Buchcovern, Bildern, Audioaufnahmen und Videos.
            </li>
            <li>
              Mit dem Hochladen oder Veröffentlichen von Inhalten sichern Sie zu, dass Sie über alle
              erforderlichen Rechte (einschließlich Bild-, Musik-, Marken- und Persönlichkeitsrechte
              abgebildeter oder genannter Personen) verfügen und keine Rechte Dritter verletzen.
            </li>
            <li>
              Sie räumen der BuchArena das einfache, räumlich unbeschränkte und jederzeit durch
              Löschung des Inhalts beendbare Recht ein, Ihre Inhalte technisch zu speichern,
              aufzubereiten und im Rahmen der von Ihnen gewählten Plattform-Funktionen darzustellen
              oder auf Ihren ausdrücklichen Auftrag hin zu veröffentlichen.
            </li>
          </ul>
        </div>

        <div className="mb-8" id="social-media">
          <h2 className="mb-3 text-xl text-arena-text">
            5. Social-Media-Anbindung (Instagram / Facebook / YouTube API)
          </h2>
          <ul className="my-3 space-y-1.5 pl-6 leading-relaxed text-[#444] list-disc">
            <li>
              Nutzer können optional eigene professionelle Social-Media-Konten (z.&nbsp;B.
              Instagram Business- oder Creator-Konten über Facebook Login) via OAuth verbinden, um
              Beiträge, Karussells und Reels zu planen oder direkt zu veröffentlichen.
            </li>
            <li>
              Alle veröffentlichten Medien, Captions, Alt-Texte, ersten Kommentare,
              Collabpartner-Einladungen sowie Kennzeichnungen für KI-generierte Inhalte (
              <code>is_ai_generated</code>) erfolgen ausschließlich auf Initiative und in eigener
              Verantwortung des jeweiligen Nutzers.
            </li>
            <li>
              Bei Nutzung der Anbindung verpflichten Sie sich, zusätzlich die jeweils geltenden
              Nutzungs- und Community-Richtlinien der angebundenen Plattformen (insbesondere der
              Meta Platforms, Inc. / Instagram / Facebook bzw. Google LLC / YouTube) einzuhalten.
            </li>
            <li>
              BuchArena ist ein unabhängiges Angebot und steht in keiner geschäftlichen
              Partnerschaft mit Meta Platforms oder Google. Wir übernehmen keine Gewähr für die
              ununterbrochene Verfügbarkeit oder Funktionsänderungen externer Schnittstellen (APIs).
            </li>
            <li>
              Die Kontoverbindung kann jederzeit direkt in der BuchArena oder über die
              Einstellungen des jeweiligen Drittanbieters getrennt werden; Hinweise zur sofortigen
              Datenlöschung finden Sie unter{" "}
              <Link
                href="/datenschutz/social-media-loeschung"
                className="text-arena-link underline"
              >
                Datenlöschung Social Media
              </Link>{" "}
              sowie in der{" "}
              <Link href="/impressum#social-media-api" className="text-arena-link underline">
                Datenschutzerklärung
              </Link>
              .
            </li>
          </ul>
        </div>

        <div className="mb-8" id="schreibwerkstatt">
          <h2 className="mb-3 text-xl text-arena-text">
            6. Schreibwerkstatt (Onlinekurse, Käufe, Widerruf &amp; Affiliate-Programm)
          </h2>
          <ul className="my-3 space-y-1.5 pl-6 leading-relaxed text-[#444] list-disc">
            <li>
              <strong>Kurserstellung &amp; Rechte:</strong> Freigeschaltete Mitglieder können in
              der Schreibwerkstatt ohne Monatsgebühr Onlinekurse erstellen und veröffentlichen. Die
              Freischaltung erfolgt auf Anfrage über Instagram (
              <a
                href="https://www.instagram.com/bucharena365/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-arena-link underline"
              >
                @bucharena365
              </a>
              ) oder per E-Mail an{" "}
              <a href="mailto:martina@kreativstudio.net" className="text-arena-link underline">
                martina@kreativstudio.net
              </a>
              . Kostenlose Kurse bleiben dauerhaft gebührenfrei. Kursersteller sichern zu, dass sie
              über sämtliche Rechte an Texten, Bildern, Videos, Audios, PDF-Dateien und Fragen
              verfügen.
            </li>
            <li>
              <strong>Kostenpflichtige Kurse, Kursbündel &amp; Direktverkauf:</strong> Bei
              kostenpflichtigen Kursen und Kursbündeln kommen Kaufvertrag, Zahlungsabwicklung (über
              Stripe Checkout in EUR) und Rechnungsstellung über den Plattformbetreiber (Matthias
              Gmeiner) zustande.
            </li>
            <li>
              <strong>Umsatzbeteiligung &amp; Affiliate-Programm:</strong> Auf den Netto-Kaufbetrag
              (nach Abzug gesetzlicher Umsatzsteuer und etwaiger Erstattungen) erhalten
              Kursersteller ohne Affiliate-Zuordnung <strong>80&nbsp;%</strong> (Plattformanteil
              20&nbsp;%). Bei einer gültigen Affiliate-Zuordnung (innerhalb von 30&nbsp;Tagen ab
              bestätigter Empfehlung bei Neuregistrierung) werden zunächst{" "}
              <strong>50&nbsp;%</strong> des Netto-Kaufbetrags an den Affiliate abgezogen und die
              verbleibende Hälfte im Verhältnis 80/20 aufgeteilt (<strong>40&nbsp;%</strong>{" "}
              Kursersteller, <strong>10&nbsp;%</strong> Plattform). Eigenkäufe
              und Provisionen auf eigene Kurse sind ausgeschlossen. Kursersteller und Affiliates
              sind für die ordnungsgemäße steuerliche Erklärung ihrer Einnahmen selbst verantwortlich.
            </li>
            <li>
              <strong>Widerrufsrecht:</strong> Verbraucher können kostenpflichtige Kurs- oder
              Bündelkäufe innerhalb von 14&nbsp;Tagen ab Vertragsschluss ohne Angabe von Gründen
              widerrufen. Das Online-Widerrufsformular sowie die vollständige Widerrufsbelehrung
              sind unter{" "}
              <Link href="/schreibwerkstatt/widerruf" className="text-arena-link underline">
                /schreibwerkstatt/widerruf
              </Link>{" "}
              abrufbar.
            </li>
            <li>
              <strong>Abschlussnachweise &amp; Moderation:</strong> PDF-Abschlussnachweise
              dokumentieren ausschließlich den absolvierten Kursstand innerhalb der Schreibwerkstatt
              und stellen keinen staatlichen oder akademischen Abschluss dar. BuchArena behält sich
              vor, Kurse oder Konten bei Rechts- oder Richtlinienverstößen zu sperren.
            </li>
          </ul>
        </div>

        <div className="mb-8">
          <h2 className="mb-3 text-xl text-arena-text">
            7. Verfügbarkeit, Änderungen und Haftung
          </h2>
          <p className="my-2 leading-relaxed text-[#444]">
            Die Nutzung der Grundfunktionen von BuchArena erfolgt unentgeltlich. Es besteht kein
            Rechtsanspruch auf eine ständige oder unterbrechungsfreie Verfügbarkeit. Wir behalten uns
            vor, Funktionen zu erweitern, anzupassen oder einzustellen.
          </p>
          <p className="my-2 leading-relaxed text-[#444]">
            Für Schäden haften wir – außer bei Verletzung von Leben, Körper oder Gesundheit sowie bei
            zwingender gesetzlicher Haftung – ausschließlich bei Vorsatz und grober
            Fahrlässigkeit. Für Inhalte, die von Nutzern eingestellt oder über verknüpfte
            Drittkonten veröffentlicht werden, sind ausschließlich die jeweiligen Nutzer
            verantwortlich.
          </p>
        </div>

        <div className="mb-8">
          <h2 className="mb-3 text-xl text-arena-text">8. Laufzeit, Sperrung und Beendigung</h2>
          <p className="my-2 leading-relaxed text-[#444]">
            Sie können Ihr Konto und gespeicherte Inhalte jederzeit beenden bzw. deren Löschung über
            die Kontofunktionen oder per E-Mail an{" "}
            <a href="mailto:info@erklaerung-und-mehr.org" className="text-arena-link underline">
              info@erklaerung-und-mehr.org
            </a>{" "}
            verlangen. Bei schwerwiegenden oder wiederholten Verstößen gegen diese
            Nutzungsbedingungen sind wir berechtigt, Inhalte zu entfernen und Konten vorübergehend
            oder dauerhaft zu sperren.
          </p>
        </div>

        <div className="mb-8">
          <h2 className="mb-3 text-xl text-arena-text">9. Datenschutz &amp; Schlussbestimmungen</h2>
          <p className="my-2 leading-relaxed text-[#444]">
            Informationen zur Verarbeitung personenbezogener Daten finden Sie in unserer{" "}
            <Link href="/impressum#datenschutz" className="text-arena-link underline">
              Datenschutzerklärung
            </Link>
            . Es gilt österreichisches Recht unter Ausschluss der Verweisungsnormen des
            internationalen Privatrechts; zwingende Verbraucherschutzvorschriften des
            Wohnsitzstaates bleiben unberührt.
          </p>
          <p className="my-2 text-sm text-arena-muted">Stand: 19. Dezember 2026</p>
        </div>

        <div className="mt-10 flex flex-wrap gap-4 border-t border-gray-200 pt-6">
          <Link href="/impressum" className="font-medium text-arena-link no-underline hover:underline">
            Impressum &amp; Datenschutz
          </Link>
          <Link href="/" className="font-medium text-arena-link no-underline hover:underline">
            ← Zurück zur Startseite
          </Link>
        </div>
      </section>
    </main>
  );
}
