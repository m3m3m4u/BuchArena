import { ObjectId } from "mongodb";
import { cache } from "react";
import { applyAmazonOverride } from "@/lib/books";
import { getBooksCollection, getUsersCollection } from "@/lib/mongodb";
import { createDefaultProfile } from "@/lib/profile";

export type BookExcerptDto = {
  id: string;
  type: "text" | "mp3";
  title: string;
  content?: string;
  fileUrl?: string;
  createdAt: string;
};

export type BookDetailDto = {
  id: string;
  ownerUsername: string;
  coverImageUrl: string;
  title: string;
  subtitle?: string;
  publicationYear: number;
  genre: string;
  ageFrom: number;
  ageTo: number;
  publisher: string;
  isbn: string;
  pageCount: number;
  language: string;
  description: string;
  buyLinks: string[];
  presentationVideoUrl: string;
  presentationVideoInternal: boolean;
  excerpts: BookExcerptDto[];
  isUnclaimed?: boolean;
  createdAt: string;
};

export type AuthorInfoDto = {
  username: string;
  name: string;
  imageUrl: string;
  isUnclaimed?: boolean;
  profileSlug?: string;
};

export type CoAuthorInfoDto = {
  username: string;
  name: string;
  imageUrl: string;
  profileSlug?: string;
};

export type AuthorBookSummaryDto = {
  id: string;
  title: string;
  genre: string;
};

export type PublicBookDetailData = {
  book: BookDetailDto;
  author: AuthorInfoDto;
  coAuthors: CoAuthorInfoDto[];
  authorBooks: AuthorBookSummaryDto[];
};

export const getPublicBookRecord = cache(async (id: string) => {
  if (!id || !ObjectId.isValid(id)) {
    return null;
  }

  const books = await getBooksCollection();
  const book = await books.findOne({ _id: new ObjectId(id) });
  if (!book) {
    return null;
  }

  const users = await getUsersCollection();
  const user = await users.findOne(
    { username: book.ownerUsername },
    { projection: { profile: 1, status: 1, isUnclaimed: 1, displayName: 1, profileSlug: 1 } },
  );

  if (user?.status === "deactivated" || user?.profile?.deaktiviert) {
    return null;
  }
  return { book, user };
});

export async function getPublicBookDetail(id: string): Promise<PublicBookDetailData | null> {
  const record = await getPublicBookRecord(id);
  if (!record) return null;

  const { book, user } = record;

  const profile = user?.profile ?? createDefaultProfile();
  const authorImageUrl =
    !user?.isUnclaimed && profile.profileImage?.visibility === "public"
      ? profile.profileImage.value
      : "";
  const authorName =
    (profile.name?.visibility === "public" ? profile.name.value : "") || user?.displayName || "";

  const confirmedCoAuthors = (book.coAuthors ?? []).filter(
    (c) => c.status === "confirmed",
  );
  let coAuthorInfos: CoAuthorInfoDto[] = [];
  if (confirmedCoAuthors.length > 0) {
    const users = await getUsersCollection();
    const caUsernames = confirmedCoAuthors.map((c) => c.username);
    const caUsers = await users
      .find(
        { username: { $in: caUsernames } },
        { projection: { username: 1, profile: 1, displayName: 1, profileSlug: 1 } },
      )
      .toArray();
    const caMap = new Map(caUsers.map((u) => [u.username, u]));
    coAuthorInfos = confirmedCoAuthors.map((ca) => {
      const caUser = caMap.get(ca.username);
      const caProfile = caUser?.profile ?? createDefaultProfile();
      return {
        username: ca.username,
        name: (caProfile.name?.visibility === "public" ? caProfile.name.value : "") || caUser?.displayName || "",
        profileSlug: caUser?.profileSlug,
        imageUrl:
          caProfile.profileImage?.visibility === "public"
            ? (caProfile.profileImage.value ?? "")
            : "",
      };
    });
  }

  const books = await getBooksCollection();
  const otherBooks = await books
    .find(
      { _id: { $ne: book._id }, ownerUsername: book.ownerUsername },
      { projection: { _id: 1, title: 1, genre: 1 } },
    )
    .sort({ createdAt: -1 })
    .toArray();

  const serializedExcerpts: BookExcerptDto[] = (book.excerpts ?? []).map((ex) => ({
    id: ex.id,
    type: ex.type,
    title: ex.title,
    ...(ex.content !== undefined ? { content: ex.content } : {}),
    ...(ex.fileUrl !== undefined ? { fileUrl: ex.fileUrl } : {}),
    createdAt:
      ex.createdAt instanceof Date
        ? ex.createdAt.toISOString()
        : String(ex.createdAt ?? ""),
  }));

  return {
    book: {
      id: book._id.toString(),
      ownerUsername: book.ownerUsername,
      coverImageUrl: book.coverImageUrl,
      title: book.title,
      subtitle: book.subtitle ?? "",
      publicationYear: book.publicationYear,
      genre: book.genre,
      ageFrom: book.ageFrom,
      ageTo: book.ageTo,
      publisher: book.publisher ?? "",
      isbn: book.isbn ?? "",
      pageCount: book.pageCount ?? 0,
      language: book.language ?? "",
      description: book.description,
      buyLinks: applyAmazonOverride(
        Array.isArray(book.buyLinks) && book.buyLinks.length > 0
          ? book.buyLinks
          : book.amazonAffiliateUrl
            ? [book.amazonAffiliateUrl]
            : [],
        book.amazonOverrideUrl,
      ),
      presentationVideoUrl: book.presentationVideoUrl,
      presentationVideoInternal: Boolean(book.presentationVideoInternal),
      excerpts: serializedExcerpts,
      isUnclaimed: Boolean(book.isUnclaimed),
      createdAt:
        book.createdAt instanceof Date
          ? book.createdAt.toISOString()
          : String(book.createdAt ?? ""),
    },
    author: {
      username: book.ownerUsername,
      name: authorName,
      imageUrl: authorImageUrl,
      isUnclaimed: Boolean(user?.isUnclaimed),
      profileSlug: user?.profileSlug,
    },
    coAuthors: coAuthorInfos,
    authorBooks: otherBooks.map((b) => ({
      id: b._id.toString(),
      title: b.title,
      genre: b.genre,
    })),
  };
}
