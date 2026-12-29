import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getPublicAppBaseUrl, INSTAGRAM_OAUTH_NONCE_COOKIE, requirePublisherAccess } from "@/lib/social-publisher-auth";
import { createOAuthStateToken } from "@/lib/social-publisher-crypto";
import {
  buildInstagramOAuthUrl,
  isInstagramLoginConfigured,
  isMetaUnifiedLoginConfigured,
  redactOAuthUrlForLog,
} from "@/lib/social-publisher-meta";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const account = await requirePublisherAccess();
  if (!account) {
    return NextResponse.json({ message: "Kein Zugriff." }, { status: 403 });
  }

  const baseUrl = getPublicAppBaseUrl(request);

  // Wenn Unified Login (META_CONFIG_ID) konfiguriert ist, immer über facebook.com/dialog/oauth leiten!
  if (isMetaUnifiedLoginConfigured()) {
    return NextResponse.redirect(new URL("/api/social-media/publisher/meta/connect", baseUrl));
  }

  if (!isInstagramLoginConfigured()) {
    const redirectBack = new URL("/social-media/planer", baseUrl);
    redirectBack.searchParams.set("tab", "accounts");
    redirectBack.searchParams.set(
      "error",
      "META_APP_ID / META_APP_SECRET / META_CONFIG_ID (oder INSTAGRAM_APP_ID) ist noch nicht konfiguriert.",
    );
    return NextResponse.redirect(redirectBack);
  }

  const nonce = randomBytes(16).toString("hex");
  const state = createOAuthStateToken({
    username: account.username,
    userId: account.userId,
    nonce,
  });
  const redirectUri = `${baseUrl}/api/social-media/publisher/instagram/callback`;
  const authUrl = buildInstagramOAuthUrl(state, redirectUri);

  console.info("[social-publisher] Standalone Instagram OAuth redirect:", {
    redirectUri,
    oauthUrl: redactOAuthUrlForLog(authUrl),
  });

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(INSTAGRAM_OAUTH_NONCE_COOKIE, nonce, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/social-media/publisher/instagram/callback",
    maxAge: 900,
  });
  return response;
}
