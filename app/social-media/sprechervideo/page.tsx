"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import {
  ACCOUNT_CHANGED_EVENT,
  getStoredAccount,
  type LoggedInAccount,
} from "@/lib/client-account";
import { compressSprechervideoImage } from "@/lib/sprechervideo-client-image";
import {
  createEmptySprechervideoSlideData,
  getMissingSprechervideoAudioSlides,
  SPRECHERVIDEO_SLIDE_NUMBERS,
  SPRECHERVIDEO_SLIDE_TITLES,
  SPRECHERVIDEO_SPEAKER_TEXT_LIMITS,
  SPRECHERVIDEO_SPOKEN_SLIDES,
  SPRECHERVIDEO_STATUS_META,
  SPRECHERVIDEO_TEXT_LIMITS as limits,
  type SprechervideoAspect,
  type SprechervideoProjectDTO,
  type SprechervideoSlideData,
  type SprechervideoSlideNumber,
} from "@/lib/sprechervideo-types";
import {
  findOverlongSprechervideoSlide,
  findOverlongSprechervideoSpeakerText,
  getSprechervideoSlideTextLengths,
  SPRECHERVIDEO_SLIDE_TEXT_LIMITS,
  sprechervideoSlideTextLimitMessage,
  sprechervideoSpeakerTextLimitMessage,
} from "@/lib/sprechervideo-validation";
import SprecherSlideCanvasPreview from "./components/SprecherSlideCanvasPreview";
import SprechervideoReview from "./components/SprechervideoReview";
import {
  CheckCircleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloudArrowUpIcon,
  FilmIcon,
  FolderOpenIcon,
  MicrophoneIcon,
  PaperAirplaneIcon,
  PhotoIcon,
  PlusIcon,
  TrashIcon,
  UserIcon,
} from "@heroicons/react/24/outline";

function wordCount(text: string): number {
  const clean = text.trim();
  return clean ? clean.split(/\s+/).length : 0;
}

function CharacterCount({
  count,
  limit,
  id,
}: {
  count: number;
  limit: number;
  id?: string;
}) {
  return (
    <span
      id={id}
      className={`text-xs tabular-nums ${
        count > limit ? "text-red-700 font-semibold" : "text-arena-muted"
      }`}
    >
      {count}/{limit} Zeichen
    </span>
  );
}

function TextField({
  label,
  value,
  onChange,
  limit,
  placeholder,
  rows,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  limit: number;
  placeholder?: string;
  rows?: number;
  disabled: boolean;
}) {
  const id = useId();
  const countId = `${id}-count`;
  const fieldProps = {
    id,
    disabled,
    placeholder,
    value,
    maxLength: limit,
    className: "input-base w-full",
    "aria-describedby": countId,
    onChange: (
      e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => onChange(e.target.value),
  };
  return (
    <div className="min-w-0">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3">
        <label htmlFor={id} className="text-sm font-semibold text-arena-blue">
          {label}
        </label>
        <CharacterCount count={value.length} limit={limit} id={countId} />
      </div>
      {rows ? (
        <textarea {...fieldProps} rows={rows} />
      ) : (
        <input {...fieldProps} type="text" />
      )}
    </div>
  );
}

const SPEAKER_TEXT_IDEAS: Record<SprechervideoSlideNumber, string> = {
  1: "Begrüße kurz und lies dein Stimm-Zitat vor – z. B. was deine Stimme für ein Gefühl auslöst.",
  2: "Beschreibe in 2–4 Sätzen, wie deine Stimme wirkt und worauf du beim Erzählen achtest.",
  3: "Erzähle, warum dich Geschichten begeistern und welches Gefühl du beim Sprechen weitergeben möchtest.",
  4: "Stelle deine aktuellen Projekte, Formate oder deine Weiterentwicklung kurz vor.",
  5: "Fasse dich in wenigen Sätzen zusammen: Wer bist du, seit wann sprichst du und was treibt dich an?",
};

export default function SprechervideoEditorPage() {
  const [account, setAccount] = useState<LoggedInAccount | null>(null);
  const [accountLoaded, setAccountLoaded] = useState(false);

  const [slides, setSlides] = useState<SprechervideoSlideData>(
    createEmptySprechervideoSlideData,
  );
  const [speakerTexts, setSpeakerTexts] = useState<
    [string, string, string, string, string]
  >(["", "", "", "", ""]);
  const [notes, setNotes] = useState("");

  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectStatus, setProjectStatus] = useState<string>("draft");
  const [myProjects, setMyProjects] = useState<SprechervideoProjectDTO[]>([]);
  const [showProjects, setShowProjects] = useState(false);

  const [step, setStep] = useState<SprechervideoSlideNumber>(1);
  const [previewAspect, setPreviewAspect] = useState<SprechervideoAspect>("9:16");
  const [showInsta45Guide, setShowInsta45Guide] = useState(true);

  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedBanner, setSubmittedBanner] = useState(false);
  const [profileImporting, setProfileImporting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const portraitRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const sync = () => {
      setAccount(getStoredAccount());
      setAccountLoaded(true);
    };
    sync();
    window.addEventListener(ACCOUNT_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(ACCOUNT_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const loadProjects = useCallback(async () => {
    try {
      const res = await fetch("/api/sprechervideo/projects");
      const data = await res.json();
      if (data.success) setMyProjects(data.projects);
    } catch {
      // ignore
    }
  }, []);

  const username = account?.username;

  useEffect(() => {
    if (username) void loadProjects();
  }, [username, loadProjects]);

  const loadProjectIntoForm = useCallback((p: SprechervideoProjectDTO) => {
    setProjectId(p.id);
    setProjectStatus(p.status);
    setSlides(p.slides);
    setSpeakerTexts(p.speakerTexts);
    setNotes(p.notes || "");
    setSubmittedBanner(p.status !== "draft");
    setShowProjects(false);
    setError("");
    setSuccessMsg(`Projekt „${p.slides.sprecherName}“ geladen.`);
  }, []);

  useEffect(() => {
    if (!username) return;
    const id = new URLSearchParams(window.location.search).get("projekt");
    if (!id || !/^[a-f0-9]{24}$/.test(id)) return;
    const controller = new AbortController();
    void fetch(`/api/sprechervideo/projects/${id}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        const { project } = await response.json();
        if (!controller.signal.aborted && project) {
          loadProjectIntoForm(project);
          setMyProjects((cur) => [
            project,
            ...cur.filter((item) => item.id !== id),
          ]);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [loadProjectIntoForm, username]);

  const selectedProject = myProjects.find((p) => p.id === projectId) ?? null;
  const activeStatus = selectedProject?.status ?? projectStatus;
  const canEdit =
    activeStatus === "draft" || activeStatus === "open_for_speaker";
  const busy = saving || submitting || profileImporting || uploadingImage;

  // Poll while open for speaker, claimed, queued, or rendering
  useEffect(() => {
    if (
      !username ||
      !projectId ||
      ![
        "open_for_speaker",
        "speaker_claimed",
        "audio_ready",
        "rendering",
      ].includes(activeStatus)
    ) {
      return;
    }
    const controller = new AbortController();
    const timer = window.setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch(`/api/sprechervideo/projects/${projectId}`, {
          signal: controller.signal,
        });
        const { project } = await res.json();
        if (!controller.signal.aborted && project) {
          setProjectStatus(project.status);
          setMyProjects((cur) => [
            project,
            ...cur.filter((item) => item.id !== projectId),
          ]);
        }
      } catch {
        // retry on next tick
      }
    }, 8000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [activeStatus, projectId, username]);

  function setField<K extends keyof SprechervideoSlideData>(
    key: K,
    val: SprechervideoSlideData[K],
  ) {
    setSlides((prev) => ({ ...prev, [key]: val }));
  }

  function setTuple4Item(
    key: "stimmePunkte" | "geschichtenPunkte" | "projektePunkte",
    idx: number,
    val: string,
  ) {
    setSlides((prev) => {
      const next: [string, string, string, string] = [...prev[key]];
      next[idx] = val;
      return { ...prev, [key]: next };
    });
  }

  function setSummaryItem(idx: number, val: string) {
    setSlides((prev) => {
      const next: [string, string, string, string, string] = [
        ...prev.zusammenfassungPunkte,
      ];
      next[idx] = val;
      return { ...prev, zusammenfassungPunkte: next };
    });
  }

  function setSpeakerText(slideNum: SprechervideoSlideNumber, val: string) {
    setSpeakerTexts((prev) => {
      const next: [string, string, string, string, string] = [...prev];
      next[slideNum - 1] = val;
      return next;
    });
  }

  function handleResetNew() {
    setProjectId(null);
    setProjectStatus("draft");
    setSlides(createEmptySprechervideoSlideData());
    setSpeakerTexts(["", "", "", "", ""]);
    setNotes("");
    setSubmittedBanner(false);
    setError("");
    setSuccessMsg("");
    setStep(1);
  }

  async function importFromSpeakerProfile() {
    if (!account?.username || busy) return;
    setProfileImporting(true);
    setError("");
    setSuccessMsg("");
    try {
      const res = await fetch(
        `/api/speakers/profile?username=${encodeURIComponent(account.username)}`,
      );
      const data = await res.json();
      if (!res.ok || !data?.speaker?.speakerProfile) {
        setError("Es konnte kein Sprecherprofil geladen werden.");
        return;
      }
      const sp = data.speaker.speakerProfile;
      let portraitImg: string | undefined;
      const imgUrl: string | undefined = data.speaker.profileImageUrl?.trim();
      if (imgUrl) {
        try {
          portraitImg = await compressSprechervideoImage(
            new URL(imgUrl, window.location.origin),
          );
        } catch {
          // Non-fatal if profile image fails to load
        }
      }
      setSlides((prev) => ({
        ...prev,
        sprecherName: (sp.name?.value?.trim() || prev.sprecherName).slice(
          0,
          limits.sprecherName,
        ),
        zitat: (sp.motto?.value?.trim() || prev.zitat).slice(0, limits.zitat),
        portraitImg: portraitImg ?? prev.portraitImg,
      }));
      setSuccessMsg("Daten aus deinem Sprecherprofil übernommen.");
    } catch {
      setError("Sprecherprofil konnte nicht geladen werden.");
    } finally {
      setProfileImporting(false);
    }
  }

  async function handlePortraitUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || busy) return;
    e.target.value = "";
    setUploadingImage(true);
    try {
      const compressed = await compressSprechervideoImage(file);
      setField("portraitImg", compressed);
      setError("");
    } catch {
      setError("Portrait konnte nicht geladen werden.");
    } finally {
      setUploadingImage(false);
    }
  }

  async function saveProject(submitForSpeaker: boolean) {
    if (busy) return;
    setError("");
    setSuccessMsg("");

    if (!slides.sprecherName.trim()) {
      setError("Bitte gib zuerst deinen Sprechernamen auf Folie 1 an.");
      setStep(1);
      return;
    }

    const overlongSlide = findOverlongSprechervideoSlide(slides);
    if (overlongSlide) {
      setError(sprechervideoSlideTextLimitMessage(overlongSlide));
      setStep(overlongSlide);
      return;
    }

    const overlongSpeaker = findOverlongSprechervideoSpeakerText(speakerTexts);
    if (overlongSpeaker) {
      setError(sprechervideoSpeakerTextLimitMessage(overlongSpeaker));
      setStep(overlongSpeaker);
      return;
    }

    if (submitForSpeaker) {
      for (const slide of SPRECHERVIDEO_SPOKEN_SLIDES) {
        if (!speakerTexts[slide - 1]?.trim()) {
          setError(`Bitte fülle den Sprechertext für Folie ${slide} aus.`);
          setStep(slide);
          return;
        }
      }
    }

    if (submitForSpeaker) setSubmitting(true);
    else setSaving(true);

    try {
      const payload = {
        slides: {
          ...slides,
          portraitImg: slides.portraitImg ?? null,
        },
        speakerTexts,
        notes,
        submit: submitForSpeaker,
      };
      const res = projectId
        ? await fetch(`/api/sprechervideo/projects/${projectId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await fetch("/api/sprechervideo/projects", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
      const data = await res.json();
      if (!data.success || !data.project) {
        setError(data.error || "Speichern fehlgeschlagen.");
        return;
      }
      const saved: SprechervideoProjectDTO = data.project;
      setProjectId(saved.id);
      setProjectStatus(saved.status);
      setMyProjects((cur) => [saved, ...cur.filter((p) => p.id !== saved.id)]);

      if (submitForSpeaker) {
        setSubmittedBanner(true);
        setSuccessMsg(
          "Eingereicht! Dein Projekt ist jetzt sofort im Sprecher-Bereich sichtbar.",
        );
      } else {
        setSuccessMsg("Entwurf gespeichert.");
      }
    } catch {
      setError("Netzwerkfehler beim Speichern.");
    } finally {
      setSaving(false);
      setSubmitting(false);
    }
  }

  async function handleDeleteProject(id: string) {
    if (!confirm("Dieses Sprechervideo-Projekt wirklich löschen?")) return;
    try {
      const res = await fetch(`/api/sprechervideo/projects/${id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.error || "Löschen fehlgeschlagen.");
        return;
      }
      if (projectId === id) handleResetNew();
      await loadProjects();
    } catch {
      setError("Netzwerkfehler beim Löschen.");
    }
  }

  async function handleRelease() {
    if (!projectId) return;
    setError("");
    setSuccessMsg("");
    try {
      const res = await fetch(`/api/sprechervideo/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ releaseForBuchArena: true }),
      });
      const data = await res.json();
      if (!res.ok || !data.project) {
        setError(data.error || "Die Videos konnten nicht freigegeben werden.");
        return;
      }
      setMyProjects((cur) =>
        cur.map((item) => (item.id === projectId ? data.project : item)),
      );
      setSuccessMsg("Deine Videos sind jetzt für das BuchArena-Team freigegeben.");
    } catch {
      setError("Netzwerkfehler bei der Freigabe.");
    }
  }

  const slideTextLengths = getSprechervideoSlideTextLengths(slides);
  const currentSlideLength = slideTextLengths[step];
  const currentSlideLimit = SPRECHERVIDEO_SLIDE_TEXT_LIMITS[step];
  const activeSpeakerText = speakerTexts[step - 1];
  const activeSpeakerLimit = SPRECHERVIDEO_SPEAKER_TEXT_LIMITS[step];
  const activeWordCount = wordCount(activeSpeakerText);
  const statusMeta =
    SPRECHERVIDEO_STATUS_META[
      activeStatus as keyof typeof SPRECHERVIDEO_STATUS_META
    ] ?? SPRECHERVIDEO_STATUS_META.draft;

  if (!accountLoaded) {
    return (
      <main className="top-centered-main">
        <section className="card text-center py-8">
          <p className="text-arena-muted m-0">Lade…</p>
        </section>
      </main>
    );
  }

  if (!account) {
    return (
      <main className="top-centered-main">
        <section className="card-base max-w-lg text-center grid gap-3">
          <h1 className="text-2xl font-bold text-arena-blue">
            Sprechervorstellung erstellen
          </h1>
          <p className="text-sm text-arena-muted">
            Bitte melde dich an, um ein Sprechervorstellungs-Video (5 Folien)
            anzulegen.
          </p>
          <div className="flex justify-center gap-3">
            <Link href="/auth" className="btn btn-primary">
              Zur Anmeldung
            </Link>
            <Link href="/social-media" className="btn">
              Zurück
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="top-centered-main">
      <div className="w-full grid gap-4">
        {/* Header */}
        <section className="card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs rounded-full bg-arena-bg-light text-arena-blue border border-arena-border-light px-2.5 py-0.5 font-semibold">
                  Sprechervorstellung · 5 Folien
                </span>
                {projectId && (
                  <span
                    className={`text-xs rounded-full px-2.5 py-0.5 font-semibold ${statusMeta.badgeClass}`}
                  >
                    {statusMeta.label}
                  </span>
                )}
              </div>
              <h1 className="page-title mt-1">
                Sprechervideo erstellen (5 Folien + Sprechertexte)
              </h1>
              <p className="text-sm text-arena-muted mt-0.5 m-0">
                Gestalte 5 Folien und schreibe Sprechertexte für alle 5 Folien.
                Nach dem Einreichen erscheint dein Projekt sofort im{" "}
                <Link
                  href="/sprecher-vorstellungen"
                  className="text-arena-link hover:underline font-semibold"
                >
                  Sprecher-Bereich
                </Link>
                . Sobald alle fünf Aufnahmen da sind, wirst du benachrichtigt.
                Die MP4-Dateien (16:9 &amp; 9:16 mit Insta-4:5-Safezone) kannst
                du hier prüfen, herunterladen und für BuchArena freigeben.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                className="btn flex items-center gap-1.5 text-sm"
                onClick={() => {
                  if (!showProjects) void loadProjects();
                  setShowProjects(!showProjects);
                }}
              >
                <FolderOpenIcon className="size-4" />
                Meine Projekte ({myProjects.length})
              </button>
              <button
                type="button"
                className="btn flex items-center gap-1.5 text-sm"
                disabled={busy}
                onClick={handleResetNew}
              >
                <PlusIcon className="size-4" />
                Neues Projekt
              </button>
            </div>
          </div>
        </section>

        {/* Saved projects drawer */}
        {showProjects && (
          <section className="card-base grid gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-sans text-base font-bold text-arena-blue">
                Meine gespeicherten Sprechervideo-Projekte
              </h2>
              <button
                type="button"
                className="text-xs text-arena-muted hover:text-arena-blue"
                onClick={() => setShowProjects(false)}
              >
                Schließen
              </button>
            </div>
            {myProjects.length === 0 ? (
              <p className="m-0 text-sm text-arena-muted">
                Noch keine Projekte vorhanden.
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {myProjects.map((p) => {
                  const meta =
                    SPRECHERVIDEO_STATUS_META[p.status] ??
                    SPRECHERVIDEO_STATUS_META.draft;
                  const audioCount =
                    SPRECHERVIDEO_SPOKEN_SLIDES.length -
                    getMissingSprechervideoAudioSlides(
                      SPRECHERVIDEO_SPOKEN_SLIDES,
                      p.slideAudios,
                    ).length;
                  const readyVideos = p.renderedVideos.filter(
                    (v) => v.status === "ready",
                  ).length;
                  return (
                    <div
                      key={p.id}
                      className="rounded-lg border border-arena-border-light bg-white p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="m-0 font-bold text-sm text-arena-blue truncate">
                          {p.slides.sprecherName || "Ohne Namen"}
                        </p>
                        <p className="m-0 text-xs text-arena-muted truncate">
                          {audioCount}/{SPRECHERVIDEO_SPOKEN_SLIDES.length} Audios
                          · {readyVideos} Videos
                        </p>
                        <span
                          className={`inline-block mt-1 text-[11px] rounded-full px-2 py-0.5 font-semibold ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          className="btn text-xs py-1 px-2.5"
                          disabled={busy}
                          onClick={() => loadProjectIntoForm(p)}
                        >
                          Öffnen
                        </button>
                        {(p.status === "draft" ||
                          p.status === "open_for_speaker") && (
                          <button
                            type="button"
                            className="p-1.5 rounded text-red-600 hover:bg-red-50"
                            title="Löschen"
                            disabled={busy}
                            onClick={() => handleDeleteProject(p.id)}
                          >
                            <TrashIcon className="size-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Messages */}
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}
        {successMsg && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2">
            <CheckCircleIcon className="size-5 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {submittedBanner &&
          (activeStatus === "open_for_speaker" ||
            activeStatus === "speaker_claimed") && (
            <div className="rounded-xl border border-arena-border-light bg-arena-bg/70 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <MicrophoneIcon className="size-5 text-arena-blue mt-0.5 shrink-0" />
                <div className="text-sm text-arena-blue">
                  <strong>
                    {activeStatus === "speaker_claimed"
                      ? "Das Projekt wurde übernommen."
                      : "Für Sprecher freigegeben."}
                  </strong>{" "}
                  Die fünf Sprechertexte stehen im{" "}
                  <Link
                    href="/sprecher-vorstellungen"
                    className="underline font-semibold"
                  >
                    Sprecher-Bereich
                  </Link>
                  .
                </div>
              </div>
              {!canEdit && (
                <span className="text-xs text-arena-muted">
                  Hinweis: Ein Sprecher hat das Projekt bereits übernommen –
                  Textänderungen sind ab hier gesperrt.
                </span>
              )}
            </div>
          )}

        {selectedProject && (
          <SprechervideoReview
            key={selectedProject.id}
            project={selectedProject}
            onRelease={handleRelease}
          />
        )}

        {/* Profile import banner */}
        {canEdit && (
          <div className="rounded-lg border border-arena-border-light bg-arena-bg/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <p className="m-0 text-sm text-arena-muted">
              Optional: Übernimm Name, Motto und Profilbild direkt aus deinem
              BuchArena-Sprecherprofil.
            </p>
            <button
              type="button"
              className="btn text-xs flex items-center gap-1.5 shrink-0"
              disabled={busy}
              onClick={() => void importFromSpeakerProfile()}
            >
              <UserIcon className="size-4" />
              {profileImporting
                ? "Wird geladen…"
                : "Daten aus meinem Sprecherprofil übernehmen"}
            </button>
          </div>
        )}

        {/* Stepper */}
        <div className="flex flex-wrap gap-2">
          {SPRECHERVIDEO_SLIDE_NUMBERS.map((num) => {
            const active = step === num;
            const hasSpeakerText = Boolean(speakerTexts[num - 1]?.trim());
            return (
              <button
                key={num}
                type="button"
                onClick={() => setStep(num)}
                className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold border transition-colors cursor-pointer ${
                  active
                    ? "bg-arena-blue text-white border-arena-blue"
                    : "bg-white text-arena-blue border-arena-border hover:bg-arena-bg"
                }`}
              >
                <span
                  className={`inline-flex size-5 items-center justify-center rounded-full text-xs font-bold ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-arena-bg text-arena-blue"
                  }`}
                >
                  {num}
                </span>
                <span>{SPRECHERVIDEO_SLIDE_TITLES[num]}</span>
                {hasSpeakerText && (
                  <span
                    className={`size-2 rounded-full ${
                      active ? "bg-white/80" : "bg-arena-blue/50"
                    }`}
                    title="Sprechertext ausgefüllt"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Workspace: Form left, Live Preview right */}
        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr] items-start">
          <fieldset
            className="card-base grid gap-5 min-w-0"
            disabled={!canEdit}
            aria-labelledby="sprechervideo-step-heading"
          >
            <div className="flex items-center justify-between border-b border-arena-border-light pb-3 gap-2 flex-wrap">
              <h2
                id="sprechervideo-step-heading"
                className="font-sans text-lg font-bold text-arena-blue"
              >
                Folie {step}: {SPRECHERVIDEO_SLIDE_TITLES[step]}
              </h2>
              <div className="text-right">
                <span className="mr-1 text-xs text-arena-muted">Folientext:</span>
                <CharacterCount
                  count={currentSlideLength}
                  limit={currentSlideLimit}
                />
              </div>
            </div>

            {currentSlideLength > currentSlideLimit && (
              <p role="status" className="m-0 text-sm text-red-700">
                Bitte kürze den Folientext um mindestens{" "}
                {currentSlideLength - currentSlideLimit} Zeichen.
              </p>
            )}

            {step === 1 && (
              <div className="grid gap-4">
                <TextField
                  label="Stimm-Zitat / Leitsatz"
                  value={slides.zitat}
                  limit={limits.zitat}
                  rows={3}
                  disabled={!canEdit}
                  placeholder="z. B. Wenn meine Stimme ein Gefühl wäre, dann wäre sie Atmosphäre, in der Tiefe und Emotionen spürbar werden"
                  onChange={(v) => setField("zitat", v)}
                />
                <TextField
                  label="Sprechername *"
                  value={slides.sprecherName}
                  limit={limits.sprecherName}
                  disabled={!canEdit}
                  placeholder="Vor- und Nachname"
                  onChange={(v) => setField("sprecherName", v)}
                />
                <TextField
                  label="Untertitel / Rolle"
                  value={slides.untertitel}
                  limit={limits.untertitel}
                  disabled={!canEdit}
                  placeholder="z. B. Sprecherin für Hörbuch & Voiceover"
                  onChange={(v) => setField("untertitel", v)}
                />
                <div>
                  <label className="block text-sm font-semibold text-arena-blue mb-1">
                    Portrait-Foto (optional)
                  </label>
                  <p className="m-0 mb-2 text-xs text-arena-muted">
                    Mit Foto wird es weich eingeblendet. Ohne Portrait-Foto wird
                    automatisch eine passende Aquarell-Illustration angezeigt.
                  </p>
                  <input
                    ref={portraitRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={!canEdit || busy}
                    onChange={(e) => void handlePortraitUpload(e)}
                  />
                  <div className="flex items-center gap-3 flex-wrap">
                    <button
                      type="button"
                      className="btn flex items-center gap-1.5 text-sm"
                      disabled={!canEdit || busy}
                      onClick={() => portraitRef.current?.click()}
                    >
                      <PhotoIcon className="size-4" />
                      {uploadingImage
                        ? "Wird geladen…"
                        : slides.portraitImg
                          ? "Portrait ändern"
                          : "Portrait hochladen"}
                    </button>
                    {slides.portraitImg && canEdit && (
                      <button
                        type="button"
                        className="text-xs text-red-600 hover:underline"
                        onClick={() => setField("portraitImg", undefined)}
                      >
                        Entfernen (Illustration nutzen)
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="grid gap-3.5">
                <TextField
                  label="Überschrift"
                  value={slides.stimmeHeading}
                  limit={limits.stimmeHeading}
                  disabled={!canEdit}
                  onChange={(v) => setField("stimmeHeading", v)}
                />
                {[0, 1, 2, 3].map((idx) => (
                  <TextField
                    key={idx}
                    label={`Punkt ${idx + 1}${idx < 3 ? "" : " (optional)"}`}
                    value={slides.stimmePunkte[idx]}
                    limit={limits.stimmePunkt}
                    disabled={!canEdit}
                    placeholder={
                      idx === 0
                        ? "z. B. ruhig & präsent"
                        : idx === 1
                          ? "z. B. klar im Erzählen"
                          : idx === 2
                            ? "z. B. emotional, ohne Überzeichnung"
                            : "Weiterer Punkt (optional)"
                    }
                    onChange={(v) => setTuple4Item("stimmePunkte", idx, v)}
                  />
                ))}
              </div>
            )}

            {step === 3 && (
              <div className="grid gap-3.5">
                <TextField
                  label="Überschrift"
                  value={slides.geschichtenHeading}
                  limit={limits.geschichtenHeading}
                  disabled={!canEdit}
                  onChange={(v) => setField("geschichtenHeading", v)}
                />
                {[0, 1, 2, 3].map((idx) => (
                  <TextField
                    key={idx}
                    label={`Punkt ${idx + 1}${idx < 3 ? "" : " (optional)"}`}
                    value={slides.geschichtenPunkte[idx]}
                    limit={limits.geschichtenPunkt}
                    disabled={!canEdit}
                    placeholder={
                      idx === 0
                        ? "z. B. weil sie mich abtauchen lassen"
                        : idx === 1
                          ? "z. B. weil sie mich an andere Orte oder Welten entführen"
                          : idx === 2
                            ? "z. B. weil sie mir eine Pause im Alltag schenken"
                            : "Weiterer Punkt (optional)"
                    }
                    onChange={(v) => setTuple4Item("geschichtenPunkte", idx, v)}
                  />
                ))}
              </div>
            )}

            {step === 4 && (
              <div className="grid gap-3.5">
                <TextField
                  label="Überschrift"
                  value={slides.projekteHeading}
                  limit={limits.projekteHeading}
                  disabled={!canEdit}
                  onChange={(v) => setField("projekteHeading", v)}
                />
                {[0, 1, 2, 3].map((idx) => (
                  <TextField
                    key={idx}
                    label={`Punkt ${idx + 1}${idx < 3 ? "" : " (optional)"}`}
                    value={slides.projektePunkte[idx]}
                    limit={limits.projektePunkt}
                    rows={idx === 2 ? 2 : undefined}
                    disabled={!canEdit}
                    placeholder={`Projekt oder Format ${idx + 1}`}
                    onChange={(v) => setTuple4Item("projektePunkte", idx, v)}
                  />
                ))}
              </div>
            )}

            {step === 5 && (
              <div className="grid gap-3.5">
                <TextField
                  label="Überschrift"
                  value={slides.zusammenfassungHeading}
                  limit={limits.zusammenfassungHeading}
                  disabled={!canEdit}
                  onChange={(v) => setField("zusammenfassungHeading", v)}
                />
                {[0, 1, 2, 3, 4].map((idx) => (
                  <TextField
                    key={idx}
                    label={`Punkt ${idx + 1}${idx < 4 ? "" : " (optional)"}`}
                    value={slides.zusammenfassungPunkte[idx]}
                    limit={limits.zusammenfassungPunkt}
                    rows={2}
                    disabled={!canEdit}
                    placeholder={`Zusammenfassung Punkt ${idx + 1}`}
                    onChange={(v) => setSummaryItem(idx, v)}
                  />
                ))}
                <TextField
                  label="Interne Notiz (optional, erscheint nicht im Video)"
                  value={notes}
                  limit={limits.notes}
                  rows={2}
                  disabled={!canEdit}
                  placeholder="z. B. Hinweise zur Aussprache von Namen"
                  onChange={setNotes}
                />
              </div>
            )}

            {/* Speaker script box for current slide */}
            <div className="rounded-xl border border-arena-border-light bg-arena-bg/70 p-4 grid gap-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label
                  htmlFor="sprechervideo-speaker-text"
                  className="font-sans text-sm font-bold text-arena-blue flex items-center gap-1.5"
                >
                  <MicrophoneIcon className="size-4 text-arena-blue" />
                  Sprechertext für Folie {step} *
                </label>
                <span className="text-xs text-arena-muted">
                  {activeWordCount} Wörter (~
                  {Math.round((activeWordCount / 130) * 60)} s Sprechzeit)
                </span>
              </div>
              <p className="m-0 text-xs text-arena-muted">
                <strong>Sprechidee:</strong> {SPEAKER_TEXT_IDEAS[step]}
              </p>
              <textarea
                id="sprechervideo-speaker-text"
                rows={4}
                className="input-base w-full bg-white"
                disabled={!canEdit}
                maxLength={activeSpeakerLimit}
                placeholder="Schreibe hier, was vorgelesen werden soll."
                value={activeSpeakerText}
                onChange={(e) => setSpeakerText(step, e.target.value)}
              />
              <CharacterCount
                count={activeSpeakerText.length}
                limit={activeSpeakerLimit}
              />
            </div>

            {/* Step navigation & Save / Submit */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-arena-border-light">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={step === 1}
                  className="btn flex items-center gap-1 text-sm disabled:opacity-40"
                  onClick={() =>
                    setStep(
                      (s) => Math.max(1, s - 1) as SprechervideoSlideNumber,
                    )
                  }
                >
                  <ChevronLeftIcon className="size-4" />
                  Zurück
                </button>
                <button
                  type="button"
                  disabled={step === 5}
                  className="btn flex items-center gap-1 text-sm disabled:opacity-40"
                  onClick={() =>
                    setStep(
                      (s) => Math.min(5, s + 1) as SprechervideoSlideNumber,
                    )
                  }
                >
                  Weiter
                  <ChevronRightIcon className="size-4" />
                </button>
              </div>

              {canEdit && (
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    disabled={busy}
                    className="btn flex items-center gap-1.5 text-sm"
                    onClick={() => void saveProject(false)}
                  >
                    <CloudArrowUpIcon className="size-4" />
                    {saving ? "Speichert…" : "Als Entwurf speichern"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className="btn btn-primary flex items-center gap-1.5 text-sm"
                    onClick={() => void saveProject(true)}
                  >
                    <PaperAirplaneIcon className="size-4" />
                    {submitting
                      ? "Wird eingereicht…"
                      : "Einreichen & für Sprecher freigeben"}
                  </button>
                </div>
              )}
            </div>
          </fieldset>

          {/* Right: Live Preview */}
          <div className="grid gap-4 sticky top-4">
            <section className="card-base grid gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="font-sans text-sm font-bold text-arena-blue flex items-center gap-1.5">
                  <FilmIcon className="size-4" />
                  Live-Vorschau (Folie {step})
                </h2>
                <div className="inline-flex rounded-lg border border-arena-border p-0.5 bg-arena-bg">
                  <button
                    type="button"
                    onClick={() => setPreviewAspect("16:9")}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                      previewAspect === "16:9"
                        ? "bg-arena-blue text-white"
                        : "text-arena-muted"
                    }`}
                  >
                    16:9 Quer
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewAspect("9:16")}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                      previewAspect === "9:16"
                        ? "bg-arena-blue text-white"
                        : "text-arena-muted"
                    }`}
                  >
                    9:16 Hoch
                  </button>
                </div>
              </div>

              {previewAspect === "9:16" && (
                <label className="flex items-center gap-2 text-xs font-medium text-arena-blue cursor-pointer w-fit">
                  <input
                    type="checkbox"
                    checked={showInsta45Guide}
                    onChange={(e) => setShowInsta45Guide(e.target.checked)}
                  />
                  <span>Insta 4:5 Rahmen anzeigen (nicht im Video)</span>
                </label>
              )}

              <div
                className={
                  previewAspect === "9:16"
                    ? "max-w-[330px] w-full mx-auto"
                    : "w-full"
                }
              >
                <SprecherSlideCanvasPreview
                  data={slides}
                  slideNumber={step}
                  aspect={previewAspect}
                  showTextFitNote
                  showInsta45Guide={showInsta45Guide}
                />
              </div>

              <p className="m-0 text-xs text-arena-muted text-center">
                Die MP4-Videos werden exakt in diesem Design auf dem Server
                gerendert.
              </p>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}
