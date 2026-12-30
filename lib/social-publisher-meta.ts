import { uploadYouTubeVideo, YouTubeReconnectError } from "./social-publisher-youtube";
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
  ensureSocialVideoInstagramReady,
  getSocialAccountsCollection,
  getSocialDeletionLogsCollection,
  getSocialMediaCollection,
  getSocialPostsCollection,
  getSocialSlotsCollection,
  toObjectId,
  type SocialPostDoc,
} from "@/lib/social-publisher-db";

export const FACEBOOK_PAGE_SCOPES = ["pages_show_list", "pages_read_engagement", "pages_manage_posts"] as const;
type MetaPlatform = "instagram" | "facebook";

function loginConfigId(platform: MetaPlatform) {
  const meta = getMetaConfig();
  if (platform === "instagram") return meta.configId;
  // Public Facebook Login for Business configuration, scoped to BuchArena's own app.
  return process.env.META_FACEBOOK_CONFIG_ID?.trim() ||
    (meta.appId === "1151467721029389" ? "1170329019196996" : "");
}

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
    signal?: AbortSignal;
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
    signal: opts?.signal ?? AbortSignal.timeout(30_000),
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

export function buildMetaOAuthUrl(state: string, redirectUri: string, platform: MetaPlatform = "instagram"): string {
  const { appId, graphVersion } = getMetaConfig();
  const configId = loginConfigId(platform);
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
    const scopes = platform === "facebook" ? FACEBOOK_PAGE_SCOPES : getMetaOAuthScopes();
    url.searchParams.set("scope", scopes.join(","));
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

export interface ConnectedMetaAccountInfo {
  externalAccountId: string;
  username: string;
  displayName?: string;
  profilePictureUrl?: string;
  linkedPageId?: string;
  linkedPageName?: string;
  accessToken: string;
}

async function discoverFacebookPages(token: string): Promise<ConnectedMetaAccountInfo[]> {
  const pages = new Map<string, ConnectedMetaAccountInfo>();
  const seen = new Set<string>();
  let after = "";
  do {
    const result: {
      data: Array<{ id: string; name: string; access_token?: string; tasks?: string[] }>;
      paging?: { next?: string; cursors?: { after?: string } };
    } = await graphRequest("me/accounts", {
      query: { fields: "id,name,access_token,tasks", access_token: token, limit: "100", after },
    });
    for (const page of result.data) {
      if (!page.access_token || !page.tasks?.some(t => t === "CREATE_CONTENT" || t === "PROFILE_PLUS_CREATE_CONTENT")) continue;
      pages.set(page.id, {
        externalAccountId: page.id, username: page.name, displayName: page.name,
        linkedPageId: page.id, linkedPageName: page.name, accessToken: page.access_token,
      });
    }
    after = result.paging?.next ? result.paging.cursors?.after ?? "" : "";
    if (seen.has(after)) break;
    seen.add(after);
  } while (after);
  return [...pages.values()];
}

export async function completeMetaOAuth(
  code: string,
  redirectUri: string,
  platform: MetaPlatform = "instagram",
): Promise<{
  metaUserId: string;
  accounts: ConnectedMetaAccountInfo[];
  scopes: string[];
}> {
  const { appId, appSecret } = getMetaConfig();
  const configId = loginConfigId(platform);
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

  // Facebook-Seiten nutzen Nutzer-Tokens, Instagram Unified Login dagegen Systemnutzer-Tokens.
  let effectiveToken = shortTokenRes.access_token;
  if (!configId || platform === "facebook") {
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

  if (platform === "facebook") {
    if (!metaUserId) throw new MetaGraphError("Facebook-Benutzer konnte nicht ermittelt werden.");
    const permissions = await graphRequest<{ data: { permission: string; status: string }[] }>(
      "me/permissions", { query: { access_token: effectiveToken } },
    );
    const missing = FACEBOOK_PAGE_SCOPES.filter(scope =>
      !permissions.data.some(p => p.permission === scope && p.status === "granted"),
    );
    if (missing.length) throw new MetaGraphError("Fehlende Facebook-Rechte: " + missing.join(", "));
    return { metaUserId, accounts: await discoverFacebookPages(effectiveToken), scopes: [...FACEBOOK_PAGE_SCOPES] };
  }

  const accountMap = new Map<string, ConnectedMetaAccountInfo>();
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

export async function fetchInstagramProfilePicture(
  igUserId: string,
  accessToken: string,
  host: "facebook" | "instagram",
): Promise<string | null> {
  const profile = await graphRequest<{ profile_picture_url?: string }>(encodeURIComponent(igUserId), {
    host,
    query: { fields: "profile_picture_url", access_token: accessToken },
    signal: AbortSignal.timeout(5_000),
  });
  if (!profile.profile_picture_url) return null;

  const url = new URL(profile.profile_picture_url);
  const isMetaCdn = ["cdninstagram.com", "fbcdn.net"].some(
    domain => url.hostname === domain || url.hostname.endsWith("." + domain),
  );
  return url.protocol === "https:" && !url.username && !url.password && isMetaCdn ? url.href : null;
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

export async function publishFacebookPhoto(
  pageId: string, accessToken: string, url: string, caption: string, altText?: string,
) {
  const photo = await graphRequest<{ id: string; post_id?: string }>(pageId + "/photos", {
    method: "POST",
    form: { access_token: accessToken, url, caption, ...(altText ? { alt_text_custom: altText } : {}) },
  });
  const remoteMediaId = photo.post_id || photo.id;
  if (!remoteMediaId) throw new MetaGraphError("Facebook hat keine Beitrags-ID zurückgegeben.");
  // A failed read must never trigger a second publication.
  let remotePermalink = "https://www.facebook.com/" + remoteMediaId;
  if (photo.post_id) {
    try {
      const info = await graphRequest<{ permalink_url?: string }>(photo.post_id, {
        query: { fields: "permalink_url", access_token: accessToken },
      });
      if (info.permalink_url) remotePermalink = info.permalink_url;
    } catch { /* Der direkte Link mit Beitrags-ID bleibt verwendbar. */ }
  }
  return { remoteMediaId, remotePermalink };
}

export async function uploadFacebookReel(accessToken: string, mediaUrl: string): Promise<string> {
  const session = await graphRequest<{ video_id?: string; upload_url?: string }>("me/video_reels", {
    method: "POST",
    form: { upload_phase: "start", access_token: accessToken },
    signal: AbortSignal.timeout(30_000),
  });
  if (!session.video_id || !/^\d+$/.test(session.video_id) || !session.upload_url) {
    throw new MetaGraphError("Facebook hat keine gültige Reel-Upload-Sitzung zurückgegeben.");
  }
  const uploadUrl = new URL(session.upload_url);
  // The returned URL receives the Page token. Never send it to other hosts or follow redirects.
  if (uploadUrl.origin !== "https://rupload.facebook.com" ||
      uploadUrl.username || uploadUrl.password ||
      !/^\/video-upload\/v\d+\.\d+\/\d+$/.test(uploadUrl.pathname) ||
      !uploadUrl.pathname.endsWith("/" + session.video_id)) {
    throw new MetaGraphError("Facebook hat eine ungültige Reel-Upload-Adresse zurückgegeben.");
  }
  const response = await fetch(uploadUrl, {
    method: "POST",
    redirect: "error",
    headers: { Authorization: "OAuth " + accessToken, file_url: mediaUrl },
    signal: AbortSignal.timeout(90_000),
  });
  const upload = await response.json().catch(() => null) as { success?: boolean; error?: { code?: number } } | null;
  if (!response.ok || upload?.success !== true) {
    throw new MetaGraphError("Facebook konnte das Reel-Video nicht übernehmen. Prüfe die Videodatei und versuche es erneut.", {
      status: response.status, code: upload?.error?.code,
    });
  }
  return session.video_id;
}

export async function requestFacebookReelPublication(accessToken: string, videoId: string, caption: string) {
  const result = await graphRequest<{ success?: boolean }>("me/video_reels", {
    method: "POST",
    form: {
      upload_phase: "finish", video_state: "PUBLISHED", video_id: videoId,
      description: caption, access_token: accessToken,
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (result.success !== true) throw new MetaGraphError("Facebook hat die Veröffentlichung des Reels nicht bestätigt.");
}

export async function readFacebookReelStatus(accessToken: string, videoId: string) {
  type Phase = { status?: string };
  const { status } = await graphRequest<{
    status?: { video_status?: string; uploading_phase?: Phase; processing_phase?: Phase; publishing_phase?: Phase };
  }>(videoId, {
    query: { fields: "status", access_token: accessToken },
    signal: AbortSignal.timeout(20_000),
  });
  const phase = status?.publishing_phase?.status?.toLowerCase();
  if (phase === "complete") {
    return { state: "published" as const, permalink: "https://www.facebook.com/reel/" + videoId };
  }
  const phases = [status?.video_status, status?.uploading_phase?.status, status?.processing_phase?.status, phase];
  if (phases.some(value => /^(error|failed|expired)$/i.test(value ?? ""))) {
    return { state: "failed" as const };
  }
  return { state: "pending" as const, notStarted: phase === "not_started" };
}

const FACEBOOK_REEL_CHECK_INTERVAL = 60_000;
const FACEBOOK_REEL_CHECK_TIMEOUT = 60 * 60_000;

export async function checkDueFacebookReels(now: Date) {
  const posts = await getSocialPostsCollection();
  const accounts = await getSocialAccountsCollection();
  for (let checked = 0; checked < 5; checked++) {
    const post = await posts.findOneAndUpdate(
      { platform: "facebook", format: "reel", status: "publishing", facebookReelCheckAt: { $lte: now } },
      { $set: { facebookReelCheckAt: new Date(Date.now() + FACEBOOK_REEL_CHECK_INTERVAL) } },
      { sort: { facebookReelCheckAt: 1 }, returnDocument: "after" },
    );
    if (!post) return;
    const filter = { _id: post._id, status: "publishing" as const, remoteContainerId: post.remoteContainerId };
    const fail = (errorMessage: string, clearVideoId = false) => posts.updateOne(filter, {
      $set: { status: "failed", errorMessage, updatedAt: new Date() },
      $unset: { facebookReelCheckAt: "", ...(clearVideoId && { remoteContainerId: "" }) },
    });
    try {
      const accountObjectId = toObjectId(post.accountId);
      const account = accountObjectId && await accounts.findOne({
        _id: accountObjectId, ownerUsername: post.ownerUsername, platform: "facebook", status: "active",
      });
      if (!account || !post.remoteContainerId) {
        await fail("Die Facebook-Seitenverbindung fehlt oder wurde getrennt.");
        continue;
      }
      const result = await readFacebookReelStatus(decryptSecret(account.encryptedAccessToken), post.remoteContainerId);
      if (result.state === "published") {
        const publishedAt = new Date();
        await posts.updateOne(filter, {
          $set: {
            status: "published", publishedAt, updatedAt: publishedAt,
            remoteMediaId: post.remoteContainerId, remotePermalink: result.permalink,
          },
          $unset: { facebookReelCheckAt: "" },
        });
        continue;
      }
      if (result.state === "failed") {
        await fail("Facebook hat das Reel nicht verarbeitet. Prüfe das Video und versuche es erneut.", true);
        continue;
      }
    } catch (error) {
      const accountObjectId = toObjectId(post.accountId);
      if (error instanceof MetaGraphError && error.code === 190 && accountObjectId) {
        await accounts.updateOne({ _id: accountObjectId }, {
          $set: { status: "needs_reconnect", updatedAt: new Date(), lastError: "Facebook-Verbindung abgelaufen." },
        });
        await fail("Verbinde die Facebook-Seite erneut und prüfe dann das Reel.");
        continue;
      }
    }
    if (post.lastAttemptAt && now.getTime() - post.lastAttemptAt.getTime() >= FACEBOOK_REEL_CHECK_TIMEOUT) {
      await fail("Facebook hat die Veröffentlichung nicht rechtzeitig bestätigt. Prüfe die Seite oder frage den Status erneut ab.");
    }
  }
}

export async function publishSocialPost(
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
      platform: { $in: ["instagram", "facebook", "youtube"] },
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
    const accountObjectId = toObjectId(claimed.accountId);
    if (!accountObjectId) throw new Error("Fehlende Kontoverbindung.");
    const account = await accountsCol.findOne({
      _id: accountObjectId,
      ownerUsername: claimed.ownerUsername,
      platform: claimed.platform,
    });

    if (!account) {
      throw new Error("Das verknüpfte Konto wurde nicht gefunden.");
    }
    if (account.status !== "active") {
      throw new Error("Das Konto muss zuerst neu verbunden werden.");
    }

    const accessToken = decryptSecret(account.encryptedAccessToken);
    const igUserId = account.externalAccountId;
    const apiHost: "instagram" | "facebook" =
      account.authProvider === "instagram_login" ? "instagram" : "facebook";

    const mediaIdMap = new Map<string, ObjectId>();
    for (const i of claimed.items) {
      const mediaObjectId = toObjectId(i.mediaId);
      if (mediaObjectId) mediaIdMap.set(mediaObjectId.toString(), mediaObjectId);
    }
    const coverObjectId = toObjectId(claimed.coverMediaId);
    if (coverObjectId) mediaIdMap.set(coverObjectId.toString(), coverObjectId);
    const mediaIds = [...mediaIdMap.values()];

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

    if (
      claimed.platform === "instagram" ||
      (claimed.platform === "facebook" && claimed.format === "reel")
    ) {
      for (const item of claimed.items) {
        if (item.kind !== "video") continue;
        const key = item.mediaId.toString();
        const mediaDoc = mediaMap.get(key);
        if (mediaDoc && !mediaDoc.instagramReady) {
          const ready = await ensureSocialVideoInstagramReady(mediaDoc);
          mediaMap.set(key, ready);
        }
      }
    }

    if (claimed.platform === "youtube") {
      const media = mediaDocs[0];
      if (account.authProvider !== "google" || !claimed.youtube || claimed.items.length !== 1 ||
          claimed.format !== "reel" || media?.kind !== "video") throw new Error("Ungültiger YouTube-Auftrag.");
      const result = await uploadYouTubeVideo(accessToken, media, claimed.youtube, claimed.caption);
      const finishedAt = new Date();
      const updated = await postsCol.findOneAndUpdate(
        { _id: claimed._id },
        { $set: { status: "published", publishedAt: finishedAt, updatedAt: finishedAt, ...result, errorMessage: null } },
        { returnDocument: "after" },
      );
      return { ok: true, post: updated ?? claimed };
    }

    if (claimed.platform === "facebook") {
      const item = claimed.items[0];
      const expectedKind = claimed.format === "image" ? "image" : claimed.format === "reel" ? "video" : null;
      if (!expectedKind || claimed.items.length !== 1 || item?.kind !== expectedKind ||
          mediaMap.get(item.mediaId.toString())?.kind !== expectedKind) {
        throw new Error("Facebook benötigt ein einzelnes Bild oder ein Reel-Video.");
      }
      const mediaUrl = buildSignedPublicMediaUrl(effectiveBaseUrl, item.mediaId.toString());
      if (claimed.format === "reel") {
        let videoId = claimed.remoteContainerId;
        const previous = videoId ? await readFacebookReelStatus(accessToken, videoId) : null;
        if (previous?.state === "published" && videoId) {
          const publishedAt = new Date();
          const updated = await postsCol.findOneAndUpdate({ _id: claimed._id }, {
            $set: {
              status: "published", publishedAt, updatedAt: publishedAt,
              remoteMediaId: videoId, remotePermalink: previous.permalink,
            },
            $unset: { facebookReelCheckAt: "" },
          }, { returnDocument: "after" });
          return { ok: true, post: updated ?? claimed };
        }

        const needsUpload = !videoId || previous?.state === "failed";
        if (needsUpload) videoId = await uploadFacebookReel(accessToken, mediaUrl);
        if (!videoId) throw new Error("Facebook hat keine Reel-ID zurückgegeben.");

        // Store the ID before finish so an interrupted request cannot create a duplicate reel.
        const queued = await postsCol.findOneAndUpdate({ _id: claimed._id }, {
          $set: {
            remoteContainerId: videoId,
            facebookReelCheckAt: new Date(Date.now() + FACEBOOK_REEL_CHECK_INTERVAL),
          },
        }, { returnDocument: "after" });
        if (!queued) throw new Error("Der Reel-Eintrag ist nicht mehr verfügbar.");
        if (needsUpload || (previous?.state === "pending" && previous.notStarted)) {
          try {
            await requestFacebookReelPublication(accessToken, videoId, claimed.caption);
          } catch (error) {
            if (error instanceof MetaGraphError && error.status >= 400 && error.status < 500) throw error;
            // A timeout or server error may still have triggered publishing. Poll this exact video ID.
          }
        }
        return { ok: true, post: queued };
      }
      const result = await publishFacebookPhoto(account.externalAccountId, accessToken, mediaUrl, claimed.caption, item.altText);
      const finishedAt = new Date();
      const updated = await postsCol.findOneAndUpdate(
        { _id: claimed._id },
        { $set: { status: "published", publishedAt: finishedAt, updatedAt: finishedAt, ...result, errorMessage: null } },
        { returnDocument: "after" },
      );
      return { ok: true, post: updated ?? claimed };
    }
    if (claimed.platform !== "instagram") throw new Error("Unbekannte Plattform.");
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

    const accountObjectId = toObjectId(claimed.accountId);
    if (accountObjectId && (err instanceof YouTubeReconnectError || (err instanceof MetaGraphError && err.code === 190))) {
      await accountsCol
        .updateOne(
          { _id: accountObjectId },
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
        $unset: { facebookReelCheckAt: "" },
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
  const accountMatch = { platform: { $in: ["instagram", "facebook"] as const }, $or: [{ metaUserId }, { externalAccountId: metaUserId }] };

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
  const accountMatch = { platform: { $in: ["instagram", "facebook"] as const }, $or: [{ metaUserId }, { externalAccountId: metaUserId }] };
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
      const ownerSlotRes = await slotsCol.deleteMany({ ownerUsername, platform: { $in: ["instagram", "facebook"] } });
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

export async function upsertConnectedMetaAccounts(opts: {
  platform: MetaPlatform;
  ownerUsername: string;
  metaUserId: string;
  accounts: ConnectedMetaAccountInfo[];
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
        platform: opts.platform,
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
