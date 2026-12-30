"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ACCOUNT_CHANGED_EVENT,
  getStoredAccount,
  type LoggedInAccount,
} from "@/lib/client-account";
import SprecherSlideCanvasPreview from "@/app/social-media/sprechervideo/components/SprecherSlideCanvasPreview";
import {
  getMissingSprechervideoAudioSlides,
  SPRECHERVIDEO_SLIDE_NUMBERS,
  SPRECHERVIDEO_SLIDE_TITLES,
  SPRECHERVIDEO_SPOKEN_SLIDES,
  SPRECHERVIDEO_STATUS_META,
  type SprechervideoAspect,
  type SprechervideoProjectDTO,
  type SprechervideoSlideNumber,
} from "@/lib/sprechervideo-types";
import SprechervideoBatchUpload, {
  SPRECHERVIDEO_AUDIO_ACCEPT,
} from "./SprechervideoBatchUpload";
import {
  ArrowPathIcon,
  CheckCircleIcon,
  ClipboardDocumentIcon,
  CloudArrowUpIcon,
  EyeIcon,
  EyeSlashIcon,
  FilmIcon,
  MicrophoneIcon,
  TrashIcon,
  UserIcon,
} from "@heroicons/react/24/outline";

function formatDuration(sec?: number): string {
  if (!sec || sec <= 0) return "–";
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m > 0 ? `${m}:${String(s).padStart(2, "0")} min` : `${sec.toFixed(1)}s`;
}

export default function SprecherVorstellungenPage() {
  const [account, setAccount] = useState<LoggedInAccount | null>(null);
  const [accountLoaded, setAccountLoaded] = useState(false);

  const [projects, setProjects] = useState<SprechervideoProjectDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [needsSpeakerProfile, setNeedsSpeakerProfile] = useState(false);
  const [filter, setFilter] = useState<"offen" | "meine" | "fertig" | "alle">(
    "offen",
  );
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [previewSlideByProj, setPreviewSlideByProj] = useState<
    Record<string, SprechervideoSlideNumber | null>
  >({});
  const [previewAspect, setPreviewAspect] = useState<SprechervideoAspect>("9:16");
  const [showInsta45Guide, setShowInsta45Guide] = useState(true);

  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [visibleTextKeys, setVisibleTextKeys] = useState<Record<string, boolean>>(
    {},
  );
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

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

  const isAdmin = account?.role === "ADMIN" || account?.role === "SUPERADMIN";

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/sprechervideo/sprecher?filter=${filter}`);
      const data = await res.json();
      setNeedsSpeakerProfile(res.status === 403);
      if (data.success) {
        setProjects(data.projects);
      } else {
        setError(data.error || "Projekte konnten nicht geladen werden.");
      }
    } catch {
      setError("Netzwerkfehler beim Laden.");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    if (accountLoaded && account) {
      void loadProjects();
    } else if (accountLoaded) {
      setLoading(false);
    }
  }, [accountLoaded, account, loadProjects]);

  function replaceProjectInState(updated: SprechervideoProjectDTO) {
    setProjects((prev) =>
      prev.map((p) => (p.id === updated.id ? updated : p)),
    );
  }

  async function handleClaim(projectId: string, action: "claim" | "release") {
    setClaimingId(projectId);
    setError("");
    setMessage("");
    try {
      const res = await fetch(
        `/api/sprechervideo/sprecher/${projectId}/claim`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        },
      );
      const data = await res.json();
      if (!data.success) {
        setError(data.error || "Aktion fehlgeschlagen.");
        return;
      }
      if (data.project) replaceProjectInState(data.project);
      setMessage(
        action === "claim"
          ? "Projekt reserviert! Du kannst jetzt die Folien 1–5 einsprechen."
          : "Projekt wieder freigegeben.",
      );
      if (action === "claim") {
        setExpandedId(projectId);
        setFilter("meine");
      } else {
        await loadProjects();
      }
    } catch {
      setError("Netzwerkfehler.");
    } finally {
      setClaimingId(null);
    }
  }

  async function handleAudioUpload(
    projectId: string,
    slide: SprechervideoSlideNumber,
    file: File | undefined,
  ) {
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    await uploadRecordings(projectId, form, slide);
  }

  async function uploadRecordings(
    projectId: string,
    form: FormData,
    slide?: SprechervideoSlideNumber,
  ) {
    const key = `${projectId}-${slide ?? "batch"}`;
    setUploadingKey(key);
    setError("");
    setMessage("");

    try {
      const res = await fetch(
        `/api/sprechervideo/sprecher/${projectId}/audio${slide ? `/${slide}` : ""}`,
        { method: "POST", body: form },
      );
      const data = await res.json();
      if (!data.success) {
        setError(data.error || "Audio-Upload fehlgeschlagen.");
        return false;
      }
      if (data.project) replaceProjectInState(data.project);
      if (filter === "offen") setFilter("meine");
      if (data.allRecordingsComplete) {
        setMessage(
          "Alle 5 Aufnahmen komplett! Die 5 Video-Versionen (16:9 + 4× 9:16) werden jetzt automatisch im Hintergrund gerendert.",
        );
      } else {
        setMessage(`Aufnahme für Folie ${slide} hochgeladen.`);
      }
      return true;
    } catch {
      setError("Netzwerkfehler beim Hochladen.");
      return false;
    } finally {
      setUploadingKey(null);
    }
  }

  async function handleDeleteAudio(
    projectId: string,
    slide: SprechervideoSlideNumber,
  ) {
    if (!confirm(`Aufnahme für Folie ${slide} wirklich löschen?`)) return;
    setError("");
    setMessage("");
    try {
      const res = await fetch(
        `/api/sprechervideo/sprecher/${projectId}/audio/${slide}`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (!data.success) {
        setError(data.error || "Löschen fehlgeschlagen.");
        return;
      }
      if (data.project) replaceProjectInState(data.project);
      setMessage(`Aufnahme für Folie ${slide} entfernt.`);
    } catch {
      setError("Netzwerkfehler beim Löschen.");
    }
  }

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore
    }
  }

  function toggleSpeakerText(key: string) {
    setVisibleTextKeys((current) => ({ ...current, [key]: !current[key] }));
  }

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
            Sprecher-Bereich – Sprechervorstellungen
          </h1>
          <p className="text-sm text-arena-muted">
            Bitte melde dich an, um Texte zu lesen und deine 5 Folien-Aufnahmen
            direkt für das Video hochzuladen.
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

  if (needsSpeakerProfile) {
    return (
      <main className="top-centered-main">
        <section className="card-base max-w-lg text-center grid gap-3">
          <h1 className="text-2xl font-bold text-arena-blue">
            Sprecher-Bereich – Sprechervorstellungen
          </h1>
          <p className="text-sm text-arena-muted">
            Hinterlege einen Namen in deinem Sprecherprofil, um
            Sprechervorstellungen einzusprechen.
          </p>
          <div className="flex justify-center gap-3">
            <Link href="/profil?tab=sprecher" className="btn btn-primary">
              Sprecherprofil öffnen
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
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs rounded-full bg-arena-bg-light text-arena-blue border border-arena-border-light px-2.5 py-0.5 font-semibold">
                  Sprechervorstellungen · 5 Folien
                </span>
              </div>
              <h1 className="page-title mt-1 flex items-center gap-2">
                <MicrophoneIcon className="size-7 text-arena-blue shrink-0" />
                Sprecher-Bereich – Sprechervorstellungen
              </h1>
              <p className="text-sm text-arena-muted mt-1 m-0">
                Wähle eine offene Sprechervorstellung und lade für die Folien
                1–5 je eine Aufnahme hoch. Sobald alle 5 Aufnahmen da sind,
                werden die Videos automatisch erstellt und zurück an den
                Ersteller gemeldet.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void loadProjects()}
              className="btn flex items-center gap-1.5 text-sm"
            >
              <ArrowPathIcon className="size-4" />
              Aktualisieren
            </button>
          </div>
        </section>

        {/* Filter Tabs */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["offen", "Offene Vorstellungen"],
              ["meine", "Meine Projekte"],
              ["fertig", "Eingesprochen / Video"],
              ["alle", "Alle"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold border cursor-pointer transition-colors ${
                filter === key
                  ? "bg-arena-blue text-white border-arena-blue"
                  : "bg-white text-arena-blue border-arena-border hover:bg-arena-bg"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}
        {message && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2">
            <CheckCircleIcon className="size-5 shrink-0" />
            <span>{message}</span>
          </div>
        )}

        {loading ? (
          <div className="card-base text-center py-8 text-arena-muted">
            Lade Sprechervorstellungen…
          </div>
        ) : projects.length === 0 ? (
          <div className="card-base text-center py-8 text-arena-muted grid gap-2">
            <p className="m-0 font-semibold text-arena-blue">
              Keine Projekte in dieser Ansicht.
            </p>
            <p className="m-0 text-xs">
              Sobald eine Sprechervorstellung eingereicht wird, erscheint sie
              sofort unter „Offene Vorstellungen“.
            </p>
          </div>
        ) : (
          <div className="grid gap-4">
            {projects.map((proj) => {
              const isExpanded = expandedId === proj.id;
              const missingAudio = getMissingSprechervideoAudioSlides(
                SPRECHERVIDEO_SPOKEN_SLIDES,
                proj.slideAudios,
              );
              const audioCount =
                SPRECHERVIDEO_SPOKEN_SLIDES.length - missingAudio.length;
              const meta =
                SPRECHERVIDEO_STATUS_META[proj.status] ??
                SPRECHERVIDEO_STATUS_META.open_for_speaker;
              const isMine = proj.speakerUsername === account.username;
              const canUpload =
                (proj.status === "open_for_speaker" && !proj.speakerUsername) ||
                (proj.status === "speaker_claimed" && (isAdmin || isMine)) ||
                ((proj.status === "rendered" ||
                  proj.status === "render_error" ||
                  proj.status === "published") &&
                  (isAdmin || isMine));
              const previewSlide = previewSlideByProj[proj.id] ?? null;

              return (
                <section
                  key={proj.id}
                  className="card-base grid gap-4 border border-arena-border-light"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 grid gap-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="font-sans text-lg font-bold text-arena-blue">
                          {proj.slides.sprecherName}
                        </h2>
                        <span
                          className={`text-xs rounded-full px-2.5 py-0.5 font-semibold ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                        <span className="text-xs rounded-full bg-arena-bg text-arena-blue px-2.5 py-0.5 font-semibold">
                          {audioCount} / {SPRECHERVIDEO_SPOKEN_SLIDES.length}{" "}
                          Audios
                        </span>
                      </div>
                      <p className="m-0 text-sm text-arena-muted">
                        {proj.slides.untertitel || "Sprechervorstellung"}
                        {proj.speakerUsername && (
                          <span className="ml-2 inline-flex items-center gap-1 text-arena-blue font-medium">
                            <UserIcon className="size-3.5" />
                            Sprecher:{" "}
                            {proj.speakerDisplayName || proj.speakerUsername}
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {proj.status === "open_for_speaker" && (
                        <button
                          type="button"
                          disabled={claimingId === proj.id}
                          onClick={() => void handleClaim(proj.id, "claim")}
                          className="btn btn-primary text-sm"
                        >
                          {claimingId === proj.id
                            ? "Reserviert…"
                            : "Projekt übernehmen"}
                        </button>
                      )}
                      {(isMine || (isAdmin && proj.speakerUsername)) &&
                        proj.status === "speaker_claimed" &&
                        audioCount === 0 && (
                          <button
                            type="button"
                            disabled={claimingId === proj.id}
                            onClick={() => void handleClaim(proj.id, "release")}
                            className="btn text-xs"
                          >
                            Reservierung zurückgeben
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId(isExpanded ? null : proj.id)
                        }
                        className="btn text-sm"
                      >
                        {isExpanded
                          ? "Zuklappen"
                          : "Texte & Audio-Upload öffnen"}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="grid gap-4 border-t border-arena-border-light pt-4">
                      <a
                        className="btn text-sm justify-self-start"
                        href={`/api/sprechervideo/sprecher/${proj.id}/pdf`}
                      >
                        Fünf Sprechertexte als PDF herunterladen
                      </a>
                      {canUpload && (
                        <SprechervideoBatchUpload
                          busy={uploadingKey !== null}
                          upload={(form) => uploadRecordings(proj.id, form)}
                        />
                      )}
                      {proj.notes && (
                        <div className="rounded-lg bg-arena-bg/70 border border-arena-border-light px-3.5 py-2.5 text-sm text-arena-blue">
                          <strong>Hinweis:</strong> {proj.notes}
                        </div>
                      )}

                      {missingAudio.length === 0 && (
                        <div className="rounded-lg bg-arena-bg/70 border border-arena-border-light px-4 py-3 text-sm text-arena-blue flex items-center gap-2">
                          <FilmIcon className="size-5 shrink-0" />
                          <span>
                            <strong>Alle 5 Aufnahmen komplett!</strong>{" "}
                            {proj.status === "rendered" ||
                            proj.status === "published"
                              ? "Alle 5 Video-Versionen sind fertig gerendert."
                              : "Die 5 Video-Versionen (16:9 + 4× 9:16) werden automatisch erstellt."}
                          </span>
                        </div>
                      )}

                      {previewSlide && (
                        <div className="rounded-xl border border-arena-border bg-arena-bg/60 p-4 grid gap-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-bold text-arena-blue">
                              Vorschau: Folie {previewSlide} ({previewAspect})
                            </span>
                            <div className="flex items-center gap-2">
                              {previewAspect === "9:16" && (
                                <label className="flex items-center gap-1.5 text-xs text-arena-blue cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={showInsta45Guide}
                                    onChange={(e) =>
                                      setShowInsta45Guide(e.target.checked)
                                    }
                                  />
                                  Insta 4:5
                                </label>
                              )}
                              {(["9:16", "16:9"] as const).map((a) => (
                                <button
                                  key={a}
                                  type="button"
                                  className={`px-2 py-0.5 text-xs rounded border cursor-pointer ${
                                    previewAspect === a
                                      ? "bg-arena-blue text-white border-arena-blue"
                                      : "bg-white border-arena-border"
                                  }`}
                                  onClick={() => setPreviewAspect(a)}
                                >
                                  {a}
                                </button>
                              ))}
                              <button
                                type="button"
                                className="text-xs text-arena-link hover:underline ml-2"
                                onClick={() =>
                                  setPreviewSlideByProj((prev) => ({
                                    ...prev,
                                    [proj.id]: null,
                                  }))
                                }
                              >
                                Schließen
                              </button>
                            </div>
                          </div>
                          <div
                            className={
                              previewAspect === "9:16"
                                ? "max-w-[320px] w-full mx-auto"
                                : "max-w-[560px] w-full mx-auto"
                            }
                          >
                            <SprecherSlideCanvasPreview
                              data={proj.slides}
                              slideNumber={previewSlide}
                              aspect={previewAspect}
                              showInsta45Guide={showInsta45Guide}
                            />
                          </div>
                        </div>
                      )}

                      <div className="grid gap-3">
                        {SPRECHERVIDEO_SLIDE_NUMBERS.map((slideNum) => {
                          const text = proj.speakerTexts[slideNum - 1];
                          const audio = proj.slideAudios[slideNum - 1];
                          const uploadKey = `${proj.id}-${slideNum}`;
                          const isUploading = uploadingKey === uploadKey;

                          return (
                            <div
                              key={slideNum}
                              className="rounded-xl border border-arena-border-light bg-white p-4 grid gap-3"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="inline-flex size-6 items-center justify-center rounded-full bg-arena-blue text-white text-xs font-bold">
                                    {slideNum}
                                  </span>
                                  <strong className="text-sm text-arena-blue">
                                    Folie {slideNum}:{" "}
                                    {SPRECHERVIDEO_SLIDE_TITLES[slideNum]}
                                  </strong>
                                  {audio && (
                                    <span className="text-xs rounded-full bg-arena-bg text-arena-blue border border-arena-border-light px-2 py-0.5 font-semibold">
                                      Audio hochgeladen (
                                      {formatDuration(audio.durationSec)})
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    className="text-xs text-arena-link hover:underline flex items-center gap-1"
                                    onClick={() =>
                                      setPreviewSlideByProj((prev) => ({
                                        ...prev,
                                        [proj.id]:
                                          prev[proj.id] === slideNum
                                            ? null
                                            : slideNum,
                                      }))
                                    }
                                  >
                                    <EyeIcon className="size-3.5" />
                                    Folie ansehen
                                  </button>
                                  <button
                                    type="button"
                                    className="text-xs text-arena-blue hover:underline flex items-center gap-1"
                                    onClick={() => toggleSpeakerText(uploadKey)}
                                    aria-expanded={Boolean(
                                      visibleTextKeys[uploadKey],
                                    )}
                                  >
                                    {visibleTextKeys[uploadKey] ? (
                                      <EyeSlashIcon className="size-3.5" />
                                    ) : (
                                      <EyeIcon className="size-3.5" />
                                    )}
                                    {visibleTextKeys[uploadKey]
                                      ? "Text ausblenden"
                                      : "Text anzeigen"}
                                  </button>
                                  <button
                                    type="button"
                                    className="text-xs text-arena-blue hover:underline flex items-center gap-1"
                                    onClick={() => void copyText(uploadKey, text)}
                                  >
                                    <ClipboardDocumentIcon className="size-3.5" />
                                    {copiedKey === uploadKey
                                      ? "Kopiert!"
                                      : "Text kopieren"}
                                  </button>
                                </div>
                              </div>

                              {visibleTextKeys[uploadKey] && (
                                <div className="rounded-lg bg-arena-bg/60 border border-arena-border-light p-3.5 text-[15px] leading-relaxed text-gray-900 whitespace-pre-wrap">
                                  {text || (
                                    <span className="text-arena-muted italic">
                                      Kein Sprechertext hinterlegt.
                                    </span>
                                  )}
                                </div>
                              )}

                              <div className="flex flex-wrap items-center justify-between gap-3">
                                {audio ? (
                                  <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
                                    <audio
                                      controls
                                      preload="none"
                                      className="h-9 max-w-full"
                                      src={`/api/sprechervideo/media?key=${encodeURIComponent(
                                        audio.storageKey,
                                      )}`}
                                    />
                                    <span className="text-xs text-arena-muted truncate max-w-[220px]">
                                      {audio.fileName}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-xs text-arena-muted">
                                    Noch keine Aufnahme für Folie {slideNum}{" "}
                                    hochgeladen.
                                  </span>
                                )}

                                {canUpload && (
                                  <div className="flex items-center gap-2">
                                    <label className="btn text-xs py-1.5 px-3 flex items-center gap-1.5 cursor-pointer">
                                      <CloudArrowUpIcon className="size-4" />
                                      {isUploading
                                        ? "Lädt hoch…"
                                        : audio
                                          ? "Neu hochladen"
                                          : `Audio Folie ${slideNum} hochladen`}
                                      <input
                                        type="file"
                                        accept={SPRECHERVIDEO_AUDIO_ACCEPT}
                                        className="hidden"
                                        disabled={uploadingKey !== null}
                                        onChange={(e) => {
                                          const f = e.target.files?.[0];
                                          e.target.value = "";
                                          void handleAudioUpload(
                                            proj.id,
                                            slideNum,
                                            f,
                                          );
                                        }}
                                      />
                                    </label>
                                    {audio &&
                                      proj.status === "speaker_claimed" && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleDeleteAudio(
                                              proj.id,
                                              slideNum,
                                            )
                                          }
                                          className="p-1.5 rounded text-red-600 hover:bg-red-50"
                                          title="Aufnahme löschen"
                                        >
                                          <TrashIcon className="size-4" />
                                        </button>
                                      )}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
