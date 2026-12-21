import { NextRequest, NextResponse } from "next/server";
import { getPublicAppBaseUrl, requirePublisherAccess } from "@/lib/social-publisher-auth";
import { encryptSecret, verifyOAuthStateToken } from "@/lib/social-publisher-crypto";
import { getSocialAccountsCollection } from "@/lib/social-publisher-db";
import { connectYouTube, youtubeCallback, youtubeNonce, youtubeScopes } from "@/lib/social-publisher-youtube";

export async function GET(request: NextRequest) {
  const base = getPublicAppBaseUrl(request);
  function back(error?: string) {
    const target = new URL("/social-media/planer?platform=youtube&tab=accounts", base);
    if (error) target.searchParams.set("error", error);
    else target.searchParams.set("connected", "1 Kanal");
    const response = NextResponse.redirect(target);
    response.cookies.set(youtubeNonce, "", { path: youtubeCallback, maxAge: 0 });
    return response;
  }
  const account = await requirePublisherAccess();
  const params = request.nextUrl.searchParams;
  const state = verifyOAuthStateToken(params.get("state") ?? "");
  if (!account || !state || state.username !== account.username || state.userId !== account.userId ||
      state.nonce !== request.cookies.get(youtubeNonce)?.value) return back("Ungültige oder abgelaufene Anmeldung.");
  const code = params.get("code");
  if (!code || params.has("error")) return back("Google-Anmeldung abgebrochen.");
  try {
    const channel = await connectYouTube(code, base + youtubeCallback);
    const accounts = await getSocialAccountsCollection();
    const now = new Date();
    await accounts.updateOne(
      { ownerUsername: account.username, platform: "youtube", externalAccountId: channel.id },
      {
        $set: {
          username: channel.name, displayName: channel.name, authProvider: "google",
          encryptedAccessToken: encryptSecret(channel.refreshToken), scopes: youtubeScopes,
          status: "active", lastError: null, updatedAt: now,
        },
        $setOnInsert: { createdAt: now },
      },
      { upsert: true },
    );
    return back();
  } catch {
    return back("YouTube-Verbindung fehlgeschlagen. Bitte einen Kanal wählen und beide Berechtigungen erteilen.");
  }
}
