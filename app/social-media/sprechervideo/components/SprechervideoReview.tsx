"use client";

import { useRef, useState, type FormEvent } from "react";
import {
  canSendSprechervideoFeedback,
  hasReviewableSprechervideo,
  SPRECHERVIDEO_FEEDBACK_TEXT_LIMIT,
  SPRECHERVIDEO_SLIDE_TITLES,
  SPRECHERVIDEO_SPEAKER_CONTACT_TEXT_LIMIT,
  SPRECHERVIDEO_SPOKEN_SLIDES,
  type SprechervideoProjectDTO,
} from "@/lib/sprechervideo-types";

function websiteHref(value: string) {
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}

function instagramHref(value: string) {
  const clean = value.trim();
  if (/^https?:\/\//i.test(clean)) {
    try {
      const url = new URL(clean);
      if (
        !(
          ["http:", "https:"].includes(url.protocol) &&
          /(^|\.)instagram\.com$/i.test(url.hostname)
        )
      ) {
        return undefined;
      }
      return url.href;
    } catch {
      return undefined;
    }
  }
  const handle = clean.replace(/^@/, "");
  return handle ? `https://www.instagram.com/${encodeURIComponent(handle)}/` : undefined;
}

export default function SprechervideoReview({
  project,
  onRelease,
}: {
  project: SprechervideoProjectDTO;
  onRelease: () => Promise<void>;
}) {
  const [playingVariant, setPlayingVariant] = useState<string>();
  const ready = project.renderedVideos.filter(
    (video) => video.status === "ready" && video.storageKey,
  );
  const needsRender = project.renderedVideos.some(
    (video) => video.status === "outdated",
  );
  const recordings = SPRECHERVIDEO_SPOKEN_SLIDES.flatMap((slide) => {
    const audio = project.slideAudios[slide - 1];
    return audio ? [{ slide, audio }] : [];
  });
  const playing = ready.find((video) => video.variantKey === playingVariant);
  const canRelease = hasReviewableSprechervideo(project) && !project.arenaReleasedAt;
  const [releasing, setReleasing] = useState(false);

  const canSendFeedback = canSendSprechervideoFeedback(project);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackText, setFeedbackText] = useState("");
  const [feedbackSending, setFeedbackSending] = useState(false);
  const [feedbackResult, setFeedbackResult] = useState<{
    success: boolean;
    message: string;
  }>();
  const feedbackRequestId = useRef<string>(null);

  const [speakerContactOpen, setSpeakerContactOpen] = useState(false);
  const [speakerContactText, setSpeakerContactText] = useState("");
  const [speakerContactSending, setSpeakerContactSending] = useState(false);
  const [speakerContactResult, setSpeakerContactResult] = useState<{
    success: boolean;
    message: string;
  }>();
  const speakerContactRequestId = useRef<string>(null);

  async function sendFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = feedbackText.trim();
    if (!text || feedbackSending) return;
    setFeedbackSending(true);
    setFeedbackResult(undefined);
    const fallback =
      "Das Feedback konnte nicht gesendet werden. Bitte versuche es erneut.";
    try {
      feedbackRequestId.current ??= crypto.randomUUID();
      const response = await fetch(
        `/api/sprechervideo/projects/${project.id}/feedback`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, requestId: feedbackRequestId.current }),
        },
      );
      const result = (await response.json().catch(() => null)) as {
        success?: boolean;
        error?: string;
      } | null;
      if (!response.ok || !result?.success) {
        setFeedbackResult({
          success: false,
          message: result?.error || fallback,
        });
        return;
      }
      feedbackRequestId.current = null;
      setFeedbackText("");
      setFeedbackOpen(false);
      setFeedbackResult({
        success: true,
        message: "Dein Feedback wurde an Kopernikus gesendet.",
      });
    } catch {
      setFeedbackResult({ success: false, message: fallback });
    } finally {
      setFeedbackSending(false);
    }
  }

  async function contactSpeaker(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = speakerContactText.trim();
    if (!text || speakerContactSending) return;
    setSpeakerContactSending(true);
    setSpeakerContactResult(undefined);
    try {
      speakerContactRequestId.current ??= crypto.randomUUID();
      const response = await fetch(
        `/api/sprechervideo/projects/${project.id}/contact-speaker`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text,
            requestId: speakerContactRequestId.current,
          }),
        },
      );
      const result = (await response.json().catch(() => null)) as {
        success?: boolean;
        error?: string;
      } | null;
      if (!response.ok || !result?.success) {
        setSpeakerContactResult({
          success: false,
          message: result?.error || "Die Nachricht konnte nicht gesendet werden.",
        });
        return;
      }
      speakerContactRequestId.current = null;
      setSpeakerContactText("");
      setSpeakerContactOpen(false);
      setSpeakerContactResult({
        success: true,
        message: "Deine Nachricht wurde direkt an den Sprecher gesendet.",
      });
    } catch {
      setSpeakerContactResult({
        success: false,
        message:
          "Die Nachricht konnte nicht gesendet werden. Bitte versuche es erneut.",
      });
    } finally {
      setSpeakerContactSending(false);
    }
  }

  if (!recordings.length && !ready.length && !needsRender) return null;

  return (
    <section
      className="card-base grid gap-4"
      aria-labelledby="sprechervideo-review-title"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="sprechervideo-review-title"
            className="font-bold text-lg text-arena-blue"
          >
            Aufnahmen und Videos
          </h2>
          {project.arenaReleasedAt ? (
            <p className="m-0 text-sm text-emerald-800">
              Für BuchArena freigegeben.
            </p>
          ) : project.status === "audio_ready" ||
            project.status === "rendering" ? (
            <p className="m-0 text-sm text-arena-muted" role="status">
              Alle fünf Aufnahmen sind da. Die MP4-Dateien werden erstellt.
            </p>
          ) : project.status === "render_error" ? (
            <p className="m-0 text-sm text-red-700" role="status">
              {ready.length > 0
                ? "Nicht alle Videos konnten erstellt werden. Die fertigen Versionen findest du unten."
                : "Es konnte kein Video erstellt werden. Die Sprecheraufnahmen bleiben gespeichert."}
            </p>
          ) : null}
          {needsRender && (
            <p className="m-0 text-sm text-arena-muted" role="status">
              Folien wurden geändert. Betroffene Videos müssen neu erstellt
              werden.
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {canSendFeedback && project.speakerUsername && (
            <button
              type="button"
              className="btn text-sm"
              aria-expanded={speakerContactOpen}
              disabled={speakerContactSending}
              onClick={() => {
                setSpeakerContactResult(undefined);
                setSpeakerContactOpen(!speakerContactOpen);
              }}
            >
              Sprecher kontaktieren
            </button>
          )}
          {canRelease && (
            <button
              type="button"
              className="btn btn-primary text-sm"
              disabled={releasing}
              onClick={async () => {
                setReleasing(true);
                try {
                  await onRelease();
                } finally {
                  setReleasing(false);
                }
              }}
            >
              {releasing ? "Gibt frei…" : "Videos für BuchArena freigeben"}
            </button>
          )}
          {canSendFeedback && (
            <button
              type="button"
              className="btn text-sm"
              aria-expanded={feedbackOpen}
              disabled={feedbackSending}
              onClick={() => {
                setFeedbackResult(undefined);
                setFeedbackOpen(!feedbackOpen);
              }}
            >
              Fehler / Feedback
            </button>
          )}
        </div>
      </div>

      {canRelease && (
        <p className="m-0 text-sm text-arena-muted">
          Mit der Freigabe darf das BuchArena-Team die fertigen Videos
          verwenden. Sie werden dadurch nicht automatisch veröffentlicht.
        </p>
      )}

      {canSendFeedback && project.speakerUsername && speakerContactOpen && (
        <form
          className="grid gap-3 rounded-lg border border-arena-border-light p-3"
          onSubmit={contactSpeaker}
        >
          <label className="grid gap-1 text-sm font-semibold text-arena-blue">
            Nachricht an {project.speakerDisplayName || project.speakerUsername}
            <textarea
              className="input-base w-full"
              rows={3}
              maxLength={SPRECHERVIDEO_SPEAKER_CONTACT_TEXT_LIMIT}
              required
              value={speakerContactText}
              disabled={speakerContactSending}
              onChange={(event) => setSpeakerContactText(event.target.value)}
            />
          </label>
          <p className="m-0 text-xs text-arena-muted">
            Zum Beispiel, wenn dir in einer Aufnahme ein Fehler auffällt. Deine
            Nachricht erscheint im BuchArena-Nachrichtenbereich des Sprechers.
          </p>
          <div>
            <button
              type="submit"
              className="btn btn-primary text-sm"
              disabled={speakerContactSending || !speakerContactText.trim()}
            >
              {speakerContactSending ? "Sendet…" : "Nachricht senden"}
            </button>
          </div>
        </form>
      )}

      {speakerContactResult && (
        <p
          role={speakerContactResult.success ? "status" : "alert"}
          className={
            speakerContactResult.success
              ? "m-0 text-sm text-emerald-800"
              : "m-0 text-sm text-red-700"
          }
        >
          {speakerContactResult.message}
        </p>
      )}

      {canSendFeedback && feedbackOpen && (
        <form
          className="grid gap-3 rounded-lg border border-arena-border-light p-3"
          onSubmit={sendFeedback}
        >
          <label className="grid gap-1 text-sm font-semibold text-arena-blue">
            Feedback an Kopernikus
            <textarea
              className="input-base w-full"
              rows={3}
              maxLength={SPRECHERVIDEO_FEEDBACK_TEXT_LIMIT}
              required
              value={feedbackText}
              disabled={feedbackSending}
              onChange={(event) => setFeedbackText(event.target.value)}
            />
          </label>
          <div>
            <button
              type="submit"
              className="btn btn-primary text-sm"
              disabled={feedbackSending || !feedbackText.trim()}
            >
              {feedbackSending ? "Sendet…" : "Feedback senden"}
            </button>
          </div>
        </form>
      )}

      {feedbackResult && (
        <p
          role={feedbackResult.success ? "status" : "alert"}
          className={
            feedbackResult.success
              ? "m-0 text-sm text-emerald-800"
              : "m-0 text-sm text-red-700"
          }
        >
          {feedbackResult.message}
        </p>
      )}

      {ready.length > 0 && (
        <div className="grid gap-3">
          {(project.speakerDisplayName || project.speakerUsername) && (
            <p className="m-0 rounded-lg border border-arena-border-light bg-arena-bg/70 px-3.5 py-2.5 text-sm text-arena-blue">
              <strong>
                Eingesprochen von{" "}
                {project.speakerContact?.speakerName ||
                  project.speakerDisplayName ||
                  project.speakerUsername}
              </strong>
              {project.speakerContact?.instagram && (
                <>
                  {" "}
                  ·{" "}
                  {instagramHref(project.speakerContact.instagram) ? (
                    <a
                      className="text-arena-link hover:underline"
                      href={instagramHref(project.speakerContact.instagram)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Instagram
                    </a>
                  ) : (
                    `Instagram: ${project.speakerContact.instagram}`
                  )}
                </>
              )}
              {project.speakerContact?.website && (
                <>
                  {" "}
                  ·{" "}
                  {websiteHref(project.speakerContact.website) ? (
                    <a
                      className="text-arena-link hover:underline"
                      href={websiteHref(project.speakerContact.website)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Website
                    </a>
                  ) : (
                    `Website: ${project.speakerContact.website}`
                  )}
                </>
              )}
              {project.speakerContact?.motto && (
                <span> · „{project.speakerContact.motto}“</span>
              )}
            </p>
          )}
          {playing?.storageKey && (
            <video
              key={playing.variantKey}
              controls
              autoPlay
              playsInline
              preload="metadata"
              className="mx-auto max-h-[60vh] max-w-full rounded-lg bg-black"
              src={`/api/sprechervideo/media?key=${encodeURIComponent(
                playing.storageKey,
              )}`}
            />
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {ready.map((video) => (
              <div
                key={video.variantKey}
                className="rounded-lg border border-arena-border-light p-3 flex flex-wrap items-center justify-between gap-2"
              >
                <strong className="text-sm text-arena-blue">{video.label}</strong>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="btn text-xs"
                    onClick={() =>
                      setPlayingVariant(
                        playingVariant === video.variantKey
                          ? undefined
                          : video.variantKey,
                      )
                    }
                  >
                    {playingVariant === video.variantKey
                      ? "Schließen"
                      : "Ansehen"}
                  </button>
                  <a
                    className="btn text-xs"
                    href={`/api/sprechervideo/media?key=${encodeURIComponent(
                      video.storageKey!,
                    )}&download=1&name=${encodeURIComponent(
                      video.fileName || "Sprechervorstellung.mp4",
                    )}`}
                  >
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
          <summary className="cursor-pointer text-sm font-semibold text-arena-blue">
            Sprecheraufnahmen anhören ({recordings.length}/5)
          </summary>
          <ul className="grid gap-3 sm:grid-cols-2 mt-3">
            {recordings.map(({ slide, audio }) => (
              <li key={slide} className="grid gap-1 min-w-0">
                <span className="text-sm">
                  Folie {slide}: {SPRECHERVIDEO_SLIDE_TITLES[slide]}
                </span>
                <audio
                  controls
                  preload="none"
                  className="w-full max-w-[360px]"
                  src={`/api/sprechervideo/media?key=${encodeURIComponent(
                    audio.storageKey,
                  )}`}
                />
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
