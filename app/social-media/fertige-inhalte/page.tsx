import Link from "next/link";
export default function SocialMediaPromoContentOverviewPage() {
  return (
    <main className="top-centered-main">
      <section className="card grid gap-5">
        <div className="grid gap-2">
          <span className="badge w-fit bg-arena-blue/10 text-arena-blue">
            BuchArena Social Media
          </span>
          <h1 className="page-title">Fertige Inhalte für Social Media</h1>
        </div>

        <div className="card-info">
          <h2 className="text-base font-bold m-0 mb-1.5 text-arena-blue">Was möchtest du herunterladen?</h2>
          <p className="m-0 text-sm leading-relaxed text-arena-text">
            Wähle zuerst den passenden Bereich. Auf den Unterseiten findest du jeweils den Download und die Caption-Vorschläge direkt unter dem Medium.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Link
            href="/social-media/fertige-inhalte/beitraege"
            className="card-base no-underline text-inherit transition-all hover:border-arena-blue hover:shadow-md hover:-translate-y-0.5"
          >
            <div className="grid gap-2">
              <span className="inline-flex w-fit items-center rounded-full bg-arena-blue/10 px-2.5 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-arena-blue">Beiträge</span>
              <h3 className="text-lg font-bold m-0 text-arena-blue">Fertige Bilder mit Caption-Vorschlägen</h3>
              <p className="text-sm text-arena-muted m-0 leading-relaxed">
                Für klassische Feed-Posts. Die Bilder bekommen auf der Detailseite ihre volle Breite, die Captions stehen darunter.
              </p>
              <span className="inline-flex items-center text-sm font-medium text-arena-blue">Zu den Beiträgen →</span>
            </div>
          </Link>

          <Link
            href="/social-media/fertige-inhalte/reels"
            className="card-base no-underline text-inherit transition-all hover:border-arena-blue hover:shadow-md hover:-translate-y-0.5"
          >
            <div className="grid gap-2">
              <span className="inline-flex w-fit items-center rounded-full bg-arena-yellow/20 px-2.5 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-arena-blue">Reels</span>
              <h3 className="text-lg font-bold m-0 text-arena-blue">Fertige Videos mit Caption-Vorschlägen</h3>
              <p className="text-sm text-arena-muted m-0 leading-relaxed">
                Für vertikale Clips. Die Reels bleiben zentriert und werden nicht mehr durch danebenliegende Texte optisch zusammengedrückt.
              </p>
              <span className="inline-flex items-center text-sm font-medium text-arena-blue">Zu den Reels →</span>
            </div>
          </Link>
        </div>

        <div>
          <Link href="/social-media" className="text-arena-link text-sm no-underline hover:underline">
            ← Zurück zu Reels und Beiträge für Social Media
          </Link>
        </div>
      </section>
    </main>
  );
}