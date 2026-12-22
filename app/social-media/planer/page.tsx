import type { Metadata } from "next";
import Link from "next/link";
import { requirePublisherAccess } from "@/lib/social-publisher-auth";
import SocialPublisherClient from "@/app/social-media/planer/SocialPublisherClient";

export const metadata: Metadata = {
  title: "Social-Media-Planer",
  robots: {
    index: false,
    follow: false,
  },
};

export const dynamic = "force-dynamic";

export default async function SocialMediaPlanerPage({ searchParams }: { searchParams: Promise<{ platform?: string }> }) {
  const account = await requirePublisherAccess();

  if (!account) {
    return (
      <main className="top-centered-main">
        <section className="card max-w-xl">
          <h1 className="page-title">
            Social-Media-Planer
          </h1>
          <p className="font-sans text-sm text-arena-muted leading-relaxed">
            Dieser Bereich ist aktuell nur für freigeschaltete Konten verfügbar.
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

  const { platform: target } = await searchParams;
  const platform = target === "youtube" || target === "facebook" ? target : "instagram";
  return <SocialPublisherClient key={platform} username={account.username} platform={platform} />;
}
