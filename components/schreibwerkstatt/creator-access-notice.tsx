import Link from "next/link";

export const CREATOR_CONTACT_INSTAGRAM_HANDLE = "@bucharena365";
export const CREATOR_CONTACT_INSTAGRAM_URL = "https://www.instagram.com/bucharena365/";
export const CREATOR_CONTACT_EMAIL = "martina@kreativstudio.net";

export function CreatorAccessNotice({
  signedIn,
  redirectPath = "/schreibwerkstatt/werkstatt",
}: {
  signedIn: boolean;
  redirectPath?: string;
}) {
  return (
    <section className="workshop-activation" aria-label="Freischaltung für die Kurserstellung">
      <h2>Freischaltung erforderlich</h2>
      <p>
        Kurse in der Schreibwerkstatt können nur von freigeschalteten Mitgliedern erstellt und
        veröffentlicht werden.
      </p>
      <p>
        Für die Freischaltung kontaktiere uns bitte auf Instagram unter{" "}
        <a
          className="underlined-link"
          href={CREATOR_CONTACT_INSTAGRAM_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          {CREATOR_CONTACT_INSTAGRAM_HANDLE}
        </a>{" "}
        oder per E-Mail an{" "}
        <a className="underlined-link" href={`mailto:${CREATOR_CONTACT_EMAIL}`}>
          {CREATOR_CONTACT_EMAIL}
        </a>
        .
      </p>
      <p>
        <strong>Konditionen:</strong> Es gibt keine monatliche Grundgebühr. Vom
        Netto-Verkaufspreis (nach Umsatzsteuer) erhältst du <strong>80 %</strong>, die
        Plattform 20 %. Kommt ein Kauf über einen Empfehlungslink (Affiliate) zustande,
        gehen 50 % an den Affiliate, <strong>40 % an dich</strong> und 10 % an die
        Plattform. Auszahlungen erfolgen monatlich ab 100 € Guthaben sowie zum
        Jahresende.
      </p>
      <p className="muted">
        Bitte gib bei deiner Anfrage deinen BuchArena-Benutzernamen oder die
        E-Mail-Adresse deines Kontos an, damit wir dich schnell freischalten können.
      </p>
      <div className="account-actions">
        {!signedIn && (
          <Link
            className="button button-primary"
            href={`/auth?redirect=${encodeURIComponent(redirectPath)}`}
          >
            Anmelden
          </Link>
        )}
        <Link
          className="button button-secondary"
          href="/schreibwerkstatt/beispielkurs"
        >
          Beispielkurs mit allen Formaten ansehen
        </Link>
      </div>
    </section>
  );
}
