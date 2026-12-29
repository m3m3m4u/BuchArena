import {
  createEmptySprechervideoSlideData,
  SPRECHERVIDEO_DEFAULT_HEADINGS,
  SPRECHERVIDEO_SLIDE_NUMBERS,
  SPRECHERVIDEO_SPEAKER_TEXT_LIMITS,
  SPRECHERVIDEO_SPOKEN_SLIDES,
  SPRECHERVIDEO_TEXT_LIMITS as limits,
  type SprechervideoSlideData,
  type SprechervideoSlideNumber,
} from "@/lib/sprechervideo-types";

export const SPRECHERVIDEO_SLIDE_TEXT_LIMITS: Record<
  SprechervideoSlideNumber,
  number
> = {
  1: 400,
  2: 500,
  3: 550,
  4: 600,
  5: 720,
};

function length(...texts: (string | undefined)[]) {
  return texts.reduce((total, text) => total + (text?.length ?? 0), 0);
}

export function getSprechervideoSlideTextLengths(
  slides: SprechervideoSlideData,
): Record<SprechervideoSlideNumber, number> {
  return {
    1: length(slides.zitat, slides.sprecherName, slides.untertitel),
    2: length(slides.stimmeHeading, ...(slides.stimmePunkte ?? [])),
    3: length(slides.geschichtenHeading, ...(slides.geschichtenPunkte ?? [])),
    4: length(slides.projekteHeading, ...(slides.projektePunkte ?? [])),
    5: length(
      slides.zusammenfassungHeading,
      ...(slides.zusammenfassungPunkte ?? []),
    ),
  };
}

export function findOverlongSprechervideoSlide(
  slides: SprechervideoSlideData,
): SprechervideoSlideNumber | undefined {
  const lengths = getSprechervideoSlideTextLengths(slides);
  return SPRECHERVIDEO_SLIDE_NUMBERS.find(
    (num) => lengths[num] > SPRECHERVIDEO_SLIDE_TEXT_LIMITS[num],
  );
}

export function sprechervideoSlideTextLimitMessage(
  slide: SprechervideoSlideNumber,
): string {
  return `Auf Folie ${slide} sind höchstens ${SPRECHERVIDEO_SLIDE_TEXT_LIMITS[slide]} Zeichen Folientext erlaubt.`;
}

function limitedText(
  value: unknown,
  previous: string | undefined,
  max: number,
): string {
  if (typeof value !== "string") return "";
  const clean = value.trim();
  return clean.slice(0, Math.max(max, previous?.length ?? 0)).toWellFormed();
}

function optionalImage(
  value: unknown,
  fallback?: string,
): string | undefined {
  if (value === null || value === "") return undefined;
  if (
    typeof value === "string" &&
    value.startsWith("data:image/") &&
    value.length <= 2_500_000
  ) {
    return value;
  }
  return fallback;
}

function tuple4(
  input: unknown,
  fallback: readonly string[],
  max: number,
): [string, string, string, string] {
  const raw = Array.isArray(input) ? input : fallback;
  return [
    limitedText(raw[0] ?? "", fallback[0], max),
    limitedText(raw[1] ?? "", fallback[1], max),
    limitedText(raw[2] ?? "", fallback[2], max),
    limitedText(raw[3] ?? "", fallback[3], max),
  ];
}

function tuple5(
  input: unknown,
  fallback: readonly string[],
  max: number,
): [string, string, string, string, string] {
  const raw = Array.isArray(input) ? input : fallback;
  return [
    limitedText(raw[0] ?? "", fallback[0], max),
    limitedText(raw[1] ?? "", fallback[1], max),
    limitedText(raw[2] ?? "", fallback[2], max),
    limitedText(raw[3] ?? "", fallback[3], max),
    limitedText(raw[4] ?? "", fallback[4], max),
  ];
}

export function sanitizeSprechervideoSlideData(
  input: unknown,
  fallback?: SprechervideoSlideData,
): SprechervideoSlideData {
  const isNew = !fallback;
  const base = fallback ? { ...fallback } : createEmptySprechervideoSlideData();
  if (!input || typeof input !== "object") return base;
  const obj = input as Record<string, unknown>;

  const heading = (
    key: keyof typeof SPRECHERVIDEO_DEFAULT_HEADINGS,
    max: number,
  ) => {
    const raw = obj[key] ?? base[key];
    const clean = limitedText(raw, base[key], max);
    if (isNew && !clean && obj[key] === undefined) {
      return SPRECHERVIDEO_DEFAULT_HEADINGS[key];
    }
    return clean;
  };

  return {
    zitat: limitedText(obj.zitat ?? base.zitat, base.zitat, limits.zitat),
    sprecherName: limitedText(
      obj.sprecherName ?? base.sprecherName,
      base.sprecherName,
      limits.sprecherName,
    ),
    untertitel: limitedText(
      obj.untertitel ?? base.untertitel,
      base.untertitel,
      limits.untertitel,
    ),
    portraitImg: optionalImage(obj.portraitImg, base.portraitImg),

    stimmeHeading: heading("stimmeHeading", limits.stimmeHeading),
    stimmePunkte: tuple4(
      obj.stimmePunkte,
      base.stimmePunkte,
      limits.stimmePunkt,
    ),

    geschichtenHeading: heading(
      "geschichtenHeading",
      limits.geschichtenHeading,
    ),
    geschichtenPunkte: tuple4(
      obj.geschichtenPunkte,
      base.geschichtenPunkte,
      limits.geschichtenPunkt,
    ),

    projekteHeading: heading("projekteHeading", limits.projekteHeading),
    projektePunkte: tuple4(
      obj.projektePunkte,
      base.projektePunkte,
      limits.projektePunkt,
    ),

    zusammenfassungHeading: heading(
      "zusammenfassungHeading",
      limits.zusammenfassungHeading,
    ),
    zusammenfassungPunkte: tuple5(
      obj.zusammenfassungPunkte,
      base.zusammenfassungPunkte,
      limits.zusammenfassungPunkt,
    ),
  };
}

export function sanitizeSprechervideoSpeakerTexts(
  input: unknown,
  fallback?: [string, string, string, string, string],
): [string, string, string, string, string] {
  const texts = Array.isArray(input) ? input : [];
  const normalize = (value: unknown) =>
    typeof value === "string" ? value.trim().toWellFormed() : "";
  return [
    normalize(texts[0] ?? fallback?.[0]),
    normalize(texts[1] ?? fallback?.[1]),
    normalize(texts[2] ?? fallback?.[2]),
    normalize(texts[3] ?? fallback?.[3]),
    normalize(texts[4] ?? fallback?.[4]),
  ];
}

export function findOverlongSprechervideoSpeakerText(
  speakerTexts: readonly string[],
): SprechervideoSlideNumber | undefined {
  return SPRECHERVIDEO_SPOKEN_SLIDES.find(
    (slide) =>
      (speakerTexts[slide - 1]?.length ?? 0) >
      SPRECHERVIDEO_SPEAKER_TEXT_LIMITS[slide],
  );
}

export function sprechervideoSpeakerTextLimitMessage(
  slide: SprechervideoSlideNumber,
): string {
  return `Der Sprechertext auf Folie ${slide} darf höchstens ${SPRECHERVIDEO_SPEAKER_TEXT_LIMITS[slide]} Zeichen lang sein.`;
}

function arrDiff(a: readonly string[], b: readonly string[]) {
  return a.length !== b.length || a.some((val, idx) => val !== b[idx]);
}

export function getChangedSprechervideoSlides(
  previous: SprechervideoSlideData,
  next: SprechervideoSlideData,
): SprechervideoSlideNumber[] {
  const changed: SprechervideoSlideNumber[] = [];
  if (
    previous.zitat !== next.zitat ||
    previous.sprecherName !== next.sprecherName ||
    previous.untertitel !== next.untertitel ||
    previous.portraitImg !== next.portraitImg
  ) {
    changed.push(1);
  }
  if (
    previous.stimmeHeading !== next.stimmeHeading ||
    arrDiff(previous.stimmePunkte, next.stimmePunkte)
  ) {
    changed.push(2);
  }
  if (
    previous.geschichtenHeading !== next.geschichtenHeading ||
    arrDiff(previous.geschichtenPunkte, next.geschichtenPunkte)
  ) {
    changed.push(3);
  }
  if (
    previous.projekteHeading !== next.projekteHeading ||
    arrDiff(previous.projektePunkte, next.projektePunkte)
  ) {
    changed.push(4);
  }
  if (
    previous.zusammenfassungHeading !== next.zusammenfassungHeading ||
    arrDiff(previous.zusammenfassungPunkte, next.zusammenfassungPunkte)
  ) {
    changed.push(5);
  }
  return changed;
}

export function validateSprechervideoForSpeakerRelease(
  slides: SprechervideoSlideData,
  speakerTexts: [string, string, string, string, string],
): string | null {
  const overlongSlide = findOverlongSprechervideoSlide(slides);
  if (overlongSlide) return sprechervideoSlideTextLimitMessage(overlongSlide);
  const overlongSpeaker = findOverlongSprechervideoSpeakerText(speakerTexts);
  if (overlongSpeaker) return sprechervideoSpeakerTextLimitMessage(overlongSpeaker);
  if (!slides.sprecherName.trim()) {
    return "Bitte gib deinen Sprechernamen auf Folie 1 an.";
  }
  for (const slide of SPRECHERVIDEO_SPOKEN_SLIDES) {
    if (!speakerTexts[slide - 1]?.trim()) {
      return `Bitte fülle den Sprechertext für Folie ${slide} aus.`;
    }
  }
  return null;
}
