import type { MetadataRoute } from "next";
import { getBooksCollection, getUsersCollection, type UserDocument } from "@/lib/mongodb";
import { getBlogCollection } from "@/lib/blog";
import { getActiveProfile, PROFILE_FIELDS, publicProfilePath, type ProfileRole } from "@/lib/public-profile";

export const dynamic = "force-dynamic";

const BASE_URL = "https://bucharena.org";
const STATIC_PATHS = [
  "/", "/buecher", "/autoren", "/blog", "/kalender", "/blogger", "/sprecher", "/lektoren",
  "/testleser", "/verlage", "/diskussionen", "/buchempfehlung", "/tauschboerse",
  "/podcast", "/news", "/quiz", "/schnipsel", "/social-media", "/info",
  "/impressum", "/nutzungsbedingungen",
];
const PROFILE_ROLES = Object.keys(PROFILE_FIELDS) as ProfileRole[];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [books, users, blog] = await Promise.all([
    getBooksCollection(),
    getUsersCollection(),
    getBlogCollection(),
  ]);

  const [bookDocs, userDocs, blogDocs] = await Promise.all([
    books.find({}, { projection: { _id: 1, createdAt: 1, ownerUsername: 1 } }).toArray(),
    users.find({}, { projection: {
      username: 1, profileSlug: 1, status: 1,
      "profile.name": 1, "profile.deaktiviert": 1,
      "speakerProfile.deaktiviert": 1, "speakerProfile.name": 1,
      "bloggerProfile.deaktiviert": 1, "bloggerProfile.name": 1,
      "lektorenProfile.deaktiviert": 1, "lektorenProfile.name": 1,
      "testleserProfile.deaktiviert": 1, "testleserProfile.name": 1,
      "verlageProfile.deaktiviert": 1, "verlageProfile.name": 1,
    } }).toArray(),
    blog.find({ status: "approved" }, { projection: { _id: 1, createdAt: 1, updatedAt: 1 } }).toArray(),
  ]);

  const usersByName = new Map<string, UserDocument>(userDocs.map((user) => [user.username, user]));
  const slugs = new Set(userDocs.map((user) => user.profileSlug).filter(Boolean));
  const ownerNames = new Set(bookDocs.map((book) => book.ownerUsername));

  const profiles: MetadataRoute.Sitemap = userDocs.flatMap((user) => {
    // Die Auflösung bevorzugt Profil-Slugs gegenüber gleichlautenden Benutzernamen.
    if (!user.username || (!user.profileSlug && slugs.has(user.username))) return [];

    return PROFILE_ROLES.flatMap((role) => {
      const profile = getActiveProfile(user, role);
      if (!profile) return [];
      const name = profile.name?.value;
      if (role === "autor" && !(typeof name === "string" && name.trim()) && !ownerNames.has(user.username)) return [];
      return [{ url: BASE_URL + publicProfilePath(role, user) }];
    });
  });

  return [
    ...STATIC_PATHS.map((path) => ({ url: path === "/" ? BASE_URL : BASE_URL + path })),
    ...bookDocs.flatMap((book) => {
      const owner = usersByName.get(book.ownerUsername);
      if (owner?.status === "deactivated" || owner?.profile?.deaktiviert) return [];
      return [{ url: `${BASE_URL}/buch/${book._id}`, lastModified: book.createdAt }];
    }),
    ...blogDocs.map((post) => ({
      url: `${BASE_URL}/blog/${post._id}`,
      lastModified: post.updatedAt ?? post.createdAt,
    })),
    ...profiles,
  ];
}
