import { randomUUID } from "node:crypto";
import { ObjectId, type Collection } from "mongodb";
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
import {
  normalizeVideoForInstagram,
  type VideoNormalizationSummary,
} from "@/lib/social-publisher-video";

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
  instagramReady?: boolean;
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
  if (clean === "video/mov") return "video/quicktime";
  if (clean) return clean;
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "mp4") return "video/mp4";
  if (ext === "mov") return "video/quicktime";
  if (ext === "m4v") return "video/x-m4v";
  if (ext === "webm") return "video/webm";
  if (ext === "mkv") return "video/x-matroska";
  return "";
}

function extensionForMime(mimeType: string, originalName: string): string {
  if (mimeType === "image/jpeg") return "jpg";
  if (mimeType === "image/png") return "png";
  if (mimeType === "video/mp4") return "mp4";
  if (mimeType === "video/quicktime") return "mov";
  if (mimeType === "video/x-m4v") return "m4v";
  if (mimeType === "video/webm") return "webm";
  if (mimeType === "video/x-matroska") return "mkv";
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
}): Promise<{ asset: SocialMediaAssetDoc; videoConversion?: VideoNormalizationSummary }> {
  const normalizedMime = normalizeMediaMime(opts.mimeType, opts.originalName);
  const kind = inferMediaKindFromMime(normalizedMime);
  if (!kind) {
    throw new Error(
      "Nicht unterstütztes Dateiformat. Erlaubt sind JPG, PNG, MP4, MOV, M4V, WebM und MKV.",
    );
  }

  let finalBuffer = opts.buffer;
  let finalMime = normalizedMime;
  let finalWidth = opts.width;
  let finalHeight = opts.height;
  let finalDurationSec = opts.durationSec;
  let instagramReady: boolean | undefined;
  let videoConversion: VideoNormalizationSummary | undefined;

  if (kind === "video") {
    const normalized = await normalizeVideoForInstagram(opts.buffer, opts.originalName);
    finalBuffer = normalized.buffer;
    finalMime = normalized.mimeType;
    finalWidth = normalized.width ?? finalWidth;
    finalHeight = normalized.height ?? finalHeight;
    finalDurationSec = normalized.durationSec ?? finalDurationSec;
    instagramReady = true;
    videoConversion = { action: normalized.action, reasons: normalized.reasons };
    if (normalized.action !== "keep") {
      console.info("[social-publisher] Video für Instagram normalisiert:", {
        owner: opts.ownerUsername,
        originalName: opts.originalName,
        action: normalized.action,
        reasons: normalized.reasons,
        inputBytes: opts.buffer.byteLength,
        outputBytes: finalBuffer.byteLength,
      });
    }
  }

  const uploadDir = getWebdavUploadDir();
  const safeUser = sanitizePublisherPathSegment(opts.ownerUsername);
  const ext = extensionForMime(finalMime, opts.originalName);
  const fileName = `${Date.now()}-${randomUUID()}.${ext}`;
  const remoteDir = `/${uploadDir}/social-publisher/${safeUser}`;
  const remotePath = `${remoteDir}/${fileName}`;

  // Use the same bounded WebDAV requests and retries as the chunk uploader.
  if (!(await davPut(remotePath.slice(1), finalBuffer, finalMime))) {
    throw new Error("WebDAV ist nicht konfiguriert.");
  }

  const doc: SocialMediaAssetDoc = {
    ownerUsername: opts.ownerUsername,
    kind,
    originalName: opts.originalName || fileName,
    fileName,
    remotePath,
    mimeType: finalMime,
    size: finalBuffer.byteLength,
    ...(typeof finalWidth === "number" && finalWidth > 0 ? { width: Math.round(finalWidth) } : {}),
    ...(typeof finalHeight === "number" && finalHeight > 0 ? { height: Math.round(finalHeight) } : {}),
    ...(typeof finalDurationSec === "number" && finalDurationSec > 0
      ? { durationSec: Math.round(finalDurationSec * 10) / 10 }
      : {}),
    ...(instagramReady ? { instagramReady: true } : {}),
    createdAt: new Date(),
  };

  const col = await getSocialMediaCollection();
  const res = await col.insertOne(doc);
  return {
    asset: { ...doc, _id: res.insertedId },
    ...(videoConversion ? { videoConversion } : {}),
  };
}

export async function ensureSocialVideoInstagramReady<T extends SocialMediaAssetDoc>(
  asset: T,
): Promise<T> {
  if (asset.kind !== "video" || asset.instagramReady === true) {
    return asset;
  }

  const client = getWebdavClient();
  const raw = (await client.getFileContents(asset.remotePath, {
    format: "binary",
  })) as Buffer | ArrayBuffer | Uint8Array;
  const sourceBuffer = Buffer.isBuffer(raw)
    ? raw
    : raw instanceof ArrayBuffer
      ? Buffer.from(raw)
      : Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);

  const normalized = await normalizeVideoForInstagram(
    sourceBuffer,
    asset.originalName || asset.fileName,
  );

  const mediaCol = await getSocialMediaCollection();
  if (normalized.action === "keep") {
    const patch: Partial<SocialMediaAssetDoc> = {
      instagramReady: true,
      mimeType: "video/mp4",
      ...(typeof normalized.width === "number" && normalized.width > 0
        ? { width: Math.round(normalized.width) }
        : {}),
      ...(typeof normalized.height === "number" && normalized.height > 0
        ? { height: Math.round(normalized.height) }
        : {}),
      ...(typeof normalized.durationSec === "number" && normalized.durationSec > 0
        ? { durationSec: Math.round(normalized.durationSec * 10) / 10 }
        : {}),
    };
    if (asset._id) {
      await mediaCol.updateOne({ _id: asset._id }, { $set: patch });
    }
    return { ...asset, ...patch };
  }

  const uploadDir = getWebdavUploadDir();
  const safeUser = sanitizePublisherPathSegment(asset.ownerUsername);
  const newFileName = `${Date.now()}-${randomUUID()}.mp4`;
  const newRemotePath = `/${uploadDir}/social-publisher/${safeUser}/${newFileName}`;

  if (!(await davPut(newRemotePath.slice(1), normalized.buffer, "video/mp4"))) {
    throw new Error("WebDAV ist nicht konfiguriert.");
  }

  const patch: Partial<SocialMediaAssetDoc> = {
    fileName: newFileName,
    remotePath: newRemotePath,
    mimeType: "video/mp4",
    size: normalized.buffer.byteLength,
    instagramReady: true,
    ...(typeof normalized.width === "number" && normalized.width > 0
      ? { width: Math.round(normalized.width) }
      : {}),
    ...(typeof normalized.height === "number" && normalized.height > 0
      ? { height: Math.round(normalized.height) }
      : {}),
    ...(typeof normalized.durationSec === "number" && normalized.durationSec > 0
      ? { durationSec: Math.round(normalized.durationSec * 10) / 10 }
      : {}),
  };

  if (!asset._id) {
    return { ...asset, ...patch };
  }

  const previous = await mediaCol.findOneAndUpdate(
    { _id: asset._id, remotePath: asset.remotePath },
    { $set: patch },
    { returnDocument: "before" },
  );

  if (!previous) {
    await deleteWebdavAssetSafe(newRemotePath);
    const current = await mediaCol.findOne({ _id: asset._id });
    return (current as T | null) ?? { ...asset, ...patch };
  }

  await deleteWebdavAssetSafe(previous.remotePath);
  console.info("[social-publisher] Bestands-Video für Instagram normalisiert:", {
    mediaId: asset._id.toString(),
    action: normalized.action,
    reasons: normalized.reasons,
    inputBytes: sourceBuffer.byteLength,
    outputBytes: normalized.buffer.byteLength,
  });
  return { ...previous, ...patch } as T;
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
    ...(doc.kind === "video" ? { instagramReady: Boolean(doc.instagramReady) } : {}),
    previewUrl: `/api/social-media/publisher/media/${id}`,
    createdAt: doc.createdAt,
  };
}

export function toObjectId(value: ObjectId | string | null | undefined): ObjectId | null {
  if (!value) return null;
  if (value instanceof ObjectId) return value;
  if (typeof value === "string" && ObjectId.isValid(value)) {
    return new ObjectId(value);
  }
  return null;
}

export function objectIdMatchVariants(id: ObjectId): Array<ObjectId | string> {
  return [id, id.toString()];
}

export async function enrichAndSerializePosts(
  ownerUsername: string,
  posts: SocialPostDoc[],
) {
  if (posts.length === 0) return [];

  const accountIdMap = new Map<string, ObjectId>();
  const mediaIdMap = new Map<string, ObjectId>();
  for (const p of posts) {
    const accountObjectId = toObjectId(p.accountId);
    if (accountObjectId) accountIdMap.set(accountObjectId.toString(), accountObjectId);
    for (const item of p.items) {
      const mediaObjectId = toObjectId(item.mediaId);
      if (mediaObjectId) mediaIdMap.set(mediaObjectId.toString(), mediaObjectId);
    }
    const coverObjectId = toObjectId(p.coverMediaId);
    if (coverObjectId) mediaIdMap.set(coverObjectId.toString(), coverObjectId);
  }
  const accountIds = [...accountIdMap.values()];
  const mediaIds = [...mediaIdMap.values()];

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


function dayKeyInTimeZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date);
}

/**
 * Liefert Collabpartner, die am Tag von `date` (in `timeZone`) bereits in einem anderen
 * geplanten oder veröffentlichten Beitrag desselben Nutzers eingetragen sind (max. 1x pro Tag).
 */
export async function findCollaboratorDayConflicts(
  ownerUsername: string,
  collaborators: string[],
  date: Date,
  timeZone: string,
  excludePostId?: ObjectId,
): Promise<string[]> {
  if (collaborators.length === 0) return [];
  const col = await getSocialPostsCollection();
  const from = new Date(date.getTime() - 36 * 3600_000);
  const to = new Date(date.getTime() + 36 * 3600_000);
  const others = await col
    .find({
      ownerUsername,
      status: { $in: ["scheduled", "publishing", "published"] },
      scheduledFor: { $gte: from, $lte: to },
      collaborators: { $in: collaborators },
      ...(excludePostId ? { _id: { $ne: excludePostId } } : {}),
    })
    .toArray();
  const key = dayKeyInTimeZone(date, timeZone);
  const used = new Set<string>();
  for (const p of others) {
    if (!(p.scheduledFor instanceof Date)) continue;
    const pk = dayKeyInTimeZone(p.scheduledFor, p.timezone || timeZone);
    const sameDay = dayKeyInTimeZone(p.scheduledFor, timeZone) === key;
    if (sameDay || pk === key) for (const c of p.collaborators ?? []) used.add(c);
  }
  return collaborators.filter((c) => used.has(c));
}
