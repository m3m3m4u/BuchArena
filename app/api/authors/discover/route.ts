import { NextResponse } from "next/server";
import { getBooksCollection, getUsersCollection } from "@/lib/mongodb";
import { getLesezeichenCollection } from "@/lib/lesezeichen";
import { getCatalogSettings, isRegisteredAuthorUser } from "@/lib/catalog-settings";

type AuthorDiscoverItem = {
  username: string;
  displayName: string;
  profileSlug: string;
  profileImageUrl: string;
  profileImageCrop?: { x: number; y: number; zoom: number };
  lastOnline: string | null;
  lesezeichenTotal: number;
  isSelfCreated: boolean;
  isUnclaimed?: boolean;
  books: Array<{
    title: string;
    genre: string;
    ageFrom: number;
    ageTo: number;
  }>;
};

export async function GET() {
  try {
    const [isAuthor, catalogSettings] = await Promise.all([
      isRegisteredAuthorUser(),
      getCatalogSettings(),
    ]);
    const shouldHideUnclaimedAuthors = isAuthor || catalogSettings.hideUnclaimedAuthors;
    const shouldHideUnclaimedBooks = isAuthor || catalogSettings.hideUnclaimedBooks;

    const booksCollection = await getBooksCollection();
    const usersCollection = await getUsersCollection();

    const booksFilter: Record<string, unknown> = {};
    if (shouldHideUnclaimedBooks) {
      booksFilter.isUnclaimed = { $ne: true };
    }

    const books = await booksCollection
      .find(booksFilter, { projection: { ownerUsername: 1, title: 1, genre: 1, ageFrom: 1, ageTo: 1, isUnclaimed: 1 } })
      .toArray();

    const usersFilter: Record<string, unknown> = {
      $or: [{ status: { $exists: false } }, { status: "active" }],
    };
    if (shouldHideUnclaimedAuthors) {
      usersFilter.isUnclaimed = { $ne: true };
    }

    const users = await usersCollection
      .find(
        usersFilter,
        { projection: { username: 1, displayName: 1, profile: 1, lastOnline: 1, speakerProfile: 1, profileSlug: 1, isUnclaimed: 1, source: 1 } }
      )
      .toArray();

    /* Build lookup maps for all active users */
    const profileByUser = new Map<string, { url: string; crop?: { x: number; y: number; zoom: number } }>();
    const lastOnlineByUser = new Map<string, string | null>();

    for (const user of users) {
      const pi = user.profile?.profileImage;
      const profileImageUrl = (!pi?.visibility || pi.visibility === "public") ? (pi?.value ?? "") : "";
      profileByUser.set(user.username, { url: profileImageUrl, crop: pi?.crop });
      lastOnlineByUser.set(user.username, user.lastOnline ? new Date(user.lastOnline).toISOString() : null);
    }

    /* Start with an entry for every active user that has a name filled in */
    const grouped = new Map<string, AuthorDiscoverItem>();
    for (const user of users) {
      // Solange der Name ausgefüllt ist, gilt das Profil als ausgefüllt
      if (!user.profile?.name?.value) continue;
      // Deaktivierte Profile ausblenden
      if (user.profile?.deaktiviert) continue;

      const displayName =
        user.profile.name.visibility === "public" && user.profile.name.value
          ? user.profile.name.value
          : user.displayName
            ? user.displayName
            : user.username;

      const imgData = profileByUser.get(user.username);
      grouped.set(user.username, {
        username: user.username,
        displayName,
        profileSlug: user.profileSlug ?? "",
        profileImageUrl: user.isUnclaimed ? "" : (imgData?.url ?? ""),
        profileImageCrop: imgData?.crop,
        lastOnline: user.isUnclaimed ? null : (lastOnlineByUser.get(user.username) ?? null),
        lesezeichenTotal: 0,
        isSelfCreated: user.source !== "imported" && user.isUnclaimed !== true,
        isUnclaimed: Boolean(user.isUnclaimed),
        books: [],
      });
    }

    /* Attach books to their owners */
    for (const book of books) {
      const entry = grouped.get(book.ownerUsername);
      if (!entry) continue;
      entry.books.push({
        title: book.title,
        genre: book.genre,
        ageFrom: book.ageFrom,
        ageTo: book.ageTo,
      });
    }

    const authorsRaw = [...grouped.values()];

    const lzCol = await getLesezeichenCollection();
    const lzDocs = await lzCol
      .find({ username: { $in: authorsRaw.map((a) => a.username) } }, { projection: { username: 1, total: 1 } })
      .toArray();
    const lzMap = new Map(lzDocs.map((l) => [l.username, l.total ?? 0]));
    const authors = authorsRaw.map((a) => ({ ...a, lesezeichenTotal: lzMap.get(a.username) ?? 0 }));
    authors.sort((a, b) => Number(b.isSelfCreated) - Number(a.isSelfCreated));

    return NextResponse.json({ authors });
  } catch {
    return NextResponse.json(
      { message: "Autoren konnten nicht geladen werden." },
      { status: 500 }
    );
  }
}
