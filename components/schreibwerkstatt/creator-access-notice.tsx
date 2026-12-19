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
      <p className="muted">
        Bitte gib dabei deinen BuchArena-Benutzernamen oder die E-Mail-Adresse deines Kontos an,
        damit wir dich schnell freischalten können.
      </p>
      {!signedIn && (
        <div className="account-actions">
          <Link
            className="button button-primary"
            href={`/auth?redirect=${encodeURIComponent(redirectPath)}`}
          >
            Anmelden
          </Link>
        </div>
      )}
    </section>
  );
}
