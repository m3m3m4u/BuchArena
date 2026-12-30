export type SocialPlatform = "instagram" | "facebook" | "youtube";
export type SocialPostFormat = "image" | "carousel" | "reel";
export type ScheduleMode = "now" | "scheduled" | "slot";
export type SocialPostStatus =
  | "draft"
  | "scheduled"
  | "publishing"
  | "published"
  | "failed"
  | "cancelled";
export type SocialMediaKind = "image" | "video";

export const IG_CAPTION_MAX = 2200;
export const IG_ALT_TEXT_MAX = 1000;
export const IG_FIRST_COMMENT_MAX = 2200;
export const IG_MAX_COLLABORATORS = 5;
export const IG_CAROUSEL_MIN = 2;
export const IG_CAROUSEL_MAX = 10;
export const DEFAULT_PUBLISHER_TIMEZONE = "Europe/Vienna";

export const ALLOWED_IMAGE_MIMES = ["image/jpeg", "image/png"] as const;
export const ALLOWED_VIDEO_MIMES = [
  "video/mp4",
  "video/quicktime",
  "video/x-m4v",
  "video/webm",
  "video/x-matroska",
] as const;

export const WEEKDAY_LABELS: Record<number, string> = {
  0: "Sonntag",
  1: "Montag",
  2: "Dienstag",
  3: "Mittwoch",
  4: "Donnerstag",
  5: "Freitag",
  6: "Samstag",
};

/** Reihenfolge für die UI: Montag (1) bis Sonntag (0). */
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export interface SocialMediaItemInput {
  mediaId: string;
  kind: SocialMediaKind;
  mimeType?: string;
  altText?: string;
}

export interface SocialTimeSlotInput {
  id?: string;
  weekday: number; // 0 (Sonntag) .. 6 (Samstag)
  time: string; // HH:mm
  timezone: string;
  enabled: boolean;
  label?: string;
  accountId?: string;
}

export type YouTubeOptions = {
  title: string;
  privacyStatus: "private" | "unlisted" | "public";
  selfDeclaredMadeForKids: boolean;
  containsSyntheticMedia: boolean;
};

export interface InstagramPostDraftInput {
  platform?: SocialPlatform;
  youtube?: YouTubeOptions;
  accountId: string;
  format: SocialPostFormat;
  items: SocialMediaItemInput[];
  caption: string;
  collaborators?: string[] | string;
  isAiGenerated?: boolean;
  firstComment?: string;
  shareToFeed?: boolean;
  coverMediaId?: string;
  thumbOffsetMs?: number;
  scheduleMode: ScheduleMode;
  scheduledFor?: string | Date | null;
  timezone?: string;
  saveAsDraft?: boolean;
}

export interface ValidatedInstagramPostInput {
  youtube?: YouTubeOptions;
  accountId: string;
  format: SocialPostFormat;
  items: Array<{
    mediaId: string;
    kind: SocialMediaKind;
    altText?: string;
  }>;
  caption: string;
  collaborators: string[];
  isAiGenerated: boolean;
  firstComment?: string;
  shareToFeed: boolean;
  coverMediaId?: string;
  thumbOffsetMs?: number;
  scheduleMode: ScheduleMode;
  scheduledFor?: Date;
  timezone: string;
  saveAsDraft: boolean;
}

export function isAllowedImageMime(mimeType: string): boolean {
  return (ALLOWED_IMAGE_MIMES as readonly string[]).includes(mimeType.toLowerCase());
}

export function isAllowedVideoMime(mimeType: string): boolean {
  return (ALLOWED_VIDEO_MIMES as readonly string[]).includes(mimeType.toLowerCase());
}

export function inferMediaKindFromMime(mimeType: string): SocialMediaKind | null {
  const lower = mimeType.toLowerCase();
  if (isAllowedImageMime(lower)) return "image";
  if (isAllowedVideoMime(lower)) return "video";
  return null;
}

/**
 * Normalisiert und validiert Instagram-Collabpartner-Usernamen.
 * Entfernt führende `@`, trimmt, wandelt in Kleinbuchstaben um und dedupliziert.
 */
export function normalizeCollaborators(
  raw: string[] | string | undefined,
): { collaborators: string[]; invalid: string[] } {
  const parts = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(/[\s,;]+/)
      : [];

  const seen = new Set<string>();
  const collaborators: string[] = [];
  const invalid: string[] = [];

  for (const part of parts) {
    const cleaned = part.trim().replace(/^@+/, "").toLowerCase();
    if (!cleaned) continue;
    if (!/^[a-z0-9._]{1,30}$/.test(cleaned) || cleaned.includes("..")) {
      invalid.push(part.trim());
      continue;
    }
    if (!seen.has(cleaned)) {
      seen.add(cleaned);
      collaborators.push(cleaned);
    }
  }

  return { collaborators, invalid };
}

export function validateInstagramPostInput(
  input: InstagramPostDraftInput,
  now: Date = new Date(),
): { ok: true; data: ValidatedInstagramPostInput } | { ok: false; error: string } {
  const accountId = (input.accountId ?? "").trim();
  if (!accountId) {
    return { ok: false, error: "Bitte wähle ein verbundenes Konto aus." };
  }

  if (input.platform === "facebook" && input.format === "carousel") {
    return { ok: false, error: "Facebook-Seiten unterstützen Einzelbilder und Reels." };
  }
  let youtube: YouTubeOptions | undefined;
  if (input.platform === "youtube") {
    const options = input.youtube;
    const title = typeof options?.title === "string" ? options.title.trim() : "";
    if (input.format !== "reel") return { ok: false, error: "YouTube benötigt genau ein Video." };
    if (!title || title.length > 100 || /[<>]/.test(title + (input.caption ?? "")) ||
        new TextEncoder().encode(input.caption ?? "").length > 5000) {
      return { ok: false, error: "YouTube: Titel (1–100 Zeichen) und Beschreibung (max. 5000 Bytes) dürfen kein < oder > enthalten." };
    }
    if (!options || !["private", "unlisted", "public"].includes(options.privacyStatus) ||
        typeof options.selfDeclaredMadeForKids !== "boolean" || typeof options.containsSyntheticMedia !== "boolean") {
      return { ok: false, error: "Bitte Sichtbarkeit, Zielgruppe und KI-Kennzeichnung prüfen." };
    }
    youtube = { title, privacyStatus: options.privacyStatus,
      selfDeclaredMadeForKids: options.selfDeclaredMadeForKids, containsSyntheticMedia: options.containsSyntheticMedia };
  }
  if ((input.platform === "facebook" || input.platform === "youtube") && (
    (typeof input.firstComment === "string" && input.firstComment.trim()) ||
    input.collaborators?.length || input.isAiGenerated || input.coverMediaId ||
    input.thumbOffsetMs != null
  )) {
    return { ok: false, error: "Diese Zusatzfunktionen sind nur für Instagram verfügbar." };
  }
  const format = input.format;
  if (format !== "image" && format !== "carousel" && format !== "reel") {
    return { ok: false, error: "Ungültiges Beitragsformat." };
  }

  const items = Array.isArray(input.items) ? input.items : [];
  if (format === "image") {
    if (items.length !== 1 || items[0]?.kind !== "image") {
      return { ok: false, error: "Ein Einzelbild-Beitrag erlaubt nur JPG- oder PNG-Bilder." };
    }
  } else if (format === "reel") {
    if (items.length !== 1) {
      return { ok: false, error: "Ein Reel benötigt genau 1 Video." };
    }
    if (items[0]?.kind !== "video") {
      return { ok: false, error: "Ein Reel benötigt eine Video-Datei." };
    }
  } else {
    if (items.length < IG_CAROUSEL_MIN || items.length > IG_CAROUSEL_MAX) {
      return {
        ok: false,
        error: `Ein Karussell benötigt zwischen ${IG_CAROUSEL_MIN} und ${IG_CAROUSEL_MAX} Medien.`,
      };
    }
  }

  const normalizedItems: Array<{ mediaId: string; kind: SocialMediaKind; altText?: string }> = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const mediaId = (item.mediaId ?? "").trim();
    if (!mediaId) {
      return { ok: false, error: `Medium #${i + 1} hat keine gültige ID.` };
    }
    if (item.mimeType) {
      const expected = inferMediaKindFromMime(item.mimeType);
      if (!expected || expected !== item.kind) {
        return {
          ok: false,
          error: `Medium #${i + 1} hat ein nicht unterstütztes Dateiformat (${item.mimeType}).`,
        };
      }
    }
    const rawAlt = typeof item.altText === "string" ? item.altText.trim() : "";
    if (rawAlt.length > IG_ALT_TEXT_MAX) {
      return {
        ok: false,
        error: `Alt-Text bei Medium #${i + 1} darf maximal ${IG_ALT_TEXT_MAX} Zeichen lang sein.`,
      };
    }
    if (rawAlt && item.kind !== "image") {
      return {
        ok: false,
        error: "Alt-Text wird nur für Bilder unterstützt, nicht für Videos/Reels.",
      };
    }
    normalizedItems.push({
      mediaId,
      kind: item.kind,
      ...(rawAlt ? { altText: rawAlt } : {}),
    });
  }

  const caption = typeof input.caption === "string" ? input.caption.trim() : "";
  if (caption.length > IG_CAPTION_MAX) {
    return {
      ok: false,
      error: `Die Caption darf maximal ${IG_CAPTION_MAX} Zeichen enthalten.`,
    };
  }

  const { collaborators, invalid } = normalizeCollaborators(input.collaborators);
  if (invalid.length > 0) {
    return {
      ok: false,
      error: `Ungültige Collabpartner-Namen: ${invalid.join(", ")}`,
    };
  }
  if (collaborators.length > IG_MAX_COLLABORATORS) {
    return {
      ok: false,
      error: `Es sind maximal ${IG_MAX_COLLABORATORS} Collabpartner pro Beitrag erlaubt.`,
    };
  }

  const firstComment =
    typeof input.firstComment === "string" ? input.firstComment.trim() : "";
  if (firstComment.length > IG_FIRST_COMMENT_MAX) {
    return {
      ok: false,
      error: `Der erste Kommentar darf maximal ${IG_FIRST_COMMENT_MAX} Zeichen enthalten.`,
    };
  }

  const coverMediaId =
    format === "reel" && typeof input.coverMediaId === "string" && input.coverMediaId.trim()
      ? input.coverMediaId.trim()
      : undefined;

  let thumbOffsetMs: number | undefined;
  if (format === "reel" && !coverMediaId && input.thumbOffsetMs !== undefined && input.thumbOffsetMs !== null) {
    const parsed = Number(input.thumbOffsetMs);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return { ok: false, error: "Ungültiger Frame-Zeitpunkt für das Reel-Cover." };
    }
    thumbOffsetMs = Math.round(parsed);
  }

  const timezone =
    typeof input.timezone === "string" && isValidTimeZone(input.timezone.trim())
      ? input.timezone.trim()
      : DEFAULT_PUBLISHER_TIMEZONE;

  const scheduleMode: ScheduleMode =
    input.scheduleMode === "now" || input.scheduleMode === "scheduled" || input.scheduleMode === "slot"
      ? input.scheduleMode
      : "now";

  const saveAsDraft = Boolean(input.saveAsDraft);
  let scheduledFor: Date | undefined;

  if (!saveAsDraft && scheduleMode === "scheduled") {
    if (!input.scheduledFor) {
      return { ok: false, error: "Bitte wähle Datum und Uhrzeit für die Terminierung." };
    }
    const parsedDate =
      input.scheduledFor instanceof Date
        ? input.scheduledFor
        : new Date(input.scheduledFor);
    if (Number.isNaN(parsedDate.getTime())) {
      return { ok: false, error: "Das gewählte Veröffentlichungsdatum ist ungültig." };
    }
    if (parsedDate.getTime() <= now.getTime() + 30_000) {
      return {
        ok: false,
        error: "Der Terminierungszeitpunkt muss mindestens 1 Minute in der Zukunft liegen.",
      };
    }
    scheduledFor = parsedDate;
  }

  return {
    ok: true,
    data: {
      accountId,
      format,
      items: normalizedItems,
      caption,
      ...(youtube && { youtube }),
      collaborators,
      isAiGenerated: Boolean(input.isAiGenerated),
      ...(firstComment ? { firstComment } : {}),
      shareToFeed: format === "reel" ? input.shareToFeed !== false : true,
      ...(coverMediaId ? { coverMediaId } : {}),
      ...(thumbOffsetMs !== undefined ? { thumbOffsetMs } : {}),
      scheduleMode,
      ...(scheduledFor ? { scheduledFor } : {}),
      timezone,
      saveAsDraft,
    },
  };
}

/* ── Instagram Graph API Container Payload Builders ── */

export function buildSingleImageContainerParams(opts: {
  imageUrl: string;
  caption?: string;
  altText?: string;
  collaborators?: string[];
  isAiGenerated?: boolean;
}): Record<string, string> {
  const params: Record<string, string> = {
    image_url: opts.imageUrl,
  };
  if (opts.caption) params.caption = opts.caption;
  if (opts.altText) params.alt_text = opts.altText;
  if (opts.collaborators && opts.collaborators.length > 0) {
    params.collaborators = JSON.stringify(opts.collaborators);
  }
  if (opts.isAiGenerated) {
    params.is_ai_generated = "true";
  }
  return params;
}

export function buildReelContainerParams(opts: {
  videoUrl: string;
  caption?: string;
  shareToFeed?: boolean;
  coverUrl?: string;
  thumbOffsetMs?: number;
  collaborators?: string[];
  isAiGenerated?: boolean;
}): Record<string, string> {
  const params: Record<string, string> = {
    media_type: "REELS",
    video_url: opts.videoUrl,
    share_to_feed: opts.shareToFeed === false ? "false" : "true",
  };
  if (opts.caption) params.caption = opts.caption;
  // Wichtig: Wenn cover_url gesetzt ist, gibt Meta cover_url Vorrang; thumb_offset weglassen.
  if (opts.coverUrl) {
    params.cover_url = opts.coverUrl;
  } else if (typeof opts.thumbOffsetMs === "number" && opts.thumbOffsetMs >= 0) {
    params.thumb_offset = String(Math.round(opts.thumbOffsetMs));
  }
  if (opts.collaborators && opts.collaborators.length > 0) {
    params.collaborators = JSON.stringify(opts.collaborators);
  }
  if (opts.isAiGenerated) {
    params.is_ai_generated = "true";
  }
  return params;
}

/**
 * Erzeugt Parameter für ein einzelnes Karussell-Kind.
 * Hinweis: `collaborators` und `is_ai_generated` dürfen laut Meta-API NIEMALS
 * auf Karussell-Kindern übergeben werden, sondern nur auf dem Eltern-Container.
 */
export function buildCarouselChildParams(opts: {
  kind: SocialMediaKind;
  mediaUrl: string;
  altText?: string;
}): Record<string, string> {
  const params: Record<string, string> = {
    is_carousel_item: "true",
  };
  if (opts.kind === "image") {
    params.image_url = opts.mediaUrl;
    if (opts.altText) params.alt_text = opts.altText;
  } else {
    params.media_type = "VIDEO";
    params.video_url = opts.mediaUrl;
  }
  return params;
}

export function buildCarouselParentParams(opts: {
  childrenIds: string[];
  caption?: string;
  collaborators?: string[];
  isAiGenerated?: boolean;
}): Record<string, string> {
  const params: Record<string, string> = {
    media_type: "CAROUSEL",
    children: opts.childrenIds.join(","),
  };
  if (opts.caption) params.caption = opts.caption;
  if (opts.collaborators && opts.collaborators.length > 0) {
    params.collaborators = JSON.stringify(opts.collaborators);
  }
  if (opts.isAiGenerated) {
    params.is_ai_generated = "true";
  }
  return params;
}

/* ── Zeitslot-Berechnung (DST-sicher via Intl.DateTimeFormat) ── */

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function isValidSlotTime(time: string): boolean {
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(time.trim());
}

const WEEKDAY_SHORT_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function getZonedDateParts(
  date: Date,
  timeZone: string,
): { year: number; month: number; day: number; hour: number; minute: number; second: number; weekday: number } {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  });

  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") map[part.type] = part.value;
  }

  const rawHour = Number(map.hour ?? "0");
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: Number(map.minute),
    second: Number(map.second),
    weekday: WEEKDAY_SHORT_MAP[map.weekday ?? ""] ?? date.getUTCDay(),
  };
}

/**
 * Rechnet ein lokales Datum + Uhrzeit in einer IANA-Zeitzone (z. B. Europe/Vienna)
 * exakt in einen UTC-Timestamp um, inklusive Sommer-/Winterzeit-Übergängen.
 */
export function zonedDateTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const targetUtcLike = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let candidate = targetUtcLike;

  for (let i = 0; i < 3; i++) {
    const p = getZonedDateParts(new Date(candidate), timeZone);
    const actualUtcLike = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, 0);
    const diff = actualUtcLike - targetUtcLike;
    if (diff === 0) break;
    candidate -= diff;
  }

  return new Date(candidate);
}

export interface ComputedSlotOccurrence {
  scheduledFor: Date;
  slotId?: string;
  weekday: number;
  time: string;
  timezone: string;
  label?: string;
}

export function getUpcomingSlotPreviews(
  slots: SocialTimeSlotInput[],
  occupiedDates: Date[],
  now: Date = new Date(),
  fallbackTimeZone: string = DEFAULT_PUBLISHER_TIMEZONE,
  count: number = 5,
): ComputedSlotOccurrence[] {
  const activeSlots = slots.filter(
    (s) =>
      s.enabled &&
      Number.isInteger(s.weekday) &&
      s.weekday >= 0 &&
      s.weekday <= 6 &&
      isValidSlotTime(s.time),
  );
  if (activeSlots.length === 0 || count <= 0) return [];

  const minAllowedMs = now.getTime() + 60_000;
  const occupiedMs = occupiedDates
    .map((d) => d.getTime())
    .filter((t) => Number.isFinite(t));

  const candidates: ComputedSlotOccurrence[] = [];
  const maxDays = 90;

  // Für jeden Zeitslot nach Zeitzone gruppiert die nächsten Kalendertage prüfen
  for (const slot of activeSlots) {
    const tz = isValidTimeZone(slot.timezone) ? slot.timezone : fallbackTimeZone;
    const [hourStr, minStr] = slot.time.split(":");
    const hour = Number(hourStr);
    const minute = Number(minStr);
    const startParts = getZonedDateParts(now, tz);

    for (let dayOffset = 0; dayOffset <= maxDays; dayOffset++) {
      // Kalendertag über UTC-Mittag verschieben, um DST-Mitternachtssprünge zu vermeiden
      const refUtc = new Date(Date.UTC(startParts.year, startParts.month - 1, startParts.day + dayOffset, 12, 0, 0));
      const dayParts = getZonedDateParts(refUtc, tz);
      if (dayParts.weekday !== slot.weekday) continue;

      const occurrence = zonedDateTimeToUtc(
        dayParts.year,
        dayParts.month,
        dayParts.day,
        hour,
        minute,
        tz,
      );
      const occMs = occurrence.getTime();
      if (occMs <= minAllowedMs) continue;

      const isOccupied = occupiedMs.some((o) => Math.abs(o - occMs) <= 2 * 60_000);
      if (isOccupied) continue;

      candidates.push({
        scheduledFor: occurrence,
        slotId: slot.id,
        weekday: slot.weekday,
        time: slot.time,
        timezone: tz,
        label: slot.label,
      });
    }
  }

  candidates.sort((a, b) => a.scheduledFor.getTime() - b.scheduledFor.getTime());
  return candidates.slice(0, count);
}

export function computeNextAvailableSlot(
  slots: SocialTimeSlotInput[],
  occupiedDates: Date[],
  now: Date = new Date(),
  fallbackTimeZone: string = DEFAULT_PUBLISHER_TIMEZONE,
): { scheduledFor: Date; slotId?: string; timezone: string } | null {
  const next = getUpcomingSlotPreviews(slots, occupiedDates, now, fallbackTimeZone, 1)[0];
  if (!next) return null;
  return {
    scheduledFor: next.scheduledFor,
    slotId: next.slotId,
    timezone: next.timezone,
  };
}

/* ── Warteschlangen-Sortierung, Filter & Tages-/Uhrzeit-Gruppierung ── */

export interface QueuePostSortable {
  id: string;
  format: SocialPostFormat;
  accountId: string | null;
  status: SocialPostStatus;
  scheduledFor: string | null;
  publishedAt: string | null;
  createdAt: string;
}

export interface QueueTimeGroup<T extends QueuePostSortable> {
  timeKey: string; // "HH:mm" oder "none"
  timeLabel: string; // "14:00 Uhr" oder "Kein Zeitpunkt"
  posts: T[];
}

export interface QueueDayGroup<T extends QueuePostSortable> {
  dayKey: string; // "YYYY-MM-DD" oder "unscheduled"
  dayLabel: string; // z. B. "Donnerstag, 31.12.2026" oder "Ohne Termin"
  relativeLabel?: "Heute" | "Morgen" | "Gestern";
  postCount: number;
  timeGroups: QueueTimeGroup<T>[];
}

export function isUpcomingQueueStatus(status: SocialPostStatus): boolean {
  return status === "scheduled" || status === "publishing";
}

export function filterQueuePosts<T extends QueuePostSortable>(
  posts: T[],
  filters: {
    status: "all" | SocialPostStatus;
    format: "all" | SocialPostFormat;
    accountId: "all" | string;
  },
): T[] {
  return posts.filter((post) => {
    if (filters.status !== "all") {
      if (filters.status === "scheduled") {
        if (!isUpcomingQueueStatus(post.status)) return false;
      } else if (post.status !== filters.status) {
        return false;
      }
    }
    if (filters.format !== "all" && post.format !== filters.format) {
      return false;
    }
    if (filters.accountId !== "all" && post.accountId !== filters.accountId) {
      return false;
    }
    return true;
  });
}

function parseValidDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function formatZonedDayKey(parts: { year: number; month: number; day: number }): string {
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

function getQueueReferenceDate(
  post: QueuePostSortable,
  mode: "upcoming" | "history",
): Date | null {
  if (mode === "upcoming") {
    return parseValidDate(post.scheduledFor);
  }
  if (post.status === "published") {
    return (
      parseValidDate(post.publishedAt) ??
      parseValidDate(post.scheduledFor) ??
      parseValidDate(post.createdAt)
    );
  }
  if (post.status === "draft") {
    return parseValidDate(post.scheduledFor);
  }
  return parseValidDate(post.scheduledFor) ?? parseValidDate(post.createdAt);
}

export function groupQueuePostsByDayAndTime<T extends QueuePostSortable>(
  posts: T[],
  opts: {
    order: "asc" | "desc";
    mode: "upcoming" | "history";
    timeZone?: string;
    now?: Date;
  },
): QueueDayGroup<T>[] {
  const tz =
    opts.timeZone && isValidTimeZone(opts.timeZone)
      ? opts.timeZone
      : DEFAULT_PUBLISHER_TIMEZONE;
  const now = opts.now ?? new Date();
  const nowParts = getZonedDateParts(now, tz);
  const todayKey = formatZonedDayKey(nowParts);
  const tomorrowKey = formatZonedDayKey(
    getZonedDateParts(
      new Date(Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day + 1, 12, 0, 0)),
      tz,
    ),
  );
  const yesterdayKey = formatZonedDayKey(
    getZonedDateParts(
      new Date(Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day - 1, 12, 0, 0)),
      tz,
    ),
  );

  const enriched = posts.map((post) => {
    const refDate = getQueueReferenceDate(post, opts.mode);
    const createdDate = parseValidDate(post.createdAt);
    return {
      post,
      refMs: refDate ? refDate.getTime() : null,
      refDate,
      createdMs: createdDate ? createdDate.getTime() : 0,
    };
  });

  enriched.sort((a, b) => {
    if (a.refMs !== null && b.refMs === null) return -1;
    if (a.refMs === null && b.refMs !== null) return 1;
    if (a.refMs === null && b.refMs === null) {
      if (b.createdMs !== a.createdMs) return b.createdMs - a.createdMs;
      return a.post.id.localeCompare(b.post.id);
    }
    const diff = opts.order === "asc" ? a.refMs! - b.refMs! : b.refMs! - a.refMs!;
    if (diff !== 0) return diff;
    const createdDiff =
      opts.order === "asc" ? a.createdMs - b.createdMs : b.createdMs - a.createdMs;
    if (createdDiff !== 0) return createdDiff;
    return a.post.id.localeCompare(b.post.id);
  });

  const dayMap = new Map<
    string,
    {
      group: QueueDayGroup<T>;
      timeMap: Map<string, QueueTimeGroup<T>>;
    }
  >();
  const dayOrder: string[] = [];

  for (const entry of enriched) {
    let dayKey = "unscheduled";
    let dayLabel = "Ohne Termin";
    let relativeLabel: QueueDayGroup<T>["relativeLabel"];
    let timeKey = "none";
    let timeLabel = "Kein Zeitpunkt";

    if (entry.refDate) {
      const p = getZonedDateParts(entry.refDate, tz);
      dayKey = formatZonedDayKey(p);
      dayLabel = `${WEEKDAY_LABELS[p.weekday]}, ${pad2(p.day)}.${pad2(p.month)}.${p.year}`;
      if (dayKey === todayKey) relativeLabel = "Heute";
      else if (dayKey === tomorrowKey) relativeLabel = "Morgen";
      else if (dayKey === yesterdayKey) relativeLabel = "Gestern";
      timeKey = `${pad2(p.hour)}:${pad2(p.minute)}`;
      timeLabel = `${timeKey} Uhr`;
    }

    let dayBucket = dayMap.get(dayKey);
    if (!dayBucket) {
      dayBucket = {
        group: {
          dayKey,
          dayLabel,
          ...(relativeLabel ? { relativeLabel } : {}),
          postCount: 0,
          timeGroups: [],
        },
        timeMap: new Map(),
      };
      dayMap.set(dayKey, dayBucket);
      dayOrder.push(dayKey);
    }

    let timeGroup = dayBucket.timeMap.get(timeKey);
    if (!timeGroup) {
      timeGroup = { timeKey, timeLabel, posts: [] };
      dayBucket.timeMap.set(timeKey, timeGroup);
      dayBucket.group.timeGroups.push(timeGroup);
    }

    timeGroup.posts.push(entry.post);
    dayBucket.group.postCount += 1;
  }

  return dayOrder.map((key) => dayMap.get(key)!.group);
}
