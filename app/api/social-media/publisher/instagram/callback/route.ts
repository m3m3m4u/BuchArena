import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getPublicAppBaseUrl, INSTAGRAM_OAUTH_NONCE_COOKIE, requirePublisherAccess } from "@/lib/social-publisher-auth";
import { verifyOAuthStateToken } from "@/lib/social-publisher-crypto";
import {
  completeInstagramOAuth,
  upsertDirectInstagramAccount,
} from "@/lib/social-publisher-meta";

export const runtime = "nodejs";

function buildPlanerRedirect(baseUrl: string, params: Record<string, string>) {
  const target = new URL("/social-media/planer", baseUrl);
  target.searchParams.set("tab", "accounts");
  for (const [k, v] of Object.entries(params)) {
    target.searchParams.set(k, v);
  }
  const response = NextResponse.redirect(target);
  response.cookies.set(INSTAGRAM_OAUTH_NONCE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/social-media/publisher/instagram/callback",
    maxAge: 0,
  });
  return response;
}

export async function GET(request: Request) {
  const baseUrl = getPublicAppBaseUrl(request);
  const url = new URL(request.url);
  const errorParam =
    url.searchParams.get("error_description") ||
    url.searchParams.get("error_reason") ||
    url.searchParams.get("error");
  if (errorParam) {
    return buildPlanerRedirect(baseUrl, {
      error: `Instagram-Anmeldung abgebrochen oder fehlgeschlagen: ${errorParam}`,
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
  const cookieNonce = cookieStore.get(INSTAGRAM_OAUTH_NONCE_COOKIE)?.value ?? "";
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

  try {
    const redirectUri = `${baseUrl}/api/social-media/publisher/instagram/callback`;
    const result = await completeInstagramOAuth(code, redirectUri);

    await upsertDirectInstagramAccount({
      ownerUsername: account.username,
      account: result.account,
      scopes: result.scopes,
    });

    return buildPlanerRedirect(baseUrl, {
      connected: "1",
    });
  } catch (err) {
    console.error("[social-publisher] Direct Instagram OAuth callback error:", err);
    return buildPlanerRedirect(baseUrl, {
      error:
        err instanceof Error
          ? err.message
          : "Direkte Verbindung mit Instagram fehlgeschlagen.",
    });
  }
}
