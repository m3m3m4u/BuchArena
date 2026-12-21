import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getPublicAppBaseUrl, requirePublisherAccess } from "@/lib/social-publisher-auth";
import { createOAuthStateToken } from "@/lib/social-publisher-crypto";
import {
  buildMetaOAuthUrl,
  getMetaConfig,
  isMetaConfigured,
  redactOAuthUrlForLog,
} from "@/lib/social-publisher-meta";

export const runtime = "nodejs";

export const META_OAUTH_NONCE_COOKIE = "social_meta_oauth_nonce";

export async function GET(request: Request) {
  const account = await requirePublisherAccess();
  if (!account) {
    return NextResponse.json({ message: "Kein Zugriff." }, { status: 403 });
  }

  const baseUrl = getPublicAppBaseUrl(request);
  const meta = getMetaConfig();
  const platform = new URL(request.url).searchParams.get("platform") === "facebook" ? "facebook" : "instagram";

  if (!isMetaConfigured()) {
    console.warn("[social-publisher] Meta OAuth connect aborted: missing credentials", {
      hasMetaAppId: Boolean(meta.appId),
      hasMetaAppSecret: Boolean(meta.appSecret),
      hasMetaConfigId: Boolean(meta.configId),
    });
    const redirectBack = new URL("/social-media/planer", baseUrl);
    redirectBack.searchParams.set("tab", "accounts");
    redirectBack.searchParams.set("platform", platform);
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
    ...(platform === "facebook" ? { platform } : {}),
  });
  const redirectUri =
    meta.redirectUriOverride || `${baseUrl}/api/social-media/publisher/meta/callback`;
  const authUrl = buildMetaOAuthUrl(state, redirectUri, platform);

  console.info("[social-publisher] Meta OAuth redirect:", {
    platform,
    hasMetaAppId: Boolean(meta.appId),
    hasMetaAppSecret: Boolean(meta.appSecret),
    hasMetaConfigId: new URL(authUrl).searchParams.has("config_id"),
    graphVersion: meta.graphVersion,
    redirectUri,
    oauthUrl: redactOAuthUrlForLog(authUrl),
  });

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
