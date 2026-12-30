"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ACCOUNT_CHANGED_EVENT,
  getStoredAccount,
  type LoggedInAccount,
} from "@/lib/client-account";
import SprecherSlideCanvasPreview from "@/app/social-media/sprechervideo/components/SprecherSlideCanvasPreview";
import {
  canEditSprechervideoInStudio,
  getMissingSprechervideoAudioSlides,
  hasReviewableSprechervideo,
  SPRECHERVIDEO_SLIDE_NUMBERS,
  SPRECHERVIDEO_SLIDE_TITLES,
  SPRECHERVIDEO_SPOKEN_SLIDES,
  SPRECHERVIDEO_STATUS_META,
  STANDARD_SPRECHERVIDEO_VARIANTS,
  type SprechervideoAspect,
  type SprechervideoProjectDTO,
  type SprechervideoRenderedVideo,
  type SprechervideoSlideNumber,
} from "@/lib/sprechervideo-types";
import {
  ArrowDownTrayIcon,
  ArrowPathIcon,
  CheckCircleIcon,
  CloudArrowUpIcon,
  FilmIcon,
  PlayIcon,
  TrashIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";

function fmtBytes(bytes?: number): string {
  if (!bytes) return "–";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fmtDur(sec?: number): string {
  if (!sec || sec <= 0) return "–";
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m > 0 ? `${m}:${String(s).padStart(2, "0")} min` : `${sec.toFixed(1)}s`;
}

export default function AdminSprechervideosPage() {
  const router = useRouter();
  const [account, setAccount] = useState<LoggedInAccount | null>(null);
  const [projects, setProjects] = useState<SprechervideoProjectDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<
    Record<string, "videos" | "details">
  >({});

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [customAspect, setCustomAspect] = useState<SprechervideoAspect>("9:16");
  const [customSlides, setCustomSlides] = useState<SprechervideoSlideNumber[]>([
    1, 2, 5,
  ]);
  const [customLabel, setCustomLabel] = useState("");

  const [previewSlide, setPreviewSlide] = useState<SprechervideoSlideNumber>(1);
  const [previewAspect, setPreviewAspect] = useState<SprechervideoAspect>("9:16");
  const [showInsta45Guide, setShowInsta45Guide] = useState(true);

  const [playingVideo, setPlayingVideo] = useState<{
    title: string;
    video: SprechervideoRenderedVideo;
  } | null>(null);

  useEffect(() => {
    const sync = () => setAccount(getStoredAccount());
    sync();
    window.addEventListener(ACCOUNT_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(ACCOUNT_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  useEffect(() => {
    if (
      account !== null &&
      account.role !== "SUPERADMIN" &&
      account.role !== "ADMIN"
    ) {
      router.push("/");
    }
  }, [account, router]);

  const loadProjects = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const params = new URLSearchParams({ scope: "all" });
        if (filter === "arena-released") params.set("arenaReleased", "1");
        else if (filter !== "all") params.set("status", filter);
        const res = await fetch(`/api/sprechervideo/projects?${params}`);
        const data = await res.json();
        if (data.success) {
          setProjects(data.projects);
        } else if (!silent) {
          setError(data.error || "Laden fehlgeschlagen.");
        }
      } catch {
        if (!silent) setError("Netzwerkfehler beim Laden.");
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [filter],
  );

  useEffect(() => {
    if (account?.role === "ADMIN" || account?.role === "SUPERADMIN") {
      void loadProjects();
    }
  }, [account, loadProjects]);

  useEffect(() => {
    const active = projects.some(
      (p) => p.status === "rendering" || p.status === "audio_ready",
    );
    if (!active) return;
    const id = setInterval(() => void loadProjects(true), 5000);
    return () => clearInterval(id);
  }, [projects, loadProjects]);

  function replaceProject(updated: SprechervideoProjectDTO) {
    setProjects((prev) =>
      prev.map((p) => (p.id === updated.id ? updated : p)),
    );
  }

  async function handleRenderStandard(projectId: string, variantKey?: string) {
    setBusyAction(`render-${projectId}-${variantKey || "all"}`);
    setError("");
    setMessage("");
    try {
      const res = await fetch(`/api/sprechervideo/projects/${projectId}/render`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          variantKey ? { mode: "standard", variantKey } : { mode: "standard" },
        ),
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.error || "Rendering konnte nicht gestartet werden.");
        return;
      }
      if (data.project) replaceProject(data.project);
      setMessage("Render-Auftrag in die Warteschlange gestellt.");
    } catch {
      setError("Netzwerkfehler.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRenderCustom(
    projectId: string,
    variant?: Pick<SprechervideoRenderedVideo, "aspect" | "slides" | "label">,
  ) {
    const targetSlides = variant?.slides ?? customSlides;
    if (targetSlides.length === 0) {
      setError("Bitte mindestens eine Folie auswählen.");
      return;
    }
    setBusyAction(`custom-${projectId}`);
    setError("");
    setMessage("");
    try {
      const res = await fetch(`/api/sprechervideo/projects/${projectId}/render`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "custom",
          aspect: variant?.aspect ?? customAspect,
          slides: targetSlides,
          label: variant?.label ?? customLabel,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.error || "Eigene Version konnte nicht gestartet werden.");
        return;
      }
      if (data.project) replaceProject(data.project);
      if (!variant) setCustomLabel("");
      setMessage("Eigene Video-Version wird gerendert.");
    } catch {
      setError("Netzwerkfehler.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAudioUpload(
    projectId: string,
    slide: SprechervideoSlideNumber,
    file: File | undefined,
  ) {
    if (!file) return;
    setBusyAction(`audio-${projectId}-${slide}`);
    setError("");
    setMessage("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(
        `/api/sprechervideo/sprecher/${projectId}/audio/${slide}`,
        { method: "POST", body: fd },
      );
      const data = await res.json();
      if (!data.success) {
        setError(data.error || "Audio-Upload fehlgeschlagen.");
        return;
      }
      if (data.project) replaceProject(data.project);
      setMessage(`Audio für Folie ${slide} aktualisiert.`);
    } catch {
      setError("Netzwerkfehler.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleMarkPublished(projectId: string) {
    setBusyAction(`pub-${projectId}`);
    setError("");
    try {
      const res = await fetch(`/api/sprechervideo/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "published" }),
      });
      const data = await res.json();
      if (data.success && data.project) {
        replaceProject(data.project);
        setMessage("Als veröffentlicht markiert.");
      } else {
        setError(data.error || "Status-Update fehlgeschlagen.");
      }
    } catch {
      setError("Netzwerkfehler.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDeleteProject(projectId: string) {
    if (
      !confirm(
        "Sprechervideo-Projekt inklusive aller Audios und Videos endgültig löschen?",
      )
    ) {
      return;
    }
    setBusyAction(`del-${projectId}`);
    setError("");
    try {
      const res = await fetch(`/api/sprechervideo/projects/${projectId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.error || "Löschen fehlgeschlagen.");
        return;
      }
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
      setMessage("Projekt gelöscht.");
    } catch {
      setError("Netzwerkfehler.");
    } finally {
      setBusyAction(null);
    }
  }

  function toggleCustomSlide(num: SprechervideoSlideNumber) {
    setCustomSlides((prev) =>
      prev.includes(num)
        ? prev.filter((s) => s !== num)
        : [...prev, num].sort((a, b) => a - b),
    );
  }

  if (!account || (account.role !== "ADMIN" && account.role !== "SUPERADMIN")) {
    return (
      <main className="top-centered-main">
        <section className="card text-center py-8">
          <p className="text-arena-muted m-0">Lade Admin-Studio…</p>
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
                <Link
                  href="/admin"
                  className="text-sm text-arena-link hover:underline"
                >
                  ← Admin-Dashboard
                </Link>
                <span className="text-xs rounded-full bg-arena-bg-light text-arena-blue border border-arena-border-light px-2.5 py-0.5 font-semibold">
                  Sprechervideo-Studio
                </span>
              </div>
              <h1 className="page-title mt-1 flex items-center gap-2">
                <FilmIcon className="size-7 text-arena-blue" />
                Sprechervideos Studio
              </h1>
              <p className="text-sm text-arena-muted mt-0.5 m-0">
                5-Folien-Sprechervorstellungen (16:9 &amp; 9:16 mit Instagram
                4:5-Safezone) verwalten und rendern.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <Link href="/social-media/sprechervideo" className="btn text-sm">
                + Neues Sprechervideo
              </Link>
              <Link href="/sprecher-vorstellungen" className="btn text-sm">
                Sprecher-Bereich
              </Link>
              <button
                type="button"
                onClick={() => void loadProjects()}
                className="btn flex items-center gap-1.5 text-sm"
              >
                <ArrowPathIcon className="size-4" />
                Aktualisieren
              </button>
            </div>
          </div>
        </section>

        {/* Status Filter */}
        <div className="flex flex-wrap gap-2">
          {[
            ["all", "Alle"],
            ["open_for_speaker", "Offen für Sprecher"],
            ["speaker_claimed", "Wird eingesprochen"],
            ["audio_ready", "Warteschlange"],
            ["rendering", "Wird gerendert"],
            ["rendered", "Videos fertig"],
            ["arena-released", "Für BuchArena freigegeben"],
            ["render_error", "Render-Fehler"],
            ["published", "Veröffentlicht"],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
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
          <div className="card-base text-center py-10 text-arena-muted">
            Lade Sprechervideo-Projekte…
          </div>
        ) : projects.length === 0 ? (
          <div className="card-base text-center py-10 text-arena-muted">
            Keine Sprechervideo-Projekte gefunden.
          </div>
        ) : (
          <div className="grid gap-4">
            {projects.map((proj) => {
              const isExpanded = expandedId === proj.id;
              const tab = activeTab[proj.id] || "videos";
              const canRender = canEditSprechervideoInStudio(proj.status);
              const meta =
                SPRECHERVIDEO_STATUS_META[proj.status] ??
                SPRECHERVIDEO_STATUS_META.draft;
              const missingAudio = getMissingSprechervideoAudioSlides(
                SPRECHERVIDEO_SPOKEN_SLIDES,
                proj.slideAudios,
              );
              const audioCount =
                SPRECHERVIDEO_SPOKEN_SLIDES.length - missingAudio.length;
              const readyCount = proj.renderedVideos.filter(
                (v) => v.status === "ready",
              ).length;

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
                          {audioCount}/5 Audios
                        </span>
                        <span className="text-xs rounded-full bg-arena-bg text-arena-blue px-2.5 py-0.5 font-semibold">
                          {readyCount} Videos bereit
                        </span>
                        {proj.arenaReleasedAt && (
                          <span className="text-xs rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 font-semibold">
                            Freigabe erteilt
                          </span>
                        )}
                      </div>
                      <p className="m-0 text-xs text-arena-muted">
                        Eingereicht von <strong>{proj.ownerUsername}</strong>
                        {proj.speakerUsername && (
                          <>
                            {" "}
                            · Sprecher:{" "}
                            <strong>
                              {proj.speakerDisplayName || proj.speakerUsername}
                            </strong>
                          </>
                        )}
                      </p>
                      {proj.renderError && (
                        <p className="m-0 text-xs text-red-600 font-medium">
                          Fehler: {proj.renderError}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {hasReviewableSprechervideo(proj) &&
                        proj.arenaReleasedAt && (
                          <button
                            type="button"
                            disabled={busyAction === `pub-${proj.id}`}
                            onClick={() => void handleMarkPublished(proj.id)}
                            className="btn text-xs"
                          >
                            Als veröffentlicht markieren
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId(isExpanded ? null : proj.id)
                        }
                        className="btn btn-primary text-sm"
                      >
                        {isExpanded ? "Schließen" : "Studio öffnen"}
                      </button>
                      <button
                        type="button"
                        disabled={busyAction === `del-${proj.id}`}
                        onClick={() => void handleDeleteProject(proj.id)}
                        className="p-2 rounded-lg text-red-600 hover:bg-red-50"
                        title="Projekt löschen"
                      >
                        <TrashIcon className="size-4" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-arena-border-light pt-4 grid gap-4">
                      <div className="flex flex-wrap gap-2">
                        {(
                          [
                            ["videos", "Videos (5 Versionen + Eigene)"],
                            ["details", "Folien, Sprechertexte & Audios"],
                          ] as const
                        ).map(([tKey, tLabel]) => (
                          <button
                            key={tKey}
                            type="button"
                            onClick={() =>
                              setActiveTab((prev) => ({
                                ...prev,
                                [proj.id]: tKey,
                              }))
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                              tab === tKey
                                ? "bg-arena-blue text-white border-arena-blue"
                                : "bg-white text-arena-blue border-arena-border hover:bg-arena-bg"
                            }`}
                          >
                            {tLabel}
                          </button>
                        ))}
                        <Link
                          href={`/social-media/sprechervideo?projekt=${proj.id}`}
                          className="btn text-xs"
                        >
                          Im Editor öffnen
                        </Link>
                      </div>

                      {tab === "videos" && (
                        <div className="grid gap-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="m-0 text-sm text-arena-muted">
                              Standard: 1× 16:9 Komplett und 4× 9:16-Varianten.
                            </p>
                            <button
                              type="button"
                              disabled={
                                !canRender ||
                                missingAudio.length > 0 ||
                                busyAction === `render-${proj.id}-all`
                              }
                              onClick={() => void handleRenderStandard(proj.id)}
                              className="btn text-xs flex items-center gap-1.5 disabled:opacity-40"
                            >
                              <ArrowPathIcon className="size-4" />
                              Alle 5 Standard-Videos neu rendern
                            </button>
                          </div>

                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {STANDARD_SPRECHERVIDEO_VARIANTS.map((spec) => {
                              const rendered = proj.renderedVideos.find(
                                (v) => v.variantKey === spec.key,
                              );
                              return (
                                <VariantCard
                                  key={spec.key}
                                  label={spec.label}
                                  aspect={spec.aspect}
                                  slides={spec.slides}
                                  rendered={rendered}
                                  canRender={
                                    canRender &&
                                    getMissingSprechervideoAudioSlides(
                                      spec.slides,
                                      proj.slideAudios,
                                    ).length === 0
                                  }
                                  busy={
                                    busyAction ===
                                    `render-${proj.id}-${spec.key}`
                                  }
                                  onRender={() =>
                                    void handleRenderStandard(proj.id, spec.key)
                                  }
                                  onPlay={(vid) =>
                                    setPlayingVideo({
                                      title: proj.slides.sprecherName,
                                      video: vid,
                                    })
                                  }
                                />
                              );
                            })}

                            {proj.renderedVideos
                              .filter(
                                (v) =>
                                  !STANDARD_SPRECHERVIDEO_VARIANTS.some(
                                    (s) => s.key === v.variantKey,
                                  ),
                              )
                              .map((customVid) => (
                                <VariantCard
                                  key={customVid.variantKey}
                                  label={customVid.label}
                                  aspect={customVid.aspect}
                                  slides={customVid.slides}
                                  rendered={customVid}
                                  canRender={
                                    canRender &&
                                    getMissingSprechervideoAudioSlides(
                                      customVid.slides,
                                      proj.slideAudios,
                                    ).length === 0
                                  }
                                  busy={busyAction === `custom-${proj.id}`}
                                  onRender={() =>
                                    void handleRenderCustom(proj.id, customVid)
                                  }
                                  onPlay={(vid) =>
                                    setPlayingVideo({
                                      title: proj.slides.sprecherName,
                                      video: vid,
                                    })
                                  }
                                />
                              ))}
                          </div>

                          <div className="rounded-xl border border-arena-border bg-arena-bg/50 p-4 grid gap-3">
                            <h3 className="font-sans text-sm font-bold text-arena-blue">
                              Eigene Folien-Kombination rendern
                            </h3>
                            <div className="flex flex-wrap items-center gap-4 text-xs">
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-arena-blue">
                                  Format:
                                </span>
                                {(["9:16", "16:9"] as const).map((a) => (
                                  <button
                                    key={a}
                                    type="button"
                                    onClick={() => setCustomAspect(a)}
                                    className={`px-2.5 py-1 rounded border font-semibold cursor-pointer ${
                                      customAspect === a
                                        ? "bg-arena-blue text-white border-arena-blue"
                                        : "bg-white text-arena-blue border-arena-border"
                                    }`}
                                  >
                                    {a}
                                  </button>
                                ))}
                              </div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-semibold text-arena-blue">
                                  Folien:
                                </span>
                                {SPRECHERVIDEO_SLIDE_NUMBERS.map((num) => (
                                  <button
                                    key={num}
                                    type="button"
                                    onClick={() => toggleCustomSlide(num)}
                                    className={`px-2 py-1 rounded border font-semibold cursor-pointer ${
                                      customSlides.includes(num)
                                        ? "bg-teal-700 text-white border-teal-700"
                                        : "bg-white text-arena-blue border-arena-border"
                                    }`}
                                  >
                                    F{num}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <input
                                type="text"
                                className="input-base text-xs flex-1 min-w-[200px]"
                                placeholder="Bezeichnung (optional)"
                                value={customLabel}
                                onChange={(e) => setCustomLabel(e.target.value)}
                              />
                              <button
                                type="button"
                                disabled={
                                  !canRender ||
                                  customSlides.length === 0 ||
                                  getMissingSprechervideoAudioSlides(
                                    customSlides,
                                    proj.slideAudios,
                                  ).length > 0 ||
                                  busyAction === `custom-${proj.id}`
                                }
                                onClick={() => void handleRenderCustom(proj.id)}
                                className="btn btn-primary text-xs"
                              >
                                Eigene Version rendern
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {tab === "details" && (
                        <div className="grid gap-4 lg:grid-cols-[1fr_340px] items-start">
                          <div className="grid gap-3">
                            {proj.status !== "draft" && (
                              <a
                                className="btn text-xs justify-self-start flex items-center gap-1.5"
                                href={`/api/sprechervideo/sprecher/${proj.id}/pdf`}
                              >
                                <ArrowDownTrayIcon className="size-4" />
                                Sprechertexte (PDF)
                              </a>
                            )}
                            {SPRECHERVIDEO_SLIDE_NUMBERS.map((slideNum) => {
                              const audio = proj.slideAudios[slideNum - 1];
                              return (
                                <div
                                  key={slideNum}
                                  className="rounded-lg border border-arena-border-light bg-white p-3 grid gap-2"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <strong className="text-sm text-arena-blue">
                                      Folie {slideNum}:{" "}
                                      {SPRECHERVIDEO_SLIDE_TITLES[slideNum]}
                                    </strong>
                                    <button
                                      type="button"
                                      className="text-xs text-arena-link hover:underline"
                                      onClick={() => setPreviewSlide(slideNum)}
                                    >
                                      In Vorschau zeigen
                                    </button>
                                  </div>
                                  <p className="m-0 text-xs text-gray-800 whitespace-pre-wrap">
                                    {proj.speakerTexts[slideNum - 1] || (
                                      <span className="italic text-arena-muted">
                                        Kein Sprechertext hinterlegt.
                                      </span>
                                    )}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-2">
                                    {audio && (
                                      <audio
                                        controls
                                        preload="none"
                                        className="h-8 max-w-full"
                                        src={`/api/sprechervideo/media?key=${encodeURIComponent(
                                          audio.storageKey,
                                        )}`}
                                      />
                                    )}
                                    {proj.status !== "draft" && (
                                      <label className="btn text-xs py-1 px-2.5 cursor-pointer flex items-center gap-1">
                                        <CloudArrowUpIcon className="size-3.5" />
                                        {audio
                                          ? "Audio ersetzen"
                                          : "Audio hochladen"}
                                        <input
                                          type="file"
                                          accept=".mp3,.wav,.m4a,.ogg,.aac,audio/*"
                                          className="sr-only"
                                          disabled={
                                            busyAction ===
                                            `audio-${proj.id}-${slideNum}`
                                          }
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
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          <div className="grid gap-2 sticky top-4">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <strong>Vorschau F{previewSlide}</strong>
                              <div className="flex gap-1">
                                {(["9:16", "16:9"] as const).map((a) => (
                                  <button
                                    key={a}
                                    type="button"
                                    onClick={() => setPreviewAspect(a)}
                                    className={`px-2 py-0.5 rounded border cursor-pointer ${
                                      previewAspect === a
                                        ? "bg-arena-blue text-white border-arena-blue"
                                        : "bg-white border-arena-border"
                                    }`}
                                  >
                                    {a}
                                  </button>
                                ))}
                              </div>
                            </div>
                            {previewAspect === "9:16" && (
                              <label className="flex items-center gap-1.5 text-xs text-arena-blue cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={showInsta45Guide}
                                  onChange={(e) =>
                                    setShowInsta45Guide(e.target.checked)
                                  }
                                />
                                Insta 4:5 Rahmen
                              </label>
                            )}
                            <SprecherSlideCanvasPreview
                              data={proj.slides}
                              slideNumber={previewSlide}
                              aspect={previewAspect}
                              showInsta45Guide={showInsta45Guide}
                              showTextFitNote
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>

      {playingVideo?.video.storageKey && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setPlayingVideo(null)}
        >
          <div
            className="w-full max-w-3xl rounded-xl bg-white p-4 grid gap-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <strong className="text-sm text-arena-blue">
                {playingVideo.title} – {playingVideo.video.label}
              </strong>
              <button
                type="button"
                className="p-1 rounded hover:bg-gray-100"
                onClick={() => setPlayingVideo(null)}
              >
                <XMarkIcon className="size-5" />
              </button>
            </div>
            <video
              controls
              autoPlay
              playsInline
              className="mx-auto max-h-[72vh] max-w-full rounded-lg bg-black"
              src={`/api/sprechervideo/media?key=${encodeURIComponent(
                playingVideo.video.storageKey,
              )}`}
            />
          </div>
        </div>
      )}
    </main>
  );
}

function VariantCard({
  label,
  aspect,
  slides,
  rendered,
  canRender,
  busy,
  onRender,
  onPlay,
}: {
  label: string;
  aspect: SprechervideoAspect;
  slides: SprechervideoSlideNumber[];
  rendered?: SprechervideoRenderedVideo;
  canRender: boolean;
  busy: boolean;
  onRender: () => void;
  onPlay: (video: SprechervideoRenderedVideo) => void;
}) {
  const status = rendered?.status;
  return (
    <div className="rounded-lg border border-arena-border-light bg-white p-3 grid gap-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <strong className="block text-xs text-arena-blue truncate">
            {label}
          </strong>
          <span className="text-[11px] text-arena-muted">
            {aspect} · F{slides.join(", F")}
          </span>
        </div>
        {status && (
          <span
            className={`shrink-0 text-[10px] rounded-full px-2 py-0.5 font-semibold ${
              status === "ready"
                ? "bg-emerald-50 text-emerald-700"
                : status === "failed"
                  ? "bg-red-50 text-red-700"
                  : status === "outdated"
                    ? "bg-amber-50 text-amber-800"
                    : "bg-arena-bg text-arena-blue"
            }`}
          >
            {status === "ready"
              ? "Fertig"
              : status === "rendering"
                ? "Rendert…"
                : status === "pending"
                  ? "Wartet"
                  : status === "outdated"
                    ? "Veraltet"
                    : "Fehler"}
          </span>
        )}
      </div>

      {rendered?.status === "ready" && (
        <p className="m-0 text-[11px] text-arena-muted">
          {fmtDur(rendered.durationSec)} · {fmtBytes(rendered.sizeBytes)}
        </p>
      )}
      {rendered?.error && (
        <p className="m-0 text-[11px] text-red-600 line-clamp-2">
          {rendered.error}
        </p>
      )}

      <div className="flex flex-wrap gap-1.5 mt-auto">
        {rendered?.status === "ready" && rendered.storageKey && (
          <>
            <button
              type="button"
              className="btn text-xs py-1 px-2 flex items-center gap-1"
              onClick={() => onPlay(rendered)}
            >
              <PlayIcon className="size-3.5" />
              Play
            </button>
            <a
              className="btn text-xs py-1 px-2 flex items-center gap-1"
              href={`/api/sprechervideo/media?key=${encodeURIComponent(
                rendered.storageKey,
              )}&download=1&name=${encodeURIComponent(
                rendered.fileName || "Sprechervorstellung.mp4",
              )}`}
            >
              <ArrowDownTrayIcon className="size-3.5" />
              MP4
            </a>
          </>
        )}
        <button
          type="button"
          className="btn text-xs py-1 px-2"
          disabled={!canRender || busy}
          onClick={onRender}
        >
          {busy ? "Startet…" : rendered ? "Neu rendern" : "Rendern"}
        </button>
      </div>
    </div>
  );
}
