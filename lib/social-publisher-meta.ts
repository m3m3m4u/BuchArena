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
  signMediaAccessParams,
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

export function getMetaOAuthScopes(): string[] {
  const raw = process.env.META_OAUTH_SCOPES?.trim();
  if (!raw) return [...META_INSTAGRAM_SCOPES];
  const parsed = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return parsed.length > 0 ? [...new Set(parsed)] : [...META_INSTAGRAM_SCOPES];
}

export function getMetaConfig() {
  return {
    appId: process.env.META_APP_ID?.trim() ?? "",
    appSecret: process.env.META_APP_SECRET?.trim() ?? "",
    graphVersion: process.env.META_GRAPH_API_VERSION?.trim() || "v25.0",
  };
}

export function isMetaConfigured(): boolean {
  const cfg = getMetaConfig();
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
  },
): Promise<T> {
  const { graphVersion } = getMetaConfig();
  const cleanPath = path.replace(/^\/+/, "");
  const url = new URL(`https://graph.facebook.com/${graphVersion}/${cleanPath}`);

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

export function buildMetaOAuthUrl(state: string, redirectUri: string): string {
  const { appId, graphVersion } = getMetaConfig();
  if (!appId) {
    throw new Error("META_APP_ID ist nicht konfiguriert.");
  }
  const url = new URL(`https://www.facebook.com/${graphVersion}/dialog/oauth`);
  url.searchParams.set("client_id", appId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("scope", getMetaOAuthScopes().join(","));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("auth_type", "rerequest");
  return url.toString();
}

export interface ConnectedInstagramAccountInfo {
  externalAccountId: string;
  username: string;
  displayName?: string;
  profilePictureUrl?: string;
  linkedPageId: string;
  linkedPageName: string;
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
  const { appId, appSecret } = getMetaConfig();
  if (!appId || !appSecret) {
    throw new Error("META_APP_ID oder META_APP_SECRET fehlt.");
  }

  // 1. Code gegen kurzlebiges User-Token tauschen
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

  // 2. Kurzlebiges Token in langlebiges User-Token (ca. 60 Tage) tauschen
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
  const longUserToken = longTokenRes.access_token || shortTokenRes.access_token;

  // 3. Meta-User-ID abrufen (wichtig für Deauthorize & Data-Deletion Callbacks)
  const meRes = await graphRequest<{ id: string; name?: string }>("me", {
    query: {
      fields: "id,name",
      access_token: longUserToken,
    },
  });

  // 4. Verknüpfte Facebook-Seiten und deren Instagram-Business/Creator-Konten abrufen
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
      access_token: longUserToken,
    },
  });

  const igAccounts: ConnectedInstagramAccountInfo[] = [];
  for (const page of accountsRes.data ?? []) {
    const ig = page.instagram_business_account;
    if (!ig?.id) continue;
    igAccounts.push({
      externalAccountId: ig.id,
      username: ig.username || ig.id,
      displayName: ig.name || ig.username,
      profilePictureUrl: ig.profile_picture_url,
      linkedPageId: page.id,
      linkedPageName: page.name,
      accessToken: page.access_token || longUserToken,
    });
  }

  return {
    metaUserId: meRes.id,
    accounts: igAccounts,
    scopes: getMetaOAuthScopes(),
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
): Promise<{ quotaUsage?: number; quotaTotal?: number } | null> {
  try {
    const res = await graphRequest<{
      data?: Array<{
        quota_usage?: number;
        config?: { quota_total?: number };
      }>;
    }>(`${igUserId}/content_publishing_limit`, {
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
): Promise<void> {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    const statusRes = await graphRequest<{
      id: string;
      status_code?: string;
      status?: string;
    }>(containerId, {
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
        method: "POST",
        form: { ...params, access_token: accessToken },
      });
      finalContainerId = container.id;
      await waitForContainerReady(finalContainerId, accessToken, 60_000, 3_000);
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
        method: "POST",
        form: { ...params, access_token: accessToken },
      });
      finalContainerId = container.id;
      await waitForContainerReady(finalContainerId, accessToken, 4 * 60_000, 4_000);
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
          method: "POST",
          form: { ...childParams, access_token: accessToken },
        });
        await waitForContainerReady(
          child.id,
          accessToken,
          item.kind === "video" ? 4 * 60_000 : 60_000,
          item.kind === "video" ? 4_000 : 2_500,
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
        method: "POST",
        form: { ...parentParams, access_token: accessToken },
      });
      finalContainerId = parent.id;
      await waitForContainerReady(finalContainerId, accessToken, 90_000, 3_000);
    }

    // Container veröffentlichen
    const published = await graphRequest<{ id: string }>(`${igUserId}/media_publish`, {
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

  const matchingAccounts = await accountsCol
    .find({ metaUserId }, { projection: { _id: 1 } })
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

  await accountsCol.deleteMany({ metaUserId });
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
  const matchingAccounts = await accountsCol
    .find({ metaUserId }, { projection: { _id: 1, ownerUsername: 1 } })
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

  const accRes = await accountsCol.deleteMany({ metaUserId });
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
          username: acc.username,
          displayName: acc.displayName,
          profilePictureUrl: acc.profilePictureUrl,
          linkedPageId: acc.linkedPageId,
          linkedPageName: acc.linkedPageName,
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
