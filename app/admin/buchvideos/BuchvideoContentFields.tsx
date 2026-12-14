import {
  BUCHVIDEO_AUTHOR_HEADINGS, BUCHVIDEO_SPEAKER_TEXT_LIMITS, BUCHVIDEO_TEXT_LIMITS,
  hasBuchvideoNarration, SLIDE_TITLES, type BuchvideoProjectDTO, type BuchvideoSlideData, type BuchvideoSlideNumber,
} from "@/lib/buchvideo-types";
import { BUCHVIDEO_SLIDE_TEXT_FIELDS, BUCHVIDEO_SLIDE_TEXT_LIMIT, getSlideTextLengths } from "@/lib/buchvideo-validation";

export type BuchvideoImageField = "coverImg" | "autorImg";
export type BuchvideoContentDraft = Pick<BuchvideoProjectDTO, "slides" | "speakerTexts" | "updatedAt">;

export default function BuchvideoContentFields({ draft, project, slide, disabled, onChange, onImage }: {
  draft: BuchvideoContentDraft;
  project: BuchvideoProjectDTO;
  slide: BuchvideoSlideNumber;
  disabled: boolean;
  onChange: (patch: Partial<BuchvideoContentDraft>) => void;
  onImage: (field: BuchvideoImageField, file: File) => void;
}) {
  const { slides, speakerTexts } = draft;
  const imageField = slide === 1 ? "coverImg" : slide === 4 ? "autorImg" : null;
  const imageLabel = slide === 1 ? "Buchcover" : "Autorenbild";
  const limits = BUCHVIDEO_TEXT_LIMITS;
  const textLength = getSlideTextLengths(slides)[slide];

  function setSlides(patch: Partial<BuchvideoSlideData>) {
    onChange({ slides: { ...slides, ...patch } });
  }

  return (
    <fieldset disabled={disabled} className="min-w-0 grid gap-3">
      <legend className="font-bold text-sm text-arena-blue">Folie {slide}: {SLIDE_TITLES[slide]}</legend>
      <p className="text-xs text-arena-muted">{textLength}/{BUCHVIDEO_SLIDE_TEXT_LIMIT} Zeichen Folientext</p>
      {BUCHVIDEO_SLIDE_TEXT_FIELDS[slide].map(([key, label]) => (
        <label key={key} className="grid gap-1 text-sm font-semibold text-arena-blue">
          {label}
          {key === "autorHeading" ? (
            <select className="input-base w-full" value={slides[key]} onChange={(event) => setSlides({ [key]: event.target.value })}>
              {!BUCHVIDEO_AUTHOR_HEADINGS.includes(slides[key]) && <option>{slides[key]}</option>}
              {BUCHVIDEO_AUTHOR_HEADINGS.map((heading) => <option key={heading}>{heading}</option>)}
            </select>
          ) : (
            <textarea className="input-base w-full font-normal" value={slides[key] ?? ""}
              rows={limits[key] >= 175 ? 3 : 1} maxLength={Math.max(limits[key], project.slides[key]?.length ?? 0)}
              placeholder={key === "autorDisplayName" ? slides.autorName : undefined}
              onChange={(event) => setSlides({ [key]: event.target.value })} />
          )}
        </label>
      ))}
      {slide === 5 && slides.zusammenfassung.map((text, index) => (
        <label key={index} className="grid gap-1 text-sm font-semibold text-arena-blue">
          Punkt {index + 1}
          <textarea className="input-base w-full font-normal" rows={2} value={text}
            maxLength={Math.max(limits.zusammenfassung, project.slides.zusammenfassung?.[index]?.length ?? 0)}
            onChange={(event) => {
              const next: BuchvideoSlideData["zusammenfassung"] = [...slides.zusammenfassung];
              next[index] = event.target.value;
              setSlides({ zusammenfassung: next });
            }} />
        </label>
      ))}
      {imageField && (
        <div className="grid gap-2">
          <label className="grid gap-1 text-sm font-semibold text-arena-blue">
            {imageLabel}
            <input type="file" accept="image/*" className="text-sm font-normal" onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) onImage(imageField, file);
            }} />
          </label>
          {slides[imageField] && (
            <button type="button" className="btn text-xs justify-self-start" onClick={() => setSlides({ [imageField]: undefined })}>
              {imageLabel} entfernen
            </button>
          )}
        </div>
      )}
      {hasBuchvideoNarration(slide) && (
        <label className="grid gap-1 text-sm font-semibold text-arena-blue">
          Sprechertext
          <textarea className="input-base w-full font-normal" rows={4} value={speakerTexts[slide - 1]}
            maxLength={Math.max(BUCHVIDEO_SPEAKER_TEXT_LIMITS[slide], project.speakerTexts[slide - 1].length)}
            onChange={(event) => {
              const next: BuchvideoContentDraft["speakerTexts"] = [...speakerTexts];
              next[slide - 1] = event.target.value;
              onChange({ speakerTexts: next });
            }} />
          {project.slideAudios[slide - 1] && (
            <span className="text-xs font-normal text-arena-muted">Die vorhandene Aufnahme ändert sich dadurch nicht.</span>
          )}
        </label>
      )}
    </fieldset>
  );
}
