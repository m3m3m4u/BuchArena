import Link from "next/link";
import { RevokeReferral } from "@/components/schreibwerkstatt/referral-consent";
import { AD_BUDGET_TERMS_PATH } from "@/lib/werbebudget-terms";

export default function ImpressumPage() {
  return (
    <main className="centered-main">
      <section className="card block wrap-anywhere">
        <h1 className="page-title mb-8 border-b border-arena-border-light pb-4">Impressum &amp; Datenschutz</h1>

        {/* ── Impressum ── */}
        <div className="mb-8">
          <h2 className="mb-3 text-xl text-arena-text">Angaben gemäß § 5 ECG</h2>
          <div className="space-y-0.5">
            <p className="m-0">Matthias Gmeiner</p>
            <p className="m-0">Herrengutgasse 16b</p>
            <p className="m-0">6923 Lauterach</p>
            <p className="m-0">Österreich</p>
          </div>
        </div>

        <div className="mb-8">
          <h2 className="mb-3 text-xl text-arena-text">Kontakt</h2>
          <p className="my-2 leading-relaxed text-arena-text">
            E-Mail:{" "}
            <a href="mailto:info@erklaerung-und-mehr.org" className="text-arena-link no-underline hover:underline">
              info@erklaerung-und-mehr.org
            </a>
          </p>
        </div>

        <div className="mb-8">
          <h2 className="mb-3 text-xl text-arena-text">Haftungsausschluss</h2>
          <p className="my-2 leading-relaxed text-arena-text">
            Die Inhalte dieser Website wurden mit größtmöglicher Sorgfalt
            erstellt. Für die Richtigkeit, Vollständigkeit und Aktualität der
            Inhalte übernehmen wir jedoch keine Gewähr.
          </p>
        </div>

        <div className="mb-8">
          <h2 className="mb-3 text-xl text-arena-text">Verbraucherstreitbeilegung</h2>
          <p className="my-2 leading-relaxed text-arena-text">
            Wir sind weder bereit noch verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.
          </p>
        </div>

        {/* ── Community-Richtlinien ── */}
        <div className="mb-8 rounded-lg bg-arena-bg-light p-6 border border-arena-border">
          <h2 className="mb-3 text-xl text-arena-text">Community-Richtlinien</h2>
          <p className="my-2 leading-relaxed text-arena-text">
            Die BuchArena ist eine <strong>freundliche und positive Plattform</strong> für den literarischen Austausch. 
            Wir legen großen Wert auf einen respektvollen Umgang miteinander. 
          </p>
          <p className="my-2 leading-relaxed text-arena-text">
            Beleidigungen, Diskriminierung, Hassrede oder ähnliches Fehlverhalten werden nicht toleriert. 
            Verstöße gegen diese Grundsätze führen zur <strong>sofortigen Deaktivierung des Profils</strong>.
          </p>
          <h3 className="mt-4 mb-2 text-lg font-semibold text-arena-text">Richtlinien für Verlage</h3>
          <p className="my-2 leading-relaxed text-arena-text">
            Die Registrierung und Präsentation als Verlag richtet sich ausschließlich an <strong>seriöse Publikumsverlage</strong>, bei denen für Autorinnen und Autoren keine Kosten anfallen. 
            Druckkostenzuschussverlage, Pseudoverlage oder Dienstleister, die finanzielle Beteiligungen, Mindestabnahmen oder sonstige Zahlungen von Autoren verlangen, sind auf der BuchArena nicht zulässig. 
            Bei Verstößen behalten wir uns die sofortige Löschung des Profils vor.
          </p>
        </div>

        {/* ── Datenschutzerklärung ── */}
        <h2 className="mb-6 mt-12 border-b border-arena-border-light pb-4 text-2xl font-bold text-arena-blue max-sm:text-xl" id="datenschutz">Datenschutzerklärung</h2>

        <div className="mb-8">
          <h3 className="mb-3 text-xl text-arena-text">1. Verantwortlicher</h3>
          <p className="my-2 leading-relaxed text-arena-text">
            Verantwortlich für die Datenverarbeitung auf dieser Website ist:
          </p>
          <div className="my-2 space-y-0.5 text-arena-text">
            <p className="m-0">Matthias Gmeiner</p>
            <p className="m-0">Herrengutgasse 16b</p>
            <p className="m-0">6923 Lauterach, Österreich</p>
            <p className="m-0">
              E-Mail:{" "}
              <a href="mailto:info@erklaerung-und-mehr.org" className="text-arena-link no-underline hover:underline">info@erklaerung-und-mehr.org</a>
            </p>
          </div>
        </div>

        <div className="mb-8">
          <h3 className="mb-3 text-xl text-arena-text">2. Überblick über die Datenverarbeitung</h3>
          <p className="my-2 leading-relaxed text-arena-text">
            Die BuchArena ist eine Community-Plattform für Autorinnen, Autoren, Sprecherinnen, Sprecher und Buchbegeisterte.
            Wir verarbeiten personenbezogene Daten ausschließlich im erforderlichen Umfang auf Grundlage der
            DSGVO (Datenschutz-Grundverordnung) sowie des österreichischen DSG (Datenschutzgesetz).
          </p>
        </div>

        <div className="mb-8">
          <h3 className="mb-3 text-xl text-arena-text">3. Verarbeitete Daten und Rechtsgrundlagen</h3>
          <p className="my-2 leading-relaxed text-arena-text">Im Rahmen der Nutzung werden folgende Daten verarbeitet:</p>

          <div className="my-4 overflow-x-auto">
            <table className="w-full text-sm max-sm:text-xs text-arena-text border border-arena-border rounded-lg">
              <thead>
                <tr className="bg-gray-50">
                  <th className="text-left p-2.5 max-sm:p-1.5 border-b border-arena-border font-semibold">Datenart</th>
                  <th className="text-left p-2.5 max-sm:p-1.5 border-b border-arena-border font-semibold">Zweck</th>
                  <th className="text-left p-2.5 max-sm:p-1.5 border-b border-arena-border font-semibold">Rechtsgrundlage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-arena-border">
                <tr><td className="p-2.5 max-sm:p-1.5">Benutzername, E-Mail, Passwort (verschlüsselt)</td><td className="p-2.5 max-sm:p-1.5">Registrierung &amp; Login</td><td className="p-2.5 max-sm:p-1.5">Vertragserfüllung (Art.&nbsp;6 Abs.&nbsp;1 lit.&nbsp;b DSGVO)</td></tr>
                <tr><td className="p-2.5 max-sm:p-1.5">Profilbild, Autorenbild, Buchcover</td><td className="p-2.5 max-sm:p-1.5">Öffentliches Profil / Buchseite</td><td className="p-2.5 max-sm:p-1.5">Einwilligung (Art.&nbsp;6 Abs.&nbsp;1 lit.&nbsp;a DSGVO)</td></tr>
                <tr><td className="p-2.5 max-sm:p-1.5">Buchtexte, Beschreibungen, Leseproben</td><td className="p-2.5 max-sm:p-1.5">Buchpräsentation</td><td className="p-2.5 max-sm:p-1.5">Vertragserfüllung (Art.&nbsp;6 Abs.&nbsp;1 lit.&nbsp;b DSGVO)</td></tr>
                <tr><td className="p-2.5 max-sm:p-1.5">Sprechproben (Audio-Dateien)</td><td className="p-2.5 max-sm:p-1.5">Sprecher-Profil</td><td className="p-2.5 max-sm:p-1.5">Einwilligung (Art.&nbsp;6 Abs.&nbsp;1 lit.&nbsp;a DSGVO)</td></tr>
                <tr><td className="p-2.5 max-sm:p-1.5">Private Nachrichten</td><td className="p-2.5 max-sm:p-1.5">Kommunikation zwischen Nutzern</td><td className="p-2.5 max-sm:p-1.5">Vertragserfüllung (Art.&nbsp;6 Abs.&nbsp;1 lit.&nbsp;b DSGVO)</td></tr>
                <tr><td className="p-2.5 max-sm:p-1.5">Diskussionsbeiträge, Rezensionen, Schnipsel</td><td className="p-2.5 max-sm:p-1.5">Community-Funktionen</td><td className="p-2.5 max-sm:p-1.5">Vertragserfüllung (Art.&nbsp;6 Abs.&nbsp;1 lit.&nbsp;b DSGVO)</td></tr>
                <tr><td className="p-2.5 max-sm:p-1.5">Support-Tickets</td><td className="p-2.5 max-sm:p-1.5">Nutzersupport</td><td className="p-2.5 max-sm:p-1.5">Berechtigtes Interesse (Art.&nbsp;6 Abs.&nbsp;1 lit.&nbsp;f DSGVO)</td></tr>
                <tr><td className="p-2.5 max-sm:p-1.5">Social-Media-Einreichungen (Bilder, Videos)</td><td className="p-2.5 max-sm:p-1.5">Buchvorstellungen auf Social Media</td><td className="p-2.5 max-sm:p-1.5">Einwilligung (Art.&nbsp;6 Abs.&nbsp;1 lit.&nbsp;a DSGVO)</td></tr>
                <tr><td className="p-2.5 max-sm:p-1.5">Social-Media-Planer (Meta / Instagram / Facebook API): verschlüsselte OAuth-Tokens, Konto-/Seiten-IDs, Profilname, Profilbild, geplante Beiträge &amp; Medien</td><td className="p-2.5 max-sm:p-1.5">Verbinden eigener Konten &amp; Planen/Veröffentlichen von Beiträgen und Reels</td><td className="p-2.5 max-sm:p-1.5">Einwilligung &amp; Vertragserfüllung (Art.&nbsp;6 Abs.&nbsp;1 lit.&nbsp;a, b DSGVO)</td></tr>
                <tr><td className="p-2.5 max-sm:p-1.5">Schreibwerkstatt (Kursentwürfe, veröffentlichte Kurse, Medien, Lernfortschritt, Quiz-Antworten, Feedback, Evaluationen, Kurs-Nachrichten, PDF-Abschlussnachweise)</td><td className="p-2.5 max-sm:p-1.5">Erstellung, Bereitstellung &amp; Nutzung von Onlinekursen inkl. Abschlussnachweisen</td><td className="p-2.5 max-sm:p-1.5">Vertragserfüllung (Art.&nbsp;6 Abs.&nbsp;1 lit.&nbsp;b DSGVO); öffentliche Prüfbarkeit von Abschlussnachweisen: Einwilligung (Art.&nbsp;6 Abs.&nbsp;1 lit.&nbsp;a DSGVO)</td></tr>
                <tr><td className="p-2.5 max-sm:p-1.5">Schreibwerkstatt-Käufe, Rechnungen, Widerrufe &amp; Affiliate-Partnerprogramm</td><td className="p-2.5 max-sm:p-1.5">Zahlungsabwicklung, Rechnungsstellung, Widerrufsbearbeitung &amp; Provisionszuordnung</td><td className="p-2.5 max-sm:p-1.5">Vertragserfüllung (Art.&nbsp;6 Abs.&nbsp;1 lit.&nbsp;b DSGVO), rechtliche Verpflichtung (Art.&nbsp;6 Abs.&nbsp;1 lit.&nbsp;c DSGVO), Empfehlungs-Cookie: Einwilligung (Art.&nbsp;6 Abs.&nbsp;1 lit.&nbsp;a DSGVO)</td></tr>
                <tr><td className="p-2.5 max-sm:p-1.5">Technische Protokolldaten (IP, User-Agent)</td><td className="p-2.5 max-sm:p-1.5">Sicherheit &amp; Betrieb</td><td className="p-2.5 max-sm:p-1.5">Berechtigtes Interesse (Art.&nbsp;6 Abs.&nbsp;1 lit.&nbsp;f DSGVO)</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="mb-8" id="werbebudget-datenschutz">
          <h3 className="mb-3 text-xl text-arena-text">Monatliche Aktion: 100 € Werbebudget</h3>
          <p className="my-2 leading-relaxed text-arena-text">
            Für die kostenlose Bewerbung verarbeiten wir Konto- und Buchzuordnung, Social-Media-Profil,
            Wohnsitzland, gewählte Teilnahmevariante, Prüfstatus sowie Version und Zeitpunkt der Bestätigungen.
            Die Teilnahme erfolgt per Selbsterklärung; Beitragslinks, Screenshots oder Uploads werden nicht verlangt.
            Die notwendige Abwicklung beruht auf Art. 6 Abs. 1 lit. b DSGVO; die begrenzte Dokumentation der
            Durchführung zusätzlich auf Art. 6 Abs. 1 lit. f DSGVO. Eine öffentliche Gewinnernennung ist freiwillig,
            beruht auf einer gesonderten Einwilligung und kann unabhängig von der Bewerbung widerrufen werden.
          </p>
          <p className="my-2 leading-relaxed text-arena-text">
            Bewerbungsdaten werden 180 Tage nach dem Bewerbungsschluss automatisiert gelöscht. Bei Rückzug
            werden Profilangaben und etwaige Hinweise aus älteren Bewerbungen sofort aus der aktiven Bewerbung entfernt; ein minimaler
            Teilnahme- und Rückzugsnachweis bleibt bis zum regulären Löschtermin bestehen. Gesetzlich aufzubewahrende
            Kampagnenabrechnungen werden getrennt behandelt. Es erfolgt keine automatische Newsletter-Anmeldung.
            Einzelheiten zu Daten, Empfängern, Drittlandübermittlungen und Rechten stehen in den{" "}
            <Link href={`${AD_BUDGET_TERMS_PATH}#datenschutz`} className="text-arena-link underline">Datenschutzhinweisen zur Aktion</Link>.
          </p>
        </div>

        <div className="mb-8" id="social-media-api">
          <h3 className="mb-3 text-xl text-arena-text">Social-Media-Veröffentlichung (Meta / Instagram / Facebook API)</h3>
          <p className="my-2 leading-relaxed text-arena-text">
            Wenn Nutzer ihre professionellen Social-Media-Konten (z.&nbsp;B. Instagram Business- oder
            Creator-Konten über Facebook Login) freiwillig mit der BuchArena verbinden, verarbeiten wir
            folgende Meta-Plattformdaten und vom Nutzer bereitgestellte Inhalte:
          </p>
          <ul className="my-3 space-y-1.5 pl-6 leading-relaxed text-arena-text list-disc">
            <li><strong>Meta-Kontodaten:</strong> App-spezifische Meta User ID, verknüpfte Facebook-Seiten-ID und -Name, Instagram-Business-/Creator-Account-ID, Benutzername, Anzeigename, Profilbild-URL, erteilte Berechtigungs-Scopes sowie das AES-256-GCM-verschlüsselte OAuth-Zugriffstoken.</li>
            <li><strong>Veröffentlichungs- und Planungsdaten:</strong> Vom Nutzer hochgeladene Bilder und Videos (gespeichert auf unserem EU-WebDAV-Speicher und bei Veröffentlichung über zeitlich begrenzt signierte HTTPS-URLs für Meta bereitgestellt), Captions, Collabpartner-Benutzernamen, „Mit KI erstellt“-Kennzeichnung (<code>is_ai_generated</code>), optionaler erster Kommentar, Alt-Text, Veröffentlichungszeitpunkte/Zeitslots sowie die von Meta zurückgelieferte Media-ID und Permalink-URL.</li>
          </ul>
          <p className="my-2 leading-relaxed text-arena-text">
            Zweck und Umfang der genutzten Meta-/Instagram-Berechtigungen: Beim direkten Instagram-Login{" "}
            <code>instagram_business_basic</code> (Anzeige von Benutzername, Profilbild und Konto-ID),{" "}
            <code>instagram_business_content_publish</code> (Erstellen und Veröffentlichen von
            Beiträgen, Karussells und Reels) sowie <code>instagram_business_manage_comments</code>{" "}
            (ausschließlich für den optionalen ersten Kommentar unter dem eigenen Beitrag). Bei
            Verbindung über Facebook Login kommen entsprechend <code>pages_show_list</code>,{" "}
            <code>pages_read_engagement</code>, <code>instagram_basic</code>,{" "}
            <code>instagram_content_publish</code> und <code>instagram_manage_comments</code> zum
            Einsatz.
            Meta-Plattformdaten werden ausschließlich für die vom Nutzer selbst ausgelöste Veröffentlichung
            genutzt – es erfolgt <strong>kein Verkauf, kein Werbe-Tracking oder Profiling und keine Weitergabe an unbefugte Dritte</strong>.
          </p>
          <p className="my-2 leading-relaxed text-arena-text">
            Rechtsgrundlage ist Art.&nbsp;6 Abs.&nbsp;1 lit.&nbsp;a DSGVO (ausdrückliche Einwilligung über den
            OAuth-Dialog) sowie Art.&nbsp;6 Abs.&nbsp;1 lit.&nbsp;b DSGVO (Bereitstellung der
            Veröffentlichungsfunktion). Empfänger bei aktiver Veröffentlichung ist Meta Platforms Ireland Ltd.
            bzw. Meta Platforms, Inc. (USA, zertifiziert unter dem EU-US Data Privacy Framework).
          </p>
          <p className="my-2 leading-relaxed text-arena-text">
            Nutzer können die Verknüpfung jederzeit direkt im Social-Media-Planer („Trennen“ bzw.
            „Konto trennen &amp; alle zugehörigen Daten löschen“), über die Facebook-/Instagram-Kontoeinstellungen
            (automatischer Deauthorize- und Datenlöschungs-Callback) oder per E-Mail an{" "}
            <a href="mailto:info@erklaerung-und-mehr.org" className="text-arena-link underline">info@erklaerung-und-mehr.org</a>{" "}
            widerrufen. Status und Anleitung zur Datenlöschung sind öffentlich unter{" "}
            <Link href="/datenschutz/social-media-loeschung" className="text-arena-link underline">Datenlöschung Social Media</Link>{" "}
            abrufbar.
          </p>
        </div>

        <div className="mb-8" id="youtube-planer">
          <h3 className="mb-3 text-xl text-arena-text">YouTube im Social-Media-Planer</h3>
          <p>Bei freiwilliger Verknüpfung verwenden wir YouTube API Services von Google. Es gelten die <a href="https://www.youtube.com/t/terms">YouTube-Nutzungsbedingungen</a> und die <a href="https://policies.google.com/privacy">Google-Datenschutzerklärung</a>. Mit deiner Einwilligung (Art. 6 Abs. 1 lit. a DSGVO) lesen wir Kanalname und Kanal-ID zur Zuordnung und speichern sie mit den Berechtigungen und dem verschlüsselten OAuth-Aktualisierungstoken für geplante Uploads.</p>
          <p>Nur auf deinen Auftrag übertragen wir Video, Titel, Beschreibung, Sichtbarkeit, Zielgruppe und Angaben zu synthetischen Inhalten an Google, gegebenenfalls in die USA. Wir speichern Video-ID, Link und zurückgemeldete Sichtbarkeit beim Beitrag. Wir verwenden Google-Nutzerdaten nur zur Bereitstellung dieser Funktionen, nicht für Werbung oder Verkauf.</p>
          <p>„Trennen“ im Planer widerruft den Zugriff und entfernt die Kanalverbindung samt Token. Du kannst den Zugriff auch <a href="https://myaccount.google.com/permissions">bei Google widerrufen</a>. Beiträge und Zeitslots kannst du beim Trennen mitlöschen. Medien bleiben bis zur gesonderten Löschung in der Mediathek. Bereits übertragene Videos verwaltest und löschst du auf YouTube. Für Löschanfragen nutze den Kontakt im Impressum.</p>
        </div>

        <div className="mb-8" id="schreibwerkstatt-datenschutz">
          <h3 className="mb-3 text-xl text-arena-text">Schreibwerkstatt (Onlinekurse, Zahlungen, Widerruf &amp; Affiliate-Programm)</h3>
          <p className="my-2 leading-relaxed text-arena-text">
            In der BuchArena Schreibwerkstatt (<code>/schreibwerkstatt</code>) können Mitglieder Onlinekurse
            erstellen, veröffentlichen und belegen. Dabei verarbeiten wir folgende Daten:
          </p>
          <ul className="my-3 space-y-1.5 pl-6 leading-relaxed text-arena-text list-disc">
            <li><strong>Kurserstellung &amp; Medien:</strong> Kursentwürfe, veröffentlichte Kursinhalte, Glossare, Evaluationsformulare sowie hochgeladene Bilder, Videos und PDF-Dateien werden in unserem EU-WebDAV-Speicher abgelegt. Für Bildstabilität und schnelle Auslieferung speichern wir zusätzlich private Bildkopien und WebP-Varianten in unserer MongoDB-Datenbank.</li>
            <li><strong>Lernen &amp; Kommunikation:</strong> Einschreibungen, Lektionsfortschritte (inkl. Videopositionen), Quiz-Antworten und Wiederholungsstände, privates Kursfeedback, Evaluationen sowie Kurs-Nachrichten werden kontogebunden gespeichert.</li>
            <li><strong>Freitextbewertung:</strong> Wenn du im Kurs die KI-Prüfung startest, senden wir Aufgabentext, Musterlösung, Bewertungskriterien und deine Antwort an OpenAI. Die Bewertung wird mit deinem Lernfortschritt gespeichert. Die Vorschau verwendet keine KI-Bewertung.</li>
            <li><strong>Öffentliche PDF-Abschlussnachweise:</strong> Bei abgeschlossenem Kurs können Lernende optional einen PDF-Abschlussnachweis erstellen. Über den zufälligen Prüflink (<code>/schreibwerkstatt/nachweis/[token]</code>) sind ausschließlich Name, Kurstitel, Kursstand und Ausstellungsdatum sichtbar – keine E-Mail-Adresse. Nachweise können im Konto jederzeit widerrufen werden.</li>
            <li><strong>Zahlungsabwicklung &amp; Rechnungen:</strong> Bei kostenpflichtigen Kursen und Kursbündeln erfolgt die Zahlung über <strong>Stripe Hosted Checkout</strong> (Stripe Payments Europe, Ltd., 1 Grand Canal Street Lower, Grand Canal Dock, Dublin, Irland). Rechnungsdaten (Name/Firma, Anschrift, ggf. USt-IdNr., Betrag, Steuerdaten) werden zur Erfüllung gesetzlicher Buchführungspflichten zusammen mit dem Auftrag gespeichert. Zahlungs- und Kreditkartendaten werden ausschließlich durch Stripe verarbeitet.</li>
            <li><strong>Widerrufsformular:</strong> Bei Nutzung des Formulars unter{" "}
              <Link href="/schreibwerkstatt/widerruf" className="text-arena-link underline">Vertrag widerrufen</Link>{" "}
              speichern wir Name, Vertragsangabe, Erklärung, serverseitigen Eingangszeitpunkt und Bearbeitungsstatus sowie bei gewünschter E-Mail-Bestätigung die angegebene E-Mail-Adresse.</li>
            <li id="affiliate"><strong>Affiliate-Programm:</strong> Auf Empfehlungsseiten wird der Empfehlungs-Cookie <code>bucharena_sw_referral</code> erst nach ausdrücklicher Einwilligung gesetzt (Laufzeit 30 Tage). Auf dem Server speichern wir ausschließlich einen kryptografischen Hash des Tokens; offene Besuchsdatensätze werden nach 30 Tagen automatisch gelöscht. Es gilt das Last-Touch-Prinzip (der zuletzt angenommene Empfehlungslink) für neue und bestehende BuchArena-Konten; die Zuordnung kann jederzeit widerrufen werden.<div className="mt-2"><RevokeReferral buttonClassName="btn btn-sm" /></div></li>
          </ul>
        </div>

        <div className="mb-8">
          <h3 className="mb-3 text-xl text-arena-text">4. Speicherdauer</h3>
          <ul className="my-3 space-y-1.5 pl-6 leading-relaxed text-arena-text list-disc">
            <li><strong>Konto-Daten</strong> (Benutzername, E-Mail, Passwort): Bis zur Kontolöschung durch den Nutzer oder auf Anfrage.</li>
            <li><strong>Vom Nutzer erstellte Inhalte</strong> (Bücher, Nachrichten, Diskussionen, Rezensionen, Schnipsel, Sprechproben, Medien): Bis zur Löschung durch den Nutzer oder auf Anfrage.</li>
            <li><strong>Social-Media-OAuth-Tokens &amp; Meta-Kontodaten</strong>: Nur solange die Verbindung aktiv ist; sofortige Löschung beim Trennen im Planer oder bei Meta-Deauthorize-/Datenlöschungs-Callback; automatische Löschung ungültiger oder inaktiver Verbindungen nach spätestens <strong>90 Tagen</strong>.</li>
            <li><strong>Social-Media-Beiträge, Zeitslots &amp; WebDAV-Medien</strong>: Bis zur Löschung durch den Nutzer, vollständiger Kontotrennung oder automatischer Bereinigung im Rahmen einer Meta-Datenlöschungsanfrage.</li>
            <li><strong>Datenlöschungs-Bestätigungsprotokolle</strong> (Bestätigungscode &amp; kryptografischer Hash ohne Klartext-Kontodaten): Automatische Löschung nach <strong>180 Tagen</strong>.</li>
            <li><strong>Schreibwerkstatt-Kurse, Lernfortschritte &amp; Abschlussnachweise:</strong> Solange das Konto besteht bzw. bis zur Löschung oder zum Widerruf durch den Nutzer.</li>
            <li><strong>Rechnungen, Verkaufs- &amp; Auszahlungsbelege sowie Widerrufe:</strong> Gemäß gesetzlicher Aufbewahrungspflichten (insbesondere 7 Jahre nach §&nbsp;132 BAO und §&nbsp;212 UGB).</li>
            <li><strong>Offene Affiliate-Besuche (Schreibwerkstatt):</strong> Automatische Löschung nach <strong>30 Tagen</strong>.</li>
            <li><strong>Support-Tickets</strong>: Bis 12 Monate nach Abschluss des Anliegens.</li>
            <li><strong>Technische Protokolldaten</strong>: Maximal 30 Tage.</li>
            <li><strong>Cookie-Einwilligung</strong>: 6 Monate.</li>
          </ul>
        </div>

        <div className="mb-8">
          <h3 className="mb-3 text-xl text-arena-text">5. Cookies</h3>
          <p className="my-2 leading-relaxed text-arena-text">
            Wir verwenden folgende Cookies bzw. lokale Speichertechnologien:
          </p>
          <div className="my-4 overflow-x-auto">
            <table className="w-full text-sm max-sm:text-xs text-arena-text border border-arena-border rounded-lg">
              <thead>
                <tr className="bg-gray-50">
                  <th className="text-left p-2.5 max-sm:p-1.5 border-b border-arena-border font-semibold">Name</th>
                  <th className="text-left p-2.5 max-sm:p-1.5 border-b border-arena-border font-semibold">Typ</th>
                  <th className="text-left p-2.5 max-sm:p-1.5 border-b border-arena-border font-semibold">Zweck</th>
                  <th className="text-left p-2.5 max-sm:p-1.5 border-b border-arena-border font-semibold">Dauer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-arena-border">
                <tr><td className="p-2.5 max-sm:p-1.5">cookie_consent</td><td className="p-2.5 max-sm:p-1.5">Notwendig</td><td className="p-2.5 max-sm:p-1.5">Speichert Cookie-Einwilligung</td><td className="p-2.5 max-sm:p-1.5">6 Monate</td></tr>
                <tr><td className="p-2.5 max-sm:p-1.5">bucharena_account (localStorage)</td><td className="p-2.5 max-sm:p-1.5">Notwendig</td><td className="p-2.5 max-sm:p-1.5">Login-Status</td><td className="p-2.5 max-sm:p-1.5">Session</td></tr>
                <tr><td className="p-2.5 max-sm:p-1.5">social_ig_oauth_nonce / social_meta_oauth_nonce / social_youtube_oauth_nonce</td><td className="p-2.5 max-sm:p-1.5">Notwendig</td><td className="p-2.5 max-sm:p-1.5">CSRF-Schutz beim Verbinden von Instagram-/Meta-/YouTube-Konten</td><td className="p-2.5 max-sm:p-1.5">15 Minuten</td></tr>
                <tr><td className="p-2.5 max-sm:p-1.5">bucharena_sw_* (localStorage / sessionStorage / IndexedDB)</td><td className="p-2.5 max-sm:p-1.5">Notwendig</td><td className="p-2.5 max-sm:p-1.5">Lokaler Kursentwurf &amp; Versionsverlauf in der Schreibwerkstatt</td><td className="p-2.5 max-sm:p-1.5">Bis zur Löschung im Browser</td></tr>
                <tr><td className="p-2.5 max-sm:p-1.5">bucharena_sw_referral</td><td className="p-2.5 max-sm:p-1.5">Optional</td><td className="p-2.5 max-sm:p-1.5">Affiliate-Empfehlungszuordnung in der Schreibwerkstatt (nur nach Einwilligung)</td><td className="p-2.5 max-sm:p-1.5">30 Tage</td></tr>
                <tr><td className="p-2.5 max-sm:p-1.5">YouTube-Cookies (von Google LLC)</td><td className="p-2.5 max-sm:p-1.5">Optional</td><td className="p-2.5 max-sm:p-1.5">Video-Wiedergabe</td><td className="p-2.5 max-sm:p-1.5">Siehe Google-Datenschutz</td></tr>
              </tbody>
            </table>
          </div>
          <p className="my-2 leading-relaxed text-arena-text">
            Optionale Cookies werden erst nach ausdrücklicher Einwilligung über den Cookie-Banner gesetzt.
            Sie können Ihre Einstellungen jederzeit über den &quot;Cookies&quot;-Link im Footer ändern.
          </p>
        </div>

        <div className="mb-8">
          <h3 className="mb-3 text-xl text-arena-text">6. Auftragsverarbeiter &amp; Drittanbieter</h3>
          <p className="my-2 leading-relaxed text-arena-text">
            Zur Erbringung unserer Dienste setzen wir folgende Dienstleister ein:
          </p>
          <ul className="my-3 space-y-1.5 pl-6 leading-relaxed text-arena-text list-disc">
            <li><strong>Hetzner Online GmbH</strong> – Hosting der BuchArena-Datenbank in Deutschland. BuchArena betreibt die MongoDB-Datenbank auf einem Hetzner-Server und verwaltet sie mit Coolify. <a href="https://www.hetzner.com/legal/privacy-policy/" target="_blank" rel="noopener noreferrer" className="text-arena-link no-underline hover:underline">Datenschutzrichtlinie von Hetzner</a></li>
            <li><strong>WebDAV-Hosting</strong> – Speicherung von Profilbildern, Buchcovern, Audiodateien und Medien. Serverstandort: EU.</li>
            <li><strong>Google LLC</strong> (YouTube) – Einbettung von Videos, nur nach Einwilligung. Datenübertragung in die USA möglich. <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className="text-arena-link no-underline hover:underline">Datenschutzrichtlinie</a></li>
            <li><strong>Meta Platforms Ireland Ltd. / Meta Platforms, Inc.</strong> (Instagram / Facebook Graph API) – Authentifizierung und Veröffentlichung von Beiträgen/Reels nur nach aktiver Kontoverknüpfung durch den Nutzer. <a href="https://www.facebook.com/privacy/policy/" target="_blank" rel="noopener noreferrer" className="text-arena-link no-underline hover:underline">Datenschutzrichtlinie</a></li>
            <li><strong>Stripe Payments Europe, Ltd. / Stripe, Inc.</strong> – Zahlungsabwicklung bei kostenpflichtigen Kursen und Kursbündeln in der Schreibwerkstatt. <a href="https://stripe.com/at/privacy" target="_blank" rel="noopener noreferrer" className="text-arena-link no-underline hover:underline">Datenschutzrichtlinie</a></li>
            <li><strong>Amazon Europe Core S.à r.l.</strong> – Teilnahme am Amazon EU-Partnerprogramm (Affiliate). Über Affiliate-Links können Provisionen verdient werden. Beim Klick auf einen solchen Link werden Daten an Amazon übermittelt (u.&nbsp;a. Referrer-URL, IP-Adresse, Zeitpunkt des Klicks). Amazon setzt ggf. Cookies, um die Zuordnung zum Partnerprogramm zu ermöglichen. <a href="https://www.amazon.de/gp/help/customer/display.html?nodeId=201909010" target="_blank" rel="noopener noreferrer" className="text-arena-link no-underline hover:underline">Datenschutzrichtlinie</a></li>
          </ul>
        </div>

        <div className="mb-8">
          <h3 className="mb-3 text-xl text-arena-text">7. Amazon Partnerprogramm (Affiliate)</h3>
          <p className="my-2 leading-relaxed text-arena-text">
            BuchArena ist Teilnehmer des Partnerprogramms von Amazon EU, das zur Bereitstellung eines
            Mediums für Websites konzipiert wurde, mittels dessen durch die Platzierung von
            Werbeanzeigen und Links zu amazon.de Werbekostenerstattung verdient werden kann.
          </p>
          <p className="my-2 leading-relaxed text-arena-text">
            Amazon setzt Cookies ein, um die Herkunft der Bestellungen nachvollziehen zu können.
            Dadurch kann Amazon erkennen, dass Sie den Partnerlink auf unserer Website geklickt haben.
            Rechtsgrundlage ist Art.&nbsp;6 Abs.&nbsp;1 lit.&nbsp;f DSGVO (berechtigtes Interesse an der
            wirtschaftlichen Nutzung des Webangebots). Weitere Informationen zur Datennutzung durch
            Amazon finden Sie in der{" "}
            <a href="https://www.amazon.de/gp/help/customer/display.html?nodeId=201909010" target="_blank" rel="noopener noreferrer" className="text-arena-link no-underline hover:underline">
              Datenschutzerklärung von Amazon
            </a>.
          </p>
          <p className="my-2 leading-relaxed text-arena-text">
            Die BuchArena ist berechtigt, bei vorgestellten Büchern einen Amazon-Affiliate-Link einzurichten.
          </p>
        </div>

        <div className="mb-8">
          <h3 className="mb-3 text-xl text-arena-text">8. Datenübermittlung in Drittländer</h3>
          <p className="my-2 leading-relaxed text-arena-text">
            Beim Abspielen von YouTube-Videos können Daten an Google LLC in den USA übermittelt werden.
            Bei aktiver Verbindung und Veröffentlichung über die Instagram-/Facebook-API können
            Kontodaten und veröffentlichte Inhalte an Meta Platforms, Inc. in den USA übermittelt werden.
            Bei kostenpflichtigen Kurskäufen in der Schreibwerkstatt kann im Rahmen der Zahlungsabwicklung
            eine Datenübermittlung an Stripe, Inc. in den USA erfolgen (gestützt auf das EU-US Data Privacy
            Framework bzw. EU-Standardvertragsklauseln).
            Die Übermittlung erfolgt auf Basis Ihrer Einwilligung (Art.&nbsp;49 Abs.&nbsp;1 lit.&nbsp;a DSGVO) sowie des
            EU-US Data Privacy Frameworks. Weitere Informationen:{" "}
            <a href="https://www.dataprivacyframework.gov" target="_blank" rel="noopener noreferrer" className="text-arena-link no-underline hover:underline">
              dataprivacyframework.gov
            </a>.
          </p>
        </div>

        <div className="mb-8">
          <h3 className="mb-3 text-xl text-arena-text">9. Ihre Rechte</h3>
          <p className="my-2 leading-relaxed text-arena-text">
            Nach der DSGVO stehen Ihnen folgende Rechte zu:
          </p>
          <ul className="my-3 space-y-1.5 pl-6 leading-relaxed text-arena-text list-disc">
            <li><strong>Auskunft</strong> (Art.&nbsp;15 DSGVO) – Informationen über Ihre gespeicherten Daten</li>
            <li><strong>Berichtigung</strong> (Art.&nbsp;16 DSGVO) – Korrektur unrichtiger Daten</li>
            <li><strong>Löschung</strong> (Art.&nbsp;17 DSGVO) – Löschung Ihrer Daten (&quot;Recht auf Vergessenwerden&quot;)</li>
            <li><strong>Einschränkung</strong> (Art.&nbsp;18 DSGVO) – Einschränkung der Verarbeitung</li>
            <li><strong>Datenübertragbarkeit</strong> (Art.&nbsp;20 DSGVO) – Erhalt Ihrer Daten in maschinenlesbarem Format</li>
            <li><strong>Widerspruch</strong> (Art.&nbsp;21 DSGVO) – Widerspruch gegen die Verarbeitung auf Basis berechtigter Interessen</li>
            <li><strong>Widerruf der Einwilligung</strong> – jederzeit möglich, ohne Auswirkung auf die Rechtmäßigkeit der vorherigen Verarbeitung</li>
          </ul>
        </div>

        <div className="mb-8">
          <h3 className="mb-3 text-xl text-arena-text">10. Beschwerderecht</h3>
          <p className="my-2 leading-relaxed text-arena-text">
            Sie haben das Recht, eine Beschwerde bei der zuständigen Aufsichtsbehörde einzureichen:
          </p>
          <div className="my-2 space-y-0.5 text-arena-text">
            <p className="m-0 font-semibold">Österreichische Datenschutzbehörde</p>
            <p className="m-0">Barichgasse 40–42, 1030 Wien</p>
            <p className="m-0">
              <a href="https://www.dsb.gv.at" target="_blank" rel="noopener noreferrer" className="text-arena-link no-underline hover:underline">www.dsb.gv.at</a>
            </p>
            <p className="m-0">
              E-Mail: <a href="mailto:dsb@dsb.gv.at" className="text-arena-link no-underline hover:underline">dsb@dsb.gv.at</a>
            </p>
          </div>
        </div>

        <div className="mb-8">
          <h3 className="mb-3 text-xl text-arena-text">11. Kontakt für Datenschutzanfragen</h3>
          <p className="my-2 leading-relaxed text-arena-text">
            Bei Fragen zum Datenschutz oder zur Ausübung Ihrer Rechte wenden Sie sich bitte an:{" "}
            <a href="mailto:info@erklaerung-und-mehr.org" className="text-arena-link no-underline hover:underline">
              info@erklaerung-und-mehr.org
            </a>
          </p>
        </div>

        <div className="mb-8">
          <h3 className="mb-3 text-xl text-arena-text">12. Änderungen</h3>
          <p className="my-2 leading-relaxed text-arena-text">
            Wir behalten uns vor, diese Datenschutzerklärung bei Bedarf anzupassen, um sie an geänderte
            Rechtslagen oder Änderungen des Dienstes anzupassen. Die aktuelle Version gilt ab dem Datum
            des letzten Updates.
          </p>
          <p className="my-2 text-sm text-arena-muted">Stand: 19. Dezember 2026</p>
        </div>

        <div className="mt-10 border-t border-gray-200 pt-6">
          <Link href="/" className="font-medium text-arena-link no-underline hover:underline">
            ← Zurück zur Startseite
          </Link>
        </div>
      </section>
    </main>
  );
}
