import type { Metadata } from "next";
import { getPublicBookRecord } from "@/lib/book-detail";
import { getUsersCollection } from "@/lib/mongodb";

type Props = {
  params: Promise<{ id: string }>;
  children: React.ReactNode;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const record = await getPublicBookRecord(id);
  if (!record) return { title: "Buch nicht gefunden" };

  const { book, user } = record;
  const name = user?.profile?.name;
  const authorName = (name?.visibility === "public" ? name.value : "") || user?.displayName || book.ownerUsername;

  const fullTitle = book.subtitle ? `${book.title} – ${book.subtitle}` : book.title;
  const pageTitle = `${fullTitle} von ${authorName}`;

  const cleanDesc = (book.description || "").replace(/\s+/g, " ").trim();
  const metaDescription = cleanDesc
    ? cleanDesc.length > 160
      ? cleanDesc.slice(0, 157) + "…"
      : cleanDesc
    : `Das Buch "${book.title}" von ${authorName} auf BuchArena entdecken. Leseprobe, Infos und Rezensionen.`;

  const canonicalUrl = `https://bucharena.org/buch/${book._id}`;

  return {
    title: pageTitle,
    description: metaDescription,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: `${book.title} – Buch von ${authorName}`,
      description: metaDescription,
      url: canonicalUrl,
      type: "book",
      images: book.coverImageUrl
        ? [{ url: book.coverImageUrl, alt: `Buchcover: ${book.title}` }]
        : [{ url: "/logo.png", width: 512, height: 512, alt: "BuchArena Logo" }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${book.title} von ${authorName}`,
      description: metaDescription,
      images: book.coverImageUrl ? [book.coverImageUrl] : ["/logo.png"],
    },
  };
}

export default async function BookDetailLayout({ params, children }: Props) {
  const { id } = await params;
  let jsonLd: Record<string, unknown> | null = null;

  const record = await getPublicBookRecord(id);
  if (record) {
    const { book, user } = record;
    const name = user?.profile?.name;
    const authorName = (name?.visibility === "public" ? name.value : "") || user?.displayName || book.ownerUsername;

    const confirmedCoAuthors = (book.coAuthors ?? []).filter((c) => c.status === "confirmed");
    const authorList: Array<{ "@type": string; name: string }> = [
      { "@type": "Person", name: authorName },
    ];

    if (confirmedCoAuthors.length > 0) {
      const users = await getUsersCollection();
      const coAuthorDocs = await users
        .find(
          { username: { $in: confirmedCoAuthors.map((c) => c.username) }, status: { $ne: "deactivated" } },
          { projection: { username: 1, displayName: 1, "profile.name": 1 } },
        )
        .toArray();
      const coNameMap = new Map(
        coAuthorDocs.map((u) => {
          const pubName = u.profile?.name?.visibility === "public" ? u.profile.name.value : "";
          return [u.username, pubName || u.displayName || u.username];
        }),
      );
      for (const ca of confirmedCoAuthors) {
        const publicName = coNameMap.get(ca.username);
        if (publicName) authorList.push({ "@type": "Person", name: publicName });
      }
    }

    jsonLd = {
      "@context": "https://schema.org",
      "@type": "Book",
      name: book.title,
      ...(book.subtitle ? { alternativeHeadline: book.subtitle } : {}),
      author: authorList.length === 1 ? authorList[0] : authorList,
      ...(book.isbn ? { isbn: book.isbn } : {}),
      ...(book.publisher ? { publisher: { "@type": "Organization", name: book.publisher } } : {}),
      ...(book.publicationYear > 0 ? { datePublished: String(book.publicationYear) } : {}),
      ...(book.pageCount > 0 ? { numberOfPages: book.pageCount } : {}),
      ...(book.language ? { inLanguage: book.language } : {}),
      ...(book.description ? { description: book.description } : {}),
      ...(book.coverImageUrl ? { image: book.coverImageUrl } : {}),
      ...(book.genre ? { genre: book.genre } : {}),
      url: `https://bucharena.org/buch/${book._id}`,
    };
  }

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c").replace(/>/g, "\\u003e"),
          }}
        />
      )}
      {children}
    </>
  );
}
