import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getPublicAppBaseUrl, META_OAUTH_NONCE_COOKIE, requirePublisherAccess } from "@/lib/social-publisher-auth";
import { verifyOAuthStateToken } from "@/lib/social-publisher-crypto";
import {
  completeMetaOAuth,
  getMetaConfig,
  upsertConnectedMetaAccounts,
} from "@/lib/social-publisher-meta";

export const runtime = "nodejs";

function buildPlanerRedirect(baseUrl: string, params: Record<string, string>) {
  const target = new URL("/social-media/planer", baseUrl);
  target.searchParams.set("tab", "accounts");
  for (const [k, v] of Object.entries(params)) {
    target.searchParams.set(k, v);
  }
  const response = NextResponse.redirect(target);
  response.cookies.set(META_OAUTH_NONCE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/social-media/publisher/meta/callback",
    maxAge: 0,
  });
  return response;
}

export async function GET(request: Request) {
  const baseUrl = getPublicAppBaseUrl(request);
  const url = new URL(request.url);
  const errorParam = url.searchParams.get("error_description") || url.searchParams.get("error");
  if (errorParam) {
    return buildPlanerRedirect(baseUrl, {
      error: `Meta-Anmeldung abgebrochen oder fehlgeschlagen: ${errorParam}`,
    });
  }

  const account = await requirePublisherAccess();
  if (!account) {
    return buildPlanerRedirect(baseUrl, {
      error: "Keine Berechtigung für den Social-Media-Planer.",
    });
  }

  const code = url.searchParams.get("code")?.trim() ?? "";
  const stateParam = url.searchParams.get("state")?.trim() ?? "";
  if (!code || !stateParam) {
    return buildPlanerRedirect(baseUrl, {
      error: "Fehlender OAuth-Code oder State-Parameter.",
    });
  }

  const cookieStore = await cookies();
  const cookieNonce = cookieStore.get(META_OAUTH_NONCE_COOKIE)?.value ?? "";
  const verifiedState = verifyOAuthStateToken(stateParam);

  if (
    !verifiedState ||
    !cookieNonce ||
    verifiedState.nonce !== cookieNonce ||
    verifiedState.username !== account.username ||
    verifiedState.userId !== account.userId
  ) {
    return buildPlanerRedirect(baseUrl, {
      error: "Ungültiger oder abgelaufener OAuth-Sicherheitsstatus. Bitte erneut verbinden.",
    });
  }

  const platform = verifiedState.platform ?? "instagram";
  try {
    const meta = getMetaConfig();
    const redirectUri =
      meta.redirectUriOverride || `${baseUrl}/api/social-media/publisher/meta/callback`;
    const result = await completeMetaOAuth(code, redirectUri, platform);

    if (result.accounts.length === 0) {
      return buildPlanerRedirect(baseUrl, {
        platform,
        error: platform === "facebook"
          ? "Keine Facebook-Seite mit Veröffentlichungsrecht gefunden. Bitte wähle im Login eine Seite aus, auf der du Inhalte erstellen darfst."
          : "Es wurde kein Instagram Business- oder Creator-Konto gefunden. Bitte prüfe im Meta-Login-Dialog, ob du das Instagram-Konto (bzw. das Business Portfolio) ausgewählt hast und im Entwicklungsmodus als Tester eingetragen bist.",
      });
    }

    const connectedCount = await upsertConnectedMetaAccounts({
      platform,
      ownerUsername: account.username,
      metaUserId: result.metaUserId,
      accounts: result.accounts,
      scopes: result.scopes,
    });

    return buildPlanerRedirect(baseUrl, {
      platform,
      connected: String(connectedCount),
    });
  } catch (err) {
    console.error("[social-publisher] Meta OAuth callback error:", err);
    return buildPlanerRedirect(baseUrl, {
      platform,
      error:
        err instanceof Error
          ? err.message
          : "Verbindung mit Meta fehlgeschlagen.",
    });
  }
}
