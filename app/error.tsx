"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("App-Fehler:", error);
  }, [error]);

  return (
    <main className="centered-main">
      <section className="card text-center gap-4 max-w-lg">
        <h1 className="font-sans text-2xl font-extrabold text-arena-blue m-0">
          Etwas ist schiefgelaufen
        </h1>
        <p className="font-sans text-sm text-arena-muted m-0">
          Beim Laden dieser Seite ist ein unerwarteter Fehler aufgetreten. Bitte versuche es erneut.
        </p>
        <div className="flex items-center justify-center gap-3 flex-wrap">
          <button type="button" onClick={() => reset()} className="btn btn-primary">
            Erneut versuchen
          </button>
          <Link href="/" className="btn">
            Zur Startseite
          </Link>
        </div>
      </section>
    </main>
  );
}
