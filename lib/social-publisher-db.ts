import { randomUUID } from "node:crypto";
import type { Collection, ObjectId } from "mongodb";
import { getDatabase } from "@/lib/mongodb";
import { davPut } from "@/lib/bucharena-webdav";
import { getWebdavClient, getWebdavUploadDir } from "@/lib/webdav-storage";
import {
  inferMediaKindFromMime,
  type ScheduleMode,
  type SocialMediaKind,
  type SocialPlatform,
  type YouTubeOptions,
  type SocialPostFormat,
  type SocialPostStatus,
} from "@/lib/social-publisher";

export type SocialAccountDoc = {
  _id?: ObjectId;
  ownerUsername: string;
  platform: SocialPlatform;
  authProvider?: "instagram_login" | "facebook_login" | "google";
  accountType?: string;
  externalAccountId: string; // z. B. IG User ID
  username: string;
  displayName?: string;
  profilePictureUrl?: string;
  linkedPageId?: string;
  linkedPageName?: string;
  metaUserId?: string;
  encryptedAccessToken: string;
  tokenExpiresAt?: Date | null;
  scopes: string[];
  status: "active" | "needs_reconnect";
  lastError?: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type SocialMediaAssetDoc = {
  _id?: ObjectId;
  ownerUsername: string;
  kind: SocialMediaKind;
  originalName: string;
  fileName: string;
  remotePath: string;
  mimeType: string;
  size: number;
  width?: number;
  height?: number;
  durationSec?: number;
  createdAt: Date;
};

export type SocialTimeSlotDoc = {
  _id?: ObjectId;
  ownerUsername: string;
  platform: SocialPlatform;
  accountId?: ObjectId | null;
  weekday: number;
  time: string;
  timezone: string;
  enabled: boolean;
  label?: string;
  createdAt: Date;
  updatedAt: Date;
};

export type SocialPostMediaEntry = {
  mediaId: ObjectId;
  kind: SocialMediaKind;
  altText?: string;
};

export type SocialPostDoc = {
  _id?: ObjectId;
  ownerUsername: string;
  platform: SocialPlatform;
  accountId: ObjectId | null;
  format: SocialPostFormat;
  items: SocialPostMediaEntry[];
  caption: string;
  youtube?: YouTubeOptions;
  youtubePrivacy?: string;
  collaborators: string[];
  isAiGenerated: boolean;
  firstComment?: string;
  firstCommentStatus?: "posted" | "failed" | "skipped";
  firstCommentId?: string;
  firstCommentError?: string;
  shareToFeed: boolean;
  coverMediaId?: ObjectId | null;
  thumbOffsetMs?: number;
  scheduleMode: ScheduleMode;
  scheduledFor?: Date | null;
  slotId?: ObjectId | null;
  timezone: string;
  status: SocialPostStatus;
  attempts: number;
  lastAttemptAt?: Date | null;
  publishedAt?: Date | null;
  remoteContainerId?: string;
  facebookReelCheckAt?: Date;
  remoteMediaId?: string;
  remotePermalink?: string;
  errorMessage?: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type SocialDeletionLogDoc = {
  _id?: ObjectId;
  confirmationCode: string;
  metaUserIdHash: string;
  status: "completed";
  deletedAccounts: number;
  deletedPosts: number;
  deletedSlots?: number;
  deletedMedia: number;
  requestedAt: Date;
  completedAt: Date;
  expiresAt?: Date;
};

let accountsIndexSetup: Promise<void> | undefined;
let mediaIndexSetup: Promise<void> | undefined;
let slotsIndexSetup: Promise<void> | undefined;
let postsIndexSetup: Promise<void> | undefined;
let deletionIndexSetup: Promise<void> | undefined;

export async function getSocialAccountsCollection(): Promise<Collection<SocialAccountDoc>> {
  const db = await getDatabase();
  const col = db.collection<SocialAccountDoc>("social_publisher_accounts");
  accountsIndexSetup ??= (async () => {
    await col.createIndex(
      { ownerUsername: 1, platform: 1, externalAccountId: 1 },
      { unique: true, name: "social_accounts_owner_platform_ext_uniq" },
    );
    await col.createIndex({ metaUserId: 1 }, { name: "social_accounts_meta_user" });
    await col.createIndex(
      { authProvider: 1, status: 1, tokenExpiresAt: 1 },
      { name: "social_accounts_refresh_idx" },
    );
  })().catch((err) => {
    accountsIndexSetup = undefined;
    throw err;
  });
  await accountsIndexSetup;
  return col;
}

export async function getSocialMediaCollection(): Promise<Collection<SocialMediaAssetDoc>> {
  const db = await getDatabase();
  const col = db.collection<SocialMediaAssetDoc>("social_publisher_media");
  mediaIndexSetup ??= col
    .createIndex({ ownerUsername: 1, createdAt: -1 }, { name: "social_media_owner_created" })
    .then(() => undefined)
    .catch((err) => {
      mediaIndexSetup = undefined;
      throw err;
    });
  await mediaIndexSetup;
  return col;
}

export async function getSocialSlotsCollection(): Promise<Collection<SocialTimeSlotDoc>> {
  const db = await getDatabase();
  const col = db.collection<SocialTimeSlotDoc>("social_publisher_slots");
  slotsIndexSetup ??= col
    .createIndex({ ownerUsername: 1, platform: 1, enabled: 1 }, { name: "social_slots_owner_platform" })
    .then(() => undefined)
    .catch((err) => {
      slotsIndexSetup = undefined;
      throw err;
    });
  await slotsIndexSetup;
  return col;
}

export async function getSocialPostsCollection(): Promise<Collection<SocialPostDoc>> {
  const db = await getDatabase();
  const col = db.collection<SocialPostDoc>("social_publisher_posts");
  postsIndexSetup ??= (async () => {
    await col.createIndex({ ownerUsername: 1, createdAt: -1 }, { name: "social_posts_owner_created" });
    await col.createIndex({ status: 1, scheduledFor: 1 }, { name: "social_posts_status_scheduled" });
    await col.createIndex({ facebookReelCheckAt: 1 }, {
      name: "social_posts_facebook_reel_check",
      partialFilterExpression: { facebookReelCheckAt: { $exists: true } },
    });
  })().catch((err) => {
    postsIndexSetup = undefined;
    throw err;
  });
  await postsIndexSetup;
  return col;
}

export async function getSocialDeletionLogsCollection(): Promise<Collection<SocialDeletionLogDoc>> {
  const db = await getDatabase();
  const col = db.collection<SocialDeletionLogDoc>("social_publisher_deletion_logs");
  deletionIndexSetup ??= (async () => {
    await col.createIndex(
      { confirmationCode: 1 },
      { unique: true, name: "social_deletion_code_uniq" },
    );
    await col.createIndex(
      { expiresAt: 1 },
      { expireAfterSeconds: 0, name: "social_deletion_logs_ttl" },
    );
  })().catch((err) => {
    deletionIndexSetup = undefined;
    throw err;
  });
  await deletionIndexSetup;
  return col;
}

export async function deleteWebdavAssetSafe(remotePath: string): Promise<void> {
  try {
    const client = getWebdavClient();
    await client.deleteFile(remotePath);
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status === 404) return;
    console.warn("[social-publisher] WebDAV delete warning:", remotePath, err instanceof Error ? err.message : err);
  }
}

export function sanitizePublisherPathSegment(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9_-]/g, "_").slice(0, 48) || "user";
}

export function normalizeMediaMime(mimeType: string, fileName: string): string {
  const clean = (mimeType || "").split(";")[0].trim().toLowerCase();
  if (clean === "image/jpg") return "image/jpeg";
  if (clean) return clean;
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "mp4") return "video/mp4";
  if (ext === "mov") return "video/quicktime";
  return "";
}

function extensionForMime(mimeType: string, originalName: string): string {
  if (mimeType === "image/jpeg") return "jpg";
  if (mimeType === "image/png") return "png";
  if (mimeType === "video/mp4") return "mp4";
  if (mimeType === "video/quicktime") return "mov";
  const ext = originalName.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "");
  return ext || "bin";
}

export async function saveSocialMediaToWebdav(opts: {
  ownerUsername: string;
  originalName: string;
  mimeType: string;
  buffer: Buffer;
  width?: number;
  height?: number;
  durationSec?: number;
}): Promise<SocialMediaAssetDoc> {
  const normalizedMime = normalizeMediaMime(opts.mimeType, opts.originalName);
  const kind = inferMediaKindFromMime(normalizedMime);
  if (!kind) {
    throw new Error(
      "Nicht unterstütztes Dateiformat. Erlaubt sind JPG, PNG, MP4 und MOV.",
    );
  }

  const uploadDir = getWebdavUploadDir();
  const safeUser = sanitizePublisherPathSegment(opts.ownerUsername);
  const ext = extensionForMime(normalizedMime, opts.originalName);
  const fileName = `${Date.now()}-${randomUUID()}.${ext}`;
  const remoteDir = `/${uploadDir}/social-publisher/${safeUser}`;
  const remotePath = `${remoteDir}/${fileName}`;

  // Use the same bounded WebDAV requests and retries as the chunk uploader.
  if (!(await davPut(remotePath.slice(1), opts.buffer, normalizedMime))) {
    throw new Error("WebDAV ist nicht konfiguriert.");
  }

  const doc: SocialMediaAssetDoc = {
    ownerUsername: opts.ownerUsername,
    kind,
    originalName: opts.originalName || fileName,
    fileName,
    remotePath,
    mimeType: normalizedMime,
    size: opts.buffer.byteLength,
    ...(typeof opts.width === "number" && opts.width > 0 ? { width: Math.round(opts.width) } : {}),
    ...(typeof opts.height === "number" && opts.height > 0 ? { height: Math.round(opts.height) } : {}),
    ...(typeof opts.durationSec === "number" && opts.durationSec > 0
      ? { durationSec: Math.round(opts.durationSec * 10) / 10 }
      : {}),
    createdAt: new Date(),
  };

  const col = await getSocialMediaCollection();
  const res = await col.insertOne(doc);
  return { ...doc, _id: res.insertedId };
}

export function serializeMediaAsset(doc: SocialMediaAssetDoc) {
  const id = doc._id!.toString();
  return {
    id,
    kind: doc.kind,
    originalName: doc.originalName,
    fileName: doc.fileName,
    mimeType: doc.mimeType,
    size: doc.size,
    width: doc.width ?? null,
    height: doc.height ?? null,
    durationSec: doc.durationSec ?? null,
    previewUrl: `/api/social-media/publisher/media/${id}`,
    createdAt: doc.createdAt,
  };
}

export async function enrichAndSerializePosts(
  ownerUsername: string,
  posts: SocialPostDoc[],
) {
  if (posts.length === 0) return [];

  const accountIds = [...new Set(posts.flatMap((p) => p.accountId ? [p.accountId] : []))];
  const mediaIds: ObjectId[] = [];
  for (const p of posts) {
    for (const item of p.items) mediaIds.push(item.mediaId);
    if (p.coverMediaId) mediaIds.push(p.coverMediaId);
  }

  const [accountsCol, mediaCol] = await Promise.all([
    getSocialAccountsCollection(),
    getSocialMediaCollection(),
  ]);

  const [accountDocs, mediaDocs] = await Promise.all([
    accountsCol
      .find(
        { _id: { $in: accountIds }, ownerUsername },
        { projection: { username: 1, displayName: 1, platform: 1, profilePictureUrl: 1 } },
      )
      .toArray(),
    mediaIds.length > 0
      ? mediaCol.find({ _id: { $in: mediaIds }, ownerUsername }).toArray()
      : Promise.resolve([]),
  ]);

  const accountMap = new Map(accountDocs.map((a) => [a._id!.toString(), a]));
  const mediaMap = new Map(mediaDocs.map((m) => [m._id!.toString(), serializeMediaAsset(m)]));

  return posts.map((post) => {
    const acc = post.accountId ? accountMap.get(post.accountId.toString()) : null;
    return {
      id: post._id!.toString(),
      platform: post.platform,
      accountId: post.accountId?.toString() ?? null,
      account: acc
        ? {
            id: acc._id!.toString(),
            platform: acc.platform,
            username: acc.username,
            displayName: acc.displayName ?? acc.username,
            profilePictureUrl: acc.profilePictureUrl ?? null,
          }
        : null,
      format: post.format,
      items: post.items.map((item) => ({
        mediaId: item.mediaId.toString(),
        kind: item.kind,
        altText: item.altText ?? "",
        media: mediaMap.get(item.mediaId.toString()) ?? null,
      })),
      caption: post.caption,
      youtube: post.youtube,
      youtubePrivacy: post.youtubePrivacy,
      collaborators: post.collaborators,
      isAiGenerated: post.isAiGenerated,
      firstComment: post.firstComment ?? "",
      firstCommentStatus: post.firstCommentStatus ?? null,
      firstCommentId: post.firstCommentId ?? null,
      firstCommentError: post.firstCommentError ?? null,
      shareToFeed: post.shareToFeed,
      coverMediaId: post.coverMediaId ? post.coverMediaId.toString() : null,
      coverMedia: post.coverMediaId ? mediaMap.get(post.coverMediaId.toString()) ?? null : null,
      thumbOffsetMs: post.thumbOffsetMs ?? null,
      scheduleMode: post.scheduleMode,
      scheduledFor: post.scheduledFor ?? null,
      slotId: post.slotId ? post.slotId.toString() : null,
      timezone: post.timezone,
      status: post.status,
      attempts: post.attempts,
      lastAttemptAt: post.lastAttemptAt ?? null,
      publishedAt: post.publishedAt ?? null,
      remoteMediaId: post.remoteMediaId ?? null,
      remotePermalink: post.remotePermalink ?? null,
      errorMessage: post.errorMessage ?? null,
      createdAt: post.createdAt,
      updatedAt: post.updatedAt,
    };
  });
}

