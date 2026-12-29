import { getServerAccount, type ServerAccount } from "@/lib/server-auth";

export const META_OAUTH_NONCE_COOKIE = "social_meta_oauth_nonce";
export const INSTAGRAM_OAUTH_NONCE_COOKIE = "social_ig_oauth_nonce";

/**
 * Zentrale Zugriffsprüfung für den Social-Media-Planer.
 * Während der Testphase auf ADMIN / SUPERADMIN beschränkt.
 * Für den Rollout an alle User genügt `SOCIAL_PUBLISHER_ACCESS_MODE=all`.
 */
export async function requirePublisherAccess(): Promise<ServerAccount | null> {
  const account = await getServerAccount();
  if (!account) return null;

  if (account.role === "ADMIN" || account.role === "SUPERADMIN") {
    return account;
  }

  if (process.env.SOCIAL_PUBLISHER_ACCESS_MODE?.trim().toLowerCase() === "all") {
    return account;
  }

  const allowedUsersRaw = process.env.SOCIAL_PUBLISHER_ALLOWED_USERS ?? "";
  if (allowedUsersRaw.trim()) {
    const allowed = new Set(
      allowedUsersRaw
        .split(",")
        .map((u) => u.trim().toLowerCase())
        .filter(Boolean),
    );
    if (allowed.has(account.username.toLowerCase())) {
      return account;
    }
  }

  return null;
}

export function getPublicAppBaseUrl(request?: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }

  if (request) {
    try {
      const origin = new URL(request.url).origin;
      if (origin && origin !== "null") {
        return origin.replace(/\/+$/, "");
      }
    } catch {
      // ignore invalid request url
    }
  }

  return "https://bucharena.org";
}
