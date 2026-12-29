import type { BuchvideoSpeakerContact } from "@/lib/buchvideo-types";

export type SprechervideoAspect = "16:9" | "9:16";
export type SprechervideoSlideNumber = 1 | 2 | 3 | 4 | 5;

export const SPRECHERVIDEO_SLIDE_NUMBERS = [1, 2, 3, 4, 5] as const;
export const SPRECHERVIDEO_SPOKEN_SLIDES = [1, 2, 3, 4, 5] as const;
export type SprechervideoSpokenSlide =
  (typeof SPRECHERVIDEO_SPOKEN_SLIDES)[number];

export const SPRECHERVIDEO_SPEAKER_TEXT_LIMITS = {
  1: 350,
  2: 600,
  3: 650,
  4: 750,
  5: 800,
} as const satisfies Record<SprechervideoSlideNumber, number>;

export const SPRECHERVIDEO_SLIDE_TITLES: Record<SprechervideoSlideNumber, string> = {
  1: "Titelfolie",
  2: "Wie meine Stimme wirkt",
  3: "Warum ich Geschichten liebe",
  4: "Aktuelle Projekte & Formate",
  5: "Zusammenfassung",
};

export const SPRECHERVIDEO_DEFAULT_HEADINGS = {
  stimmeHeading: "Wie meine Stimme wirkt:",
  geschichtenHeading: "Warum ich Geschichten liebe:",
  projekteHeading: "Aktuelle Projekte und Formate",
  zusammenfassungHeading: "Zusammenfassung",
} as const;

export function getMissingSprechervideoAudioSlides(
  slides: readonly SprechervideoSlideNumber[],
  audios: readonly ({ storageKey: string } | null)[] | undefined,
): SprechervideoSlideNumber[] {
  return slides.filter((slide) => !audios?.[slide - 1]?.storageKey);
}

export interface SprechervideoVariantSpec {
  key: string;
  label: string;
  aspect: SprechervideoAspect;
  slides: SprechervideoSlideNumber[];
}

export const STANDARD_SPRECHERVIDEO_VARIANTS: SprechervideoVariantSpec[] = [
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
    key: "vertical_voice",
    label: "9:16 Stimme (Folien 1, 2, 5)",
    aspect: "9:16",
    slides: [1, 2, 5],
  },
  {
    key: "vertical_stories",
    label: "9:16 Geschichten (Folien 1, 3, 5)",
    aspect: "9:16",
    slides: [1, 3, 5],
  },
  {
    key: "vertical_projects",
    label: "9:16 Projekte (Folien 1, 4, 5)",
    aspect: "9:16",
    slides: [1, 4, 5],
  },
];

export interface SprechervideoSlideData {
  // Slide 1
  zitat: string;
  sprecherName: string;
  untertitel: string;
  portraitImg?: string;

  // Slide 2
  stimmeHeading: string;
  stimmePunkte: [string, string, string, string];

  // Slide 3
  geschichtenHeading: string;
  geschichtenPunkte: [string, string, string, string];

  // Slide 4
  projekteHeading: string;
  projektePunkte: [string, string, string, string];

  // Slide 5
  zusammenfassungHeading: string;
  zusammenfassungPunkte: [string, string, string, string, string];
}

export const SPRECHERVIDEO_TEXT_LIMITS = {
  zitat: 180,
  sprecherName: 80,
  untertitel: 110,
  stimmeHeading: 70,
  stimmePunkt: 110,
  geschichtenHeading: 70,
  geschichtenPunkt: 130,
  projekteHeading: 70,
  projektePunkt: 150,
  zusammenfassungHeading: 70,
  zusammenfassungPunkt: 150,
  notes: 2000,
} as const;

export interface SprechervideoSlideAudio {
  slideNumber: SprechervideoSlideNumber;
  storageKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  uploadedBy: string;
  uploadedAt: string;
}

export type SprechervideoVideoStatus =
  | "pending"
  | "rendering"
  | "ready"
  | "failed"
  | "outdated";

export interface SprechervideoRenderedVideo {
  variantKey: string;
  label: string;
  aspect: SprechervideoAspect;
  slides: SprechervideoSlideNumber[];
  status: SprechervideoVideoStatus;
  storageKey?: string;
  fileName?: string;
  sizeBytes?: number;
  durationSec?: number;
  error?: string;
  renderedAt?: string;
}

export type SprechervideoProjectStatus =
  | "draft"
  | "open_for_speaker"
  | "speaker_claimed"
  | "audio_ready"
  | "rendering"
  | "rendered"
  | "render_error"
  | "published";

export type SprechervideoRenderJobStatus =
  | "queued"
  | "processing"
  | "done"
  | "failed";

export type { BuchvideoSpeakerContact };

export interface SprechervideoProjectDTO {
  id: string;
  ownerUsername: string;
  status: SprechervideoProjectStatus;
  slides: SprechervideoSlideData;
  speakerTexts: [string, string, string, string, string];
  speakerUsername?: string;
  speakerDisplayName?: string;
  speakerContact?: BuchvideoSpeakerContact;
  claimedAt?: string;
  slideAudios: (SprechervideoSlideAudio | null)[];
  renderedVideos: SprechervideoRenderedVideo[];
  arenaReleasedAt?: string;
  notes?: string;
  renderError?: string;
  createdAt: string;
  updatedAt: string;
}

type SprechervideoReviewState = {
  status: SprechervideoProjectStatus;
  renderedVideos?: readonly {
    status: SprechervideoVideoStatus;
    storageKey?: string;
  }[];
};

function hasReadySprechervideo(project: SprechervideoReviewState) {
  return Boolean(
    project.renderedVideos?.some(
      (video) => video.status === "ready" && video.storageKey,
    ),
  );
}

export function hasReviewableSprechervideo(project: SprechervideoReviewState) {
  return (
    (project.status === "rendered" || project.status === "render_error") &&
    hasReadySprechervideo(project)
  );
}

export const SPRECHERVIDEO_FEEDBACK_TEXT_LIMIT = 2000;
export const SPRECHERVIDEO_SPEAKER_CONTACT_TEXT_LIMIT = 2000;

export function canSendSprechervideoFeedback(project: SprechervideoReviewState) {
  return (
    hasReviewableSprechervideo(project) ||
    (project.status === "published" && hasReadySprechervideo(project))
  );
}

export function canEditSprechervideoInStudio(status: SprechervideoProjectStatus) {
  return (
    status !== "audio_ready" &&
    status !== "rendering" &&
    status !== "published"
  );
}

export const SPRECHERVIDEO_STATUS_META: Record<
  SprechervideoProjectStatus,
  { label: string; badgeClass: string }
> = {
  draft: {
    label: "Entwurf",
    badgeClass: "bg-gray-100 text-gray-700 border border-gray-200",
  },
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

export function createEmptySprechervideoSlideData(): SprechervideoSlideData {
  return {
    zitat: "",
    sprecherName: "",
    untertitel: "Sprecher:in für Hörbuch & Voiceover",
    portraitImg: undefined,
    stimmeHeading: SPRECHERVIDEO_DEFAULT_HEADINGS.stimmeHeading,
    stimmePunkte: ["", "", "", ""],
    geschichtenHeading: SPRECHERVIDEO_DEFAULT_HEADINGS.geschichtenHeading,
    geschichtenPunkte: ["", "", "", ""],
    projekteHeading: SPRECHERVIDEO_DEFAULT_HEADINGS.projekteHeading,
    projektePunkte: ["", "", "", ""],
    zusammenfassungHeading: SPRECHERVIDEO_DEFAULT_HEADINGS.zusammenfassungHeading,
    zusammenfassungPunkte: ["", "", "", "", ""],
  };
}

export function sanitizeSprechervideoSlideNumbers(
  slides: unknown,
): SprechervideoSlideNumber[] {
  if (!Array.isArray(slides)) return [];
  const valid = new Set<SprechervideoSlideNumber>();
  for (const s of slides) {
    const num = Number(s);
    if (num === 1 || num === 2 || num === 3 || num === 4 || num === 5) {
      valid.add(num);
    }
  }
  return Array.from(valid).sort((a, b) => a - b);
}

export function buildCustomSprechervideoVariantSpec(
  aspect: SprechervideoAspect,
  slidesInput: unknown,
  label?: string,
): SprechervideoVariantSpec {
  const slides = sanitizeSprechervideoSlideNumbers(slidesInput);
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

export function sanitizeSprechervideoSlug(input: string): string {
  return (
    input
      .replace(/[<>:"/\\|?*]+/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60) || "Sprechervorstellung"
  );
}

export function getSprechervideoFileName(
  speakerName: string,
  variant: Pick<SprechervideoVariantSpec, "key" | "aspect" | "slides">,
): string {
  const cleanName = sanitizeSprechervideoSlug(speakerName);
  const aspectTag = variant.aspect === "16:9" ? "16-9" : "9-16";
  const slideTag = `F${variant.slides.join("-")}`;
  return `Sprechervorstellung - ${cleanName} (${aspectTag}_${slideTag}).mp4`;
}
