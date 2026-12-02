"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowPathIcon,
  ArrowUpIcon,
  ArrowDownIcon,
  CalendarDaysIcon,
  CheckCircleIcon,
  ClockIcon,
  CloudArrowUpIcon,
  ExclamationTriangleIcon,
  FilmIcon,
  LinkIcon,
  PaperAirplaneIcon,
  PhotoIcon,
  PlusIcon,
  SparklesIcon,
  Squares2X2Icon,
  TrashIcon,
  UserGroupIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import {
  DEFAULT_PUBLISHER_TIMEZONE,
  IG_ALT_TEXT_MAX,
  IG_CAPTION_MAX,
  IG_CAROUSEL_MAX,
  IG_CAROUSEL_MIN,
  IG_FIRST_COMMENT_MAX,
  IG_MAX_COLLABORATORS,
  WEEKDAY_LABELS,
  WEEKDAY_ORDER,
  type ScheduleMode,
  type SocialMediaKind,
  type SocialPostFormat,
  type SocialPostStatus,
} from "@/lib/social-publisher";

type TabId = "composer" | "queue" | "slots" | "media" | "accounts";

interface PublisherStatusResponse {
  configured: {
    instagramAppId?: boolean;
    instagramAppSecret?: boolean;
    metaAppId: boolean;
    metaAppSecret: boolean;
    metaConfigId?: boolean;
    metaRedirectUriOverride?: boolean;
    tokenEncryptionKey: boolean;
    graphApiVersion: string;
    authMode?: "unified_login" | "legacy_scopes";
  };
  debug?: {
    oauthPreviewUrl: string | null;
    usesFacebookDialogOAuth: boolean;
    passesConfigId: boolean;
    passesOverrideDefaultResponseType: boolean;
    passesInlineScopes: boolean;
    effectiveRedirectUri: string;
  };
  urls: {
    instagramOAuthCallback?: string;
    oauthCallback: string;
    deauthorizeCallback: string;
    dataDeletionCallback: string;
    dataDeletionStatusPage: string;
    privacyPolicy: string;
    termsOfService?: string;
  };
  accountCount: number;
  storage: {
    totalBytes: number;
    fileCount: number;
  };
}

interface ConnectedAccount {
  id: string;
  platform: "instagram" | "facebook" | "youtube";
  authProvider?: "instagram_login" | "facebook_login";
  accountType?: string | null;
  externalAccountId: string;
  username: string;
  displayName: string;
  profilePictureUrl: string | null;
  linkedPageId: string | null;
  linkedPageName: string | null;
  tokenExpiresAt?: string | null;
  scopes: string[];
  status: "active" | "needs_reconnect";
  lastError: string | null;
  quota?: { quotaUsage?: number; quotaTotal?: number } | null;
}

interface MediaAsset {
  id: string;
  kind: SocialMediaKind;
  originalName: string;
  fileName: string;
  mimeType: string;
  size: number;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  previewUrl: string;
  createdAt: string;
}

interface TimeSlot {
  id: string;
  platform: "instagram" | "facebook" | "youtube";
  accountId: string | null;
  weekday: number;
  time: string;
  timezone: string;
  enabled: boolean;
  label: string;
}

interface NextSlotPreview {
  scheduledFor: string;
  slotId: string | null;
  weekday: number;
  time: string;
  timezone: string;
  label: string;
}

interface PostMediaEntry {
  mediaId: string;
  kind: SocialMediaKind;
  altText: string;
  media: MediaAsset | null;
}

interface SocialPostItem {
  id: string;
  platform: "instagram" | "facebook" | "youtube";
  accountId: string;
  account: {
    id: string;
    platform: string;
    username: string;
    displayName: string;
    profilePictureUrl: string | null;
  } | null;
  format: SocialPostFormat;
  items: PostMediaEntry[];
  caption: string;
  collaborators: string[];
  isAiGenerated: boolean;
  firstComment: string;
  firstCommentStatus: "posted" | "failed" | "skipped" | null;
  firstCommentError: string | null;
  shareToFeed: boolean;
  coverMediaId: string | null;
  coverMedia: MediaAsset | null;
  thumbOffsetMs: number | null;
  scheduleMode: ScheduleMode;
  scheduledFor: string | null;
  timezone: string;
  status: SocialPostStatus;
  attempts: number;
  publishedAt: string | null;
  remotePermalink: string | null;
  errorMessage: string | null;
  createdAt: string;
}

const TIMEZONES = [
  "Europe/Vienna",
  "Europe/Berlin",
  "Europe/Zurich",
  "UTC",
] as const;

const STATUS_BADGES: Record<SocialPostStatus, { label: string; cls: string }> = {
  draft: { label: "Entwurf", cls: "bg-gray-100 text-gray-700" },
  scheduled: { label: "Geplant", cls: "bg-blue-100 text-blue-800" },
  publishing: { label: "Wird gepostet …", cls: "bg-amber-100 text-amber-800" },
  published: { label: "Veröffentlicht", cls: "bg-green-100 text-green-800" },
  failed: { label: "Fehlgeschlagen", cls: "bg-red-100 text-red-800" },
  cancelled: { label: "Abgebrochen", cls: "bg-gray-200 text-gray-600" },
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "–";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "–";
  return d.toLocaleString("de-AT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function defaultScheduleDateTimeLocal(): string {
  const d = new Date(Date.now() + 2 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function readLocalMediaMetadata(
  file: File,
): Promise<{ width?: number; height?: number; durationSec?: number }> {
  const url = URL.createObjectURL(file);
  try {
    if (file.type.startsWith("image/")) {
      return await new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = () => resolve({});
        img.src = url;
      });
    }
    if (file.type.startsWith("video/")) {
      return await new Promise((resolve) => {
        const video = document.createElement("video");
        video.preload = "metadata";
        video.onloadedmetadata = () =>
          resolve({
            width: video.videoWidth || undefined,
            height: video.videoHeight || undefined,
            durationSec: Number.isFinite(video.duration) ? video.duration : undefined,
          });
        video.onerror = () => resolve({});
        video.src = url;
      });
    }
    return {};
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function SocialPublisherClient({
  username,
  isAdmin = false,
}: {
  username: string;
  isAdmin?: boolean;
}) {
  const [activeTab, setActiveTab] = useState<TabId>("composer");
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: "success" | "error" | "info"; text: string } | null>(
    null,
  );
  const [showSetupDetails, setShowSetupDetails] = useState(false);

  const [statusData, setStatusData] = useState<PublisherStatusResponse | null>(null);
  const [accounts, setAccounts] = useState<ConnectedAccount[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [storageStats, setStorageStats] = useState({ totalBytes: 0, fileCount: 0 });
  const [slots, setSlots] = useState<TimeSlot[]>([]);
  const [nextSlots, setNextSlots] = useState<NextSlotPreview[]>([]);
  const [posts, setPosts] = useState<SocialPostItem[]>([]);

  /* ── Composer State ── */
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [format, setFormat] = useState<SocialPostFormat>("image");
  const [composerItems, setComposerItems] = useState<
    Array<{ media: MediaAsset; altText: string }>
  >([]);
  const [caption, setCaption] = useState("");
  const [firstComment, setFirstComment] = useState("");
  const [collaborators, setCollaborators] = useState<string[]>([]);
  const [collabInput, setCollabInput] = useState("");
  const [isAiGenerated, setIsAiGenerated] = useState(false);
  const [shareToFeed, setShareToFeed] = useState(true);
  const [coverMedia, setCoverMedia] = useState<MediaAsset | null>(null);
  const [thumbOffsetSec, setThumbOffsetSec] = useState<string>("0");
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>("slot");
  const [scheduledDateTime, setScheduledDateTime] = useState(defaultScheduleDateTimeLocal);
  const [timezone, setTimezone] = useState<string>(DEFAULT_PUBLISHER_TIMEZONE);
  const [submittingPost, setSubmittingPost] = useState(false);

  /* ── Upload & Library Picker State ── */
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [pickerTarget, setPickerTarget] = useState<"main" | "cover" | null>(null);
  const reelVideoRef = useRef<HTMLVideoElement | null>(null);

  /* ── Queue & Slot State ── */
  const [queueFilter, setQueueFilter] = useState<"all" | SocialPostStatus>("all");
  const [newSlotWeekday, setNewSlotWeekday] = useState<number>(1);
  const [newSlotTime, setNewSlotTime] = useState<string>("18:00");
  const [newSlotTimezone, setNewSlotTimezone] = useState<string>(DEFAULT_PUBLISHER_TIMEZONE);
  const [newSlotLabel, setNewSlotLabel] = useState<string>("");
  const [busyPostId, setBusyPostId] = useState<string | null>(null);

  const loadAll = useCallback(async (withQuota: boolean = false) => {
    try {
      const [statusRes, accountsRes, mediaRes, slotsRes, postsRes] = await Promise.all([
        fetch("/api/social-media/publisher/status"),
        fetch(`/api/social-media/publisher/accounts${withQuota ? "?withQuota=1" : ""}`),
        fetch("/api/social-media/publisher/media"),
        fetch("/api/social-media/publisher/slots?platform=instagram"),
        fetch("/api/social-media/publisher/posts"),
      ]);

      if (statusRes.ok) {
        const s = (await statusRes.json()) as PublisherStatusResponse;
        setStatusData(s);
      }
      if (accountsRes.ok) {
        const a = (await accountsRes.json()) as { accounts: ConnectedAccount[] };
        setAccounts(a.accounts);
        setSelectedAccountId((prev) => {
          if (prev && a.accounts.some((item) => item.id === prev)) return prev;
          return a.accounts[0]?.id ?? "";
        });
      }
      if (mediaRes.ok) {
        const m = (await mediaRes.json()) as {
          media: MediaAsset[];
          storage: { totalBytes: number; fileCount: number };
        };
        setMediaAssets(m.media);
        setStorageStats(m.storage);
      }
      if (slotsRes.ok) {
        const sl = (await slotsRes.json()) as {
          slots: TimeSlot[];
          nextSlots: NextSlotPreview[];
        };
        setSlots(sl.slots);
        setNextSlots(sl.nextSlots);
      }
      if (postsRes.ok) {
        const p = (await postsRes.json()) as { posts: SocialPostItem[] };
        setPosts(p.posts);
      }
    } catch {
      setBanner({ type: "error", text: "Daten konnten nicht vollständig geladen werden." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab") as TabId | null;
    if (tabParam && ["composer", "queue", "slots", "media", "accounts"].includes(tabParam)) {
      setActiveTab(tabParam);
    }
    const connected = params.get("connected");
    const err = params.get("error");
    if (connected) {
      setBanner({
        type: "success",
        text: `${connected} Instagram-Konto/Konten erfolgreich verbunden!`,
      });
    } else if (err) {
      setBanner({ type: "error", text: err });
    }
    if (tabParam || connected || err) {
      window.history.replaceState({}, "", "/social-media/planer");
    }

    void loadAll(false);
  }, [loadAll]);

  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) ?? null,
    [accounts, selectedAccountId],
  );

  const filteredPosts = useMemo(
    () => (queueFilter === "all" ? posts : posts.filter((p) => p.status === queueFilter)),
    [posts, queueFilter],
  );

  /* ── Upload Handler (Direkt <= 20 MB, Chunked > 20 MB) ── */

  async function uploadSingleFile(file: File): Promise<MediaAsset | null> {
    const meta = await readLocalMediaMetadata(file);
    const CHUNK_THRESHOLD = 20 * 1024 * 1024;

    if (file.size <= CHUNK_THRESHOLD) {
      const fd = new FormData();
      fd.append("file", file);
      if (meta.width) fd.append("width", String(meta.width));
      if (meta.height) fd.append("height", String(meta.height));
      if (meta.durationSec) fd.append("durationSec", String(meta.durationSec));

      const res = await fetch("/api/social-media/publisher/media/upload", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json()) as { media?: MediaAsset; message?: string };
      if (!res.ok || !json.media) {
        throw new Error(json.message || "Upload fehlgeschlagen.");
      }
      return json.media;
    }

    const CHUNK_SIZE = 5 * 1024 * 1024;
    const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
    const uploadId = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

    let uploadedMedia: MediaAsset | null = null;
    for (let i = 0; i < totalChunks; i++) {
      const start = i * CHUNK_SIZE;
      const end = Math.min(start + CHUNK_SIZE, file.size);
      const slice = file.slice(start, end);

      const fd = new FormData();
      fd.append("uploadId", uploadId);
      fd.append("chunkIndex", String(i));
      fd.append("totalChunks", String(totalChunks));
      fd.append("originalName", file.name);
      fd.append("mimeType", file.type);
      fd.append("fileSize", String(file.size));
      fd.append("chunk", slice, file.name);
      if (i === 0) {
        if (meta.width) fd.append("width", String(meta.width));
        if (meta.height) fd.append("height", String(meta.height));
        if (meta.durationSec) fd.append("durationSec", String(meta.durationSec));
      }

      const res = await fetch("/api/social-media/publisher/media/upload-chunk", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json()) as { media?: MediaAsset; message?: string };
      if (!res.ok) {
        throw new Error(json.message || `Chunk ${i + 1} fehlgeschlagen.`);
      }
      setUploadProgress(Math.round(((i + 1) / totalChunks) * 100));
      if (json.media) uploadedMedia = json.media;
    }

    return uploadedMedia;
  }

  async function handleFilesUpload(
    files: FileList | null,
    target: "composer" | "cover" | "library",
  ) {
    if (!files || files.length === 0) return;
    setUploading(true);
    setUploadProgress(0);
    setBanner(null);

    try {
      const uploaded: MediaAsset[] = [];
      for (const file of Array.from(files)) {
        const asset = await uploadSingleFile(file);
        if (asset) uploaded.push(asset);
      }

      if (uploaded.length > 0) {
        setMediaAssets((prev) => [...uploaded, ...prev]);
        setStorageStats((prev) => ({
          fileCount: prev.fileCount + uploaded.length,
          totalBytes: prev.totalBytes + uploaded.reduce((s, a) => s + a.size, 0),
        }));

        if (target === "cover") {
          const img = uploaded.find((a) => a.kind === "image");
          if (img) {
            setCoverMedia(img);
          } else {
            setBanner({ type: "error", text: "Ein Reel-Cover muss ein JPG- oder PNG-Bild sein." });
          }
        } else if (target === "composer") {
          attachAssetsToComposer(uploaded);
        }
      }
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Upload fehlgeschlagen.",
      });
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  }

  function attachAssetsToComposer(assets: MediaAsset[]) {
    if (format === "image") {
      const img = assets.find((a) => a.kind === "image");
      if (!img) {
        setBanner({ type: "error", text: "Ein Einzelbild-Beitrag benötigt ein JPG- oder PNG-Bild." });
        return;
      }
      setComposerItems([{ media: img, altText: "" }]);
      return;
    }

    if (format === "reel") {
      const video = assets.find((a) => a.kind === "video");
      if (!video) {
        setBanner({ type: "error", text: "Ein Reel benötigt ein MP4- oder MOV-Video." });
        return;
      }
      setComposerItems([{ media: video, altText: "" }]);
      return;
    }

    // Karussell
    setComposerItems((prev) => {
      const next = [...prev];
      for (const asset of assets) {
        if (next.length >= IG_CAROUSEL_MAX) break;
        if (!next.some((item) => item.media.id === asset.id)) {
          next.push({ media: asset, altText: "" });
        }
      }
      return next;
    });
  }

  function handleFormatChange(nextFormat: SocialPostFormat) {
    setFormat(nextFormat);
    setBanner(null);
    if (nextFormat === "image") {
      setCoverMedia(null);
      setComposerItems((prev) => {
        const firstImg = prev.find((i) => i.media.kind === "image");
        return firstImg ? [firstImg] : [];
      });
    } else if (nextFormat === "reel") {
      setComposerItems((prev) => {
        const firstVid = prev.find((i) => i.media.kind === "video");
        return firstVid ? [{ media: firstVid.media, altText: "" }] : [];
      });
    } else {
      setCoverMedia(null);
    }
  }

  function addCollaboratorsFromInput() {
    const rawParts = collabInput.split(/[\s,;]+/).filter(Boolean);
    if (rawParts.length === 0) return;

    const next = [...collaborators];
    const invalid: string[] = [];

    for (const part of rawParts) {
      const cleaned = part.trim().replace(/^@+/, "").toLowerCase();
      if (!cleaned) continue;
      if (!/^[a-z0-9._]{1,30}$/.test(cleaned) || cleaned.includes("..")) {
        invalid.push(part);
        continue;
      }
      if (!next.includes(cleaned)) {
        if (next.length >= IG_MAX_COLLABORATORS) break;
        next.push(cleaned);
      }
    }

    setCollaborators(next);
    setCollabInput("");
    if (invalid.length > 0) {
      setBanner({
        type: "error",
        text: `Ungültige Instagram-Benutzernamen übersprungen: ${invalid.join(", ")}`,
      });
    }
  }

  function captureCurrentVideoFrame() {
    const vid = reelVideoRef.current;
    if (!vid) return;
    const secs = Math.max(0, vid.currentTime || 0);
    setCoverMedia(null);
    setThumbOffsetSec(secs.toFixed(1));
  }

  async function handleSubmitPost(saveAsDraft: boolean) {
    setBanner(null);

    if (!selectedAccountId) {
      setBanner({
        type: "error",
        text: "Bitte verbinde zuerst ein Instagram-Konto im Tab „Konten & Verbindung“.",
      });
      return;
    }

    if (format === "carousel" && composerItems.length < IG_CAROUSEL_MIN) {
      setBanner({
        type: "error",
        text: `Ein Karussell benötigt mindestens ${IG_CAROUSEL_MIN} Medien.`,
      });
      return;
    }

    if (composerItems.length === 0) {
      setBanner({ type: "error", text: "Bitte lade zuerst ein Bild oder Video hoch." });
      return;
    }

    if (!saveAsDraft && scheduleMode === "slot" && nextSlots.length === 0) {
      setBanner({
        type: "error",
        text: "Kein aktiver Zeitslot vorhanden. Lege zuerst unter „Zeitslots“ mindestens einen Termin an.",
      });
      return;
    }

    setSubmittingPost(true);
    try {
      const thumbMs =
        format === "reel" && !coverMedia
          ? Math.max(0, Math.round(Number(thumbOffsetSec || "0") * 1000))
          : undefined;

      const payload = {
        accountId: selectedAccountId,
        format,
        items: composerItems.map((item) => ({
          mediaId: item.media.id,
          kind: item.media.kind,
          mimeType: item.media.mimeType,
          altText: item.media.kind === "image" ? item.altText : undefined,
        })),
        caption,
        collaborators,
        isAiGenerated,
        firstComment: firstComment.trim() || undefined,
        shareToFeed,
        coverMediaId: format === "reel" && coverMedia ? coverMedia.id : undefined,
        thumbOffsetMs: thumbMs,
        scheduleMode,
        scheduledFor:
          !saveAsDraft && scheduleMode === "scheduled"
            ? new Date(scheduledDateTime).toISOString()
            : undefined,
        timezone,
        saveAsDraft,
      };

      const res = await fetch("/api/social-media/publisher/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { message?: string; post?: SocialPostItem };

      if (!res.ok) {
        setBanner({ type: "error", text: json.message || "Beitrag konnte nicht gespeichert werden." });
        await loadAll(false);
        return;
      }

      setBanner({ type: "success", text: json.message || "Gespeichert!" });
      setComposerItems([]);
      setCaption("");
      setFirstComment("");
      setCollaborators([]);
      setIsAiGenerated(false);
      setCoverMedia(null);
      setThumbOffsetSec("0");
      await loadAll(false);
      setActiveTab("queue");
    } catch {
      setBanner({ type: "error", text: "Netzwerkfehler beim Speichern des Beitrags." });
    } finally {
      setSubmittingPost(false);
    }
  }

  /* ── Queue Actions ── */

  async function handlePublishNow(postId: string) {
    setBusyPostId(postId);
    setBanner(null);
    try {
      const res = await fetch(`/api/social-media/publisher/posts/${postId}/publish`, {
        method: "POST",
      });
      const json = (await res.json()) as { message?: string };
      setBanner({
        type: res.ok ? "success" : "error",
        text: json.message || (res.ok ? "Veröffentlicht." : "Veröffentlichung fehlgeschlagen."),
      });
      await loadAll(false);
    } finally {
      setBusyPostId(null);
    }
  }

  async function handleCancelPost(postId: string) {
    setBusyPostId(postId);
    try {
      const res = await fetch(`/api/social-media/publisher/posts/${postId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });
      if (res.ok) {
        setBanner({ type: "info", text: "Planung abgebrochen." });
        await loadAll(false);
      }
    } finally {
      setBusyPostId(null);
    }
  }

  async function handleDeletePost(postId: string) {
    if (!confirm("Diesen Beitragseintrag aus der Liste löschen? (Medien bleiben in der WebDAV-Mediathek erhalten)")) {
      return;
    }
    setBusyPostId(postId);
    try {
      const res = await fetch(`/api/social-media/publisher/posts/${postId}`, {
        method: "DELETE",
      });
      const json = (await res.json()) as { message?: string };
      if (!res.ok) {
        setBanner({ type: "error", text: json.message || "Löschen fehlgeschlagen." });
        return;
      }
      setBanner({ type: "info", text: "Beitrag gelöscht." });
      await loadAll(false);
    } finally {
      setBusyPostId(null);
    }
  }

  /* ── Slots Actions ── */

  async function handleAddSlot(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    const res = await fetch("/api/social-media/publisher/slots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        platform: "instagram",
        weekday: newSlotWeekday,
        time: newSlotTime,
        timezone: newSlotTimezone,
        label: newSlotLabel,
      }),
    });
    const json = (await res.json()) as { message?: string };
    if (!res.ok) {
      setBanner({ type: "error", text: json.message || "Zeitslot konnte nicht angelegt werden." });
      return;
    }
    setNewSlotLabel("");
    setBanner({ type: "success", text: "Zeitslot gespeichert." });
    await loadAll(false);
  }

  async function handleToggleSlot(slot: TimeSlot) {
    const res = await fetch(`/api/social-media/publisher/slots/${slot.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !slot.enabled }),
    });
    if (res.ok) await loadAll(false);
  }

  async function handleDeleteSlot(slotId: string) {
    const res = await fetch(`/api/social-media/publisher/slots/${slotId}`, {
      method: "DELETE",
    });
    if (res.ok) await loadAll(false);
  }

  /* ── Media Library Actions ── */

  async function handleDeleteMedia(assetId: string) {
    if (!confirm("Diese Datei wirklich dauerhaft von WebDAV löschen?")) return;
    setBanner(null);
    const res = await fetch(`/api/social-media/publisher/media/${assetId}`, {
      method: "DELETE",
    });
    const json = (await res.json()) as { message?: string };
    if (!res.ok) {
      setBanner({ type: "error", text: json.message || "Löschen fehlgeschlagen." });
      return;
    }
    setBanner({ type: "info", text: json.message || "Datei gelöscht." });
    setComposerItems((prev) => prev.filter((item) => item.media.id !== assetId));
    if (coverMedia?.id === assetId) setCoverMedia(null);
    await loadAll(false);
  }

  /* ── Account Disconnect ── */

  async function handleDisconnectAccount(acc: ConnectedAccount, purgePosts: boolean = false) {
    const confirmMsg = purgePosts
      ? `Instagram-Konto @${acc.username} trennen UND alle zugehörigen Beiträge, Zeitslots und Tokens dauerhaft löschen?`
      : `Instagram-Konto @${acc.username} wirklich trennen? Gespeicherte Tokens werden sofort gelöscht und geplante Beiträge abgebrochen.`;
    if (!confirm(confirmMsg)) {
      return;
    }
    const res = await fetch(
      `/api/social-media/publisher/accounts/${acc.id}${purgePosts ? "?purgePosts=1" : ""}`,
      { method: "DELETE" },
    );
    const json = (await res.json()) as { message?: string };
    setBanner({
      type: res.ok ? "info" : "error",
      text: json.message || "Aktion abgeschlossen.",
    });
    await loadAll(false);
  }

  const metaReady =
    Boolean(statusData?.configured.metaAppId) && Boolean(statusData?.configured.metaAppSecret);
  const unifiedReady =
    metaReady && Boolean(statusData?.configured.metaConfigId);

  return (
    <main className="top-centered-main">
      <section className="card max-w-6xl w-full">
        {/* Kopfzeile */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-arena-border pb-4">
          <div className="grid gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-sans text-2xl sm:text-3xl font-extrabold text-arena-blue tracking-tight">
                Social-Media-Planer
              </h1>
              {isAdmin && (
                <span className="rounded-full bg-arena-yellow/25 px-2.5 py-0.5 text-xs font-bold text-arena-blue">
                  Admin-Testphase · Nicht verlinkt
                </span>
              )}
            </div>
            <p className="font-sans text-sm text-arena-muted m-0">
              Angemeldet als <strong>{username}</strong> · Medien werden dauerhaft auf WebDAV gespeichert.
            </p>
          </div>

          {/* Plattform-Umschalter */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-primary btn-sm cursor-default"
            >
              Instagram (Aktiv)
            </button>
            <button
              type="button"
              disabled
              title="Kommt in Phase 2 nach der Instagram-Freigabe"
              className="btn btn-sm opacity-55 cursor-not-allowed"
            >
              Facebook (Phase 2)
            </button>
            <button
              type="button"
              disabled
              title="Kommt in Phase 3 nach Facebook"
              className="btn btn-sm opacity-55 cursor-not-allowed"
            >
              YouTube (Phase 3)
            </button>
          </div>
        </div>

        {/* Status-Hinweis & Live-Diagnose (nur für Admins sichtbar) */}
        {isAdmin && statusData && (!unifiedReady || showSetupDetails) && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 grid gap-2.5 text-sm text-amber-950">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold">
                <ExclamationTriangleIcon className="size-5 shrink-0" />
                {unifiedReady
                  ? "Meta Unified Login – Live-Diagnose & Callback-URLs"
                  : !metaReady
                    ? "Meta-App-Zugangsdaten (META_APP_ID / META_APP_SECRET) auf diesem Server nicht gesetzt"
                    : "META_CONFIG_ID auf diesem Server nicht gesetzt (läuft ohne Unified-Login-Konfiguration)"}
              </div>
              {unifiedReady && (
                <button
                  type="button"
                  onClick={() => setShowSetupDetails(false)}
                  className="text-xs underline cursor-pointer bg-transparent border-none text-amber-900"
                >
                  Ausblenden
                </button>
              )}
            </div>

            {/* Live-Status der Umgebungsvariablen auf dem Server */}
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(
                [
                  ["META_APP_ID", statusData.configured.metaAppId],
                  ["META_APP_SECRET", statusData.configured.metaAppSecret],
                  ["META_CONFIG_ID", Boolean(statusData.configured.metaConfigId)],
                  ["SOCIAL_TOKEN_ENCRYPTION_KEY", statusData.configured.tokenEncryptionKey],
                ] as const
              ).map(([envName, isSet]) => (
                <span
                  key={envName}
                  className={`rounded-full px-2.5 py-0.5 font-mono font-semibold ${
                    isSet
                      ? "bg-green-100 text-green-900 border border-green-300"
                      : "bg-red-100 text-red-900 border border-red-300"
                  }`}
                >
                  {envName}: {isSet ? "vorhanden" : "FEHLT"}
                </span>
              ))}
              <span className="rounded-full px-2.5 py-0.5 font-mono bg-white border border-amber-200">
                API: {statusData.configured.graphApiVersion} · Modus:{" "}
                {statusData.configured.authMode === "unified_login"
                  ? "Unified Login (config_id)"
                  : "Legacy Scopes"}
              </span>
            </div>

            {statusData.debug && (
              <div className="grid gap-1 text-xs bg-white/80 rounded-lg p-2.5 border border-amber-200 overflow-x-auto">
                <div className="font-semibold">
                  OAuth-URL-Vorschau (ohne sensible Daten):
                </div>
                <div className="font-mono break-all text-[11px]">
                  {statusData.debug.oauthPreviewUrl ||
                    "Nicht erzeugbar, da META_APP_ID auf dem Server fehlt."}
                </div>
                <div className="text-[11px] text-amber-900 pt-1">
                  Endpoint: {statusData.debug.usesFacebookDialogOAuth ? "facebook.com/dialog/oauth" : "–"} ·{" "}
                  config_id: {statusData.debug.passesConfigId ? "ja" : "nein"} ·{" "}
                  override_default_response_type=true:{" "}
                  {statusData.debug.passesOverrideDefaultResponseType ? "ja" : "nein"} ·{" "}
                  inline scope: {statusData.debug.passesInlineScopes ? "ja (Fallback)" : "nein"}
                </div>
              </div>
            )}

            <div className="grid gap-1 text-xs font-mono bg-white/80 rounded-lg p-2.5 border border-amber-200 overflow-x-auto">
              <div>OAuth Redirect URI: {statusData.urls.oauthCallback}</div>
              <div>Deauthorize Callback: {statusData.urls.deauthorizeCallback}</div>
              <div>Datenlöschung Callback: {statusData.urls.dataDeletionCallback}</div>
              <div>Datenlöschung Statusseite: {statusData.urls.dataDeletionStatusPage}</div>
              <div>Datenschutz-URL: {statusData.urls.privacyPolicy}</div>
              {statusData.urls.termsOfService && (
                <div>Nutzungsbedingungen-URL: {statusData.urls.termsOfService}</div>
              )}
            </div>
          </div>
        )}

        {/* Feedback-Banner */}
        {banner && (
          <div
            className={`rounded-lg border px-4 py-3 text-sm flex items-start justify-between gap-3 ${
              banner.type === "success"
                ? "border-green-300 bg-green-50 text-green-900"
                : banner.type === "error"
                  ? "border-red-300 bg-red-50 text-red-900"
                  : "border-blue-300 bg-blue-50 text-blue-900"
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="bg-transparent border-none cursor-pointer text-current shrink-0"
              aria-label="Meldung schließen"
            >
              <XMarkIcon className="size-4" />
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-arena-border pb-3">
          {(
            [
              ["composer", "Beitrag / Reel erstellen", PlusIcon],
              ["queue", `Warteschlange (${posts.length})`, CalendarDaysIcon],
              ["slots", `Zeitslots (${slots.filter((s) => s.enabled).length})`, ClockIcon],
              ["media", `WebDAV-Mediathek (${storageStats.fileCount})`, PhotoIcon],
              ["accounts", `Konten (${accounts.length})`, LinkIcon],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setActiveTab(id);
                if (id === "accounts") void loadAll(true);
              }}
              className={`btn btn-sm ${activeTab === id ? "btn-primary" : ""}`}
            >
              <Icon className="size-4" />
              {label}
            </button>
          ))}
        </div>

        {loading ? (
          <p className="text-sm text-arena-muted py-6">Lade Social-Media-Planer …</p>
        ) : (
          <>
            {/* ══════════ TAB 1: COMPOSER ══════════ */}
            {activeTab === "composer" && (
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(290px,1fr)] items-start">
                {/* Linke Spalte: Eingaben */}
                <div className="grid gap-5">
                  {/* Konto & Format */}
                  <div className="card-base grid gap-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="grid gap-1">
                        <span className="text-xs font-bold uppercase tracking-wide text-arena-muted">
                          Instagram-Konto
                        </span>
                        {accounts.length === 0 ? (
                          <button
                            type="button"
                            onClick={() => setActiveTab("accounts")}
                            className="btn btn-sm justify-start text-left"
                          >
                            <LinkIcon className="size-4" /> Erst Instagram-Konto verbinden →
                          </button>
                        ) : (
                          <select
                            className="input-base"
                            value={selectedAccountId}
                            onChange={(e) => setSelectedAccountId(e.target.value)}
                          >
                            {accounts.map((acc) => (
                              <option key={acc.id} value={acc.id}>
                                @{acc.username}
                                {acc.status !== "active" ? " (Neu verbinden!)" : ""}
                              </option>
                            ))}
                          </select>
                        )}
                      </label>

                      <div className="grid gap-1">
                        <span className="text-xs font-bold uppercase tracking-wide text-arena-muted">
                          Format
                        </span>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              ["image", "Bild", PhotoIcon],
                              ["carousel", "Karussell", Squares2X2Icon],
                              ["reel", "Reel", FilmIcon],
                            ] as const
                          ).map(([fmt, label, Icon]) => (
                            <button
                              key={fmt}
                              type="button"
                              onClick={() => handleFormatChange(fmt)}
                              className={`btn btn-sm justify-center ${
                                format === fmt ? "btn-primary" : ""
                              }`}
                            >
                              <Icon className="size-4" />
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Medien-Upload & Reihenfolge */}
                  <div className="card-base grid gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-sm text-arena-blue">
                        {format === "image"
                          ? "Beitragsbild (JPG / PNG)"
                          : format === "reel"
                            ? "Reel-Video (MP4 / MOV, 9:16 empfohlen)"
                            : `Karussell-Medien (${composerItems.length}/${IG_CAROUSEL_MAX}, mind. ${IG_CAROUSEL_MIN})`}
                      </strong>
                      <div className="flex flex-wrap gap-2">
                        <label className="btn btn-sm cursor-pointer">
                          <CloudArrowUpIcon className="size-4" />
                          {uploading ? "Lädt hoch …" : "Datei hochladen"}
                          <input
                            type="file"
                            className="hidden"
                            multiple={format === "carousel"}
                            accept={
                              format === "image"
                                ? "image/jpeg,image/png"
                                : format === "reel"
                                  ? "video/mp4,video/quicktime"
                                  : "image/jpeg,image/png,video/mp4,video/quicktime"
                            }
                            disabled={uploading}
                            onChange={(e) => {
                              void handleFilesUpload(e.target.files, "composer");
                              e.target.value = "";
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => setPickerTarget("main")}
                          className="btn btn-sm"
                        >
                          Aus WebDAV wählen
                        </button>
                      </div>
                    </div>

                    {uploading && uploadProgress !== null && (
                      <div className="grid gap-1">
                        <div className="h-2 w-full rounded-full bg-gray-200 overflow-hidden">
                          <div
                            className="h-full bg-arena-blue transition-all"
                            style={{ width: `${Math.max(8, uploadProgress)}%` }}
                          />
                        </div>
                        <span className="text-xs text-arena-muted">
                          Upload auf WebDAV läuft … {uploadProgress}%
                        </span>
                      </div>
                    )}

                    {composerItems.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-arena-border p-6 text-center text-sm text-arena-muted">
                        Noch keine Datei gewählt. Lade eine Datei hoch oder wähle sie aus deiner
                        WebDAV-Mediathek.
                      </div>
                    ) : (
                      <div className="grid gap-2.5">
                        {composerItems.map((item, idx) => (
                          <div
                            key={`${item.media.id}-${idx}`}
                            className="rounded-lg border border-arena-border p-2.5 grid gap-2 bg-white"
                          >
                            <div className="flex items-center gap-3">
                              {item.media.kind === "image" ? (
                                <img
                                  src={item.media.previewUrl}
                                  alt={item.media.originalName}
                                  className="size-14 rounded object-cover border border-arena-border shrink-0"
                                />
                              ) : (
                                <div className="size-14 rounded bg-arena-blue/10 flex items-center justify-center shrink-0 text-arena-blue">
                                  <FilmIcon className="size-7" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1 grid gap-0.5">
                                <span className="text-sm font-semibold truncate">
                                  {format === "carousel" ? `#${idx + 1} · ` : ""}
                                  {item.media.originalName}
                                </span>
                                <span className="text-xs text-arena-muted">
                                  {item.media.kind === "image" ? "Bild" : "Video"} ·{" "}
                                  {formatBytes(item.media.size)}
                                  {item.media.width && item.media.height
                                    ? ` · ${item.media.width}×${item.media.height}`
                                    : ""}
                                  {item.media.durationSec ? ` · ${item.media.durationSec}s` : ""}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {format === "carousel" && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={idx === 0}
                                      onClick={() =>
                                        setComposerItems((prev) => {
                                          const copy = [...prev];
                                          [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                                          return copy;
                                        })
                                      }
                                      className="btn btn-sm"
                                      title="Nach oben"
                                    >
                                      <ArrowUpIcon className="size-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={idx === composerItems.length - 1}
                                      onClick={() =>
                                        setComposerItems((prev) => {
                                          const copy = [...prev];
                                          [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                                          return copy;
                                        })
                                      }
                                      className="btn btn-sm"
                                      title="Nach unten"
                                    >
                                      <ArrowDownIcon className="size-3.5" />
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setComposerItems((prev) => prev.filter((_, i) => i !== idx))
                                  }
                                  className="btn btn-sm text-red-600"
                                  title="Entfernen"
                                >
                                  <TrashIcon className="size-4" />
                                </button>
                              </div>
                            </div>

                            {/* Alt-Text nur für Bilder */}
                            {item.media.kind === "image" && (
                              <label className="grid gap-1">
                                <div className="flex justify-between text-xs text-arena-muted">
                                  <span>Alt-Text (Barrierefreiheit, optional)</span>
                                  <span>
                                    {item.altText.length}/{IG_ALT_TEXT_MAX}
                                  </span>
                                </div>
                                <input
                                  type="text"
                                  className="input-base text-sm"
                                  maxLength={IG_ALT_TEXT_MAX}
                                  placeholder="Beschreibe kurz, was auf dem Bild zu sehen ist …"
                                  value={item.altText}
                                  onChange={(e) =>
                                    setComposerItems((prev) =>
                                      prev.map((entry, i) =>
                                        i === idx ? { ...entry, altText: e.target.value } : entry,
                                      ),
                                    )
                                  }
                                />
                              </label>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Reel-spezifische Einstellungen */}
                    {format === "reel" && (
                      <div className="border-t border-arena-border pt-3 mt-1 grid gap-3">
                        <label className="flex items-center gap-2 text-sm cursor-pointer">
                          <input
                            type="checkbox"
                            checked={shareToFeed}
                            onChange={(e) => setShareToFeed(e.target.checked)}
                          />
                          <span>Reel auch im Haupt-Profilgrid teilen (<code>share_to_feed</code>)</span>
                        </label>

                        <div className="grid gap-2 sm:grid-cols-2">
                          <div className="grid gap-1.5">
                            <span className="text-xs font-semibold text-arena-muted">
                              Eigenes Reel-Cover (optional)
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                              <label className="btn btn-sm cursor-pointer">
                                <PhotoIcon className="size-4" /> Cover hochladen
                                <input
                                  type="file"
                                  className="hidden"
                                  accept="image/jpeg,image/png"
                                  onChange={(e) => {
                                    void handleFilesUpload(e.target.files, "cover");
                                    e.target.value = "";
                                  }}
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() => setPickerTarget("cover")}
                                className="btn btn-sm"
                              >
                                Aus WebDAV
                              </button>
                              {coverMedia && (
                                <button
                                  type="button"
                                  onClick={() => setCoverMedia(null)}
                                  className="btn btn-sm text-red-600"
                                >
                                  Entfernen
                                </button>
                              )}
                            </div>
                            {coverMedia && (
                              <span className="text-xs text-green-700">
                                Cover aktiv: {coverMedia.originalName}
                              </span>
                            )}
                          </div>

                          <div className="grid gap-1.5">
                            <span className="text-xs font-semibold text-arena-muted">
                              Oder Frame-Zeitpunkt (Sekunden)
                            </span>
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min={0}
                                step={0.5}
                                disabled={Boolean(coverMedia)}
                                className="input-base w-24 text-sm"
                                value={thumbOffsetSec}
                                onChange={(e) => setThumbOffsetSec(e.target.value)}
                              />
                              <button
                                type="button"
                                disabled={composerItems.length === 0}
                                onClick={captureCurrentVideoFrame}
                                className="btn btn-sm"
                              >
                                Aktuellen Frame nehmen
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Caption & Erster Kommentar */}
                  <div className="card-base grid gap-3">
                    <label className="grid gap-1">
                      <div className="flex items-center justify-between">
                        <strong className="text-sm text-arena-blue">Caption</strong>
                        <span
                          className={`text-xs ${
                            caption.length > IG_CAPTION_MAX ? "text-red-600 font-bold" : "text-arena-muted"
                          }`}
                        >
                          {caption.length} / {IG_CAPTION_MAX}
                        </span>
                      </div>
                      <textarea
                        rows={5}
                        maxLength={IG_CAPTION_MAX}
                        className="input-base text-sm"
                        placeholder="Schreibe deine Instagram-Caption inklusive Hashtags und Erwähnungen …"
                        value={caption}
                        onChange={(e) => setCaption(e.target.value)}
                      />
                    </label>

                    <label className="grid gap-1">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-arena-blue">
                          Erster Kommentar (optional, z. B. Hashtags)
                        </span>
                        <span className="text-xs text-arena-muted">
                          {firstComment.length} / {IG_FIRST_COMMENT_MAX}
                        </span>
                      </div>
                      <textarea
                        rows={2}
                        maxLength={IG_FIRST_COMMENT_MAX}
                        className="input-base text-sm"
                        placeholder="Wird direkt nach Veröffentlichung automatisch unter dem Beitrag gepostet …"
                        value={firstComment}
                        onChange={(e) => setFirstComment(e.target.value)}
                      />
                    </label>
                  </div>

                  {/* Collabpartner & KI-Button */}
                  <div className="card-base grid gap-4">
                    {/* Collabpartner */}
                    <div className="grid gap-2">
                      <div className="flex items-center justify-between">
                        <strong className="text-sm text-arena-blue flex items-center gap-1.5">
                          <UserGroupIcon className="size-4" />
                          Collabpartner ({collaborators.length}/{IG_MAX_COLLABORATORS})
                        </strong>
                        <span className="text-xs text-arena-muted">Ohne @, z. B. bucharena.official</span>
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          className="input-base text-sm flex-1"
                          placeholder="@benutzername eingeben und Enter drücken …"
                          value={collabInput}
                          onChange={(e) => setCollabInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === ",") {
                              e.preventDefault();
                              addCollaboratorsFromInput();
                            }
                          }}
                        />
                        <button
                          type="button"
                          onClick={addCollaboratorsFromInput}
                          className="btn btn-sm"
                        >
                          Hinzufügen
                        </button>
                      </div>
                      {collaborators.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {collaborators.map((c) => (
                            <span
                              key={c}
                              className="inline-flex items-center gap-1 rounded-full bg-arena-bg px-2.5 py-1 text-xs font-semibold text-arena-blue"
                            >
                              @{c}
                              <button
                                type="button"
                                onClick={() =>
                                  setCollaborators((prev) => prev.filter((x) => x !== c))
                                }
                                className="bg-transparent border-none cursor-pointer text-arena-muted hover:text-red-600 p-0"
                                aria-label={`@${c} entfernen`}
                              >
                                <XMarkIcon className="size-3.5" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                      <p className="m-0 text-xs text-arena-muted">
                        Hinweis: Collabpartner müssen ein öffentliches Konto mit aktivierten
                        Collab-Markierungen haben und die Einladung in Instagram annehmen (Meta
                        unterstützt meist 3–5 Partner je Beitrag).
                      </p>
                    </div>

                    {/* Offizieller KI-Button */}
                    <div className="border-t border-arena-border pt-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="grid gap-0.5">
                        <strong className="text-sm text-arena-blue flex items-center gap-1.5">
                          <SparklesIcon className="size-4" />
                          Mit KI erstellt (<code>is_ai_generated</code>)
                        </strong>
                        <span className="text-xs text-arena-muted">
                          Markiert den Beitrag offiziell mit dem Instagram-Hinweis „KI-Info“.
                        </span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isAiGenerated}
                        onClick={() => setIsAiGenerated((v) => !v)}
                        className={`btn btn-sm ${
                          isAiGenerated
                            ? "bg-arena-blue text-white border-arena-blue"
                            : ""
                        }`}
                      >
                        {isAiGenerated ? "✓ Mit KI erstellt: EIN" : "Mit KI erstellt: AUS"}
                      </button>
                    </div>
                  </div>

                  {/* Veröffentlichungszeitpunkt */}
                  <div className="card-base grid gap-3">
                    <strong className="text-sm text-arena-blue">Wann soll gepostet werden?</strong>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {(
                        [
                          [
                            "slot",
                            "Nächster Zeitslot",
                            nextSlots[0]
                              ? `Nächster: ${formatDateTime(nextSlots[0].scheduledFor)}`
                              : "Noch kein Zeitslot aktiv",
                          ],
                          ["now", "Direkt posten", "Sofort an Instagram senden"],
                          ["scheduled", "Terminieren", "Datum & Uhrzeit frei wählen"],
                        ] as const
                      ).map(([mode, title, desc]) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setScheduleMode(mode)}
                          className={`rounded-lg border p-3 text-left grid gap-1 cursor-pointer transition-colors ${
                            scheduleMode === mode
                              ? "border-arena-blue bg-arena-blue/5"
                              : "border-arena-border bg-white hover:border-arena-blue/50"
                          }`}
                        >
                          <strong className="text-sm text-arena-blue">{title}</strong>
                          <span className="text-xs text-arena-muted">{desc}</span>
                        </button>
                      ))}
                    </div>

                    {scheduleMode === "scheduled" && (
                      <div className="grid gap-3 sm:grid-cols-2 pt-1">
                        <label className="grid gap-1">
                          <span className="text-xs font-semibold text-arena-muted">
                            Datum &amp; Uhrzeit
                          </span>
                          <input
                            type="datetime-local"
                            className="input-base text-sm"
                            value={scheduledDateTime}
                            onChange={(e) => setScheduledDateTime(e.target.value)}
                          />
                        </label>
                        <label className="grid gap-1">
                          <span className="text-xs font-semibold text-arena-muted">Zeitzone</span>
                          <select
                            className="input-base text-sm"
                            value={timezone}
                            onChange={(e) => setTimezone(e.target.value)}
                          >
                            {TIMEZONES.map((tz) => (
                              <option key={tz} value={tz}>
                                {tz}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      <button
                        type="button"
                        disabled={submittingPost}
                        onClick={() => void handleSubmitPost(false)}
                        className="btn btn-primary"
                      >
                        <PaperAirplaneIcon className="size-4" />
                        {submittingPost
                          ? "Wird verarbeitet …"
                          : scheduleMode === "now"
                            ? "Jetzt auf Instagram posten"
                            : scheduleMode === "slot"
                              ? "In nächsten Zeitslot einreihen"
                              : "Beitrag terminieren"}
                      </button>
                      <button
                        type="button"
                        disabled={submittingPost}
                        onClick={() => void handleSubmitPost(true)}
                        className="btn"
                      >
                        Als Entwurf speichern
                      </button>
                    </div>
                  </div>
                </div>

                {/* Rechte Spalte: Live-Vorschau */}
                <div className="card-base grid gap-3 lg:sticky lg:top-4 bg-white">
                  <strong className="text-sm text-arena-blue">Instagram-Vorschau</strong>
                  <div className="rounded-xl border border-arena-border overflow-hidden bg-white">
                    <div className="flex items-center gap-2.5 px-3 py-2.5 border-b border-arena-border">
                      {selectedAccount?.profilePictureUrl ? (
                        <img
                          src={selectedAccount.profilePictureUrl}
                          alt={selectedAccount.username}
                          className="size-8 rounded-full object-cover"
                        />
                      ) : (
                        <div className="size-8 rounded-full bg-arena-blue text-white flex items-center justify-center text-xs font-bold">
                          IG
                        </div>
                      )}
                      <div className="min-w-0 grid">
                        <span className="text-xs font-bold truncate">
                          @{selectedAccount?.username || "dein_konto"}
                          {collaborators.length > 0 ? ` und @${collaborators.join(", @")}` : ""}
                        </span>
                        {isAiGenerated && (
                          <span className="text-[11px] text-arena-muted">KI-Info</span>
                        )}
                      </div>
                    </div>

                    <div className="bg-black/90 flex items-center justify-center min-h-[260px] max-h-[380px] overflow-hidden">
                      {composerItems.length === 0 ? (
                        <span className="text-xs text-gray-300 px-4 text-center">
                          Vorschau erscheint, sobald ein Bild oder Video gewählt ist.
                        </span>
                      ) : composerItems[0].media.kind === "image" ? (
                        <img
                          src={composerItems[0].media.previewUrl}
                          alt="Vorschau"
                          className="max-h-[380px] w-full object-contain"
                        />
                      ) : (
                        <video
                          ref={reelVideoRef}
                          src={composerItems[0].media.previewUrl}
                          poster={coverMedia?.previewUrl}
                          controls
                          className="max-h-[380px] w-full"
                        />
                      )}
                    </div>

                    {format === "carousel" && composerItems.length > 1 && (
                      <div className="px-3 py-1.5 text-xs text-arena-muted bg-gray-50 border-t border-arena-border">
                        Karussell mit {composerItems.length} Medien
                      </div>
                    )}

                    <div className="p-3 grid gap-2 text-xs">
                      <p className="m-0 whitespace-pre-wrap break-words leading-relaxed">
                        <strong>@{selectedAccount?.username || "dein_konto"}</strong>{" "}
                        {caption || <span className="text-arena-muted">(Noch keine Caption)</span>}
                      </p>
                      {firstComment.trim() && (
                        <div className="border-t border-arena-border pt-2 text-arena-muted">
                          <strong>1. Kommentar:</strong> {firstComment}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ══════════ TAB 2: WARTESCHLANGE & VERLAUF ══════════ */}
            {activeTab === "queue" && (
              <div className="grid gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ["all", "Alle"],
                        ["scheduled", "Geplant"],
                        ["published", "Veröffentlicht"],
                        ["draft", "Entwürfe"],
                        ["failed", "Fehlgeschlagen"],
                        ["cancelled", "Abgebrochen"],
                      ] as const
                    ).map(([statusKey, label]) => (
                      <button
                        key={statusKey}
                        type="button"
                        onClick={() => setQueueFilter(statusKey)}
                        className={`btn btn-sm ${queueFilter === statusKey ? "btn-primary" : ""}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadAll(false)}
                    className="btn btn-sm"
                  >
                    <ArrowPathIcon className="size-4" /> Aktualisieren
                  </button>
                </div>

                {filteredPosts.length === 0 ? (
                  <p className="text-sm text-arena-muted py-4">
                    Keine Beiträge in dieser Ansicht vorhanden.
                  </p>
                ) : (
                  <div className="grid gap-3">
                    {filteredPosts.map((post) => {
                      const badge = STATUS_BADGES[post.status];
                      const firstMedia = post.items[0]?.media ?? null;
                      const isBusy = busyPostId === post.id;

                      return (
                        <div
                          key={post.id}
                          className="card-base flex flex-col sm:flex-row items-start gap-4"
                        >
                          {firstMedia?.kind === "image" ? (
                            <img
                              src={firstMedia.previewUrl}
                              alt={firstMedia.originalName}
                              className="size-20 rounded-lg object-cover border border-arena-border shrink-0"
                            />
                          ) : (
                            <div className="size-20 rounded-lg bg-arena-blue/10 flex items-center justify-center shrink-0 text-arena-blue">
                              <FilmIcon className="size-8" />
                            </div>
                          )}

                          <div className="min-w-0 flex-1 grid gap-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}>
                                {badge.label}
                              </span>
                              <span className="text-xs font-bold uppercase text-arena-blue">
                                {post.format === "image"
                                  ? "Einzelbild"
                                  : post.format === "carousel"
                                    ? `Karussell (${post.items.length})`
                                    : "Reel"}
                              </span>
                              {post.account && (
                                <span className="text-xs text-arena-muted">
                                  @{post.account.username}
                                </span>
                              )}
                              {post.isAiGenerated && (
                                <span className="rounded-full bg-purple-100 text-purple-800 px-2 py-0.5 text-xs font-semibold">
                                  Mit KI erstellt
                                </span>
                              )}
                            </div>

                            <p className="m-0 text-sm line-clamp-2">
                              {post.caption || <span className="text-arena-muted">(Ohne Caption)</span>}
                            </p>

                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-arena-muted">
                              {post.publishedAt ? (
                                <span>Veröffentlicht: {formatDateTime(post.publishedAt)}</span>
                              ) : post.scheduledFor ? (
                                <span>Geplant für: {formatDateTime(post.scheduledFor)}</span>
                              ) : (
                                <span>Erstellt: {formatDateTime(post.createdAt)}</span>
                              )}
                              {post.collaborators.length > 0 && (
                                <span>
                                  Collab: {post.collaborators.map((c) => `@${c}`).join(", ")}
                                </span>
                              )}
                              {post.firstComment && (
                                <span>
                                  1. Kommentar:{" "}
                                  {post.firstCommentStatus === "posted"
                                    ? "gepostet"
                                    : post.firstCommentStatus === "failed"
                                      ? `fehlgeschlagen (${post.firstCommentError || "Fehler"})`
                                      : "vorgemerkt"}
                                </span>
                              )}
                            </div>

                            {post.errorMessage && (
                              <p className="m-0 text-xs text-red-700 bg-red-50 rounded px-2 py-1 border border-red-200">
                                {post.errorMessage}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap sm:flex-col gap-1.5 shrink-0">
                            {post.remotePermalink && (
                              <a
                                href={post.remotePermalink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn btn-sm no-underline"
                              >
                                Auf Instagram öffnen ↗
                              </a>
                            )}
                            {(post.status === "draft" ||
                              post.status === "scheduled" ||
                              post.status === "failed") && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handlePublishNow(post.id)}
                                className="btn btn-primary btn-sm"
                              >
                                {post.status === "failed" ? "Erneut posten" : "Jetzt posten"}
                              </button>
                            )}
                            {post.status === "scheduled" && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleCancelPost(post.id)}
                                className="btn btn-sm"
                              >
                                Abbrechen
                              </button>
                            )}
                            {post.status !== "publishing" && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDeletePost(post.id)}
                                className="btn btn-sm text-red-600"
                              >
                                Löschen
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ══════════ TAB 3: ZEITSLOTS ══════════ */}
            {activeTab === "slots" && (
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(260px,1fr)] items-start">
                <div className="grid gap-4">
                  <form onSubmit={handleAddSlot} className="card-base grid gap-3">
                    <strong className="text-sm text-arena-blue">Neuen Zeitslot anlegen</strong>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <label className="grid gap-1">
                        <span className="text-xs font-semibold text-arena-muted">Wochentag</span>
                        <select
                          className="input-base text-sm"
                          value={newSlotWeekday}
                          onChange={(e) => setNewSlotWeekday(Number(e.target.value))}
                        >
                          {WEEKDAY_ORDER.map((day) => (
                            <option key={day} value={day}>
                              {WEEKDAY_LABELS[day]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="grid gap-1">
                        <span className="text-xs font-semibold text-arena-muted">Uhrzeit</span>
                        <input
                          type="time"
                          required
                          className="input-base text-sm"
                          value={newSlotTime}
                          onChange={(e) => setNewSlotTime(e.target.value)}
                        />
                      </label>
                      <label className="grid gap-1">
                        <span className="text-xs font-semibold text-arena-muted">Zeitzone</span>
                        <select
                          className="input-base text-sm"
                          value={newSlotTimezone}
                          onChange={(e) => setNewSlotTimezone(e.target.value)}
                        >
                          {TIMEZONES.map((tz) => (
                            <option key={tz} value={tz}>
                              {tz}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="grid gap-1">
                        <span className="text-xs font-semibold text-arena-muted">
                          Bezeichnung (optional)
                        </span>
                        <input
                          type="text"
                          className="input-base text-sm"
                          placeholder="z. B. Abend-Reel"
                          value={newSlotLabel}
                          onChange={(e) => setNewSlotLabel(e.target.value)}
                        />
                      </label>
                    </div>
                    <div>
                      <button type="submit" className="btn btn-primary btn-sm">
                        <PlusIcon className="size-4" /> Zeitslot hinzufügen
                      </button>
                    </div>
                  </form>

                  <div className="card-base grid gap-2">
                    <strong className="text-sm text-arena-blue">Konfigurierte Zeitslots</strong>
                    {slots.length === 0 ? (
                      <p className="text-sm text-arena-muted m-0">
                        Noch keine Zeitslots eingerichtet.
                      </p>
                    ) : (
                      <div className="grid gap-2">
                        {slots.map((slot) => (
                          <div
                            key={slot.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-arena-border px-3 py-2 text-sm"
                          >
                            <div className="grid gap-0.5">
                              <strong>
                                {WEEKDAY_LABELS[slot.weekday]} · {slot.time} Uhr
                              </strong>
                              <span className="text-xs text-arena-muted">
                                {slot.timezone}
                                {slot.label ? ` · ${slot.label}` : ""}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleToggleSlot(slot)}
                                className={`btn btn-sm ${slot.enabled ? "btn-primary" : ""}`}
                              >
                                {slot.enabled ? "Aktiv" : "Pausiert"}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteSlot(slot.id)}
                                className="btn btn-sm text-red-600"
                              >
                                <TrashIcon className="size-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="card-base grid gap-2.5">
                  <strong className="text-sm text-arena-blue">Nächste freie Zeitslots</strong>
                  <p className="text-xs text-arena-muted m-0">
                    Bereits belegte Termine werden automatisch übersprungen.
                  </p>
                  {nextSlots.length === 0 ? (
                    <p className="text-sm text-arena-muted m-0">Keine aktiven Zeitslots verfügbar.</p>
                  ) : (
                    <ul className="m-0 list-none p-0 grid gap-2">
                      {nextSlots.map((n, idx) => (
                        <li
                          key={`${n.scheduledFor}-${idx}`}
                          className="rounded-lg border border-arena-border bg-white px-3 py-2 text-sm flex items-center justify-between gap-2"
                        >
                          <span>
                            <strong>#{idx + 1}</strong> · {formatDateTime(n.scheduledFor)}
                          </span>
                          {n.label && <span className="text-xs text-arena-muted">{n.label}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            {/* ══════════ TAB 4: WEBDAV-MEDIATHEK ══════════ */}
            {activeTab === "media" && (
              <div className="grid gap-4">
                <div className="card-base flex flex-wrap items-center justify-between gap-3">
                  <div className="grid gap-0.5">
                    <strong className="text-sm text-arena-blue">
                      WebDAV-Speicher: {storageStats.fileCount} Dateien ·{" "}
                      {formatBytes(storageStats.totalBytes)}
                    </strong>
                    <span className="text-xs text-arena-muted">
                      Bilder und Videos werden dauerhaft auf eurem WebDAV-Speicher aufbewahrt, bis
                      du sie selbst löschst.
                    </span>
                  </div>
                  <label className="btn btn-primary btn-sm cursor-pointer">
                    <CloudArrowUpIcon className="size-4" />
                    {uploading ? "Lädt hoch …" : "Neue Dateien hochladen"}
                    <input
                      type="file"
                      className="hidden"
                      multiple
                      accept="image/jpeg,image/png,video/mp4,video/quicktime"
                      disabled={uploading}
                      onChange={(e) => {
                        void handleFilesUpload(e.target.files, "library");
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>

                {mediaAssets.length === 0 ? (
                  <p className="text-sm text-arena-muted py-4">
                    Noch keine Dateien in deiner WebDAV-Mediathek vorhanden.
                  </p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {mediaAssets.map((asset) => (
                      <div key={asset.id} className="card-base grid gap-2.5 bg-white">
                        <div className="h-44 rounded-lg bg-black/90 flex items-center justify-center overflow-hidden">
                          {asset.kind === "image" ? (
                            <img
                              src={asset.previewUrl}
                              alt={asset.originalName}
                              className="h-full w-full object-contain"
                            />
                          ) : (
                            <video
                              src={asset.previewUrl}
                              controls
                              className="h-full w-full object-contain"
                            />
                          )}
                        </div>
                        <div className="grid gap-0.5">
                          <strong className="text-sm truncate">{asset.originalName}</strong>
                          <span className="text-xs text-arena-muted">
                            {asset.kind === "image" ? "Bild" : "Video"} · {formatBytes(asset.size)} ·{" "}
                            {formatDateTime(asset.createdAt)}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (asset.kind === "video") {
                                setFormat("reel");
                                setComposerItems([{ media: asset, altText: "" }]);
                              } else {
                                if (format === "reel") setFormat("image");
                                attachAssetsToComposer([asset]);
                              }
                              setActiveTab("composer");
                            }}
                            className="btn btn-sm flex-1"
                          >
                            Im Composer nutzen
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteMedia(asset.id)}
                            className="btn btn-sm text-red-600"
                            title="Dauerhaft löschen"
                          >
                            <TrashIcon className="size-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ══════════ TAB 5: KONTEN & VERBINDUNG ══════════ */}
            {activeTab === "accounts" && (
              <div className="grid gap-4">
                <div className="card-base grid gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="grid gap-1">
                      <strong className="text-base text-arena-blue">
                        Instagram-Konto verbinden (Meta Unified Login)
                      </strong>
                      <p className="m-0 text-sm text-arena-muted">
                        Verbinde dein Instagram Business- oder Creator-Konto über den Meta
                        Unified-Login-Dialog (<code>facebook.com/dialog/oauth</code> mit{" "}
                        <code>config_id</code>).
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <a
                        href="/api/social-media/publisher/meta/connect"
                        className="btn btn-primary no-underline"
                      >
                        <LinkIcon className="size-4" /> Instagram verbinden
                      </a>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => setShowSetupDetails((v) => !v)}
                          className="btn btn-sm"
                        >
                          Live-Diagnose &amp; Callback-URLs
                        </button>
                      )}
                    </div>
                  </div>

                  <ul className="m-0 list-disc pl-5 text-xs text-arena-muted space-y-1">
                    <li>
                      Das Instagram-Konto muss auf <strong>Business</strong> oder{" "}
                      <strong>Creator</strong> umgestellt sein.
                    </li>
                    <li>
                      Wähle im Meta-Login-Dialog dein Business-Portfolio bzw. das gewünschte
                      Instagram-Konto aus.
                    </li>
                    <li>
                      Solange sich die App bei Meta im Entwicklungsmodus befindet, können nur bei
                      Meta eingetragene App-Administratoren und Tester Konten verbinden.
                    </li>
                  </ul>
                </div>

                {accounts.length === 0 ? (
                  <p className="text-sm text-arena-muted">
                    Noch kein Instagram-Konto verbunden.
                  </p>
                ) : (
                  <div className="grid gap-3">
                    {accounts.map((acc) => (
                      <div
                        key={acc.id}
                        className="card-base flex flex-wrap items-center justify-between gap-4 bg-white"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {acc.profilePictureUrl ? (
                            <img
                              src={acc.profilePictureUrl}
                              alt={acc.username}
                              className="size-12 rounded-full object-cover border border-arena-border shrink-0"
                            />
                          ) : (
                            <div className="size-12 rounded-full bg-arena-blue text-white flex items-center justify-center font-bold shrink-0">
                              IG
                            </div>
                          )}
                          <div className="grid gap-0.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <strong className="text-base">@{acc.username}</strong>
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
                                  acc.status === "active"
                                    ? "bg-green-100 text-green-800"
                                    : "bg-red-100 text-red-800"
                                }`}
                              >
                                <CheckCircleIcon className="size-3.5" />
                                {acc.status === "active" ? "Verbunden" : "Neu verbinden"}
                              </span>
                              <span className="rounded-full bg-arena-bg px-2 py-0.5 text-[11px] font-semibold text-arena-blue">
                                {acc.authProvider === "instagram_login"
                                  ? "Instagram Direkt-Login"
                                  : acc.linkedPageName
                                    ? "Facebook-Seite"
                                    : "Meta Unified Login"}
                              </span>
                            </div>
                            <span className="text-xs text-arena-muted">
                              {acc.authProvider === "instagram_login"
                                ? `Direkte Instagram-Verbindung${acc.accountType ? ` (${acc.accountType})` : ""}`
                                : acc.linkedPageName || acc.linkedPageId
                                  ? `Facebook-Seite: ${acc.linkedPageName || acc.linkedPageId}`
                                  : "Meta Unified Login"}{" "}
                              · IG ID: {acc.externalAccountId}
                            </span>
                            {acc.quota && typeof acc.quota.quotaUsage === "number" && (
                              <span className="text-xs text-arena-muted">
                                24h-API-Limit: {acc.quota.quotaUsage} /{" "}
                                {acc.quota.quotaTotal ?? 100} Beiträge genutzt
                              </span>
                            )}
                            {acc.lastError && (
                              <span className="text-xs text-red-700">{acc.lastError}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void handleDisconnectAccount(acc, false)}
                            className="btn btn-sm text-red-600"
                          >
                            <TrashIcon className="size-4" /> Trennen &amp; Tokens löschen
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDisconnectAccount(acc, true)}
                            className="btn btn-sm text-red-700 border-red-300"
                          >
                            Konto trennen &amp; alle zugehörigen Daten löschen
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* Modal: Aus WebDAV-Mediathek auswählen */}
        {pickerTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-xl bg-white p-5 shadow-xl grid gap-4">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-lg text-arena-blue">
                  {pickerTarget === "cover"
                    ? "Reel-Cover aus WebDAV wählen"
                    : "Medium aus WebDAV-Mediathek wählen"}
                </strong>
                <button
                  type="button"
                  onClick={() => setPickerTarget(null)}
                  className="btn btn-sm"
                >
                  <XMarkIcon className="size-4" /> Schließen
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                {mediaAssets
                  .filter((asset) => {
                    if (pickerTarget === "cover") return asset.kind === "image";
                    if (format === "image") return asset.kind === "image";
                    if (format === "reel") return asset.kind === "video";
                    return true;
                  })
                  .map((asset) => (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => {
                        if (pickerTarget === "cover") {
                          setCoverMedia(asset);
                        } else {
                          attachAssetsToComposer([asset]);
                        }
                        setPickerTarget(null);
                      }}
                      className="rounded-lg border border-arena-border p-2 text-left grid gap-1.5 hover:border-arena-blue cursor-pointer bg-white"
                    >
                      <div className="h-28 rounded bg-black/90 flex items-center justify-center overflow-hidden">
                        {asset.kind === "image" ? (
                          <img
                            src={asset.previewUrl}
                            alt={asset.originalName}
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <FilmIcon className="size-8 text-white" />
                        )}
                      </div>
                      <span className="text-xs font-semibold truncate">{asset.originalName}</span>
                      <span className="text-[11px] text-arena-muted">
                        {formatBytes(asset.size)}
                      </span>
                    </button>
                  ))}
              </div>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
