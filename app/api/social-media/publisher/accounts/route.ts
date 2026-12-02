import { NextResponse } from "next/server";
import { requirePublisherAccess } from "@/lib/social-publisher-auth";
import { decryptSecret } from "@/lib/social-publisher-crypto";
import { getSocialAccountsCollection } from "@/lib/social-publisher-db";
import { fetchInstagramQuota } from "@/lib/social-publisher-meta";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const account = await requirePublisherAccess();
  if (!account) {
    return NextResponse.json({ message: "Kein Zugriff." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const withQuota = searchParams.get("withQuota") === "1";

  const col = await getSocialAccountsCollection();
  const docs = await col
    .find({ ownerUsername: account.username })
    .sort({ createdAt: -1 })
    .toArray();

  const accounts = await Promise.all(
    docs.map(async (doc) => {
      const authProvider = doc.authProvider ?? "facebook_login";
      let quota: { quotaUsage?: number; quotaTotal?: number } | null = null;
      if (withQuota && doc.platform === "instagram" && doc.status === "active") {
        try {
          const token = decryptSecret(doc.encryptedAccessToken);
          quota = await fetchInstagramQuota(
            doc.externalAccountId,
            token,
            authProvider === "instagram_login" ? "instagram" : "facebook",
          );
        } catch {
          quota = null;
        }
      }

      return {
        id: doc._id!.toString(),
        platform: doc.platform,
        authProvider,
        accountType: doc.accountType ?? null,
        externalAccountId: doc.externalAccountId,
        username: doc.username,
        displayName: doc.displayName ?? doc.username,
        profilePictureUrl: doc.profilePictureUrl ?? null,
        linkedPageId: doc.linkedPageId ?? null,
        linkedPageName: doc.linkedPageName ?? null,
        tokenExpiresAt: doc.tokenExpiresAt ?? null,
        scopes: doc.scopes,
        status: doc.status,
        lastError: doc.lastError ?? null,
        createdAt: doc.createdAt,
        updatedAt: doc.updatedAt,
        quota,
      };
    }),
  );

  return NextResponse.json({ accounts });
}
