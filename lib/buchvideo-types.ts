export type BuchvideoAspect = "16:9" | "9:16";
export type BuchvideoSlideNumber = 1 | 2 | 3 | 4 | 5;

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
  autorHerkunft: string;
  autorBeruf: string;
  autorStil: string;
  autorMotivation: string;

  // Slide 5
  zusammenfassung: [string, string, string, string];
}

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

export type BuchvideoVideoStatus = "pending" | "rendering" | "ready" | "failed";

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
  claimedAt?: string;
  slideAudios: (BuchvideoSlideAudio | null)[];
  renderedVideos: BuchvideoRenderedVideo[];
  caption?: BuchvideoCaption;
  notes?: string;
  renderError?: string;
  createdAt: string;
  updatedAt: string;
}

export const SLIDE_TITLES: Record<BuchvideoSlideNumber, string> = {
  1: "Titelfolie",
  2: "Buch-Fakten",
  3: "Worum geht's?",
  4: "Der/die Autor/in",
  5: "Zusammenfassung",
};

export const PROJECT_STATUS_META: Record<
  BuchvideoProjectStatus,
  { label: string; badgeClass: string }
> = {
  draft: { label: "Entwurf", badgeClass: "bg-gray-100 text-gray-700" },
  open_for_speaker: {
    label: "Offen für Sprecher",
    badgeClass: "bg-amber-100 text-amber-800",
  },
  speaker_claimed: {
    label: "Vom Sprecher reserviert",
    badgeClass: "bg-blue-100 text-blue-800",
  },
  audio_ready: {
    label: "Audio komplett (Warteschlange)",
    badgeClass: "bg-indigo-100 text-indigo-800",
  },
  rendering: {
    label: "Videos werden gerendert",
    badgeClass: "bg-purple-100 text-purple-800",
  },
  rendered: {
    label: "Videos fertig",
    badgeClass: "bg-emerald-100 text-emerald-800",
  },
  render_error: {
    label: "Render-Fehler",
    badgeClass: "bg-red-100 text-red-800",
  },
  published: {
    label: "Veröffentlicht",
    badgeClass: "bg-green-100 text-green-800",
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
