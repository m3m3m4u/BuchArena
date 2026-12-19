import type { Role } from "./schemas";

/** Must be created from a verified server session, never from request body roles. */
export interface Actor { userId: string; roles: readonly Role[] }
export type Permission = "learn" | "course:create" | "course:edit" | "creator:edit" | "platform:manage";
const permissions: readonly string[] = ["learn", "course:create", "course:edit", "creator:edit", "platform:manage"];

export function resolveSwAccountRoles(
  accountRole: "USER" | "ADMIN" | "SUPERADMIN",
  creatorApproved: boolean | undefined,
  existingRoles?: readonly Role[],
): Role[] {
  if (accountRole === "ADMIN" || accountRole === "SUPERADMIN") {
    return ["user", "creator", "admin"];
  }
  if (creatorApproved !== undefined) {
    return creatorApproved ? ["user", "creator"] : ["user"];
  }
  return existingRoles?.includes("creator") ? ["user", "creator"] : ["user"];
}

export function hasPermission(actor: Actor | null, permission: Permission, ownerUserId?: string): boolean {
  if (!actor?.userId || !permissions.includes(permission)) return false;
  if (actor.roles.includes("admin")) return true;
  if (permission === "learn") return actor.roles.some((role) => role === "user" || role === "creator");
  if (permission === "platform:manage") return false;
  if (!actor.roles.includes("creator")) return false;
  if (permission === "course:create") return true;
  if (permission === "course:edit" || permission === "creator:edit") {
    return Boolean(ownerUserId) && ownerUserId === actor.userId;
  }
  return false;
}
