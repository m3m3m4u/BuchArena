import "server-only";
import { randomUUID } from "node:crypto";
import { ObjectId, type Db } from "mongodb";
import { getServerAccount, getAccountFromToken, type ServerAccount } from "@/lib/server-auth";
import { getUsersCollection, type UserDocument } from "@/lib/mongodb";
import { getSwDatabase } from "./db/client";
import { SW_COLLECTIONS } from "./db/collection-names";
import { creatorSchema, userSchema, type Creator, type User } from "./domain/schemas";
import { resolveSwAccountRoles } from "./domain/access";

export type SwUser = User & {
  bucharenaUserId?: string;
  bucharenaUsername?: string;
};

function toSlugBase(input: string): string {
  const cleaned = input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
  return cleaned || "autor";
}

/** Ensures a matching sw_users document exists for a BuchArena account; creates sw_creators only when approved or admin. */
export async function ensureSwUser(
  db: Db,
  account: Pick<ServerAccount, "username" | "email" | "role" | "userId">,
  sourceProfile?: Partial<Pick<UserDocument, "displayName" | "profileSlug" | "status" | "schreibwerkstattCreator">> & { bio?: string },
): Promise<SwUser> {
  const users = db.collection<SwUser>(SW_COLLECTIONS.users);
  const creators = db.collection<Creator>(SW_COLLECTIONS.creators);

  let baUserId = account.userId;
  let displayName = sourceProfile?.displayName;
  let profileSlug = sourceProfile?.profileSlug;
  let status = sourceProfile?.status;
  let creatorApproved: boolean | undefined = sourceProfile?.schreibwerkstattCreator;
  let bio = sourceProfile?.bio ?? "";

  if (!baUserId || displayName === undefined || sourceProfile?.schreibwerkstattCreator === undefined) {
    const baUsers = await getUsersCollection();
    const baDoc = baUserId && ObjectId.isValid(baUserId)
      ? await baUsers.findOne(
          { _id: new ObjectId(baUserId) },
          { projection: { displayName: 1, profileSlug: 1, status: 1, schreibwerkstattCreator: 1, "profile.ueberMich": 1 } },
        )
      : await baUsers.findOne(
          { username: account.username },
          { projection: { displayName: 1, profileSlug: 1, status: 1, schreibwerkstattCreator: 1, "profile.ueberMich": 1 } },
        );
    if (baDoc) {
      baUserId = baDoc._id.toString();
      if (displayName === undefined) displayName = baDoc.displayName;
      if (profileSlug === undefined) profileSlug = baDoc.profileSlug;
      if (status === undefined) status = baDoc.status;
      if (sourceProfile?.schreibwerkstattCreator === undefined) {
        creatorApproved = Boolean(baDoc.schreibwerkstattCreator);
      }
      if (sourceProfile?.bio === undefined) {
        const rawBio = baDoc.profile?.ueberMich;
        bio = typeof rawBio === "string" ? rawBio : (rawBio?.value ?? "");
      }
    }
  }

  const email = account.email.trim().toLowerCase();
  const desiredName = (displayName?.trim() || account.username).slice(0, 120);
  const now = new Date();

  let existing = baUserId
    ? await users.findOne({ bucharenaUserId: baUserId })
    : null;
  if (!existing) {
    // Only link legacy unlinked sw_users by email to prevent takeover on stale email reuse.
    existing = await users.findOne({ email, bucharenaUserId: { $exists: false } });
  }

  const desiredRoles = resolveSwAccountRoles(account.role, creatorApproved, existing?.roles);

  if (!existing) {
    const id = randomUUID();
    const candidate: SwUser = {
      ...userSchema.parse({
        _id: id,
        email,
        name: desiredName,
        roles: desiredRoles,
        locale: "de",
        createdAt: now,
        updatedAt: now,
      }),
      ...(baUserId ? { bucharenaUserId: baUserId } : {}),
      bucharenaUsername: account.username,
    };
    try {
      await users.insertOne(candidate);
      existing = candidate;
    } catch (error) {
      if (!(error && typeof error === "object" && "code" in error && error.code === 11000)) throw error;
      existing = (baUserId ? await users.findOne({ bucharenaUserId: baUserId }) : null)
        ?? (await users.findOne({ email, bucharenaUserId: { $exists: false } }));
    }
  }

  if (!existing) throw new Error("SW_USER_SYNC_FAILED");

  // Keep roles, name, email, and BuchArena link synchronized (preserve sw-side disabledAt unless BuchArena deactivated).
  const setUpdates: Record<string, unknown> = {
    updatedAt: now,
    bucharenaUsername: account.username,
    ...(baUserId && !existing.bucharenaUserId ? { bucharenaUserId: baUserId } : {}),
  };
  if (existing.name !== desiredName && !existing.bucharenaUsername) setUpdates.name = desiredName;
  if (existing.email !== email) setUpdates.email = email;

  const currentRoleSet = new Set(existing.roles);
  const mergedRoles = resolveSwAccountRoles(account.role, creatorApproved, existing.roles);
  const rolesChanged =
    mergedRoles.length !== currentRoleSet.size || mergedRoles.some((r) => !currentRoleSet.has(r));
  if (rolesChanged) setUpdates.roles = mergedRoles;

  const unsetUpdates: Record<string, ""> = {};
  if (status === "deactivated" && !existing.disabledAt) {
    setUpdates.disabledAt = now;
  }

  if (Object.keys(setUpdates).length > 2 || Object.keys(unsetUpdates).length > 0 || rolesChanged) {
    try {
      await users.updateOne(
        { _id: existing._id },
        {
          $set: setUpdates,
          ...(Object.keys(unsetUpdates).length ? { $unset: unsetUpdates } : {}),
        },
      );
      existing = (await users.findOne({ _id: existing._id })) ?? existing;
    } catch {
      // Non-fatal sync conflict (e.g. concurrent email update); keep validated record.
    }
  }

  // Only approved creators and admins receive a sw_creators profile.
  const canCreateCourses = existing.roles.includes("creator") || existing.roles.includes("admin");
  if (canCreateCourses) {
    const existingCreator = await creators.findOne({ userId: existing._id }, { projection: { _id: 1 } });
    if (!existingCreator) {
      const baseSlug = toSlugBase(profileSlug || account.username);
      let slug = baseSlug;
      const slugTaken = await creators.findOne({ slug }, { projection: { _id: 1 } });
      if (slugTaken) slug = `creator-${existing._id}`;
      const creator = creatorSchema.parse({
        _id: existing._id,
        userId: existing._id,
        slug,
        name: existing.name,
        bio: bio.slice(0, 4000),
        socialLinks: {},
        affiliateCode: existing._id,
        createdAt: now,
        updatedAt: now,
      });
      try {
        await creators.insertOne(creator);
      } catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === 11000) {
          // Retry once with guaranteed-unique UUID slug on slug collision
          const fallbackCreator = { ...creator, slug: `creator-${existing._id}` };
          try {
            await creators.insertOne(fallbackCreator);
          } catch (retryError) {
            if (!(retryError && typeof retryError === "object" && "code" in retryError && retryError.code === 11000)) {
              throw retryError;
            }
          }
        } else {
          throw error;
        }
      }
    }
  }

  return existing;
}

function readAuthTokenFromHeaders(headers?: Headers): string | null {
  if (!headers) return null;
  const cookieHeader = headers.get("cookie") ?? "";
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith("auth_token=")) {
      try {
        return decodeURIComponent(trimmed.slice("auth_token=".length));
      } catch {
        return null;
      }
    }
  }
  return null;
}

export async function currentSwIdentity(requestHeaders?: Headers) {
  const account = requestHeaders
    ? await (() => {
        const token = readAuthTokenFromHeaders(requestHeaders);
        return token ? getAccountFromToken(token) : Promise.resolve(null);
      })()
    : await getServerAccount();

  if (!account) return null;
  const db = await getSwDatabase();
  const user = await ensureSwUser(db, account);
  if (user.disabledAt || user.deletedAt) return null;
  return { principal: user, user, sessionId: `ba:${account.username}`, impersonating: false, expiresAt: null as string | null };
}

export async function currentSwUser(requestHeaders?: Headers): Promise<SwUser | null> {
  const identity = await currentSwIdentity(requestHeaders);
  return identity?.user ?? null;
}

export async function requireSwAdmin(requestHeaders?: Headers) {
  const identity = await currentSwIdentity(requestHeaders);
  if (!identity || !identity.principal.roles.includes("admin")) return null;
  return identity;
}

export { currentSwUser as currentUser, currentSwIdentity as currentIdentity };
