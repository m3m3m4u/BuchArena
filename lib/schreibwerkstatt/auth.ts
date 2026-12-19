import "server-only";
import { randomUUID } from "node:crypto";
import { ObjectId, type Db } from "mongodb";
import { getServerAccount, getAccountFromToken, type ServerAccount } from "@/lib/server-auth";
import { getUsersCollection, type UserDocument } from "@/lib/mongodb";
import { getSwDatabase } from "./db/client";
import { SW_COLLECTIONS } from "./db/collection-names";
import { creatorSchema, userSchema, type Creator, type Role, type User } from "./domain/schemas";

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

function rolesForAccount(role: ServerAccount["role"]): Role[] {
  const roles: Role[] = ["user", "creator"];
  if (role === "ADMIN" || role === "SUPERADMIN") roles.push("admin");
  return roles;
}

/** Ensures a matching sw_users and sw_creators document exists for a BuchArena account. */
export async function ensureSwUser(
  db: Db,
  account: Pick<ServerAccount, "username" | "email" | "role" | "userId">,
  sourceProfile?: Partial<Pick<UserDocument, "displayName" | "profileSlug" | "status">> & { bio?: string },
): Promise<SwUser> {
  const users = db.collection<SwUser>(SW_COLLECTIONS.users);
  const creators = db.collection<Creator>(SW_COLLECTIONS.creators);

  let baUserId = account.userId;
  let displayName = sourceProfile?.displayName;
  let profileSlug = sourceProfile?.profileSlug;
  let status = sourceProfile?.status;
  let bio = sourceProfile?.bio ?? "";

  if (!baUserId || displayName === undefined) {
    const baUsers = await getUsersCollection();
    const baDoc = baUserId && ObjectId.isValid(baUserId)
      ? await baUsers.findOne(
          { _id: new ObjectId(baUserId) },
          { projection: { displayName: 1, profileSlug: 1, status: 1, "profile.ueberMich": 1 } },
        )
      : await baUsers.findOne(
          { username: account.username },
          { projection: { displayName: 1, profileSlug: 1, status: 1, "profile.ueberMich": 1 } },
        );
    if (baDoc) {
      baUserId = baDoc._id.toString();
      displayName = baDoc.displayName;
      profileSlug = baDoc.profileSlug;
      status = baDoc.status;
      const rawBio = baDoc.profile?.ueberMich;
      bio = typeof rawBio === "string" ? rawBio : (rawBio?.value ?? "");
    }
  }

  const email = account.email.trim().toLowerCase();
  const desiredName = (displayName?.trim() || account.username).slice(0, 120);
  const desiredRoles = rolesForAccount(account.role);
  const now = new Date();

  let existing = baUserId
    ? await users.findOne({ bucharenaUserId: baUserId })
    : null;
  if (!existing) {
    existing = await users.findOne({ email });
  }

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
        ?? (await users.findOne({ email }));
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
  const nextRoles: Role[] = desiredRoles.filter((r) => r !== "admin");
  if (desiredRoles.includes("admin")) nextRoles.push("admin");
  // Avoid dropping any manually granted sw_users role except syncing admin down only if BuchArena demoted
  const mergedRoles = Array.from(new Set<Role>([...nextRoles]));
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

  // Every BuchArena member may immediately create & publish courses in Schreibwerkstatt.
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
      if (!(error && typeof error === "object" && "code" in error && error.code === 11000)) {
        // Retry once with guaranteed-unique UUID slug
        const fallbackCreator = { ...creator, slug: `creator-${existing._id}` };
        try {
          await creators.insertOne(fallbackCreator);
        } catch (retryError) {
          if (!(retryError && typeof retryError === "object" && "code" in retryError && retryError.code === 11000)) {
            throw retryError;
          }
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
      return decodeURIComponent(trimmed.slice("auth_token=".length));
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
