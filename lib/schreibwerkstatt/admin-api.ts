import "server-only";
import { currentIdentity } from "./auth";
import { authorizeAdmin } from "./db/admin-identity";
import { AdminError } from "@/lib/schreibwerkstatt/domain/admin";

export async function requireAdmin(request: Request) {
  const identity = await currentIdentity(request.headers);
  authorizeAdmin(identity);
  if (!identity) throw new AdminError(401);
  return identity;
}
