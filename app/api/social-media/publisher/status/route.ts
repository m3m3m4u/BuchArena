import { NextResponse } from "next/server";
import { getPublicAppBaseUrl, requirePublisherAccess } from "@/lib/social-publisher-auth";
import { getSocialAccountsCollection, getSocialMediaCollection } from "@/lib/social-publisher-db";
import {
  buildMetaOAuthUrl,
  getInstagramLoginConfig,
  getMetaConfig,
  redactOAuthUrlForLog,
} from "@/lib/social-publisher-meta";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const account = await requirePublisherAccess();
  if (!account) {
    return NextResponse.json({ message: "Kein Zugriff." }, { status: 403 });
  }

  const meta = getMetaConfig();
  const ig = getInstagramLoginConfig();
  const baseUrl = getPublicAppBaseUrl(request);

  const [accountsCol, mediaCol] = await Promise.all([
    getSocialAccountsCollection(),
    getSocialMediaCollection(),
  ]);

  const [accountCount, mediaDocs] = await Promise.all([
    accountsCol.countDocuments({ ownerUsername: account.username }),
    mediaCol
      .find({ ownerUsername: account.username }, { projection: { size: 1 } })
      .toArray(),
  ]);

  const totalBytes = mediaDocs.reduce((sum, doc) => sum + (doc.size || 0), 0);
  const effectiveRedirectUri =
    meta.redirectUriOverride || `${baseUrl}/api/social-media/publisher/meta/callback`;

  let oauthPreviewUrl: string | null = null;
  if (meta.appId) {
    oauthPreviewUrl = redactOAuthUrlForLog(
      buildMetaOAuthUrl("STATE_PREVIEW", effectiveRedirectUri),
    );
  }

  return NextResponse.json({
    configured: {
      youtubeClientId: Boolean(process.env.YOUTUBE_CLIENT_ID?.trim()),
      youtubeClientSecret: Boolean(process.env.YOUTUBE_CLIENT_SECRET?.trim()),
      instagramAppId: Boolean(ig.appId),
      instagramAppSecret: Boolean(ig.appSecret),
      metaAppId: Boolean(meta.appId),
      metaAppSecret: Boolean(meta.appSecret),
      metaConfigId: Boolean(meta.configId),
      metaRedirectUriOverride: Boolean(meta.redirectUriOverride),
      tokenEncryptionKey: Boolean(process.env.SOCIAL_TOKEN_ENCRYPTION_KEY?.trim()),
      graphApiVersion: meta.graphVersion,
      authMode: meta.configId ? "unified_login" : "legacy_scopes",
    },
    debug: {
      oauthPreviewUrl,
      usesFacebookDialogOAuth: true,
      passesConfigId: Boolean(meta.configId),
      passesOverrideDefaultResponseType: Boolean(meta.configId),
      passesInlineScopes: !Boolean(meta.configId),
      effectiveRedirectUri,
    },
    urls: {
      youtubeOAuthCallback: baseUrl + "/api/social-media/publisher/youtube/callback",
      instagramOAuthCallback: `${baseUrl}/api/social-media/publisher/instagram/callback`,
      oauthCallback: effectiveRedirectUri,
      deauthorizeCallback: `${baseUrl}/api/social-media/publisher/meta/deauthorize`,
      dataDeletionCallback: `${baseUrl}/api/social-media/publisher/meta/data-deletion`,
      dataDeletionStatusPage: `${baseUrl}/datenschutz/social-media-loeschung`,
      privacyPolicy: `${baseUrl}/impressum#datenschutz`,
      termsOfService: `${baseUrl}/nutzungsbedingungen`,
    },
    accountCount,
    storage: {
      totalBytes,
      fileCount: mediaDocs.length,
    },
  });
}
