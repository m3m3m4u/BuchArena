import { NextRequest, NextResponse } from "next/server";
import { getPublicAppBaseUrl, requirePublisherAccess } from "@/lib/social-publisher-auth";
import { encryptSecret, verifyOAuthStateToken } from "@/lib/social-publisher-crypto";
import { connectYouTube, saveYouTubeChannel, youtubeCallback, youtubeNonce, youtubePendingSelection } from "@/lib/social-publisher-youtube";

export async function GET(request: NextRequest) {
  const base = getPublicAppBaseUrl(request);
  function back(error?: string) {
    const target = new URL("/social-media/planer?platform=youtube&tab=accounts", base);
    if (error) target.searchParams.set("error", error);
    else target.searchParams.set("connected", "Kanal");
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
    const result = await connectYouTube(code, base + youtubeCallback);
    if (result.channels.length === 1) {
      await saveYouTubeChannel(account.username, result.refreshToken, result.channels[0]);
      return back();
    }
    const response = NextResponse.redirect(new URL(`/social-media/planer?platform=youtube&tab=accounts&chooseYoutube=${encodeURIComponent(JSON.stringify(result.channels))}`, base));
    response.cookies.set(youtubePendingSelection, encryptSecret(JSON.stringify({ username: account.username, userId: account.userId, refreshToken: result.refreshToken, channels: result.channels, expiresAt: Date.now() + 10 * 60_000 })), {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 600, path: "/api/social-media/publisher/youtube/select",
    });
    response.cookies.set(youtubeNonce, "", { path: youtubeCallback, maxAge: 0 });
    return response;
  } catch {
    return back("YouTube-Verbindung fehlgeschlagen. Bitte einen Kanal wählen und beide Berechtigungen erteilen.");
  }
}
