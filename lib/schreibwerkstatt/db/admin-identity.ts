import { randomUUID } from "node:crypto";
import type { Db } from "mongodb";
import { AdminError } from "../domain/admin";
import { userSchema, type User } from "../domain/schemas";
import { SW_COLLECTIONS } from "./collection-names";

export type AdminIdentity = {
  principal: User;
  sessionId: string;
  user: User | null;
  impersonating: boolean;
  expiresAt: string | null;
};

export function authorizeAdmin(identity: AdminIdentity | null) {
  if (!identity) throw new AdminError(401);
  if (identity.principal.disabledAt || !identity.principal.roles.includes("admin")) throw new AdminError(403);
  return identity.principal;
}

export async function adminTarget(db: Db, id: string): Promise<User> {
  const existing = await db.collection<User>(SW_COLLECTIONS.users).findOne({ _id: id });
  if (!existing) throw new AdminError(404);
  return userSchema.parse(existing);
}

export async function auditAdmin(
  db: Db,
  adminId: string,
  action: string,
  targetId: string,
  reason: string,
  details: Record<string, unknown> = {},
) {
  await db.collection<{ _id: string; adminId: string; action: string; targetId: string; reason: string; createdAt: Date }>(
    SW_COLLECTIONS.adminAudit,
  ).insertOne({
    _id: randomUUID(),
    adminId,
    action,
    targetId,
    reason,
    ...details,
    createdAt: new Date(),
  });
}
