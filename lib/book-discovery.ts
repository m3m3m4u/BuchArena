import type { ObjectId } from "mongodb";
import { getBooksCollection, getDatabase } from "@/lib/mongodb";
import { applyAmazonOverride } from "@/lib/books";
import { normalizeGenre, getGenreVariants } from "@/lib/genres";
import { getCatalogSettings, isRegisteredAuthorUser } from "@/lib/catalog-settings";
import { BOOK_PAGE_SIZE } from "@/lib/book-catalog-path";

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export type BookCard = {
  id: string;
  isSelfCreated: boolean;
  authorDisplayName: string;
  coverImageUrl: string;
  title: string;
  subtitle: string;
  publicationYear: number;
  genre: string;
  ageFrom: number;
  ageTo: number;
  publisher: string;
};

type DiscoverBookRow = Omit<BookCard, "id" | "authorDisplayName"> & {
  _id: ObjectId;
  ownerUsername: string;
  _owner?: { username?: string; displayName?: string; profile?: { name?: { value?: string; visibility?: string } } };
  buyLinks: string[];
  amazonOverrideUrl?: string;
};

function toBookCard(book: DiscoverBookRow): BookCard {
  const owner = book._owner;
  const name = owner?.profile?.name;
  return {
    id: book._id.toString(),
    isSelfCreated: book.isSelfCreated,
    authorDisplayName: (name?.visibility === "public" ? name.value : "") || owner?.displayName || owner?.username || book.ownerUsername || "",
    coverImageUrl: book.coverImageUrl,
    title: book.title,
    subtitle: book.subtitle ?? "",
    publicationYear: book.publicationYear,
    genre: book.genre,
    ageFrom: book.ageFrom,
    ageTo: book.ageTo,
    publisher: book.publisher,
  };
}

type Filters = { q?: string; genre?: string; age?: number };

export async function discoverBooks(options: Filters & { page: number }): Promise<{ books: BookCard[]; total: number }>;
export async function discoverBooks(options: Filters): Promise<{ books: BookCard[] }>;
export async function discoverBooks({ q, genre: genreParam, age, page }: Filters & { page?: number }) {
  const books = await getBooksCollection();

  const [isAuthor, catalogSettings] = await Promise.all([
    isRegisteredAuthorUser(),
    getCatalogSettings(),
  ]);
  const shouldHideUnclaimedBooks = isAuthor || catalogSettings.hideUnclaimedBooks;
  const shouldHideUnclaimedAuthors = isAuthor || catalogSettings.hideUnclaimedAuthors;
  // Bücher laden – Lookup zuerst, damit Anzeigename für Suche verfügbar ist
  const pipeline: object[] = [
    {
      $lookup: {
        from: "users",
        localField: "ownerUsername",
        foreignField: "username",
        as: "_owner",
        pipeline: [{ $project: { status: 1, username: 1, displayName: 1, "profile.name": 1, "profile.deaktiviert": 1, isUnclaimed: 1, source: 1 } }],
      },
    },
    { $unwind: { path: "$_owner", preserveNullAndEmptyArrays: true } },
    // Deaktivierte User ausschließen
    { $match: { "_owner.status": { $ne: "deactivated" }, "_owner.profile.deaktiviert": { $ne: true } } },
  ];

  // Suchfilter nach Lookup anwenden, damit _owner.profile.name.value und _owner.displayName verfügbar sind
  const matchConditions: object[] = [];
  if (q) {
    // Zerlege Suchbegriff in einzelne Wörter (Token), damit z. B. "Autor Titel" oder mehrere Suchwörter gleichzeitig matchen
    const tokens = q.split(/\s+/).filter(Boolean);
    for (const token of tokens) {
      const escaped = escapeRegex(token);
      matchConditions.push({
        $or: [
          { title: { $regex: escaped, $options: "i" } },
          { subtitle: { $regex: escaped, $options: "i" } },
          { publisher: { $regex: escaped, $options: "i" } },
          { isbn: { $regex: escaped, $options: "i" } },
          { ownerUsername: { $regex: escaped, $options: "i" } },
          { "_owner.profile.name.visibility": "public", "_owner.profile.name.value": { $regex: escaped, $options: "i" } },
          { "_owner.displayName": { $regex: escaped, $options: "i" } },
          { "coAuthors.username": { $regex: escaped, $options: "i" } },
        ],
      });
    }
  }
  if (genreParam) {
    // Normalize the incoming param (e.g. "High-Fantasy" → "Fantasy – High Fantasy"),
    // then match any variant stored in the DB (canonical form OR legacy aliases).
    const canonical = normalizeGenre(genreParam);
    const variants = getGenreVariants(canonical);
    // Each variant is matched as a whole "word" within the comma-separated genre field.
    const variantConditions = variants.map((v) => ({
      genre: { $regex: escapeRegex(v), $options: "i" },
    }));
    matchConditions.push(variantConditions.length === 1 ? variantConditions[0] : { $or: variantConditions });
  }
  if (age !== undefined) {
    matchConditions.push({ ageFrom: { $lte: age }, ageTo: { $gte: age } });
  }
  if (shouldHideUnclaimedBooks) {
    matchConditions.push({ isUnclaimed: { $ne: true } });
  }
  if (shouldHideUnclaimedAuthors) {
    matchConditions.push({ "_owner.isUnclaimed": { $ne: true } });
  }

  if (matchConditions.length > 0) {
    pipeline.push({ $match: matchConditions.length === 1 ? matchConditions[0] : { $and: matchConditions } });
  }

  // Ältere selbst angelegte Einträge haben kein source-Feld. Ein Import bleibt
  // auch nach einer Profilübernahme ein Import; Bücher ohne Autor haben keinen Vorrang.
  pipeline.push({
    $set: {
      isSelfCreated: {
        $and: [
          { $ne: [{ $ifNull: ["$_owner.username", null] }, null] },
          { $ne: ["$_owner.source", "imported"] },
          { $ne: ["$_owner.isUnclaimed", true] },
          { $ne: ["$source", "imported"] },
          { $ne: ["$isUnclaimed", true] },
        ],
      },
    },
  });

  const sort = { $sort: { isSelfCreated: -1, createdAt: -1, _id: -1 } };
  if (page !== undefined) {
    const [result] = await books.aggregate<{ items: DiscoverBookRow[]; count: { total: number }[] }>([
      ...pipeline,
      { $project: {
        _id: 1, title: 1, subtitle: 1, ownerUsername: 1, _owner: 1, isSelfCreated: 1,
        coverImageUrl: 1, publicationYear: 1, genre: 1, ageFrom: 1, ageTo: 1, publisher: 1, createdAt: 1,
      } },
      { $facet: {
        items: [sort, { $skip: (page - 1) * BOOK_PAGE_SIZE }, { $limit: BOOK_PAGE_SIZE }],
        count: [{ $count: "total" }],
      } },
    ]).toArray();
    return { books: (result?.items ?? []).map(toBookCard), total: result?.count[0]?.total ?? 0 };
  }

  pipeline.push(
    sort,
    {
      $project: {
        _id: 1,
        ownerUsername: 1,
        isSelfCreated: 1,
        isUnclaimed: 1,
        coverImageUrl: 1,
        title: 1,
        subtitle: 1,
        publicationYear: 1,
        genre: 1,
        ageFrom: 1,
        ageTo: 1,
        publisher: 1,
        isbn: 1,
        pageCount: 1,
        language: 1,
        description: 1,
        buyLinks: 1,
        amazonOverrideUrl: 1,
        presentationVideoUrl: 1,
        createdAt: 1,
        _owner: 1,
      },
    },
  );
  const raw = await books.aggregate<DiscoverBookRow>(pipeline).toArray();
  const db = await getDatabase();
  const empfCol = db.collection("buchempfehlungen");

  // Empfehlungen-Anzahl pro Buch laden
  const empfCounts = await empfCol
    .aggregate<{ _id: string; count: number }>([
      { $group: { _id: "$bookId", count: { $sum: 1 } } },
    ])
    .toArray();
  const countMap = new Map(empfCounts.map((e) => [e._id, e.count]));

  return {
    books: raw.map(({ _id, _owner, ...book }) => ({
      ...book,
      ...toBookCard({ ...book, _id, _owner }),
      buyLinks: applyAmazonOverride(book.buyLinks, book.amazonOverrideUrl),
      empfehlungenCount: countMap.get(_id.toString()) ?? 0,
    })),
  };
}
