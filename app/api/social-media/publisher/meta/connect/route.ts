import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getPublicAppBaseUrl, requirePublisherAccess } from "@/lib/social-publisher-auth";
import { createOAuthStateToken } from "@/lib/social-publisher-crypto";
import { buildMetaOAuthUrl, isMetaConfigured } from "@/lib/social-publisher-meta";

export const runtime = "nodejs";

export const META_OAUTH_NONCE_COOKIE = "social_meta_oauth_nonce";

export async function GET(request: Request) {
  const account = await requirePublisherAccess();
  if (!account) {
    return NextResponse.json({ message: "Kein Zugriff." }, { status: 403 });
  }

  const baseUrl = getPublicAppBaseUrl(request);
  if (!isMetaConfigured()) {
    const redirectBack = new URL("/social-media/planer", baseUrl);
    redirectBack.searchParams.set("tab", "accounts");
    redirectBack.searchParams.set(
      "error",
      "META_APP_ID oder META_APP_SECRET ist auf dem Server noch nicht konfiguriert.",
    );
    return NextResponse.redirect(redirectBack);
  }

  const nonce = randomBytes(16).toString("hex");
  const state = createOAuthStateToken({
    username: account.username,
    userId: account.userId,
    nonce,
  });
  const redirectUri = `${baseUrl}/api/social-media/publisher/meta/callback`;
  const authUrl = buildMetaOAuthUrl(state, redirectUri);

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(META_OAUTH_NONCE_COOKIE, nonce, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 900,
  });
  return response;
}
