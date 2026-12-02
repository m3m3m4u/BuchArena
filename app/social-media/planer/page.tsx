import type { Metadata } from "next";
import Link from "next/link";
import { requirePublisherAccess } from "@/lib/social-publisher-auth";
import SocialPublisherClient from "@/app/social-media/planer/SocialPublisherClient";

export const metadata: Metadata = {
  title: "Social-Media-Planer (Test)",
  robots: {
    index: false,
    follow: false,
  },
};

export const dynamic = "force-dynamic";

export default async function SocialMediaPlanerPage() {
  const account = await requirePublisherAccess();

  if (!account) {
    return (
      <main className="top-centered-main">
        <section className="card max-w-xl">
          <h1 className="font-sans text-2xl font-extrabold text-arena-blue">
            Social-Media-Planer (Testbereich)
          </h1>
          <p className="font-sans text-sm text-arena-muted leading-relaxed">
            Dieser Bereich befindet sich aktuell in der geschlossenen Testphase und ist vorerst
            nur für Administratoren freigeschaltet.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link href="/auth" className="btn btn-primary no-underline">
              Zum Login
            </Link>
            <Link href="/" className="btn no-underline">
              Zur Startseite
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const isAdmin = account.role === "ADMIN" || account.role === "SUPERADMIN";
  return <SocialPublisherClient username={account.username} isAdmin={isAdmin} />;
}
