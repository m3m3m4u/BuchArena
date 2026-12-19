import type { MetadataRoute } from "next";
import { getBooksCollection, getUsersCollection, type UserDocument } from "@/lib/mongodb";
import { getBlogCollection } from "@/lib/blog";
import { bookGenrePath } from "@/lib/book-catalog-path";
import {
  GENRE_OPTIONS,
  genreToSlug,
  isCanonicalGenre,
  isGenreSeoEligible,
  normalizeGenre,
  parseGenres,
  type Genre,
} from "@/lib/genres";
import { getActiveProfile, PROFILE_FIELDS, publicProfilePath, type ProfileRole } from "@/lib/public-profile";
import { getCatalogIndex } from "@/lib/schreibwerkstatt/catalog";

export const dynamic = "force-dynamic";

const BASE_URL = "https://bucharena.org";
const MIN_BOOK_DESCRIPTION_LENGTH = 50;
const MIN_AUTHOR_BIO_LENGTH = 50;
const STATIC_PATHS = [
  "/", "/buecher", "/autoren", "/blog", "/kalender", "/blogger", "/sprecher", "/lektoren",
  "/testleser", "/verlage", "/diskussionen", "/buchempfehlung", "/tauschboerse",
  "/podcast", "/news", "/quiz", "/schnipsel", "/social-media", "/info", "/schreibwerkstatt",
];
const PROFILE_ROLES = Object.keys(PROFILE_FIELDS) as ProfileRole[];

function publicFieldText(field?: { value?: string; visibility?: string } | null): string {
  return field?.visibility === "public" && typeof field.value === "string"
    ? field.value.trim()
    : "";
}

function hasPublicText(value?: string | null): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

function isProfileSitemapEligible(
  user: UserDocument,
  role: ProfileRole,
  hasActiveBook: boolean,
): boolean {
  switch (role) {
    case "autor": {
      const profile = getActiveProfile(user, "autor");
      if (!profile) return false;
      return (
        hasActiveBook ||
        (publicFieldText(profile.name).length > 0 &&
          publicFieldText(profile.ueberMich).length >= MIN_AUTHOR_BIO_LENGTH)
      );
    }
    case "sprecher": {
      const profile = getActiveProfile(user, "sprecher");
      if (!profile || publicFieldText(profile.name).length === 0) return false;
      return (
        publicFieldText(profile.ueberMich).length > 0 ||
        publicFieldText(profile.motto).length > 0 ||
        publicFieldText(profile.webseite).length > 0 ||
        (Array.isArray(profile.sprechproben) && profile.sprechproben.length > 0)
      );
    }
    case "blogger": {
      const profile = getActiveProfile(user, "blogger");
      if (!profile || publicFieldText(profile.name).length === 0) return false;
      return (
        publicFieldText(profile.beschreibung).length > 0 ||
        publicFieldText(profile.motto).length > 0 ||
        hasPublicText(profile.genres)
      );
    }
    case "lektoren": {
      const profile = getActiveProfile(user, "lektoren");
      if (!profile || publicFieldText(profile.name).length === 0) return false;
      return hasPublicText(profile.zuMir) || hasPublicText(profile.motto);
    }
    case "testleser": {
      const profile = getActiveProfile(user, "testleser");
      if (!profile || publicFieldText(profile.name).length === 0) return false;
      return (
        hasPublicText(profile.zuMir) ||
        hasPublicText(profile.genres) ||
        hasPublicText(profile.rezensionsLinks)
      );
    }
    case "verlage": {
      const profile = getActiveProfile(user, "verlage");
      if (!profile || publicFieldText(profile.name).length === 0) return false;
      return (
        hasPublicText(profile.beschreibung) ||
        hasPublicText(profile.motto) ||
        hasPublicText(profile.voraussetzungen)
      );
    }
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [books, users, blog, swIndex] = await Promise.all([
    getBooksCollection(),
    getUsersCollection(),
    getBlogCollection(),
    getCatalogIndex().catch(() => ({ courses: [] as string[], creators: [] as string[] })),
  ]);

  const [bookDocs, userDocs, blogDocs] = await Promise.all([
    books.find({}, { projection: { _id: 1, createdAt: 1, ownerUsername: 1, genre: 1, description: 1 } }).toArray(),
    users.find({}, { projection: {
      username: 1, profileSlug: 1, status: 1, mergedInto: 1,
      "profile.deaktiviert": 1, "profile.name": 1, "profile.ueberMich": 1,
      "speakerProfile.deaktiviert": 1, "speakerProfile.name": 1, "speakerProfile.ueberMich": 1, "speakerProfile.motto": 1, "speakerProfile.webseite": 1, "speakerProfile.sprechproben": 1,
      "bloggerProfile.deaktiviert": 1, "bloggerProfile.name": 1, "bloggerProfile.beschreibung": 1, "bloggerProfile.motto": 1, "bloggerProfile.genres": 1,
      "lektorenProfile.deaktiviert": 1, "lektorenProfile.name": 1, "lektorenProfile.zuMir": 1, "lektorenProfile.motto": 1,
      "testleserProfile.deaktiviert": 1, "testleserProfile.name": 1, "testleserProfile.zuMir": 1, "testleserProfile.genres": 1, "testleserProfile.rezensionsLinks": 1,
      "verlageProfile.deaktiviert": 1, "verlageProfile.name": 1, "verlageProfile.beschreibung": 1, "verlageProfile.motto": 1, "verlageProfile.voraussetzungen": 1,
    } }).toArray(),
    blog.find({ status: "approved" }, { projection: { _id: 1, createdAt: 1, updatedAt: 1 } }).toArray(),
  ]);

  const usersByName = new Map<string, UserDocument>(userDocs.map((user) => [user.username, user]));
  const slugs = new Set(userDocs.map((user) => user.profileSlug).filter(Boolean));

  const genreCounts = new Map<Genre, number>();
  const activeOwnerNames = new Set<string>();
  const bookEntries: MetadataRoute.Sitemap = bookDocs.flatMap((book) => {
    const owner = usersByName.get(book.ownerUsername);
    if (owner?.status === "deactivated" || owner?.profile?.deaktiviert) return [];

    activeOwnerNames.add(book.ownerUsername);

    const uniqueGenres = new Set<Genre>();
    for (const token of parseGenres(book.genre)) {
      const normalized = normalizeGenre(token);
      if (isCanonicalGenre(normalized)) {
        uniqueGenres.add(normalized);
      }
    }
    for (const genre of uniqueGenres) {
      genreCounts.set(genre, (genreCounts.get(genre) ?? 0) + 1);
    }

    if (typeof book.description !== "string" || book.description.trim().length < MIN_BOOK_DESCRIPTION_LENGTH) {
      return [];
    }

    return [{ url: `${BASE_URL}/buch/${book._id}`, lastModified: book.createdAt }];
  });

  const profiles: MetadataRoute.Sitemap = userDocs.flatMap((user) => {
    // Die Auflösung bevorzugt Profil-Slugs gegenüber gleichlautenden Benutzernamen.
    if (!user.username || user.mergedInto || (!user.profileSlug && slugs.has(user.username))) return [];

    const hasActiveBook = activeOwnerNames.has(user.username);
    return PROFILE_ROLES.flatMap((role) => {
      if (!isProfileSitemapEligible(user, role, hasActiveBook)) return [];
      return [{ url: BASE_URL + publicProfilePath(role, user) }];
    });
  });

  const genrePages: MetadataRoute.Sitemap = GENRE_OPTIONS.flatMap((genre) => {
    const count = genreCounts.get(genre) ?? 0;
    if (!isGenreSeoEligible(genre, count)) return [];
    return [{ url: BASE_URL + bookGenrePath(genreToSlug(genre)) }];
  });

  return [
    ...STATIC_PATHS.map((path) => ({ url: path === "/" ? BASE_URL : BASE_URL + path })),
    ...genrePages,
    ...bookEntries,
    ...blogDocs.map((post) => ({
      url: `${BASE_URL}/blog/${post._id}`,
      lastModified: post.updatedAt ?? post.createdAt,
    })),
    ...profiles,
    ...swIndex.courses.map((slug) => ({
      url: `${BASE_URL}/schreibwerkstatt/kurse/${encodeURIComponent(slug)}`,
    })),
    ...swIndex.creators.map((slug) => ({
      url: `${BASE_URL}/schreibwerkstatt/creator/${encodeURIComponent(slug)}`,
    })),
  ];
}
