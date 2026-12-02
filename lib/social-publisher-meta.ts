import { createHash, randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import {
  buildCarouselChildParams,
  buildCarouselParentParams,
  buildReelContainerParams,
  buildSingleImageContainerParams,
} from "@/lib/social-publisher";
import {
  decryptSecret,
  encryptSecret,
  parseMetaSignedRequest,
  signMediaAccessParams,
  type MetaSignedRequestPayload,
} from "@/lib/social-publisher-crypto";
import {
  deleteWebdavAssetSafe,
  getSocialAccountsCollection,
  getSocialDeletionLogsCollection,
  getSocialMediaCollection,
  getSocialPostsCollection,
  getSocialSlotsCollection,
  type SocialPostDoc,
} from "@/lib/social-publisher-db";

export const META_INSTAGRAM_SCOPES = [
  "instagram_basic",
  "instagram_content_publish",
  "instagram_manage_comments",
  "pages_show_list",
  "pages_read_engagement",
] as const;

export const INSTAGRAM_LOGIN_SCOPES = [
  "instagram_business_basic",
  "instagram_business_content_publish",
  "instagram_business_manage_comments",
] as const;

export function getMetaOAuthScopes(): string[] {
  const raw = process.env.META_OAUTH_SCOPES?.trim();
  if (!raw) return [...META_INSTAGRAM_SCOPES];
  const parsed = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return parsed.length > 0 ? [...new Set(parsed)] : [...META_INSTAGRAM_SCOPES];
}

export function getInstagramLoginScopes(): string[] {
  const raw = process.env.INSTAGRAM_OAUTH_SCOPES?.trim();
  if (!raw) return [...INSTAGRAM_LOGIN_SCOPES];
  const parsed = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return parsed.length > 0 ? [...new Set(parsed)] : [...INSTAGRAM_LOGIN_SCOPES];
}

export function getMetaConfig() {
  return {
    appId: process.env.META_APP_ID?.trim() ?? "",
    appSecret: process.env.META_APP_SECRET?.trim() ?? "",
    configId: process.env.META_CONFIG_ID?.trim() ?? "",
    redirectUriOverride: process.env.META_REDIRECT_URI?.trim() ?? "",
    graphVersion: process.env.META_GRAPH_API_VERSION?.trim() || "v25.0",
  };
}

export function isMetaUnifiedLoginConfigured(): boolean {
  const cfg = getMetaConfig();
  return Boolean(cfg.appId && cfg.appSecret && cfg.configId);
}

export function getInstagramLoginConfig() {
  return {
    appId:
      process.env.INSTAGRAM_APP_ID?.trim() ||
      process.env.META_APP_ID?.trim() ||
      "",
    appSecret:
      process.env.INSTAGRAM_APP_SECRET?.trim() ||
      process.env.META_APP_SECRET?.trim() ||
      "",
    graphVersion: process.env.META_GRAPH_API_VERSION?.trim() || "v25.0",
  };
}

export function getAllMetaWebhookSecrets(): string[] {
  const secrets = [
    process.env.INSTAGRAM_APP_SECRET?.trim() ?? "",
    process.env.META_APP_SECRET?.trim() ?? "",
  ].filter(Boolean);
  return [...new Set(secrets)];
}

export function verifyMetaSignedRequestAnySecret(
  signedRequest: string,
): MetaSignedRequestPayload {
  const secrets = getAllMetaWebhookSecrets();
  if (secrets.length === 0) {
    throw new Error("INSTAGRAM_APP_SECRET oder META_APP_SECRET nicht konfiguriert.");
  }
  let lastError: Error | null = null;
  for (const secret of secrets) {
    try {
      return parseMetaSignedRequest(signedRequest, secret);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }
  throw lastError ?? new Error("Ungültige signed_request-Signatur.");
}

export function isMetaConfigured(): boolean {
  const cfg = getMetaConfig();
  return Boolean(cfg.appId && cfg.appSecret);
}

export function isInstagramLoginConfigured(): boolean {
  const cfg = getInstagramLoginConfig();
  return Boolean(cfg.appId && cfg.appSecret);
}

export class MetaGraphError extends Error {
  code?: number;
  subcode?: number;
  status: number;

  constructor(message: string, opts?: { code?: number; subcode?: number; status?: number }) {
    super(message);
    this.name = "MetaGraphError";
    this.code = opts?.code;
    this.subcode = opts?.subcode;
    this.status = opts?.status ?? 500;
  }
}

interface RawMetaErrorBody {
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
    error_user_title?: string;
    error_user_msg?: string;
  };
}

async function graphRequest<T>(
  path: string,
  opts?: {
    method?: "GET" | "POST" | "DELETE";
    query?: Record<string, string>;
    form?: Record<string, string>;
    host?: "facebook" | "instagram";
    skipVersion?: boolean;
  },
): Promise<T> {
  const { graphVersion } = getMetaConfig();
  const cleanPath = path.replace(/^\/+/, "");
  const baseHost =
    opts?.host === "instagram" ? "https://graph.instagram.com" : "https://graph.facebook.com";
  const prefix = opts?.skipVersion ? "" : `${graphVersion}/`;
  const url = new URL(`${baseHost}/${prefix}${cleanPath}`);

  if (opts?.query) {
    for (const [k, v] of Object.entries(opts.query)) {
      if (v !== undefined && v !== "") url.searchParams.set(k, v);
    }
  }

  const init: RequestInit = {
    method: opts?.method ?? "GET",
    cache: "no-store",
  };

  if (opts?.form) {
    const body = new URLSearchParams();
    for (const [k, v] of Object.entries(opts.form)) {
      if (v !== undefined) body.set(k, v);
    }
    init.headers = { "Content-Type": "application/x-www-form-urlencoded" };
    init.body = body.toString();
  }

  const res = await fetch(url.toString(), init);
  const text = await res.text();
  let json: (T & RawMetaErrorBody) | null = null;
  try {
    json = text ? (JSON.parse(text) as T & RawMetaErrorBody) : null;
  } catch {
    // non-JSON response
  }

  if (!res.ok || json?.error) {
    const errObj = json?.error;
    const msg =
      errObj?.error_user_msg ||
      errObj?.message ||
      `Meta API Fehler (HTTP ${res.status})`;
    const suffix = errObj?.code
      ? ` [Code ${errObj.code}${errObj.error_subcode ? `/${errObj.error_subcode}` : ""}]`
      : "";
    throw new MetaGraphError(`${msg}${suffix}`, {
      code: errObj?.code,
      subcode: errObj?.error_subcode,
      status: res.status,
    });
  }

  return (json ?? {}) as T;
}

export function redactOAuthUrlForLog(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    for (const key of ["state", "client_secret", "access_token", "code"]) {
      if (parsed.searchParams.has(key)) {
        parsed.searchParams.set(key, "<redacted>");
      }
    }
    return parsed.toString();
  } catch {
    return "<invalid-url>";
  }
}

export function buildMetaOAuthUrl(state: string, redirectUri: string): string {
  const { appId, configId, graphVersion } = getMetaConfig();
  if (!appId) {
    throw new Error("META_APP_ID ist nicht konfiguriert.");
  }
  const url = new URL(`https://www.facebook.com/${graphVersion}/dialog/oauth`);
  url.searchParams.set("client_id", appId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);

  if (configId) {
    // Meta Unified Login / Facebook Login for Business:
    // Berechtigungen stammen ausschließlich aus der Konfiguration (config_id),
    // daher KEIN inline scope-Parameter und override_default_response_type=true.
    url.searchParams.set("config_id", configId);
    url.searchParams.set("override_default_response_type", "true");
  } else {
    url.searchParams.set("scope", getMetaOAuthScopes().join(","));
    url.searchParams.set("auth_type", "rerequest");
  }

  return url.toString();
}

export function buildInstagramOAuthUrl(state: string, redirectUri: string): string {
  const { appId } = getInstagramLoginConfig();
  if (!appId) {
    throw new Error("INSTAGRAM_APP_ID (oder META_APP_ID) ist nicht konfiguriert.");
  }
  const url = new URL("https://www.instagram.com/oauth/authorize");
  url.searchParams.set("enable_fb_login", "0");
  url.searchParams.set("force_authentication", "1");
  url.searchParams.set("client_id", appId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", getInstagramLoginScopes().join(","));
  url.searchParams.set("state", state);
  return url.toString();
}

export interface DirectInstagramAccountInfo {
  externalAccountId: string;
  username: string;
  displayName?: string;
  profilePictureUrl?: string;
  accountType?: string;
  accessToken: string;
  tokenExpiresAt: Date;
}

export async function completeInstagramOAuth(
  rawCode: string,
  redirectUri: string,
): Promise<{
  metaUserId: string;
  account: DirectInstagramAccountInfo;
  scopes: string[];
}> {
  const { appId, appSecret } = getInstagramLoginConfig();
  if (!appId || !appSecret) {
    throw new Error("INSTAGRAM_APP_ID oder INSTAGRAM_APP_SECRET fehlt.");
  }

  const code = rawCode.replace(/#_$/, "").trim();

  // 1. Code gegen kurzlebiges Instagram-User-Token tauschen
  const formBody = new URLSearchParams();
  formBody.set("client_id", appId);
  formBody.set("client_secret", appSecret);
  formBody.set("grant_type", "authorization_code");
  formBody.set("redirect_uri", redirectUri);
  formBody.set("code", code);

  const tokenRes = await fetch("https://api.instagram.com/oauth/access_token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: formBody.toString(),
    cache: "no-store",
  });
  const tokenText = await tokenRes.text();
  let tokenJson: Record<string, unknown> | null = null;
  try {
    tokenJson = tokenText ? (JSON.parse(tokenText) as Record<string, unknown>) : null;
  } catch {
    // non-json
  }

  const tokenData =
    Array.isArray(tokenJson?.data) && tokenJson.data.length > 0
      ? (tokenJson.data[0] as Record<string, unknown>)
      : tokenJson;

  if (!tokenRes.ok || typeof tokenData?.access_token !== "string") {
    const errMsg =
      (typeof tokenJson?.error_message === "string" && tokenJson.error_message) ||
      (typeof tokenJson?.error === "object" &&
        tokenJson.error &&
        typeof (tokenJson.error as { message?: unknown }).message === "string" &&
        (tokenJson.error as { message: string }).message) ||
      `Instagram Token-Austausch fehlgeschlagen (HTTP ${tokenRes.status}).`;
    throw new MetaGraphError(errMsg, { status: tokenRes.status });
  }

  const shortToken = tokenData.access_token;
  const fallbackUserId =
    tokenData.user_id !== undefined && tokenData.user_id !== null
      ? String(tokenData.user_id)
      : "";

  // 2. In langlebiges 60-Tage-Instagram-Token tauschen
  const longTokenRes = await graphRequest<{
    access_token: string;
    token_type?: string;
    expires_in?: number;
  }>("access_token", {
    host: "instagram",
    skipVersion: true,
    query: {
      grant_type: "ig_exchange_token",
      client_secret: appSecret,
      access_token: shortToken,
    },
  });

  const longToken = longTokenRes.access_token || shortToken;
  const expiresInSec =
    typeof longTokenRes.expires_in === "number" && longTokenRes.expires_in > 0
      ? longTokenRes.expires_in
      : 60 * 24 * 60 * 60;
  const tokenExpiresAt = new Date(Date.now() + expiresInSec * 1000);

  // 3. Instagram-Profildaten abrufen
  const me = await graphRequest<{
    id?: string;
    user_id?: string;
    username?: string;
    name?: string;
    profile_picture_url?: string;
    account_type?: string;
  }>("me", {
    host: "instagram",
    query: {
      fields: "user_id,username,name,profile_picture_url,account_type",
      access_token: longToken,
    },
  });

  const externalAccountId = String(me.user_id || me.id || fallbackUserId).trim();
  if (!externalAccountId) {
    throw new MetaGraphError("Instagram-Benutzer-ID konnte nicht ermittelt werden.");
  }

  return {
    metaUserId: externalAccountId,
    account: {
      externalAccountId,
      username: me.username || externalAccountId,
      displayName: me.name || me.username || externalAccountId,
      profilePictureUrl: me.profile_picture_url,
      accountType: me.account_type,
      accessToken: longToken,
      tokenExpiresAt,
    },
    scopes: getInstagramLoginScopes(),
  };
}

export async function refreshInstagramLongLivedToken(accessToken: string): Promise<{
  accessToken: string;
  tokenExpiresAt: Date;
}> {
  const res = await graphRequest<{
    access_token: string;
    expires_in?: number;
  }>("refresh_access_token", {
    host: "instagram",
    skipVersion: true,
    query: {
      grant_type: "ig_refresh_token",
      access_token: accessToken,
    },
  });

  const expiresInSec =
    typeof res.expires_in === "number" && res.expires_in > 0
      ? res.expires_in
      : 60 * 24 * 60 * 60;

  return {
    accessToken: res.access_token || accessToken,
    tokenExpiresAt: new Date(Date.now() + expiresInSec * 1000),
  };
}

export async function upsertDirectInstagramAccount(opts: {
  ownerUsername: string;
  account: DirectInstagramAccountInfo;
  scopes: string[];
}): Promise<void> {
  const col = await getSocialAccountsCollection();
  const now = new Date();
  const encryptedAccessToken = encryptSecret(opts.account.accessToken);

  await col.updateOne(
    {
      ownerUsername: opts.ownerUsername,
      platform: "instagram",
      externalAccountId: opts.account.externalAccountId,
    },
    {
      $set: {
        authProvider: "instagram_login",
        accountType: opts.account.accountType,
        username: opts.account.username,
        displayName: opts.account.displayName,
        profilePictureUrl: opts.account.profilePictureUrl,
        linkedPageId: undefined,
        linkedPageName: undefined,
        metaUserId: opts.account.externalAccountId,
        encryptedAccessToken,
        tokenExpiresAt: opts.account.tokenExpiresAt,
        scopes: opts.scopes,
        status: "active",
        lastError: null,
        updatedAt: now,
      },
      $setOnInsert: {
        createdAt: now,
      },
    },
    { upsert: true },
  );
}

export interface ConnectedInstagramAccountInfo {
  externalAccountId: string;
  username: string;
  displayName?: string;
  profilePictureUrl?: string;
  linkedPageId?: string;
  linkedPageName?: string;
  accessToken: string;
}

export async function completeMetaOAuth(
  code: string,
  redirectUri: string,
): Promise<{
  metaUserId: string;
  accounts: ConnectedInstagramAccountInfo[];
  scopes: string[];
}> {
  const { appId, appSecret, configId } = getMetaConfig();
  if (!appId || !appSecret) {
    throw new Error("META_APP_ID oder META_APP_SECRET fehlt.");
  }

  // 1. Code gegen Access Token tauschen
  const shortTokenRes = await graphRequest<{ access_token: string; expires_in?: number }>(
    "oauth/access_token",
    {
      query: {
        client_id: appId,
        client_secret: appSecret,
        redirect_uri: redirectUri,
        code,
      },
    },
  );

  // 2. Bei klassischem Login in 60-Tage-Token tauschen; bei Unified Login (config_id)
  // liefert Meta bereits ein System-User-Access-Token, das fb_exchange_token ggf. nicht unterstützt.
  let effectiveToken = shortTokenRes.access_token;
  if (!configId) {
    try {
      const longTokenRes = await graphRequest<{ access_token: string; expires_in?: number }>(
        "oauth/access_token",
        {
          query: {
            grant_type: "fb_exchange_token",
            client_id: appId,
            client_secret: appSecret,
            fb_exchange_token: shortTokenRes.access_token,
          },
        },
      );
      if (longTokenRes.access_token) {
        effectiveToken = longTokenRes.access_token;
      }
    } catch {
      // Fallback auf erhaltenes Token
    }
  }

  // 3. Meta-User-ID abrufen (Fallback auf debug_token.user_id für System-User-Tokens)
  let metaUserId = "";
  try {
    const meRes = await graphRequest<{ id: string; name?: string }>("me", {
      query: {
        fields: "id,name",
        access_token: effectiveToken,
      },
    });
    metaUserId = meRes.id || "";
  } catch {
    // Wird über debug_token aufgelöst
  }

  const accountMap = new Map<string, ConnectedInstagramAccountInfo>();
  const strategiesTried: string[] = [];

  // Strategie A: Unified Login (/me/assigned_instagram_accounts – ohne Facebook-Seite)
  strategiesTried.push("assigned_instagram_accounts");
  try {
    const assignedRes = await graphRequest<{
      data?: Array<{
        id: string;
        username?: string;
        name?: string;
        profile_picture_url?: string;
      }>;
    }>("me/assigned_instagram_accounts", {
      query: {
        fields: "id,username,name,profile_picture_url",
        limit: "100",
        access_token: effectiveToken,
      },
    });

    for (const ig of assignedRes.data ?? []) {
      if (!ig?.id) continue;
      accountMap.set(ig.id, {
        externalAccountId: ig.id,
        username: ig.username || ig.id,
        displayName: ig.name || ig.username || ig.id,
        profilePictureUrl: ig.profile_picture_url,
        accessToken: effectiveToken,
      });
    }
  } catch {
    // Fallback ohne Feldauswahl, falls Graph-API nur IDs liefert
    try {
      const assignedIdsRes = await graphRequest<{
        data?: Array<{ id: string; username?: string }>;
      }>("me/assigned_instagram_accounts", {
        query: { limit: "100", access_token: effectiveToken },
      });
      for (const entry of assignedIdsRes.data ?? []) {
        if (!entry?.id) continue;
        let username = entry.username || entry.id;
        let displayName = username;
        let profilePictureUrl: string | undefined;
        try {
          const detail = await graphRequest<{
            id: string;
            username?: string;
            name?: string;
            profile_picture_url?: string;
          }>(entry.id, {
            query: {
              fields: "id,username,name,profile_picture_url",
              access_token: effectiveToken,
            },
          });
          username = detail.username || username;
          displayName = detail.name || username;
          profilePictureUrl = detail.profile_picture_url;
        } catch {
          // Minimaldaten behalten
        }
        accountMap.set(entry.id, {
          externalAccountId: entry.id,
          username,
          displayName,
          profilePictureUrl,
          accessToken: effectiveToken,
        });
      }
    } catch {
      // Weiter mit Strategie B
    }
  }

  // Strategie B: Über verknüpfte Facebook-Seiten (/me/accounts)
  strategiesTried.push("me_accounts");
  try {
    const accountsRes = await graphRequest<{
      data?: Array<{
        id: string;
        name: string;
        access_token?: string;
        instagram_business_account?: {
          id: string;
          username?: string;
          name?: string;
          profile_picture_url?: string;
        };
      }>;
    }>("me/accounts", {
      query: {
        fields:
          "id,name,access_token,instagram_business_account{id,username,name,profile_picture_url}",
        limit: "100",
        access_token: effectiveToken,
      },
    });

    for (const page of accountsRes.data ?? []) {
      const ig = page.instagram_business_account;
      if (!ig?.id) continue;
      if (!accountMap.has(ig.id)) {
        accountMap.set(ig.id, {
          externalAccountId: ig.id,
          username: ig.username || ig.id,
          displayName: ig.name || ig.username,
          profilePictureUrl: ig.profile_picture_url,
          linkedPageId: page.id,
          linkedPageName: page.name,
          accessToken: page.access_token || effectiveToken,
        });
      }
    }
  } catch {
    // Bei Unified Login ohne Pages-Auswahl erlaubt
  }

  // Strategie C: debug_token + granular_scopes (extrahiert ggf. Ziel-IDs & erteilte Scopes)
  let grantedScopes: string[] = [];
  try {
    const debugRes = await graphRequest<{
      data?: {
        user_id?: string;
        scopes?: string[];
        granular_scopes?: Array<{ scope?: string; target_ids?: string[] }>;
      };
    }>("debug_token", {
      query: {
        input_token: effectiveToken,
        access_token: `${appId}|${appSecret}`,
      },
    });
    const d = debugRes.data;
    if (!metaUserId && d?.user_id) {
      metaUserId = String(d.user_id);
    }
    if (Array.isArray(d?.scopes)) {
      grantedScopes = d.scopes;
    }

    if (accountMap.size === 0 && Array.isArray(d?.granular_scopes)) {
      strategiesTried.push("debug_token_granular_scopes");
      const targetIds = new Set<string>();
      for (const gs of d.granular_scopes) {
        for (const tid of gs.target_ids ?? []) {
          if (tid) targetIds.add(String(tid));
        }
      }

      for (const targetId of targetIds) {
        // Prüfen, ob targetId direkt ein IG-Konto oder eine Facebook-Seite mit verknüpftem IG-Konto ist
        try {
          const igNode = await graphRequest<{
            id: string;
            username?: string;
            name?: string;
            profile_picture_url?: string;
          }>(targetId, {
            query: {
              fields: "id,username,name,profile_picture_url",
              access_token: effectiveToken,
            },
          });
          if (igNode.username) {
            accountMap.set(igNode.id, {
              externalAccountId: igNode.id,
              username: igNode.username,
              displayName: igNode.name || igNode.username,
              profilePictureUrl: igNode.profile_picture_url,
              accessToken: effectiveToken,
            });
            continue;
          }
        } catch {
          // Keine direkte IG-Node, als Page prüfen
        }

        try {
          const pageNode = await graphRequest<{
            id: string;
            name?: string;
            access_token?: string;
            instagram_business_account?: {
              id: string;
              username?: string;
              name?: string;
              profile_picture_url?: string;
            };
          }>(targetId, {
            query: {
              fields:
                "id,name,access_token,instagram_business_account{id,username,name,profile_picture_url}",
              access_token: effectiveToken,
            },
          });
          const ig = pageNode.instagram_business_account;
          if (ig?.id) {
            accountMap.set(ig.id, {
              externalAccountId: ig.id,
              username: ig.username || ig.id,
              displayName: ig.name || ig.username,
              profilePictureUrl: ig.profile_picture_url,
              linkedPageId: pageNode.id,
              linkedPageName: pageNode.name,
              accessToken: pageNode.access_token || effectiveToken,
            });
          }
        } catch {
          // Ignorieren
        }
      }
    }
  } catch {
    // debug_token optional
  }

  const igAccounts = Array.from(accountMap.values());
  if (!metaUserId && igAccounts[0]) {
    metaUserId = igAccounts[0].externalAccountId;
  }

  console.info("[social-publisher] Meta OAuth discovery:", {
    mode: configId ? "unified_login" : "legacy_scopes",
    foundCount: igAccounts.length,
    strategiesTried,
    hasMeId: Boolean(metaUserId),
  });

  return {
    metaUserId,
    accounts: igAccounts,
    scopes: grantedScopes.length > 0 ? grantedScopes : getMetaOAuthScopes(),
  };
}

export async function revokeMetaAccess(accessToken: string): Promise<void> {
  try {
    await graphRequest("me/permissions", {
      method: "DELETE",
      query: { access_token: accessToken },
    });
  } catch (err) {
    console.warn(
      "[social-publisher] Meta permissions revoke warning:",
      err instanceof Error ? err.message : err,
    );
  }
}

export async function fetchInstagramQuota(
  igUserId: string,
  accessToken: string,
  host: "facebook" | "instagram" = "facebook",
): Promise<{ quotaUsage?: number; quotaTotal?: number } | null> {
  try {
    const res = await graphRequest<{
      data?: Array<{
        quota_usage?: number;
        config?: { quota_total?: number };
      }>;
    }>(`${igUserId}/content_publishing_limit`, {
      host,
      query: {
        fields: "config,quota_usage",
        access_token: accessToken,
      },
    });
    const entry = res.data?.[0];
    if (!entry) return null;
    return {
      quotaUsage: entry.quota_usage,
      quotaTotal: entry.config?.quota_total,
    };
  } catch {
    return null;
  }
}

/* ── Container Polling & Publishing ── */

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForContainerReady(
  containerId: string,
  accessToken: string,
  maxWaitMs: number,
  pollIntervalMs: number = 4000,
  host: "facebook" | "instagram" = "facebook",
): Promise<void> {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    const statusRes = await graphRequest<{
      id: string;
      status_code?: string;
      status?: string;
    }>(containerId, {
      host,
      query: {
        fields: "status_code,status",
        access_token: accessToken,
      },
    });

    const code = (statusRes.status_code || "").toUpperCase();
    if (code === "FINISHED" || code === "PUBLISHED") {
      return;
    }
    if (code === "ERROR" || code === "EXPIRED") {
      throw new MetaGraphError(
        `Instagram-Medienverarbeitung fehlgeschlagen (${code}${statusRes.status ? `: ${statusRes.status}` : ""}).`,
      );
    }

    await sleep(pollIntervalMs);
  }

  throw new MetaGraphError(
    "Zeitüberschreitung beim Warten auf die Instagram-Medienverarbeitung.",
  );
}

function buildSignedPublicMediaUrl(baseUrl: string, mediaId: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const { exp, sig } = signMediaAccessParams(mediaId, 7200);
  return `${cleanBase}/api/social-media/publisher/media/${mediaId}?exp=${exp}&sig=${sig}`;
}

export async function publishInstagramPost(
  postId: string,
  baseUrl?: string,
): Promise<{ ok: true; post: SocialPostDoc } | { ok: false; error: string }> {
  if (!ObjectId.isValid(postId)) {
    return { ok: false, error: "Ungültige Beitrags-ID." };
  }

  const postsCol = await getSocialPostsCollection();
  const now = new Date();

  const claimed = await postsCol.findOneAndUpdate(
    {
      _id: new ObjectId(postId),
      status: { $in: ["draft", "scheduled", "failed"] },
    },
    {
      $set: {
        status: "publishing",
        lastAttemptAt: now,
        updatedAt: now,
        errorMessage: null,
      },
      $inc: { attempts: 1 },
    },
    { returnDocument: "after" },
  );

  if (!claimed) {
    return {
      ok: false,
      error: "Beitrag wird bereits veröffentlicht oder hat einen nicht veröffentlichbaren Status.",
    };
  }

  const accountsCol = await getSocialAccountsCollection();
  const mediaCol = await getSocialMediaCollection();

  const effectiveBaseUrl = (
    baseUrl ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    "https://bucharena.org"
  ).replace(/\/+$/, "");

  try {
    const account = await accountsCol.findOne({
      _id: claimed.accountId,
      ownerUsername: claimed.ownerUsername,
      platform: "instagram",
    });

    if (!account) {
      throw new Error("Das verknüpfte Instagram-Konto wurde nicht gefunden.");
    }
    if (account.status !== "active") {
      throw new Error("Das Instagram-Konto muss zuerst neu verbunden werden.");
    }

    const accessToken = decryptSecret(account.encryptedAccessToken);
    const igUserId = account.externalAccountId;
    const apiHost: "instagram" | "facebook" =
      account.authProvider === "instagram_login" ? "instagram" : "facebook";

    const mediaIds = claimed.items.map((i) => i.mediaId);
    if (claimed.coverMediaId) mediaIds.push(claimed.coverMediaId);

    const mediaDocs = await mediaCol
      .find({
        _id: { $in: mediaIds },
        ownerUsername: claimed.ownerUsername,
      })
      .toArray();
    const mediaMap = new Map(mediaDocs.map((m) => [m._id!.toString(), m]));

    for (const item of claimed.items) {
      if (!mediaMap.has(item.mediaId.toString())) {
        throw new Error("Eine verknüpfte Mediendatei fehlt auf dem WebDAV-Speicher.");
      }
    }

    let finalContainerId: string;

    if (claimed.format === "image") {
      const item = claimed.items[0];
      const mediaUrl = buildSignedPublicMediaUrl(effectiveBaseUrl, item.mediaId.toString());
      const params = buildSingleImageContainerParams({
        imageUrl: mediaUrl,
        caption: claimed.caption,
        altText: item.altText,
        collaborators: claimed.collaborators,
        isAiGenerated: claimed.isAiGenerated,
      });
      const container = await graphRequest<{ id: string }>(`${igUserId}/media`, {
        host: apiHost,
        method: "POST",
        form: { ...params, access_token: accessToken },
      });
      finalContainerId = container.id;
      await waitForContainerReady(finalContainerId, accessToken, 60_000, 3_000, apiHost);
    } else if (claimed.format === "reel") {
      const item = claimed.items[0];
      const videoUrl = buildSignedPublicMediaUrl(effectiveBaseUrl, item.mediaId.toString());
      const coverUrl = claimed.coverMediaId
        ? buildSignedPublicMediaUrl(effectiveBaseUrl, claimed.coverMediaId.toString())
        : undefined;
      const params = buildReelContainerParams({
        videoUrl,
        caption: claimed.caption,
        shareToFeed: claimed.shareToFeed,
        coverUrl,
        thumbOffsetMs: claimed.thumbOffsetMs,
        collaborators: claimed.collaborators,
        isAiGenerated: claimed.isAiGenerated,
      });
      const container = await graphRequest<{ id: string }>(`${igUserId}/media`, {
        host: apiHost,
        method: "POST",
        form: { ...params, access_token: accessToken },
      });
      finalContainerId = container.id;
      await waitForContainerReady(finalContainerId, accessToken, 4 * 60_000, 4_000, apiHost);
    } else {
      // Karussell: erst Kinder anlegen & abwarten, dann Eltern-Container anlegen & abwarten
      const childIds: string[] = [];
      for (const item of claimed.items) {
        const mediaUrl = buildSignedPublicMediaUrl(effectiveBaseUrl, item.mediaId.toString());
        const childParams = buildCarouselChildParams({
          kind: item.kind,
          mediaUrl,
          altText: item.altText,
        });
        const child = await graphRequest<{ id: string }>(`${igUserId}/media`, {
          host: apiHost,
          method: "POST",
          form: { ...childParams, access_token: accessToken },
        });
        await waitForContainerReady(
          child.id,
          accessToken,
          item.kind === "video" ? 4 * 60_000 : 60_000,
          item.kind === "video" ? 4_000 : 2_500,
          apiHost,
        );
        childIds.push(child.id);
      }

      const parentParams = buildCarouselParentParams({
        childrenIds: childIds,
        caption: claimed.caption,
        collaborators: claimed.collaborators,
        isAiGenerated: claimed.isAiGenerated,
      });
      const parent = await graphRequest<{ id: string }>(`${igUserId}/media`, {
        host: apiHost,
        method: "POST",
        form: { ...parentParams, access_token: accessToken },
      });
      finalContainerId = parent.id;
      await waitForContainerReady(finalContainerId, accessToken, 90_000, 3_000, apiHost);
    }

    // Container veröffentlichen
    const published = await graphRequest<{ id: string }>(`${igUserId}/media_publish`, {
      host: apiHost,
      method: "POST",
      form: {
        creation_id: finalContainerId,
        access_token: accessToken,
      },
    });
    const remoteMediaId = published.id;

    // Permalink abrufen (Best-Effort)
    let remotePermalink: string | undefined;
    try {
      const mediaInfo = await graphRequest<{ permalink?: string }>(remoteMediaId, {
        host: apiHost,
        query: {
          fields: "permalink",
          access_token: accessToken,
        },
      });
      remotePermalink = mediaInfo.permalink;
    } catch {
      // Permalink ist optional
    }

    // Ersten Kommentar separat posten – Fehler hier lassen den Hauptbeitrag veröffentlicht!
    let firstCommentStatus: "posted" | "failed" | "skipped" | undefined;
    let firstCommentId: string | undefined;
    let firstCommentError: string | undefined;

    if (claimed.firstComment?.trim()) {
      try {
        const commentRes = await graphRequest<{ id: string }>(`${remoteMediaId}/comments`, {
          host: apiHost,
          method: "POST",
          form: {
            message: claimed.firstComment.trim(),
            access_token: accessToken,
          },
        });
        firstCommentStatus = "posted";
        firstCommentId = commentRes.id;
      } catch (err) {
        firstCommentStatus = "failed";
        firstCommentError =
          err instanceof Error ? err.message : "Erster Kommentar konnte nicht gepostet werden.";
      }
    }

    const finishedAt = new Date();
    const updated = await postsCol.findOneAndUpdate(
      { _id: claimed._id },
      {
        $set: {
          status: "published",
          publishedAt: finishedAt,
          updatedAt: finishedAt,
          remoteContainerId: finalContainerId,
          remoteMediaId,
          ...(remotePermalink ? { remotePermalink } : {}),
          ...(firstCommentStatus ? { firstCommentStatus } : {}),
          ...(firstCommentId ? { firstCommentId } : {}),
          ...(firstCommentError ? { firstCommentError } : {}),
          errorMessage: null,
        },
      },
      { returnDocument: "after" },
    );

    return { ok: true, post: updated ?? claimed };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unbekannter Fehler bei der Veröffentlichung.";

    if (err instanceof MetaGraphError && err.code === 190) {
      await accountsCol
        .updateOne(
          { _id: claimed.accountId },
          {
            $set: {
              status: "needs_reconnect",
              lastError: message,
              updatedAt: new Date(),
            },
          },
        )
        .catch(() => undefined);
    }

    await postsCol.updateOne(
      { _id: claimed._id },
      {
        $set: {
          status: "failed",
          errorMessage: message,
          updatedAt: new Date(),
        },
      },
    );

    return { ok: false, error: message };
  }
}

/* ── Meta App Review Callbacks: Deauthorize & Data Deletion ── */

export async function handleMetaDeauthorize(metaUserId: string): Promise<void> {
  if (!metaUserId) return;
  const accountsCol = await getSocialAccountsCollection();
  const postsCol = await getSocialPostsCollection();
  const accountMatch = { $or: [{ metaUserId }, { externalAccountId: metaUserId }] };

  const matchingAccounts = await accountsCol
    .find(accountMatch, { projection: { _id: 1 } })
    .toArray();
  const accountIds = matchingAccounts.map((a) => a._id!).filter(Boolean);

  if (accountIds.length > 0) {
    await postsCol.updateMany(
      { accountId: { $in: accountIds }, status: "scheduled" },
      {
        $set: {
          status: "cancelled",
          errorMessage: "Meta-Zugriff wurde über die Instagram/Facebook-Einstellungen widerrufen.",
          updatedAt: new Date(),
        },
      },
    );
  }

  await accountsCol.deleteMany(accountMatch);
}

export async function handleMetaDataDeletion(
  metaUserId: string,
  baseUrl: string,
): Promise<{ url: string; confirmation_code: string }> {
  const accountsCol = await getSocialAccountsCollection();
  const postsCol = await getSocialPostsCollection();
  const slotsCol = await getSocialSlotsCollection();
  const mediaCol = await getSocialMediaCollection();
  const logsCol = await getSocialDeletionLogsCollection();

  const requestedAt = new Date();
  const accountMatch = { $or: [{ metaUserId }, { externalAccountId: metaUserId }] };
  const matchingAccounts = await accountsCol
    .find(accountMatch, { projection: { _id: 1, ownerUsername: 1 } })
    .toArray();

  const accountIds = matchingAccounts.map((a) => a._id!).filter(Boolean);
  const affectedOwners = [...new Set(matchingAccounts.map((a) => a.ownerUsername))];

  let deletedPosts = 0;
  let deletedSlots = 0;
  let deletedMedia = 0;

  if (accountIds.length > 0) {
    const [postRes, slotRes] = await Promise.all([
      postsCol.deleteMany({ accountId: { $in: accountIds } }),
      slotsCol.deleteMany({ accountId: { $in: accountIds } }),
    ]);
    deletedPosts = postRes.deletedCount ?? 0;
    deletedSlots = slotRes.deletedCount ?? 0;
  }

  const accRes = await accountsCol.deleteMany(accountMatch);
  const deletedAccounts = accRes.deletedCount ?? 0;

  // Medien & nutzerweite Zeitslots aufräumen, sofern keine weiteren Konten oder Posts existieren
  for (const ownerUsername of affectedOwners) {
    const remainingAccounts = await accountsCol.countDocuments({ ownerUsername });
    if (remainingAccounts === 0) {
      const ownerSlotRes = await slotsCol.deleteMany({ ownerUsername, platform: "instagram" });
      deletedSlots += ownerSlotRes.deletedCount ?? 0;
    }

    const remainingPosts = await postsCol.countDocuments({ ownerUsername });
    if (remainingAccounts === 0 && remainingPosts === 0) {
      const ownerMedia = await mediaCol.find({ ownerUsername }).toArray();
      for (const asset of ownerMedia) {
        await deleteWebdavAssetSafe(asset.remotePath);
      }
      const mediaRes = await mediaCol.deleteMany({ ownerUsername });
      deletedMedia += mediaRes.deletedCount ?? 0;
    }
  }

  const confirmationCode = randomBytes(9).toString("hex").toUpperCase();
  const metaUserIdHash = createHash("sha256").update(metaUserId, "utf8").digest("hex");
  const completedAt = new Date();
  const expiresAt = new Date(completedAt.getTime() + 180 * 24 * 60 * 60 * 1000);

  await logsCol.insertOne({
    confirmationCode,
    metaUserIdHash,
    status: "completed",
    deletedAccounts,
    deletedPosts,
    deletedSlots,
    deletedMedia,
    requestedAt,
    completedAt,
    expiresAt,
  });

  const cleanBase = baseUrl.replace(/\/+$/, "");
  return {
    url: `${cleanBase}/datenschutz/social-media-loeschung?code=${encodeURIComponent(confirmationCode)}`,
    confirmation_code: confirmationCode,
  };
}

export async function extractSignedRequestFromRequest(request: Request): Promise<string | null> {
  const contentType = (request.headers.get("content-type") || "").toLowerCase();
  if (contentType.includes("application/json")) {
    const json = (await request.json().catch(() => null)) as { signed_request?: unknown } | null;
    return typeof json?.signed_request === "string" ? json.signed_request : null;
  }
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData().catch(() => null);
    const val = form?.get("signed_request");
    return typeof val === "string" ? val : null;
  }
  const raw = await request.text().catch(() => "");
  if (!raw) return null;
  const params = new URLSearchParams(raw);
  const sr = params.get("signed_request");
  if (sr) return sr;
  try {
    const json = JSON.parse(raw) as { signed_request?: unknown };
    return typeof json.signed_request === "string" ? json.signed_request : null;
  } catch {
    return null;
  }
}

export async function upsertConnectedInstagramAccounts(opts: {
  ownerUsername: string;
  metaUserId: string;
  accounts: ConnectedInstagramAccountInfo[];
  scopes: string[];
}): Promise<number> {
  const col = await getSocialAccountsCollection();
  const now = new Date();
  let count = 0;

  for (const acc of opts.accounts) {
    const encryptedAccessToken = encryptSecret(acc.accessToken);
    await col.updateOne(
      {
        ownerUsername: opts.ownerUsername,
        platform: "instagram",
        externalAccountId: acc.externalAccountId,
      },
      {
        $set: {
          authProvider: "facebook_login",
          username: acc.username,
          displayName: acc.displayName,
          profilePictureUrl: acc.profilePictureUrl,
          linkedPageId: acc.linkedPageId || undefined,
          linkedPageName: acc.linkedPageName || undefined,
          metaUserId: opts.metaUserId,
          encryptedAccessToken,
          tokenExpiresAt: null, // Page-Tokens aus Long-Lived User-Token laufen regulär nicht ab
          scopes: opts.scopes,
          status: "active",
          lastError: null,
          updatedAt: now,
        },
        $setOnInsert: {
          createdAt: now,
        },
      },
      { upsert: true },
    );
    count++;
  }

  return count;
}
