import { findUserBySlugOrUsername, getBooksCollection } from "@/lib/mongodb";
import { createDefaultProfile, type ProfileData } from "@/lib/profile";

export type AuthorBookDto = {
  id: string;
  title: string;
  subtitle?: string;
  genre: string;
  ageFrom: number;
  ageTo: number;
  coverImageUrl?: string;
};

export type AuthorDetailData = {
  username: string;
  displayName?: string;
  isUnclaimed?: boolean;
  profile: ProfileData;
  books: AuthorBookDto[];
};

export async function getPublicAuthorDetail(
  username: string,
): Promise<AuthorDetailData | null> {
  const trimmed = username.trim();
  if (!trimmed) {
    return null;
  }

  const user = await findUserBySlugOrUsername(trimmed, {
    username: 1,
    status: 1,
    profile: 1,
    isUnclaimed: 1,
    displayName: 1,
  });

  if (!user || user.status === "deactivated" || user.profile?.deaktiviert) {
    return null;
  }

  const books = await getBooksCollection();
  const rawBooks = await books
    .find(
      { ownerUsername: user.username },
      {
        projection: {
          _id: 1,
          title: 1,
          subtitle: 1,
          genre: 1,
          ageFrom: 1,
          ageTo: 1,
          coverImageUrl: 1,
        },
      },
    )
    .sort({ createdAt: -1 })
    .toArray();

  const authorBooks: AuthorBookDto[] = rawBooks.map((b) => ({
    id: b._id.toString(),
    title: b.title,
    subtitle: b.subtitle ?? "",
    genre: b.genre,
    ageFrom: b.ageFrom,
    ageTo: b.ageTo,
    coverImageUrl: b.coverImageUrl,
  }));

  const defaultProfile = createDefaultProfile();
  const mergedProfile: ProfileData = {
    ...defaultProfile,
    ...(user.profile ?? {}),
  };

  if (user.isUnclaimed && mergedProfile.profileImage) {
    mergedProfile.profileImage = {
      ...mergedProfile.profileImage,
      value: "",
    };
  }

  return {
    username: user.username,
    displayName: user.displayName || user.profile?.name?.value || user.username,
    isUnclaimed: Boolean(user.isUnclaimed),
    profile: mergedProfile,
    books: authorBooks,
  };
}
