import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getPublicAppBaseUrl, requirePublisherAccess } from "@/lib/social-publisher-auth";
import { verifyOAuthStateToken } from "@/lib/social-publisher-crypto";
import {
  completeMetaOAuth,
  getMetaConfig,
  upsertConnectedInstagramAccounts,
} from "@/lib/social-publisher-meta";
import { META_OAUTH_NONCE_COOKIE } from "@/app/api/social-media/publisher/meta/connect/route";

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
    path: "/",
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
    verifiedState.username !== account.username
  ) {
    return buildPlanerRedirect(baseUrl, {
      error: "Ungültiger oder abgelaufener OAuth-Sicherheitsstatus. Bitte erneut verbinden.",
    });
  }

  try {
    const meta = getMetaConfig();
    const redirectUri =
      meta.redirectUriOverride || `${baseUrl}/api/social-media/publisher/meta/callback`;
    const result = await completeMetaOAuth(code, redirectUri);

    if (result.accounts.length === 0) {
      return buildPlanerRedirect(baseUrl, {
        error:
          "Es wurde kein Instagram Business- oder Creator-Konto gefunden. Bitte prüfe im Meta-Login-Dialog, ob du das Instagram-Konto (bzw. das Business Portfolio) ausgewählt hast und im Entwicklungsmodus als Tester eingetragen bist.",
      });
    }

    const connectedCount = await upsertConnectedInstagramAccounts({
      ownerUsername: account.username,
      metaUserId: result.metaUserId,
      accounts: result.accounts,
      scopes: result.scopes,
    });

    return buildPlanerRedirect(baseUrl, {
      connected: String(connectedCount),
    });
  } catch (err) {
    console.error("[social-publisher] Meta OAuth callback error:", err);
    return buildPlanerRedirect(baseUrl, {
      error:
        err instanceof Error
          ? err.message
          : "Verbindung mit Instagram/Meta fehlgeschlagen.",
    });
  }
}
