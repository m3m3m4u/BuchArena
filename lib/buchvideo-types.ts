export type BuchvideoAspect = "16:9" | "9:16";
export type BuchvideoSlideNumber = 1 | 2 | 3 | 4 | 5;

export const BUCHVIDEO_AI_CAPTIONS_ENABLED = false;

export const BUCHVIDEO_SPOKEN_SLIDES = [1, 2, 3, 4] as const;
export type BuchvideoSpokenSlide = (typeof BUCHVIDEO_SPOKEN_SLIDES)[number];

export const BUCHVIDEO_SPEAKER_TEXT_LIMITS = {
  1: 300,
  2: 600,
  3: 600,
  4: 600,
} as const satisfies Record<BuchvideoSpokenSlide, number>;

export function hasBuchvideoNarration(slide: BuchvideoSlideNumber): slide is BuchvideoSpokenSlide {
  return BUCHVIDEO_SPOKEN_SLIDES.some((spokenSlide) => spokenSlide === slide);
}

export function getMissingBuchvideoAudioSlides(
  slides: readonly BuchvideoSlideNumber[],
  audios: readonly ({ storageKey: string } | null)[] | undefined,
): BuchvideoSpokenSlide[] {
  return slides.filter(hasBuchvideoNarration).filter((slide) => !audios?.[slide - 1]?.storageKey);
}

export interface BuchvideoVariantSpec {
  key: string;
  label: string;
  aspect: BuchvideoAspect;
  slides: BuchvideoSlideNumber[];
}

export const STANDARD_VIDEO_VARIANTS: BuchvideoVariantSpec[] = [
  {
    key: "landscape_full",
    label: "16:9 Komplett (Folien 1–5)",
    aspect: "16:9",
    slides: [1, 2, 3, 4, 5],
  },
  {
    key: "vertical_full",
    label: "9:16 Komplett (Folien 1–5)",
    aspect: "9:16",
    slides: [1, 2, 3, 4, 5],
  },
  {
    key: "vertical_book",
    label: "9:16 Buch-Fokus (Folien 1, 3, 5)",
    aspect: "9:16",
    slides: [1, 3, 5],
  },
  {
    key: "vertical_facts",
    label: "9:16 Fakten-Check (Folien 1, 2, 5)",
    aspect: "9:16",
    slides: [1, 2, 5],
  },
  {
    key: "vertical_author",
    label: "9:16 Autor-Spotlight (Folien 1, 4, 5)",
    aspect: "9:16",
    slides: [1, 4, 5],
  },
];

export interface BuchvideoSlideData {
  // Slide 1
  buchtitel: string;
  untertitel: string;
  autorName: string;
  coverImg?: string;

  // Slide 2
  erscheinungsjahr: string;
  genre: string;
  verlag: string;
  coverInfo: string;
  besonderheit: string;

  // Slide 3
  hauptfigur: string;
  thema: string;
  inhalt: string;
  schwerpunkt: string;

  // Slide 4
  autorHeading: string;
  autorDisplayName: string;
  autorImg?: string;
  autorHerkunft: string;
  autorBeruf: string;
  autorStil: string;
  autorMotivation: string;

  // Slide 5
  zusammenfassung: [string, string, string, string];
}

export const BUCHVIDEO_TEXT_LIMITS = {
  buchtitel: 120,
  untertitel: 150,
  autorName: 120,
  erscheinungsjahr: 20,
  genre: 140,
  verlag: 110,
  coverInfo: 140,
  besonderheit: 230,
  hauptfigur: 160,
  thema: 175,
  inhalt: 320,
  schwerpunkt: 175,
  autorHeading: 80,
  autorDisplayName: 120,
  autorHerkunft: 110,
  autorBeruf: 130,
  autorStil: 160,
  autorMotivation: 230,
  zusammenfassung: 150,
  authorInstagram: 120,
  notes: 2000,
} as const;

export interface BuchvideoSlideAudio {
  slideNumber: BuchvideoSlideNumber;
  storageKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  uploadedBy: string;
  uploadedAt: string;
}

export type BuchvideoVideoStatus = "pending" | "rendering" | "ready" | "failed" | "outdated";

export interface BuchvideoRenderedVideo {
  variantKey: string;
  label: string;
  aspect: BuchvideoAspect;
  slides: BuchvideoSlideNumber[];
  status: BuchvideoVideoStatus;
  storageKey?: string;
  fileName?: string;
  sizeBytes?: number;
  durationSec?: number;
  error?: string;
  renderedAt?: string;
}

export interface BuchvideoCaption {
  text: string;
  provider: "placeholder" | "openai" | "manual";
  aiConnected: boolean;
  promptPreview?: string;
  generatedAt?: string;
  updatedAt?: string;
}

export interface BuchvideoSpeakerContact {
  instagram?: string;
  website?: string;
  speakerName?: string;
  motto?: string;
}

export type BuchvideoProjectStatus =
  | "draft"
  | "open_for_speaker"
  | "speaker_claimed"
  | "audio_ready"
  | "rendering"
  | "rendered"
  | "render_error"
  | "published";

export type BuchvideoRenderJobStatus =
  | "queued"
  | "processing"
  | "done"
  | "failed";

export interface BuchvideoProjectDTO {
  id: string;
  ownerUsername: string;
  authorInstagram?: string;
  status: BuchvideoProjectStatus;
  slides: BuchvideoSlideData;
  speakerTexts: [string, string, string, string, string];
  speakerUsername?: string;
  speakerDisplayName?: string;
  speakerContact?: BuchvideoSpeakerContact;
  claimedAt?: string;
  slideAudios: (BuchvideoSlideAudio | null)[];
  renderedVideos: BuchvideoRenderedVideo[];
  arenaReleasedAt?: string;
  caption?: BuchvideoCaption;
  notes?: string;
  renderError?: string;
  createdAt: string;
  updatedAt: string;
}

type BuchvideoReviewState = {
  status: BuchvideoProjectStatus;
  renderedVideos?: readonly { status: BuchvideoVideoStatus; storageKey?: string }[];
};

function hasReadyBuchvideo(project: BuchvideoReviewState) {
  return Boolean(project.renderedVideos?.some((video) => video.status === "ready" && video.storageKey));
}

export function hasReviewableBuchvideo(project: BuchvideoReviewState) {
  return (project.status === "rendered" || project.status === "render_error") &&
    hasReadyBuchvideo(project);
}

export const BUCHVIDEO_FEEDBACK_TEXT_LIMIT = 2000;
export const BUCHVIDEO_SPEAKER_CONTACT_TEXT_LIMIT = 2000;

export function canSendBuchvideoFeedback(project: BuchvideoReviewState) {
  return hasReviewableBuchvideo(project) || (project.status === "published" && hasReadyBuchvideo(project));
}

export function canEditBuchvideoInStudio(status: BuchvideoProjectStatus) {
  return status !== "audio_ready" && status !== "rendering" && status !== "published";
}

export const SLIDE_TITLES: Record<BuchvideoSlideNumber, string> = {
  1: "Titelfolie",
  2: "Buch-Fakten",
  3: "Worum geht's?",
  4: "Der/die Autor/in",
  5: "Zusammenfassung",
};

export const BUCHVIDEO_PLURAL_AUTHOR_HEADINGS: readonly string[] = [
  "Die Autorinnen",
  "Die Autoren",
  "Die Autorinnen und Autoren",
];

export const BUCHVIDEO_AUTHOR_HEADINGS: readonly string[] = [
  "Die Autorin",
  "Der Autor",
  "Der/die Autor/in",
  ...BUCHVIDEO_PLURAL_AUTHOR_HEADINGS,
];

export const PROJECT_STATUS_META: Record<
  BuchvideoProjectStatus,
  { label: string; badgeClass: string }
> = {
  draft: { label: "Entwurf", badgeClass: "bg-gray-100 text-gray-700 border border-gray-200" },
  open_for_speaker: {
    label: "Offen für Sprecher",
    badgeClass: "bg-arena-bg text-arena-blue border border-arena-border-light",
  },
  speaker_claimed: {
    label: "Vom Sprecher reserviert",
    badgeClass: "bg-arena-bg text-arena-blue border border-arena-border",
  },
  audio_ready: {
    label: "Audio komplett (Warteschlange)",
    badgeClass: "bg-arena-bg text-arena-blue border border-arena-border",
  },
  rendering: {
    label: "Videos werden gerendert",
    badgeClass: "bg-arena-bg text-arena-blue border border-arena-border",
  },
  rendered: {
    label: "Videos fertig",
    badgeClass: "bg-emerald-50 text-emerald-800 border border-emerald-200",
  },
  render_error: {
    label: "Render-Fehler",
    badgeClass: "bg-red-50 text-red-700 border border-red-200",
  },
  published: {
    label: "Veröffentlicht",
    badgeClass: "bg-emerald-50 text-emerald-800 border border-emerald-200",
  },
};

export function createEmptySlideData(): BuchvideoSlideData {
  return {
    buchtitel: "",
    untertitel: "",
    autorName: "",
    coverImg: undefined,
    erscheinungsjahr: new Date().getFullYear().toString(),
    genre: "",
    verlag: "",
    coverInfo: "",
    besonderheit: "",
    hauptfigur: "",
    thema: "",
    inhalt: "",
    schwerpunkt: "",
    autorHeading: "Die Autorin",
    autorDisplayName: "",
    autorHerkunft: "",
    autorBeruf: "",
    autorStil: "",
    autorMotivation: "",
    zusammenfassung: ["", "", "", ""],
  };
}

export function sanitizeSlideNumbers(slides: unknown): BuchvideoSlideNumber[] {
  if (!Array.isArray(slides)) return [];
  const valid = new Set<BuchvideoSlideNumber>();
  for (const s of slides) {
    const num = Number(s);
    if (num === 1 || num === 2 || num === 3 || num === 4 || num === 5) {
      valid.add(num);
    }
  }
  return Array.from(valid).sort((a, b) => a - b);
}

export function buildCustomVariantSpec(
  aspect: BuchvideoAspect,
  slidesInput: unknown,
  label?: string,
): BuchvideoVariantSpec {
  const slides = sanitizeSlideNumbers(slidesInput);
  if (slides.length === 0) {
    throw new Error("Mindestens eine gültige Folie (1–5) erforderlich.");
  }
  const aspectPrefix = aspect === "16:9" ? "16x9" : "9x16";
  const key = `custom_${aspectPrefix}_${slides.join("")}`;
  const cleanLabel =
    label?.trim() ||
    `${aspect} Eigene (${slides.map((s) => `F${s}`).join("+")})`;
  return {
    key,
    label: cleanLabel.slice(0, 80),
    aspect,
    slides,
  };
}

export function sanitizeFileSlug(input: string): string {
  return (
    input
      .replace(/[<>:"/\\|?*]+/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60) || "Buchvideo"
  );
}

export function getVideoFileName(
  title: string,
  author: string,
  variant: Pick<BuchvideoVariantSpec, "key" | "aspect" | "slides">,
): string {
  const cleanTitle = sanitizeFileSlug(title);
  const cleanAuthor = sanitizeFileSlug(author);
  const aspectTag = variant.aspect === "16:9" ? "16-9" : "9-16";
  const slideTag = `F${variant.slides.join("-")}`;
  return `${cleanTitle} - ${cleanAuthor} (${aspectTag}_${slideTag}).mp4`;
}
