import { cache } from "react";
import { findUserBySlugOrUsername, getUsersCollection, type UserDocument } from "@/lib/mongodb";

export const PROFILE_FIELDS = {
  autor: "profile",
  sprecher: "speakerProfile",
  blogger: "bloggerProfile",
  lektoren: "lektorenProfile",
  testleser: "testleserProfile",
  verlage: "verlageProfile",
} as const;

export type ProfileRole = keyof typeof PROFILE_FIELDS;
type RoleProfile<Role extends ProfileRole> = NonNullable<UserDocument[(typeof PROFILE_FIELDS)[Role]]>;

export function publicProfilePath(role: ProfileRole, user: Pick<UserDocument, "profileSlug" | "username">): string {
  return `/${role}/${encodeURIComponent(user.profileSlug || user.username)}`;
}

export function getActiveProfile<Role extends ProfileRole>(user: UserDocument, role: Role): RoleProfile<Role> | null {
  const profile = user[PROFILE_FIELDS[role]];
  if (user.status === "deactivated" || !profile || profile.deaktiviert) return null;
  return profile as RoleProfile<Role>;
}

export const getPublicProfileUser = cache(async (identifier: string): Promise<UserDocument | null> => {
  const projection = {
    username: 1, profileSlug: 1, displayName: 1, status: 1, isUnclaimed: 1, mergedInto: 1,
    profile: 1, speakerProfile: 1, bloggerProfile: 1, lektorenProfile: 1, testleserProfile: 1, verlageProfile: 1,
  };
  const lookup = async (value: string) => {
    const trimmed = value.trim();
    const user = trimmed ? await findUserBySlugOrUsername(trimmed, projection) : null;
    if (!user?.mergedInto) return user;
    const users = await getUsersCollection();
    return users.findOne({ username: user.mergedInto }, { projection });
  };
  const exact = await lookup(identifier);
  if (exact || !identifier.includes("%")) return exact;

  // Je nach Proxy kann ein älteres Profil noch als kodiertes URL-Segment ankommen.
  let decoded: string;
  try {
    decoded = decodeURIComponent(identifier);
  } catch {
    return null;
  }
  return lookup(decoded);
});

export async function getPublicRoleProfile<Role extends Exclude<ProfileRole, "autor">>(
  identifier: string,
  role: Role,
) {
  const user = await getPublicProfileUser(identifier);
  if (!user) return null;

  const profile = getActiveProfile(user, role);
  if (!profile) return null;

  const image = [profile.profileImage, user.profile?.profileImage]
    .find((field) => field?.visibility === "public" && field.value);
  const publicFields = Object.fromEntries(Object.entries(profile).filter(([, value]) =>
    !value || typeof value !== "object" || !("visibility" in value) || value.visibility === "public",
  )) as Partial<RoleProfile<Role>>;
  return {
    username: user.username,
    displayName: user.displayName || user.profileSlug || user.username,
    profile: publicFields,
    profileImageUrl: image?.value ?? "",
    profileImageCrop: image?.crop,
  };
}
