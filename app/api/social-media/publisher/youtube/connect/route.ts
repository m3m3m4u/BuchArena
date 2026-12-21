import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getPublicAppBaseUrl, requirePublisherAccess } from "@/lib/social-publisher-auth";
import { createOAuthStateToken } from "@/lib/social-publisher-crypto";
import { youtubeAuthUrl, youtubeCallback, youtubeNonce } from "@/lib/social-publisher-youtube";

export async function GET(request: Request) {
  const account = await requirePublisherAccess();
  if (!account) return NextResponse.json({ message: "Kein Zugriff." }, { status: 403 });
  const base = getPublicAppBaseUrl(request);
  const nonce = randomBytes(24).toString("hex");
  const state = createOAuthStateToken({ username: account.username, userId: account.userId, nonce });
  const url = youtubeAuthUrl(state, base + youtubeCallback);
  if (!url) {
    const back = new URL("/social-media/planer?platform=youtube&tab=accounts", base);
    back.searchParams.set("error", "Die Google-App für YouTube ist noch nicht eingerichtet.");
    return NextResponse.redirect(back);
  }
  const response = NextResponse.redirect(url);
  response.cookies.set(youtubeNonce, nonce, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 900, path: youtubeCallback,
  });
  return response;
}
