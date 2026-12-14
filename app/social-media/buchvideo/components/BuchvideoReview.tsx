"use client";

import { useRef, useState, type FormEvent } from "react";
import {
  BUCHVIDEO_FEEDBACK_TEXT_LIMIT, BUCHVIDEO_SPOKEN_SLIDES, canSendBuchvideoFeedback,
  hasReviewableBuchvideo, SLIDE_TITLES, type BuchvideoProjectDTO,
} from "@/lib/buchvideo-types";

export default function BuchvideoReview({ project, onRelease }: {
  project: BuchvideoProjectDTO;
  onRelease: () => Promise<void>;
}) {
  const [playingVariant, setPlayingVariant] = useState<string>();
  const ready = project.renderedVideos.filter((video) => video.status === "ready" && video.storageKey);
  const needsRender = project.renderedVideos.some((video) => video.status === "outdated");
  const recordings = BUCHVIDEO_SPOKEN_SLIDES.flatMap((slide) => {
    const audio = project.slideAudios[slide - 1];
    return audio ? [{ slide, audio }] : [];
  });
  const playing = ready.find((video) => video.variantKey === playingVariant);
  const canRelease = hasReviewableBuchvideo(project) && !project.arenaReleasedAt;
  const [releasing, setReleasing] = useState(false);
  const canSendFeedback = canSendBuchvideoFeedback(project);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackText, setFeedbackText] = useState("");
  const [feedbackSending, setFeedbackSending] = useState(false);
  const [feedbackResult, setFeedbackResult] = useState<{ success: boolean; message: string }>();
  const feedbackRequestId = useRef<string>(null);

  async function sendFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = feedbackText.trim();
    if (!text || feedbackSending) return;
    setFeedbackSending(true);
    setFeedbackResult(undefined);
    const fallback = "Das Feedback konnte nicht gesendet werden. Bitte versuche es erneut.";
    try {
      feedbackRequestId.current ??= crypto.randomUUID();
      const response = await fetch(`/api/buchvideo/projects/${project.id}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, requestId: feedbackRequestId.current }),
      });
      const result = (await response.json().catch(() => null)) as { success?: boolean; error?: string } | null;
      if (!response.ok || !result?.success) {
        setFeedbackResult({ success: false, message: result?.error || fallback });
        return;
      }
      feedbackRequestId.current = null;
      setFeedbackText("");
      setFeedbackOpen(false);
      setFeedbackResult({ success: true, message: "Dein Feedback wurde an Kopernikus gesendet." });
    } catch {
      setFeedbackResult({ success: false, message: fallback });
    } finally {
      setFeedbackSending(false);
    }
  }

  if (!recordings.length && !ready.length && !needsRender) return null;

  return (
    <section className="card-base grid gap-4" aria-labelledby="buchvideo-review-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="buchvideo-review-title" className="font-bold text-lg text-arena-blue">Aufnahmen und Videos</h2>
          {project.arenaReleasedAt ? (
            <p className="text-sm text-emerald-800">Für BuchArena freigegeben.</p>
          ) : project.status === "audio_ready" || project.status === "rendering" ? (
            <p className="text-sm text-arena-muted" role="status">Alle vier Aufnahmen sind da. Die MP4-Dateien werden erstellt.</p>
          ) : project.status === "render_error" ? (
            <p className="text-sm text-red-700" role="status">
              {ready.length > 0
                ? "Nicht alle Videos konnten erstellt werden. Die fertigen Versionen findest du unten."
                : "Es konnte kein Video erstellt werden. Die Sprecheraufnahmen bleiben gespeichert."}
            </p>
          ) : null}
          {needsRender && <p className="text-sm text-arena-muted" role="status">Folien wurden geändert. Betroffene Videos müssen neu erstellt werden.</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {canRelease && (
            <button type="button" className="btn btn-primary text-sm" disabled={releasing} onClick={async () => {
              setReleasing(true);
              try { await onRelease(); } finally { setReleasing(false); }
            }}>
              {releasing ? "Gibt frei…" : "Videos für BuchArena freigeben"}
            </button>
          )}
          {canSendFeedback && (
            <button type="button" className="btn text-sm" aria-expanded={feedbackOpen} disabled={feedbackSending} onClick={() => {
              setFeedbackResult(undefined);
              setFeedbackOpen(!feedbackOpen);
            }}>
              Fehler / Feedback
            </button>
          )}
        </div>
      </div>
      {canRelease && <p className="text-sm text-arena-muted">Mit der Freigabe darf das BuchArena-Team die fertigen Videos verwenden. Sie werden dadurch nicht automatisch veröffentlicht.</p>}
      {canSendFeedback && feedbackOpen && (
        <form className="grid gap-3 rounded-lg border border-arena-border-light p-3" onSubmit={sendFeedback}>
          <label className="grid gap-1 text-sm font-semibold text-arena-blue">
            Feedback an Kopernikus
            <textarea className="input-base w-full" rows={3} maxLength={BUCHVIDEO_FEEDBACK_TEXT_LIMIT} required
              value={feedbackText} disabled={feedbackSending} onChange={(event) => setFeedbackText(event.target.value)} />
          </label>
          <div>
            <button type="submit" className="btn btn-primary text-sm" disabled={feedbackSending || !feedbackText.trim()}>
              {feedbackSending ? "Sendet…" : "Feedback senden"}
            </button>
          </div>
        </form>
      )}
      {feedbackResult && (
        <p role={feedbackResult.success ? "status" : "alert"} className={feedbackResult.success ? "text-sm text-emerald-800" : "text-sm text-red-700"}>
          {feedbackResult.message}
        </p>
      )}
      {ready.length > 0 && (
        <div className="grid gap-3">
          {playing?.storageKey && (
            <video key={playing.variantKey} controls autoPlay playsInline preload="metadata"
              className="mx-auto max-h-[60vh] max-w-full rounded-lg bg-black"
              src={`/api/buchvideo/media?key=${encodeURIComponent(playing.storageKey)}`} />
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {ready.map((video) => (
              <div key={video.variantKey} className="rounded-lg border border-arena-border-light p-3 flex flex-wrap items-center justify-between gap-2">
                <strong className="text-sm text-arena-blue">{video.label}</strong>
                <div className="flex gap-2">
                  <button type="button" className="btn text-xs" onClick={() => setPlayingVariant(playingVariant === video.variantKey ? undefined : video.variantKey)}>
                    {playingVariant === video.variantKey ? "Schließen" : "Ansehen"}
                  </button>
                  <a className="btn text-xs" href={`/api/buchvideo/media?key=${encodeURIComponent(video.storageKey!)}&download=1&name=${encodeURIComponent(video.fileName || "Buchvideo.mp4")}`}>
                    MP4 herunterladen
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {recordings.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-arena-blue">Sprecheraufnahmen anhören ({recordings.length}/4)</summary>
          <ul className="grid gap-3 sm:grid-cols-2 mt-3">
            {recordings.map(({ slide, audio }) => (
              <li key={slide} className="grid gap-1 min-w-0">
                <span className="text-sm">Folie {slide}: {SLIDE_TITLES[slide]}</span>
                <audio controls preload="none" className="w-full max-w-[360px]" src={`/api/buchvideo/media?key=${encodeURIComponent(audio.storageKey)}`} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
