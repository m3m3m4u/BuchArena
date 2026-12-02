import Link from "next/link";

export default function NotFound() {
  return (
    <main className="top-centered-main">
      <section className="card text-center py-10 px-6">
        <h1 className="font-sans text-2xl font-bold text-arena-blue m-0">
          Seite nicht gefunden
        </h1>
        <p className="font-sans text-sm text-arena-muted mt-3 mb-6">
          Die angeforderte Seite existiert nicht oder ist nicht mehr verfügbar.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/" className="btn btn-primary">
            Zur Startseite
          </Link>
          <Link href="/buecher" className="btn btn-secondary">
            Bücher entdecken
          </Link>
        </div>
      </section>
    </main>
  );
}
