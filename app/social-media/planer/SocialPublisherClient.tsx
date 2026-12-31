"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { sendUpload, type VideoConversionInfo } from "./upload";
import {
  ArrowPathIcon,
  ArrowUpIcon,
  ArrowDownIcon,
  CalendarDaysIcon,
  CheckCircleIcon,
  ClockIcon,
  CloudArrowUpIcon,
  FilmIcon,
  LinkIcon,
  PaperAirplaneIcon,
  PencilSquareIcon,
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
  filterQueuePosts,
  groupQueuePostsByDayAndTime,
  isUpcomingQueueStatus,
  zonedDateTimeToUtc,
  type QueueDayGroup,
  type YouTubeOptions,
  type ScheduleMode,
  type SocialMediaKind,
  type SocialPostFormat,
  type SocialPostStatus,
} from "@/lib/social-publisher";

type TabId = "composer" | "queue" | "slots" | "media" | "accounts";

interface ConnectedAccount {
  id: string;
  platform: "instagram" | "facebook" | "youtube";
  authProvider?: "instagram_login" | "facebook_login" | "google";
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
  accountId: string | null;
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
  youtube?: YouTubeOptions;
  youtubePrivacy?: string;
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
  scheduled: { label: "Geplant", cls: "bg-arena-blue/10 text-arena-blue" },
  publishing: { label: "Wird gepostet …", cls: "bg-amber-100 text-amber-800" },
  published: { label: "Veröffentlicht", cls: "bg-green-100 text-green-800" },
  failed: { label: "Fehlgeschlagen", cls: "bg-red-100 text-red-800" },
  cancelled: { label: "Abgebrochen", cls: "bg-gray-200 text-gray-600" },
};

function PublisherAvatar({ account, platform, className }: {
  account: ConnectedAccount | null;
  platform: "instagram" | "facebook" | "youtube";
  className: string;
}) {
  const [failedSources, setFailedSources] = useState<string[]>([]);
  const sources = [
    account?.profilePictureUrl,
    account && platform === "instagram" && account.status === "active"
      ? `/api/social-media/publisher/accounts/${account.id}/avatar`
      : null,
    platform === "instagram" && account?.username.toLowerCase() === "bucharena365" ? "/logo.png" : null,
  ];
  const src = sources.find(url => url && !failedSources.includes(url));
  if (src) {
    return (
      <img
        key={src}
        src={src}
        alt=""
        className={`${className} rounded-full object-cover shrink-0`}
        onError={() => setFailedSources(previous => [...previous, src])}
      />
    );
  }
  const initials = account?.displayName.trim().slice(0, 2).toUpperCase() || (platform === "youtube" ? "YT" : platform === "facebook" ? "FB" : "IG");
  return (
    <span aria-hidden="true" className={`${className} rounded-full bg-arena-blue text-white grid place-items-center text-xs font-bold shrink-0`}>
      {initials}
    </span>
  );
}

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

function toLocalScheduleInput(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const fields = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${fields.year}-${fields.month}-${fields.day}T${fields.hour}:${fields.minute}`;
}

function scheduleInputToIso(value: string, timeZone: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return undefined;
  const [year, month, day, hour, minute] = value.split(/[-T:]/).map(Number);
  const scheduledFor = zonedDateTimeToUtc(year, month, day, hour, minute, timeZone);
  return toLocalScheduleInput(scheduledFor, timeZone) === value ? scheduledFor.toISOString() : undefined;
}

const COLLAB_BLOCKING_STATUSES = new Set<string>(["scheduled", "publishing", "published"]);

function dayKeyOf(iso: string, timeZone: string): string {
  return toLocalScheduleInput(new Date(iso), timeZone).slice(0, 10);
}

/** Collabpartner, die an diesem Tag bereits in einem anderen Beitrag verwendet werden. */
function collabsUsedOnDay(
  posts: SocialPostItem[],
  dayKey: string,
  timeZone: string,
  excludePostId?: string,
): Set<string> {
  const used = new Set<string>();
  for (const p of posts) {
    if (p.id === excludePostId || !p.scheduledFor || !COLLAB_BLOCKING_STATUSES.has(p.status)) continue;
    if (dayKeyOf(p.scheduledFor, timeZone) !== dayKey) continue;
    for (const c of p.collaborators ?? []) used.add(c.toLowerCase());
  }
  return used;
}

function defaultScheduleDateTimeLocal(): string {
  return toLocalScheduleInput(new Date(Date.now() + 2 * 60 * 60 * 1000), DEFAULT_PUBLISHER_TIMEZONE);
}

async function readLocalMediaMetadata(
  file: File,
  signal: AbortSignal,
): Promise<{ width?: number; height?: number; durationSec?: number }> {
  const url = URL.createObjectURL(file);
  // Metadata is optional; a stalled browser decoder must not block sending the file.
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
  try {
    if (file.type.startsWith("image/")) {
      return await new Promise((resolve) => {
        const img = new Image();
        deadline.addEventListener("abort", () => resolve({}), { once: true });
        img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = () => resolve({});
        img.src = url;
      });
    }
    if (file.type.startsWith("video/")) {
      return await new Promise((resolve) => {
        const video = document.createElement("video");
        deadline.addEventListener("abort", () => resolve({}), { once: true });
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

export default function SocialPublisherClient({ username, platform }: {
  username: string;
  platform: "instagram" | "facebook" | "youtube";
}) {
  const isFacebook = platform === "facebook";
  const isYouTube = platform === "youtube";
  const [videoTitle, setVideoTitle] = useState("");
  const [privacy, setPrivacy] = useState<YouTubeOptions["privacyStatus"]>("private");
  const [audience, setAudience] = useState("");
  const [synthetic, setSynthetic] = useState(false);
  const network = isYouTube ? "YouTube" : isFacebook ? "Facebook" : "Instagram";
  const accountLabel = isYouTube ? "YouTube-Kanal" : isFacebook ? "Facebook-Seite" : "Instagram-Konto";
  const [activeTab, setActiveTab] = useState<TabId>("composer");
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: "success" | "error" | "info"; text: string } | null>(
    null,
  );

  const [accounts, setAccounts] = useState<ConnectedAccount[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [storageStats, setStorageStats] = useState({ totalBytes: 0, fileCount: 0 });
  const [slots, setSlots] = useState<TimeSlot[]>([]);
  const [nextSlots, setNextSlots] = useState<NextSlotPreview[]>([]);
  const [posts, setPosts] = useState<SocialPostItem[]>([]);
  const [youtubeChoices, setYoutubeChoices] = useState<Array<{ id: string; name: string }>>([]);

  /* ── Composer State ── */
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [format, setFormat] = useState<SocialPostFormat>(isYouTube ? "reel" : "image");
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
  const uploadController = useRef<AbortController | null>(null);
  const [uploadStatus, setUploadStatus] = useState<{ label: string; percent?: number } | null>(null);
  const uploading = uploadStatus !== null;
  const [pickerTarget, setPickerTarget] = useState<"main" | "cover" | null>(null);
  const reelVideoRef = useRef<HTMLVideoElement | null>(null);

  /* ── Queue & Slot State ── */
  const [queueFilter, setQueueFilter] = useState<"all" | SocialPostStatus>("all");
  const [queueFormatFilter, setQueueFormatFilter] = useState<"all" | SocialPostFormat>("all");
  const [queueAccountFilter, setQueueAccountFilter] = useState<string>("all");
  const [newSlotWeekday, setNewSlotWeekday] = useState<number>(1);
  const [newSlotTime, setNewSlotTime] = useState<string>("18:00");
  const [newSlotTimezone, setNewSlotTimezone] = useState<string>(DEFAULT_PUBLISHER_TIMEZONE);
  const [newSlotLabel, setNewSlotLabel] = useState<string>("");
  const [busyPostId, setBusyPostId] = useState<string | null>(null);

  /* ── Edit Modal State ── */
  const [editingPost, setEditingPost] = useState<SocialPostItem | null>(null);
  const [editCaption, setEditCaption] = useState("");
  const [editScheduledDateTime, setEditScheduledDateTime] = useState("");
  const [editTimezone, setEditTimezone] = useState<string>(DEFAULT_PUBLISHER_TIMEZONE);
  const [editInitialScheduledDateTime, setEditInitialScheduledDateTime] = useState("");
  const [editInitialTimezone, setEditInitialTimezone] = useState<string>(DEFAULT_PUBLISHER_TIMEZONE);
  const [editFirstComment, setEditFirstComment] = useState("");
  const [editCollaborators, setEditCollaborators] = useState<string[]>([]);
  const [editCollabInput, setEditCollabInput] = useState("");
  const [editIsAiGenerated, setEditIsAiGenerated] = useState(false);
  const [editShareToFeed, setEditShareToFeed] = useState(true);
  const [editAltTexts, setEditAltTexts] = useState<string[]>([]);
  const [editYoutubeTitle, setEditYoutubeTitle] = useState("");
  const [editYoutubePrivacy, setEditYoutubePrivacy] = useState<YouTubeOptions["privacyStatus"]>("private");
  const [editYoutubeAudience, setEditYoutubeAudience] = useState<"kids" | "not_kids">("not_kids");
  const [editYoutubeSynthetic, setEditYoutubeSynthetic] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadAll = useCallback(async (withQuota: boolean = false) => {
    try {
      const [accountsRes, mediaRes, slotsRes, postsRes] = await Promise.all([
        fetch(`/api/social-media/publisher/accounts${withQuota && platform === "instagram" ? "?withQuota=1" : ""}`),
        fetch("/api/social-media/publisher/media"),
        fetch(`/api/social-media/publisher/slots?platform=${platform}`),
        fetch(`/api/social-media/publisher/posts?platform=${platform}`),
      ]);

      if (accountsRes.ok) {
        const a = (await accountsRes.json()) as { accounts: ConnectedAccount[] };
        const matching = a.accounts.filter(item => item.platform === platform);
        setAccounts(matching);
        setSelectedAccountId((prev) => {
          if (prev && matching.some((item) => item.id === prev)) return prev;
          return matching[0]?.id ?? "";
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
  }, [platform]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab") as TabId | null;
    if (tabParam && ["composer", "queue", "slots", "media", "accounts"].includes(tabParam)) {
      setActiveTab(tabParam);
    }
    const connected = params.get("connected");
    const err = params.get("error");
    const channelChoices = params.get("chooseYoutube");
    if (channelChoices && platform === "youtube") {
      try { setYoutubeChoices(JSON.parse(channelChoices) as Array<{ id: string; name: string }>); }
      catch { setBanner({ type: "error", text: "YouTube-Kanäle konnten nicht geladen werden. Bitte erneut verbinden." }); }
    }
    if (connected) {
      setBanner({
        type: "success",
        text: `${network}: ${connected} erfolgreich verbunden!`,
      });
    } else if (err) {
      setBanner({ type: "error", text: err });
    }
    if (tabParam || connected || err) {
      window.history.replaceState({}, "", `/social-media/planer?platform=${platform}`);
    }

    void loadAll(false);
  }, [loadAll, network, platform]);

  async function chooseYouTubeChannel(channelId: string) {
    const response = await fetch("/api/social-media/publisher/youtube/select", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ channelId }) });
    const result = await response.json() as { connected?: string; message?: string };
    if (!response.ok) { setBanner({ type: "error", text: result.message ?? "Kanal konnte nicht verbunden werden." }); return; }
    setYoutubeChoices([]);
    setBanner({ type: "success", text: `YouTube: ${result.connected} erfolgreich verbunden!` });
    await loadAll(true);
  }

  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) ?? null,
    [accounts, selectedAccountId],
  );

  const browserTimeZone = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_PUBLISHER_TIMEZONE;
    } catch {
      return DEFAULT_PUBLISHER_TIMEZONE;
    }
  }, []);

  const queueFormatOptions = useMemo<ReadonlyArray<readonly ["all" | SocialPostFormat, string]>>(() => {
    if (isYouTube) {
      return [
        ["all", "Alle Arten"],
        ["reel", "Video"],
      ];
    }
    if (isFacebook) {
      return [
        ["all", "Alle Arten"],
        ["reel", "Reel"],
        ["image", "Einzelbild"],
      ];
    }
    return [
      ["all", "Alle Arten"],
      ["reel", "Reel"],
      ["image", "Einzelbild"],
      ["carousel", "Karussell"],
    ];
  }, [isFacebook, isYouTube]);

  const queueBrandOptions = useMemo(() => {
    const map = new Map<string, string>();
    const makeLabel = (usernameVal: string, displayNameVal: string) => {
      const cleanUser = usernameVal.trim();
      const cleanDisplay = displayNameVal.trim();
      if (platform === "instagram") {
        if (cleanDisplay && cleanDisplay.toLowerCase() !== cleanUser.toLowerCase()) {
          return `${cleanDisplay} (@${cleanUser})`;
        }
        return `@${cleanUser}`;
      }
      return cleanDisplay || cleanUser;
    };

    for (const acc of accounts) {
      map.set(acc.id, makeLabel(acc.username, acc.displayName));
    }
    for (const post of posts) {
      if (post.account && !map.has(post.account.id)) {
        map.set(post.account.id, makeLabel(post.account.username, post.account.displayName));
      }
    }

    return [...map.entries()]
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label, "de"));
  }, [accounts, platform, posts]);

  const filteredPosts = useMemo(
    () =>
      filterQueuePosts(posts, {
        status: queueFilter,
        format: queueFormatFilter,
        accountId: queueAccountFilter,
      }),
    [posts, queueAccountFilter, queueFilter, queueFormatFilter],
  );

  const countForStatus = useCallback(
    (status: "all" | SocialPostStatus) =>
      filterQueuePosts(posts, {
        status,
        format: queueFormatFilter,
        accountId: queueAccountFilter,
      }).length,
    [posts, queueAccountFilter, queueFormatFilter],
  );

  const countForFormat = useCallback(
    (fmt: "all" | SocialPostFormat) =>
      filterQueuePosts(posts, {
        status: queueFilter,
        format: fmt,
        accountId: queueAccountFilter,
      }).length,
    [posts, queueAccountFilter, queueFilter],
  );

  const countForAccount = useCallback(
    (accId: string) =>
      filterQueuePosts(posts, {
        status: queueFilter,
        format: queueFormatFilter,
        accountId: accId,
      }).length,
    [posts, queueFilter, queueFormatFilter],
  );

  const hasActiveQueueFilters =
    queueFilter !== "all" || queueFormatFilter !== "all" || queueAccountFilter !== "all";

  const queueSections = useMemo(() => {
    const sections: Array<{
      key: string;
      title: string;
      groups: QueueDayGroup<SocialPostItem>[];
    }> = [];

    if (queueFilter === "scheduled") {
      const groups = groupQueuePostsByDayAndTime(filteredPosts, {
        order: "asc",
        mode: "upcoming",
        timeZone: browserTimeZone,
      });
      if (groups.length > 0) {
        sections.push({ key: "upcoming", title: "Geplant & anstehend", groups });
      }
      return sections;
    }

    if (queueFilter === "all") {
      const upcoming = filteredPosts.filter((post) => isUpcomingQueueStatus(post.status));
      const history = filteredPosts.filter((post) => !isUpcomingQueueStatus(post.status));
      if (upcoming.length > 0) {
        sections.push({
          key: "upcoming",
          title: "Geplant & anstehend",
          groups: groupQueuePostsByDayAndTime(upcoming, {
            order: "asc",
            mode: "upcoming",
            timeZone: browserTimeZone,
          }),
        });
      }
      if (history.length > 0) {
        sections.push({
          key: "history",
          title: "Verlauf & weitere Beiträge",
          groups: groupQueuePostsByDayAndTime(history, {
            order: "desc",
            mode: "history",
            timeZone: browserTimeZone,
          }),
        });
      }
      return sections;
    }

    const groups = groupQueuePostsByDayAndTime(filteredPosts, {
      order: "desc",
      mode: "history",
      timeZone: browserTimeZone,
    });
    if (groups.length > 0) {
      sections.push({ key: "history", title: "", groups });
    }
    return sections;
  }, [browserTimeZone, filteredPosts, queueFilter]);

  const hasPendingFacebookReel = isFacebook && posts.some(
    post => post.format === "reel" && (post.status === "publishing" || post.status === "scheduled"),
  );
  useEffect(() => {
    if (activeTab !== "queue" || !hasPendingFacebookReel) return;
    const timer = window.setInterval(async () => {
      try {
        const response = await fetch("/api/social-media/publisher/posts?platform=facebook");
        if (response.ok) {
          const result = await response.json() as { posts: SocialPostItem[] };
          setPosts(result.posts);
        }
      } catch {
        // The next refresh can recover a temporary connection error.
      }
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [activeTab, hasPendingFacebookReel]);

  /* ── Upload Handler (Direkt <= 20 MB, Chunked > 20 MB) ── */

  async function uploadSingleFile(
    file: File,
    signal: AbortSignal,
    prefix: string,
    onConversion?: (info: VideoConversionInfo) => void,
  ): Promise<MediaAsset> {
    const isVideo =
      file.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv)$/i.test(file.name);
    setUploadStatus({ label: prefix + "Datei wird geprüft …" });
    const meta = await readLocalMediaMetadata(file, signal);
    signal.throwIfAborted();
    function report(bytes: number) {
      if (bytes >= file.size) {
        setUploadStatus({
          label: prefix + (isVideo
            ? "Übertragen. Video wird für Instagram geprüft, bei Bedarf umgewandelt und gespeichert …"
            : "Übertragen. Speicherung auf WebDAV wird bestätigt …"),
        });
      } else {
        const percent = Math.floor(100 * bytes / file.size);
        setUploadStatus({ label: prefix + `Übertragung an BuchArena: ${percent} %`, percent });
      }
    }
    report(0);
    const CHUNK_THRESHOLD = 20 * 1024 * 1024;

    if (file.size <= CHUNK_THRESHOLD) {
      const fd = new FormData();
      fd.append("file", file);
      if (meta.width) fd.append("width", String(meta.width));
      if (meta.height) fd.append("height", String(meta.height));
      if (meta.durationSec) fd.append("durationSec", String(meta.durationSec));

      const media = await sendUpload<MediaAsset>(
        fd,
        signal,
        (fraction) => report(fraction * file.size),
        false,
        { isVideo, onConversion },
      );
      if (!media) throw new Error("Die Speicherbestätigung fehlt.");
      return media;
    }

    const CHUNK_SIZE = 5 * 1024 * 1024;
    const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
    const uploadId = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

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

      const media = await sendUpload<MediaAsset>(
        fd,
        signal,
        (fraction) => report(start + fraction * slice.size),
        true,
        { isVideo, onConversion },
      );
      if (media) return media;
    }

    throw new Error("Die Speicherbestätigung fehlt.");
  }

  async function handleFilesUpload(
    files: FileList | null,
    target: "composer" | "cover" | "library",
  ) {
    if (!files?.length || uploadController.current) return;
    const controller = new AbortController();
    uploadController.current = controller;
    const selected = Array.from(files);
    setBanner(null);

    try {
      let convertedCount = 0;
      for (const [index, file] of selected.entries()) {
        const prefix = selected.length > 1 ? `Datei ${index + 1}/${selected.length}: ` : "";
        const asset = await uploadSingleFile(file, controller.signal, prefix, (conversion) => {
          if (conversion.action === "remux" || conversion.action === "transcode") {
            convertedCount += 1;
          }
        });
        setMediaAssets((prev) => [asset, ...prev]);
        setStorageStats((prev) => ({
          fileCount: prev.fileCount + 1,
          totalBytes: prev.totalBytes + asset.size,
        }));

        if (target === "cover") {
          if (asset.kind === "image") {
            setCoverMedia(asset);
          } else {
            setBanner({ type: "error", text: "Ein Reel-Cover muss ein JPG- oder PNG-Bild sein." });
          }
        } else if (target === "composer") {
          attachAssetsToComposer([asset]);
        }
      }
      if (convertedCount > 0) {
        setBanner((prev) =>
          prev?.type === "error"
            ? prev
            : {
                type: "info",
                text:
                  convertedCount === 1
                    ? "Video wurde automatisch in das Instagram-Format (MP4, H.264, AAC) umgewandelt."
                    : `${convertedCount} Videos wurden automatisch in das Instagram-Format (MP4, H.264, AAC) umgewandelt.`,
              },
        );
      }
    } catch (err) {
      setBanner(controller.signal.aborted ? {
        type: "info",
        text: "Upload abgebrochen. Bereits übertragene Dateien können noch in der Mediathek erscheinen.",
      } : {
        type: "error",
        text: err instanceof Error ? err.message : "Upload fehlgeschlagen.",
      });
    } finally {
      uploadController.current = null;
      setUploadStatus(null);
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
        setBanner({ type: "error", text: "Bitte wähle ein MP4- oder MOV-Video." });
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

  function composerDayKey(): string | null {
    if (scheduleMode === "scheduled") {
      return /^\d{4}-\d{2}-\d{2}T/.test(scheduledDateTime) ? scheduledDateTime.slice(0, 10) : null;
    }
    return nextSlots[0] ? dayKeyOf(nextSlots[0].scheduledFor, timezone) : null;
  }

  function addCollaboratorsFromInput() {
    const rawParts = collabInput.split(/[\s,;]+/).filter(Boolean);
    if (rawParts.length === 0) return;

    const next = [...collaborators];
    const invalid: string[] = [];
    const dayKey = composerDayKey();
    const usedToday = dayKey ? collabsUsedOnDay(posts, dayKey, timezone) : new Set<string>();
    const excluded: string[] = [];

    for (const part of rawParts) {
      const cleaned = part.trim().replace(/^@+/, "").toLowerCase();
      if (!cleaned) continue;
      if (!/^[a-z0-9._]{1,30}$/.test(cleaned) || cleaned.includes("..")) {
        invalid.push(part);
        continue;
      }
      if (usedToday.has(cleaned)) {
        excluded.push(`@${cleaned}`);
        continue;
      }
      if (!next.includes(cleaned)) {
        if (next.length >= IG_MAX_COLLABORATORS) break;
        next.push(cleaned);
      }
    }

    setCollaborators(next);
    setCollabInput("");
    const msgs: string[] = [];
    if (invalid.length > 0) msgs.push(`Ungültige Instagram-Benutzernamen übersprungen: ${invalid.join(", ")}`);
    if (excluded.length > 0) {
      msgs.push(`Ausgeschlossen (an diesem Tag bereits als Collabpartner eingeplant): ${excluded.join(", ")}`);
    }
    if (msgs.length > 0) setBanner({ type: "error", text: msgs.join(" · ") });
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
        text: `Bitte verbinde zuerst dein Konto für ${network} im Tab „Konten“.`,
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
      const message = format === "reel"
        ? "Bitte wähle ein MP4- oder MOV-Video."
        : "Bitte wähle zuerst ein Bild.";
      setBanner({ type: "error", text: message });
      return;
    }

    if (!saveAsDraft && scheduleMode === "slot" && nextSlots.length === 0) {
      setBanner({
        type: "error",
        text: "Kein aktiver Zeitslot vorhanden. Lege zuerst unter „Zeitslots“ mindestens einen Termin an.",
      });
      return;
    }

    if (isYouTube && (!videoTitle.trim() || !audience)) {
      setBanner({ type: "error", text: "Bitte Titel und Zielgruppe für YouTube angeben." });
      return;
    }

    if (!saveAsDraft && collaborators.length > 0) {
      const dayKey = composerDayKey();
      if (dayKey) {
        const used = collabsUsedOnDay(posts, dayKey, timezone);
        const conflicts = collaborators.filter((c) => used.has(c));
        if (conflicts.length > 0) {
          setBanner({
            type: "error",
            text: `Gestoppt: ${conflicts.map((c) => `@${c}`).join(", ")} ist am ${dayKey} bereits als Collabpartner eingeplant (max. 1× pro Tag). Bitte Partner entfernen oder das Datum ändern.`,
          });
          return;
        }
      }
    }
    setSubmittingPost(true);
    try {
      const thumbMs =
        platform === "instagram" && format === "reel" && !coverMedia
          ? Math.max(0, Math.round(Number(thumbOffsetSec || "0") * 1000))
          : undefined;

      let scheduledFor: string | undefined;
      if (!saveAsDraft && scheduleMode === "scheduled") {
        scheduledFor = scheduleInputToIso(scheduledDateTime, timezone);
        if (!scheduledFor) {
          setBanner({ type: "error", text: "Bitte wähle ein gültiges Datum und eine Uhrzeit in der gewählten Zeitzone." });
          return;
        }
      }
      const payload = {
        platform,
        accountId: selectedAccountId,
        format,
        items: composerItems.map((item) => ({
          mediaId: item.media.id,
          kind: item.media.kind,
          mimeType: item.media.mimeType,
          altText: item.media.kind === "image" ? item.altText : undefined,
        })),
        caption,
        youtube: isYouTube ? {
          title: videoTitle, privacyStatus: privacy,
          selfDeclaredMadeForKids: audience === "kids", containsSyntheticMedia: synthetic,
        } : undefined,
        collaborators,
        isAiGenerated,
        firstComment: firstComment.trim() || undefined,
        shareToFeed,
        coverMediaId: platform === "instagram" && format === "reel" && coverMedia ? coverMedia.id : undefined,
        thumbOffsetMs: thumbMs,
        scheduleMode,
        scheduledFor,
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
      setQueueFilter("all");
      setQueueFormatFilter("all");
      setQueueAccountFilter("all");
      setComposerItems([]);
      setCaption("");
      setVideoTitle("");
      setAudience("");
      setPrivacy("private");
      setSynthetic(false);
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

  function openEditModal(post: SocialPostItem) {
    const tz = post.timezone || DEFAULT_PUBLISHER_TIMEZONE;
    const localDt = post.scheduledFor
      ? toLocalScheduleInput(new Date(post.scheduledFor), tz)
      : "";
    setEditingPost(post);
    setEditCaption(post.caption);
    setEditTimezone(tz);
    setEditInitialTimezone(tz);
    setEditScheduledDateTime(localDt);
    setEditInitialScheduledDateTime(localDt);
    setEditFirstComment(post.firstComment ?? "");
    setEditCollaborators([...(post.collaborators ?? [])]);
    setEditCollabInput("");
    setEditIsAiGenerated(Boolean(post.isAiGenerated));
    setEditShareToFeed(post.shareToFeed);
    setEditAltTexts(post.items.map((item) => item.altText ?? ""));
    setEditYoutubeTitle(post.youtube?.title ?? "");
    setEditYoutubePrivacy(post.youtube?.privacyStatus ?? "private");
    setEditYoutubeAudience(post.youtube?.selfDeclaredMadeForKids ? "kids" : "not_kids");
    setEditYoutubeSynthetic(Boolean(post.youtube?.containsSyntheticMedia));
    setEditError(null);
  }

  function addEditCollaboratorsFromInput() {
    const rawParts = editCollabInput.split(/[\s,;]+/).filter(Boolean);
    if (rawParts.length === 0) return;

    const next = [...editCollaborators];
    const invalid: string[] = [];
    const excluded: string[] = [];
    const editDay = /^\d{4}-\d{2}-\d{2}T/.test(editScheduledDateTime) ? editScheduledDateTime.slice(0, 10) : null;
    const usedToday = editDay ? collabsUsedOnDay(posts, editDay, editTimezone, editingPost?.id) : new Set<string>();

    for (const part of rawParts) {
      const cleaned = part.trim().replace(/^@+/, "").toLowerCase();
      if (!cleaned) continue;
      if (!/^[a-z0-9._]{1,30}$/.test(cleaned) || cleaned.includes("..")) {
        invalid.push(part);
        continue;
      }
      if (usedToday.has(cleaned)) {
        excluded.push(`@${cleaned}`);
        continue;
      }
      if (!next.includes(cleaned)) {
        if (next.length >= IG_MAX_COLLABORATORS) break;
        next.push(cleaned);
      }
    }

    setEditCollaborators(next);
    setEditCollabInput("");
    const msgs: string[] = [];
    if (invalid.length > 0) msgs.push(`Ungültige Instagram-Benutzernamen übersprungen: ${invalid.join(", ")}`);
    if (excluded.length > 0) {
      msgs.push(`Ausgeschlossen (an diesem Tag bereits als Collabpartner eingeplant): ${excluded.join(", ")}`);
    }
    if (msgs.length > 0) setEditError(msgs.join(" · "));
  }

  async function handleSaveEdit() {
    if (!editingPost) return;
    setEditError(null);

    if (editingPost.platform === "youtube" && !editYoutubeTitle.trim()) {
      setEditError("Bitte einen Titel für YouTube angeben.");
      return;
    }

    const payload: Record<string, unknown> = {
      caption: editCaption,
      timezone: editTimezone,
    };

    const scheduleChanged =
      editScheduledDateTime !== editInitialScheduledDateTime ||
      editTimezone !== editInitialTimezone ||
      editingPost.status !== "scheduled";

    if (editScheduledDateTime.trim() && scheduleChanged) {
      const iso = scheduleInputToIso(editScheduledDateTime, editTimezone);
      if (!iso) {
        setEditError("Bitte wähle ein gültiges Datum und eine Uhrzeit in der gewählten Zeitzone.");
        return;
      }
      payload.scheduledFor = iso;
    }

    if (editingPost.platform === "instagram" && editCollaborators.length > 0 && editScheduledDateTime.trim()) {
      const editDay = editScheduledDateTime.slice(0, 10);
      const used = collabsUsedOnDay(posts, editDay, editTimezone, editingPost.id);
      const conflicts = editCollaborators.filter((c) => used.has(c));
      if (conflicts.length > 0) {
        setEditError(
          `Gestoppt: ${conflicts.map((c) => `@${c}`).join(", ")} ist am ${editDay} bereits als Collabpartner eingeplant (max. 1× pro Tag). Bitte Partner entfernen oder das Datum ändern.`,
        );
        return;
      }
    }

    if (editingPost.items.some((item) => item.kind === "image")) {
      payload.altTexts = editAltTexts;
    }

    if (editingPost.platform === "instagram") {
      payload.firstComment = editFirstComment;
      payload.collaborators = editCollaborators;
      payload.isAiGenerated = editIsAiGenerated;
      if (editingPost.format === "reel") {
        payload.shareToFeed = editShareToFeed;
      }
    }

    if (editingPost.platform === "youtube") {
      payload.youtube = {
        title: editYoutubeTitle,
        privacyStatus: editYoutubePrivacy,
        selfDeclaredMadeForKids: editYoutubeAudience === "kids",
        containsSyntheticMedia: editYoutubeSynthetic,
      };
    }

    setSavingEdit(true);
    try {
      const res = await fetch(`/api/social-media/publisher/posts/${editingPost.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { message?: string };
      if (!res.ok) {
        setEditError(json.message || "Änderungen konnten nicht gespeichert werden.");
        return;
      }
      setEditingPost(null);
      setBanner({ type: "success", text: json.message || "Beitrag aktualisiert." });
      await loadAll(false);
    } catch {
      setEditError("Netzwerkfehler beim Speichern der Änderungen.");
    } finally {
      setSavingEdit(false);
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
        platform,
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
      ? `${accountLabel} „${acc.username}“ trennen UND alle zugehörigen Beiträge, Zeitslots und Tokens dauerhaft löschen?`
      : `${accountLabel} „${acc.username}“ wirklich trennen? Gespeicherte Tokens werden sofort gelöscht und geplante Beiträge abgebrochen.`;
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

  return (
    <main className="top-centered-main">
      <section className="card">
        {/* Kopfzeile */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-arena-border pb-4">
          <div className="grid gap-1">
            <h1 className="font-sans text-2xl sm:text-3xl font-extrabold text-arena-blue tracking-tight">
              Social-Media-Planer
            </h1>
            <p className="font-sans text-sm text-arena-muted m-0">
              Angemeldet als <strong>{username}</strong> · Medien werden dauerhaft auf WebDAV gespeichert.
            </p>
          </div>

          {/* Plattform-Umschalter */}
          <div className="flex flex-wrap items-center gap-2">
            {(["instagram", "facebook", "youtube"] as const).map(target => (
              <button
                key={target}
                type="button"
                aria-pressed={platform === target}
                disabled={uploading || submittingPost}
                className={`btn btn-sm ${platform === target ? "btn-primary" : ""}`}
                onClick={() => {
                  if (target === platform) return;
                  if ((composerItems.length || videoTitle || caption || firstComment || collaborators.length) &&
                    !window.confirm("Beim Wechsel gehen ungespeicherte Eingaben verloren. Fortfahren?")) return;
                  window.location.assign(`/social-media/planer?platform=${target}&tab=${activeTab}`);
                }}
              >
                {target === "youtube" ? "YouTube" : target === "facebook" ? "Facebook-Seite" : "Instagram"}
              </button>
            ))}
          </div>
        </div>

        {/* Feedback-Banner */}
        {banner && (
          <div
            className={`rounded-lg border px-4 py-3 text-sm flex items-start justify-between gap-3 ${
              banner.type === "success"
                ? "border-green-300 bg-green-50 text-green-900"
                : banner.type === "error"
                  ? "border-red-300 bg-red-50 text-red-900"
                  : "border-arena-blue/20 bg-arena-blue/5 text-arena-blue"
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

        {uploadStatus && (
          <div className="flex items-center gap-3">
            <div className="grid flex-1 gap-1">
              <progress className="h-2 w-full accent-arena-blue" max={100}
                value={uploadStatus.percent} aria-label="Upload" />
              <span role="status" className="text-sm text-arena-muted">{uploadStatus.label}</span>
            </div>
            <button type="button" className="btn btn-sm" onClick={() => uploadController.current?.abort()}>
              Abbrechen
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-arena-border pb-3">
          {(
            [
              ["composer", isYouTube ? "Video hochladen" : "Beitrag / Reel erstellen", PlusIcon],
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
                        <span className="text-xs font-bold text-arena-muted">
                          {accountLabel}
                        </span>
                        {accounts.length === 0 ? (
                          <button
                            type="button"
                            onClick={() => setActiveTab("accounts")}
                            className="btn btn-sm justify-start text-left"
                          >
                            <LinkIcon className="size-4" /> Erst {accountLabel} verbinden →
                          </button>
                        ) : (
                          <select
                            className="input-base"
                            value={selectedAccountId}
                            onChange={(e) => setSelectedAccountId(e.target.value)}
                          >
                            {accounts.map((acc) => (
                              <option key={acc.id} value={acc.id}>
                                {platform === "instagram" && "@"}{acc.username}
                                {acc.status !== "active" ? " (Neu verbinden!)" : ""}
                              </option>
                            ))}
                          </select>
                        )}
                      </label>

                      <div className="grid gap-1">
                        <span className="text-xs font-bold text-arena-muted">
                          Format
                        </span>
                        <div className={isYouTube ? "grid" : isFacebook ? "grid grid-cols-2 gap-1.5" : "grid grid-cols-3 gap-1.5"}>
                          {(
                            [
                              ["image", "Bild", PhotoIcon],
                              ["carousel", "Karussell", Squares2X2Icon],
                              ["reel", isYouTube ? "Video" : "Reel", FilmIcon],
                            ] as const
                          ).filter(([fmt]) => isYouTube ? fmt === "reel" : !isFacebook || fmt !== "carousel")
                            .map(([fmt, label, Icon]) => (
                              <button
                                key={fmt}
                                type="button"
                                aria-pressed={format === fmt}
                                disabled={uploading || submittingPost}
                                onClick={() => handleFormatChange(fmt)}
                                className={`btn btn-sm justify-center ${format === fmt ? "btn-primary" : ""}`}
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
                            ? isYouTube ? "Video (MP4 / MOV)" : "Reel-Video (MP4 / MOV, 9:16 empfohlen)"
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
                                  ? "video/mp4,video/quicktime,video/x-m4v,video/webm,video/x-matroska"
                                  : "image/jpeg,image/png,video/mp4,video/quicktime,video/x-m4v,video/webm,video/x-matroska"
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

                    {composerItems.length === 0 ? (
                      !uploading && <div className="rounded-lg border border-dashed border-arena-border p-6 text-center text-sm text-arena-muted">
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
                    {platform === "instagram" && format === "reel" && (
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
                                  disabled={uploading}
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

                  {isYouTube && (
                    <div className="card-base grid gap-3 text-sm">
                      <label className="grid gap-1">Videotitel
                        <input className="input-base" maxLength={100} value={videoTitle} onChange={e => setVideoTitle(e.target.value)} />
                      </label>
                      <label className="grid gap-1">Sichtbarkeit auf YouTube
                        <select className="input-base" value={privacy} onChange={e => setPrivacy(e.target.value as YouTubeOptions["privacyStatus"])}>
                          <option value="private">Privat</option>
                          <option value="unlisted">Nicht gelistet</option>
                          <option value="public">Öffentlich</option>
                        </select>
                      </label>
                      <label className="grid gap-1">Ist das Video speziell für Kinder?
                        <select className="input-base" value={audience} onChange={e => setAudience(e.target.value)}>
                          <option value="">Zielgruppe wählen …</option>
                          <option value="kids">Ja, speziell für Kinder</option>
                          <option value="general">Nein, nicht speziell für Kinder</option>
                        </select>
                      </label>
                      <label><input type="checkbox" checked={synthetic} onChange={e => setSynthetic(e.target.checked)} /> Realistisch wirkende veränderte oder synthetische Inhalte</label>
                      <p className="text-xs text-arena-muted">Der Upload startet zum gewählten Zeitpunkt. Prüfe Verarbeitung und Sichtbarkeit danach in YouTube Studio.</p>
                      <p className="text-xs">Mit dem Upload bestätigst du, dass du alle nötigen Rechte besitzt und die <a className="underline" href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">YouTube-Nutzungsbedingungen</a> und <a className="underline" href="https://www.youtube.com/howyoutubeworks/policies/community-guidelines/" target="_blank" rel="noreferrer">Community-Richtlinien</a> einhältst.</p>
                    </div>
                  )}
                  {/* Caption & Erster Kommentar */}
                  <div className="card-base grid gap-3">
                    <label className="grid gap-1">
                      <div className="flex items-center justify-between">
                        <strong className="text-sm text-arena-blue">{isYouTube ? "Beschreibung" : "Caption"}</strong>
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
                        placeholder={isYouTube ? "Worum geht es in deinem Video?" : isFacebook ? "Schreibe deinen Facebook-Beitrag …" : "Schreibe deine Instagram-Caption inklusive Hashtags und Erwähnungen …"}
                        value={caption}
                        onChange={(e) => setCaption(e.target.value)}
                      />
                    </label>

                    {platform === "instagram" && <label className="grid gap-1">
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
                    </label>}
                  </div>

                  {/* Collabpartner & KI-Button */}
                  {platform === "instagram" && <div className="card-base grid gap-4">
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
                  </div>}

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
                          ["now", "Direkt posten", `Sofort an ${network} senden`],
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
                        disabled={uploading || submittingPost}
                        onClick={() => void handleSubmitPost(false)}
                        className="btn btn-primary"
                      >
                        <PaperAirplaneIcon className="size-4" />
                        {submittingPost
                          ? "Wird verarbeitet …"
                          : scheduleMode === "now"
                            ? `Jetzt auf ${network} posten`
                            : scheduleMode === "slot"
                              ? "In nächsten Zeitslot einreihen"
                              : "Beitrag terminieren"}
                      </button>
                      <button
                        type="button"
                        disabled={uploading || submittingPost}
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
                  <strong className="text-sm text-arena-blue">{network}-Vorschau</strong>
                  <div className="rounded-xl border border-arena-border overflow-hidden bg-white">
                    <div className="flex items-center gap-2.5 px-3 py-2.5 border-b border-arena-border">
                      <PublisherAvatar key={selectedAccount?.id} account={selectedAccount} platform={platform} className="size-8" />
                      <div className="min-w-0 grid">
                        <span className="text-xs font-bold truncate">
                          {platform === "instagram" && "@"}{selectedAccount?.username || accountLabel}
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
                        <strong>{platform === "instagram" && "@"}{selectedAccount?.username || accountLabel}</strong>{" "}
                        {isYouTube && <strong className="block">{videoTitle}</strong>}
                        {caption || <span className="text-arena-muted">{isYouTube ? "(Noch keine Beschreibung)" : "(Noch keine Caption)"}</span>}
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
                        ["published", isYouTube ? "Hochgeladen" : "Veröffentlicht"],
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
                        {label} ({countForStatus(statusKey)})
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

                {/* Filter nach Art & Marke */}
                {(queueFormatOptions.length > 2 || queueBrandOptions.length > 0) && (
                  <div className="rounded-lg border border-arena-border bg-arena-bg/40 p-3 flex flex-wrap items-center gap-x-6 gap-y-2.5">
                    {queueFormatOptions.length > 2 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-arena-muted mr-0.5">Art:</span>
                        {queueFormatOptions.map(([fmtKey, fmtLabel]) => (
                          <button
                            key={fmtKey}
                            type="button"
                            onClick={() => setQueueFormatFilter(fmtKey)}
                            className={`btn btn-sm ${queueFormatFilter === fmtKey ? "btn-primary" : ""}`}
                          >
                            {fmtLabel} ({countForFormat(fmtKey)})
                          </button>
                        ))}
                      </div>
                    )}

                    {queueBrandOptions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-arena-muted mr-0.5">Marke:</span>
                        <button
                          type="button"
                          onClick={() => setQueueAccountFilter("all")}
                          className={`btn btn-sm ${queueAccountFilter === "all" ? "btn-primary" : ""}`}
                        >
                          Alle Marken ({countForAccount("all")})
                        </button>
                        {queueBrandOptions.map((brand) => (
                          <button
                            key={brand.id}
                            type="button"
                            onClick={() => setQueueAccountFilter(brand.id)}
                            className={`btn btn-sm ${queueAccountFilter === brand.id ? "btn-primary" : ""}`}
                          >
                            {brand.label} ({countForAccount(brand.id)})
                          </button>
                        ))}
                      </div>
                    )}

                    {hasActiveQueueFilters && (
                      <button
                        type="button"
                        onClick={() => {
                          setQueueFilter("all");
                          setQueueFormatFilter("all");
                          setQueueAccountFilter("all");
                        }}
                        className="btn btn-sm ml-auto"
                      >
                        <XMarkIcon className="size-3.5" /> Filter zurücksetzen
                      </button>
                    )}
                  </div>
                )}

                {filteredPosts.length === 0 ? (
                  <div className="flex flex-wrap items-center gap-3 py-4">
                    <p className="m-0 text-sm text-arena-muted">
                      Keine Beiträge für die gewählten Filter vorhanden.
                    </p>
                    {hasActiveQueueFilters && (
                      <button
                        type="button"
                        onClick={() => {
                          setQueueFilter("all");
                          setQueueFormatFilter("all");
                          setQueueAccountFilter("all");
                        }}
                        className="btn btn-sm"
                      >
                        Filter zurücksetzen
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="grid gap-6">
                    {queueSections.map((section) => (
                      <div key={section.key} className="grid gap-4">
                        {queueSections.length > 1 && section.title && (
                          <div className="flex items-center gap-3">
                            <h3 className="m-0 text-sm font-extrabold uppercase tracking-wide text-arena-blue">
                              {section.title}
                            </h3>
                            <span className="h-px flex-1 bg-arena-border" />
                          </div>
                        )}

                        {section.groups.map((dayGroup) => (
                          <div key={`${section.key}-${dayGroup.dayKey}`} className="grid gap-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-arena-border bg-arena-bg/70 px-3.5 py-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <CalendarDaysIcon className="size-4 text-arena-blue shrink-0" />
                                <strong className="text-sm text-arena-blue">
                                  {dayGroup.dayLabel}
                                </strong>
                                {dayGroup.relativeLabel && (
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                      dayGroup.relativeLabel === "Heute"
                                        ? "bg-arena-blue text-white"
                                        : dayGroup.relativeLabel === "Morgen"
                                          ? "bg-arena-blue/15 text-arena-blue"
                                          : "bg-gray-200 text-gray-700"
                                    }`}
                                  >
                                    {dayGroup.relativeLabel}
                                  </span>
                                )}
                              </div>
                              <span className="text-xs font-semibold text-arena-muted tabular-nums">
                                {dayGroup.postCount === 1
                                  ? "1 Beitrag"
                                  : `${dayGroup.postCount} Beiträge`}
                              </span>
                            </div>

                            <div className="grid gap-3 pl-1 sm:pl-2">
                              {dayGroup.timeGroups.map((timeGroup) => (
                                <div
                                  key={`${section.key}-${dayGroup.dayKey}-${timeGroup.timeKey}`}
                                  className="grid gap-2"
                                >
                                  <div className="flex items-center gap-2">
                                    <ClockIcon className="size-3.5 text-arena-blue shrink-0" />
                                    <span className="text-xs font-bold text-arena-blue tabular-nums whitespace-nowrap">
                                      {timeGroup.timeLabel}
                                    </span>
                                    <span className="h-px flex-1 bg-arena-border/70" />
                                  </div>

                                  <div className="grid gap-2.5 border-l-2 border-arena-blue/20 pl-3">
                                    {timeGroup.posts.map((post) => {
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
                                                {isFacebook && post.format === "reel" && post.status === "publishing"
                                                  ? "Facebook verarbeitet das Reel …"
                                                  : isYouTube && post.status === "published" ? "Hochgeladen" : badge.label}
                                              </span>
                                              <span className="text-xs font-bold text-arena-blue">
                                                {post.format === "image"
                                                  ? "Einzelbild"
                                                  : post.format === "carousel"
                                                    ? `Karussell (${post.items.length})`
                                                    : isYouTube ? "Video" : "Reel"}
                                              </span>
                                              {post.account && (
                                                <span className="rounded-full bg-arena-bg px-2 py-0.5 text-xs font-semibold text-arena-blue">
                                                  {platform === "instagram" && "@"}{post.account.username}
                                                </span>
                                              )}
                                              {post.isAiGenerated && (
                                                <span className="rounded-full bg-arena-blue/10 text-arena-blue px-2 py-0.5 text-xs font-semibold">
                                                  Mit KI erstellt
                                                </span>
                                              )}
                                            </div>

                                            <p className="m-0 text-sm line-clamp-2">
                                              {post.youtube && <strong className="block">{post.youtube.title} · {{
                                                public: "Öffentlich", private: "Privat", unlisted: "Nicht gelistet", unknown: "Sichtbarkeit prüfen",
                                              }[post.youtubePrivacy ?? post.youtube.privacyStatus]}</strong>}
                                              {post.caption || <span className="text-arena-muted">{isYouTube ? "(Ohne Beschreibung)" : "(Ohne Caption)"}</span>}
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
                                                Auf {network} öffnen ↗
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
                                            {post.status !== "publishing" && post.status !== "published" && (
                                              <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => openEditModal(post)}
                                                className="btn btn-sm"
                                              >
                                                <PencilSquareIcon className="size-4" /> Bearbeiten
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
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    ))}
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
                          placeholder="z. B. Abendbeitrag"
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
                      accept="image/jpeg,image/png,video/mp4,video/quicktime,video/x-m4v,video/webm,video/x-matroska"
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
                              loading="lazy"
                              alt={asset.originalName}
                              className="h-full w-full object-contain"
                            />
                          ) : (
                            <video
                              src={asset.previewUrl}
                              preload="none"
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
                            disabled={isYouTube && asset.kind !== "video"}
                            onClick={() => {
                              if (asset.kind === "video") {
                                setFormat("reel");
                                setComposerItems([{ media: asset, altText: "" }]);
                              } else if (format === "reel") {
                                setFormat("image");
                                setCoverMedia(null);
                                setComposerItems([{ media: asset, altText: "" }]);
                              } else {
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
                  {isYouTube && youtubeChoices.length > 1 && <div className="grid gap-2 rounded border border-arena-border p-3"><strong>Upload-Kanal auswählen</strong><p className="m-0 text-sm text-arena-muted">Wähle den Kanal, den BuchArena für Uploads verwenden soll.</p>{youtubeChoices.map(channel => <button key={channel.id} type="button" className="btn btn-secondary justify-start" onClick={() => void chooseYouTubeChannel(channel.id)}>{channel.name}</button>)}</div>}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="grid gap-1">
                      <strong className="text-base text-arena-blue">
                        {accountLabel} verbinden
                      </strong>
                      <p className="m-0 text-sm text-arena-muted">
                        {isYouTube ? "Verbinde deinen Kanal über Google, um Videos sofort oder zeitgesteuert hochzuladen." : isFacebook
                          ? "Verbinde eine verwaltete Facebook-Seite, um Bildbeiträge und Reels zu planen oder direkt zu veröffentlichen."
                          : "Verbinde dein Instagram Business- oder Creator-Konto, um Beiträge, Karussells und Reels direkt über BuchArena zu planen und zu veröffentlichen."}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={isYouTube ? "/api/social-media/publisher/youtube/connect" : `/api/social-media/publisher/meta/connect?platform=${platform}`}
                        className="btn btn-primary no-underline"
                      >
                        <LinkIcon className="size-4" /> {network} verbinden
                      </a>
                    </div>
                  </div>

                  <ul className="m-0 list-disc pl-5 text-xs text-arena-muted space-y-1">
                    {isYouTube ? <>
                      <li>Wähle deinen Kanal. BuchArena liest Kanalname und ID und benötigt Upload-Zugriff für deine Videos.</li>
                      <li>Mit der Verbindung akzeptierst du die <a className="underline" href="https://www.youtube.com/t/terms">YouTube-Nutzungsbedingungen</a>. <a className="underline" href="/impressum#youtube-planer">Datenschutz und Widerruf</a></li>
                    </> : isFacebook ? (
                      <li>Wähle im Facebook-Login die gewünschten Seiten aus. Du musst dort Inhalte erstellen dürfen. Private Profile werden nicht unterstützt.</li>
                    ) : <>
                    <li>
                      Das Instagram-Konto muss auf <strong>Business</strong> oder{" "}
                      <strong>Creator</strong> umgestellt sein.
                    </li>
                    <li>
                      Wähle im Meta-Login-Dialog dein Business-Portfolio bzw. das gewünschte
                      Instagram-Konto aus.
                    </li>
                    </>}
                  </ul>
                </div>

                {accounts.length === 0 ? (
                  <p className="text-sm text-arena-muted">
                    {isYouTube ? "Noch kein YouTube-Kanal verbunden." : isFacebook ? "Noch keine Facebook-Seite verbunden." : "Noch kein Instagram-Konto verbunden."}
                  </p>
                ) : (
                  <div className="grid gap-3">
                    {accounts.map((acc) => (
                      <div
                        key={acc.id}
                        className="card-base flex flex-wrap items-center justify-between gap-4 bg-white"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <PublisherAvatar account={acc} platform={platform} className="size-12 border border-arena-border" />
                          <div className="grid gap-0.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <strong className="text-base">{platform === "instagram" && "@"}{acc.username}</strong>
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
                                {isYouTube ? "Google / YouTube" : acc.authProvider === "instagram_login"
                                  ? "Instagram Direkt-Login"
                                  : acc.linkedPageName
                                    ? "Facebook-Seite"
                                    : "Meta Unified Login"}
                              </span>
                            </div>
                            <span className="text-xs text-arena-muted">
                              {isYouTube ? "Google / YouTube" : acc.authProvider === "instagram_login"
                                ? `Direkte Instagram-Verbindung${acc.accountType ? ` (${acc.accountType})` : ""}`
                                : acc.linkedPageName || acc.linkedPageId
                                  ? `Facebook-Seite: ${acc.linkedPageName || acc.linkedPageId}`
                                  : "Meta Unified Login"}{" "}
                              · ID: {acc.externalAccountId}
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

        {/* Modal: Beitrag bearbeiten */}
        {editingPost && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            onClick={() => {
              if (!savingEdit) setEditingPost(null);
            }}
          >
            <div
              className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl bg-white p-5 shadow-xl grid gap-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="grid gap-0.5">
                  <strong className="text-lg text-arena-blue">Beitrag bearbeiten</strong>
                  <span className="text-xs text-arena-muted">
                    {editingPost.format === "image"
                      ? "Einzelbild"
                      : editingPost.format === "carousel"
                        ? `Karussell (${editingPost.items.length})`
                        : editingPost.platform === "youtube"
                          ? "Video"
                          : "Reel"}
                    {editingPost.account && (
                      <>
                        {" · "}
                        {editingPost.platform === "instagram" ? "@" : ""}
                        {editingPost.account.username}
                      </>
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => setEditingPost(null)}
                  className="btn btn-sm"
                >
                  <XMarkIcon className="size-4" /> Schließen
                </button>
              </div>

              {editError && (
                <p className="m-0 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {editError}
                </p>
              )}

              {editingPost.platform === "youtube" && (
                <div className="grid gap-3">
                  <label className="grid gap-1">
                    <span className="text-xs font-semibold text-arena-muted">Titel</span>
                    <input
                      type="text"
                      maxLength={100}
                      className="input-base text-sm"
                      value={editYoutubeTitle}
                      onChange={(e) => setEditYoutubeTitle(e.target.value)}
                    />
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="grid gap-1">
                      <span className="text-xs font-semibold text-arena-muted">Sichtbarkeit</span>
                      <select
                        className="input-base text-sm"
                        value={editYoutubePrivacy}
                        onChange={(e) =>
                          setEditYoutubePrivacy(e.target.value as YouTubeOptions["privacyStatus"])
                        }
                      >
                        <option value="private">Privat</option>
                        <option value="unlisted">Nicht gelistet</option>
                        <option value="public">Öffentlich</option>
                      </select>
                    </label>
                    <label className="grid gap-1">
                      <span className="text-xs font-semibold text-arena-muted">Zielgruppe</span>
                      <select
                        className="input-base text-sm"
                        value={editYoutubeAudience}
                        onChange={(e) =>
                          setEditYoutubeAudience(e.target.value as "kids" | "not_kids")
                        }
                      >
                        <option value="not_kids">Nicht speziell für Kinder</option>
                        <option value="kids">Speziell für Kinder</option>
                      </select>
                    </label>
                  </div>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editYoutubeSynthetic}
                      onChange={(e) => setEditYoutubeSynthetic(e.target.checked)}
                    />
                    <span>Veränderte oder synthetische Inhalte enthalten (KI-Kennzeichnung)</span>
                  </label>
                </div>
              )}

              <label className="grid gap-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-arena-muted">
                    {editingPost.platform === "youtube" ? "Beschreibung" : "Caption"}
                  </span>
                  <span className="text-xs text-arena-muted tabular-nums">
                    {editingPost.platform === "youtube"
                      ? `${new TextEncoder().encode(editCaption).length} / 5000 Bytes`
                      : `${editCaption.length} / ${IG_CAPTION_MAX}`}
                  </span>
                </div>
                <textarea
                  rows={5}
                  maxLength={editingPost.platform === "youtube" ? undefined : IG_CAPTION_MAX}
                  className="input-base text-sm"
                  value={editCaption}
                  onChange={(e) => setEditCaption(e.target.value)}
                />
              </label>

              <div className="grid gap-2">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1">
                    <span className="text-xs font-semibold text-arena-muted">
                      Datum &amp; Uhrzeit
                    </span>
                    <input
                      type="datetime-local"
                      className="input-base text-sm"
                      value={editScheduledDateTime}
                      onChange={(e) => setEditScheduledDateTime(e.target.value)}
                    />
                  </label>
                  <label className="grid gap-1">
                    <span className="text-xs font-semibold text-arena-muted">Zeitzone</span>
                    <select
                      className="input-base text-sm"
                      value={editTimezone}
                      onChange={(e) => setEditTimezone(e.target.value)}
                    >
                      {TIMEZONES.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {editingPost.status !== "scheduled" && (
                  <p className="m-0 text-xs text-arena-muted">
                    Hinweis: Wenn du ein Datum in der Zukunft angibst, wird dieser Beitrag automatisch wieder eingeplant.
                  </p>
                )}
              </div>

              {editingPost.items.some((item) => item.kind === "image") && (
                <div className="grid gap-2 border-t border-arena-border pt-3">
                  <strong className="text-sm text-arena-blue">Alt-Texte</strong>
                  {editingPost.items.map((item, idx) => {
                    if (item.kind !== "image") return null;
                    return (
                      <label key={`${item.mediaId}-${idx}`} className="grid gap-1">
                        <span className="text-xs text-arena-muted">
                          Bild {idx + 1}
                          {item.media?.originalName ? ` (${item.media.originalName})` : ""}
                        </span>
                        <input
                          type="text"
                          maxLength={IG_ALT_TEXT_MAX}
                          className="input-base text-sm"
                          placeholder="Bildbeschreibung (optional)"
                          value={editAltTexts[idx] ?? ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEditAltTexts((prev) => {
                              const next = [...prev];
                              next[idx] = val;
                              return next;
                            });
                          }}
                        />
                      </label>
                    );
                  })}
                </div>
              )}

              {editingPost.platform === "instagram" && (
                <div className="grid gap-3 border-t border-arena-border pt-3">
                  <label className="grid gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-arena-muted">
                        Erster Kommentar (optional)
                      </span>
                      <span className="text-xs text-arena-muted tabular-nums">
                        {editFirstComment.length} / {IG_FIRST_COMMENT_MAX}
                      </span>
                    </div>
                    <textarea
                      rows={2}
                      maxLength={IG_FIRST_COMMENT_MAX}
                      className="input-base text-sm"
                      placeholder="z. B. Hashtags oder Zusatzinfos …"
                      value={editFirstComment}
                      onChange={(e) => setEditFirstComment(e.target.value)}
                    />
                  </label>

                  <div className="grid gap-2">
                    <span className="text-xs font-semibold text-arena-muted">
                      Collabpartner (max. {IG_MAX_COLLABORATORS})
                    </span>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        className="input-base text-sm flex-1"
                        placeholder="@benutzername"
                        value={editCollabInput}
                        onChange={(e) => setEditCollabInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addEditCollaboratorsFromInput();
                          }
                        }}
                      />
                      <button
                        type="button"
                        onClick={addEditCollaboratorsFromInput}
                        className="btn btn-sm"
                      >
                        Hinzufügen
                      </button>
                    </div>
                    {editCollaborators.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {editCollaborators.map((c) => (
                          <span
                            key={c}
                            className="inline-flex items-center gap-1 rounded-full bg-arena-bg px-2.5 py-1 text-xs font-semibold text-arena-blue"
                          >
                            @{c}
                            <button
                              type="button"
                              onClick={() =>
                                setEditCollaborators((prev) => prev.filter((x) => x !== c))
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
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-sm text-arena-blue font-semibold">
                      Mit KI erstellt (<code>is_ai_generated</code>)
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={editIsAiGenerated}
                      onClick={() => setEditIsAiGenerated((v) => !v)}
                      className={`btn btn-sm ${
                        editIsAiGenerated ? "bg-arena-blue text-white border-arena-blue" : ""
                      }`}
                    >
                      {editIsAiGenerated ? "✓ Mit KI erstellt: EIN" : "Mit KI erstellt: AUS"}
                    </button>
                  </div>

                  {editingPost.format === "reel" && (
                    <label className="flex items-center gap-2 text-sm cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editShareToFeed}
                        onChange={(e) => setEditShareToFeed(e.target.checked)}
                      />
                      <span>Reel auch im Feed teilen</span>
                    </label>
                  )}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 border-t border-arena-border pt-3">
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => setEditingPost(null)}
                  className="btn btn-sm"
                >
                  Abbrechen
                </button>
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => void handleSaveEdit()}
                  className="btn btn-primary btn-sm"
                >
                  {savingEdit ? "Speichert …" : "Änderungen speichern"}
                </button>
              </div>
            </div>
          </div>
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
                            loading="lazy"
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
