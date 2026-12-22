"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ACCOUNT_CHANGED_EVENT,
  getStoredAccount,
  type LoggedInAccount,
} from "@/lib/client-account";
import SlideCanvasPreview from "@/app/social-media/buchvideo/components/SlideCanvasPreview";
import BuchvideoContentFields, { type BuchvideoContentDraft, type BuchvideoImageField } from "./BuchvideoContentFields";
import { compressBuchvideoImage } from "@/lib/buchvideo-client-image";
import { getChangedBuchvideoSlides } from "@/lib/buchvideo-validation";
import {
  BUCHVIDEO_AI_CAPTIONS_ENABLED,
  BUCHVIDEO_SPOKEN_SLIDES,
  canEditBuchvideoInStudio,
  getMissingBuchvideoAudioSlides,
  hasReviewableBuchvideo,
  PROJECT_STATUS_META,
  SLIDE_TITLES,
  STANDARD_VIDEO_VARIANTS,
  type BuchvideoAspect,
  type BuchvideoProjectDTO,
  type BuchvideoProjectStatus,
  type BuchvideoRenderedVideo,
  type BuchvideoSlideNumber,
} from "@/lib/buchvideo-types";
import {
  FilmIcon,
  SparklesIcon,
  ArrowDownTrayIcon,
  ArrowPathIcon,
  PlayIcon,
  TrashIcon,
  CheckCircleIcon,
  ClipboardDocumentIcon,
  MicrophoneIcon,
  CloudArrowUpIcon,
  XMarkIcon,
  PencilSquareIcon,
} from "@heroicons/react/24/outline";

const SLIDE_NUMBERS: BuchvideoSlideNumber[] = [1, 2, 3, 4, 5];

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

export default function AdminBuchvideosPage() {
  const router = useRouter();
  const [account, setAccount] = useState<LoggedInAccount | null>(null);
  const [projects, setProjects] = useState<BuchvideoProjectDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<
    Record<string, "videos" | "caption" | "details">
  >({});
  const [contentDrafts, setContentDrafts] = useState<Record<string, BuchvideoContentDraft>>({});
  const [contentError, setContentError] = useState("");

  const [captionDrafts, setCaptionDrafts] = useState<Record<string, string>>({});
  const [showPrompt, setShowPrompt] = useState<Record<string, boolean>>({});
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Custom variant builder state per project
  const [customAspect, setCustomAspect] = useState<BuchvideoAspect>("9:16");
  const [customSlides, setCustomSlides] = useState<BuchvideoSlideNumber[]>([
    1, 3, 5,
  ]);
  const [customLabel, setCustomLabel] = useState("");

  // Preview slide & inline video modal
  const [previewSlide, setPreviewSlide] = useState<BuchvideoSlideNumber>(1);
  const [previewAspect, setPreviewAspect] = useState<BuchvideoAspect>("16:9");
  const [playingVideo, setPlayingVideo] = useState<{
    title: string;
    video: BuchvideoRenderedVideo;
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
        const res = await fetch(`/api/buchvideo/projects?${params}`);
        const data = await res.json();
        if (data.success) {
          setProjects(data.projects);
          if (BUCHVIDEO_AI_CAPTIONS_ENABLED) {
            setCaptionDrafts((prev) => {
              const next = { ...prev };
              for (const p of data.projects as BuchvideoProjectDTO[]) {
                if (next[p.id] === undefined && p.caption?.text) {
                  next[p.id] = p.caption.text;
                }
              }
              return next;
            });
          }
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
      loadProjects();
    }
  }, [account, loadProjects]);

  // Auto-poll while any project is rendering or queued
  useEffect(() => {
    const hasActiveRender = projects.some(
      (p) => p.status === "rendering" || p.status === "audio_ready",
    );
    if (!hasActiveRender) return;
    const id = setInterval(() => {
      void loadProjects(true);
    }, 5000);
    return () => clearInterval(id);
  }, [projects, loadProjects]);

  function replaceProject(updated: BuchvideoProjectDTO) {
    setProjects((prev) =>
      prev.map((p) => (p.id === updated.id ? updated : p)),
    );
  }

  function startContentEdit(project: BuchvideoProjectDTO) {
    setContentError("");
    setContentDrafts((drafts) => ({
      ...drafts,
      [project.id]: drafts[project.id] ?? {
        slides: project.slides,
        speakerTexts: project.speakerTexts,
        updatedAt: project.updatedAt,
      },
    }));
    setActiveTab((tabs) => ({ ...tabs, [project.id]: "details" }));
  }

  function updateContentDraft(id: string, patch: Partial<BuchvideoContentDraft>) {
    setContentDrafts((drafts) => (drafts[id] ? { ...drafts, [id]: { ...drafts[id], ...patch } } : drafts));
  }

  function closeContentEdit(id: string) {
    setContentError("");
    setContentDrafts((drafts) => {
      const next = { ...drafts };
      delete next[id];
      return next;
    });
  }

  async function handleContentImage(id: string, field: BuchvideoImageField, file: File) {
    setBusyAction(`content-image-${id}`);
    setContentError("");
    try {
      const image = await compressBuchvideoImage(file);
      setContentDrafts((drafts) => {
        const draft = drafts[id];
        return draft ? { ...drafts, [id]: { ...draft, slides: { ...draft.slides, [field]: image } } } : drafts;
      });
    } catch {
      setContentError("Das Bild konnte nicht geladen werden.");
    } finally {
      setBusyAction(null);
    }
  }

  async function saveContent(project: BuchvideoProjectDTO, draft: BuchvideoContentDraft) {
    setBusyAction(`content-save-${project.id}`);
    setContentError("");
    setMessage("");
    try {
      const response = await fetch(`/api/buchvideo/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...draft,
          editContent: true,
          slides: { ...draft.slides, coverImg: draft.slides.coverImg ?? null, autorImg: draft.slides.autorImg ?? null },
        }),
      });
      const data = await response.json() as { project?: BuchvideoProjectDTO; error?: string };
      if (!response.ok || !data.project) {
        setContentError(data.error ?? "Die Inhalte konnten nicht gespeichert werden.");
        return;
      }
      replaceProject(data.project);
      closeContentEdit(project.id);
      const needsRender = data.project.renderedVideos.some((video) => video.status === "outdated");
      setMessage(needsRender ? "Inhalte gespeichert. Betroffene Videos sind zum Neurendern markiert." : "Inhalte gespeichert.");
    } catch {
      setContentError("Netzwerkfehler beim Speichern.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRenderStandard(projectId: string, variantKey?: string) {
    setBusyAction(`render-${projectId}-${variantKey || "all"}`);
    setError("");
    setMessage("");
    try {
      const res = await fetch(`/api/buchvideo/projects/${projectId}/render`, {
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
    variant?: Pick<BuchvideoRenderedVideo, "aspect" | "slides" | "label">,
  ) {
    const slides = variant?.slides ?? customSlides;
    if (slides.length === 0) {
      setError("Bitte mindestens eine Folie auswählen.");
      return;
    }
    setBusyAction(`custom-${projectId}`);
    setError("");
    setMessage("");
    try {
      const res = await fetch(`/api/buchvideo/projects/${projectId}/render`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "custom",
          aspect: variant?.aspect ?? customAspect,
          slides,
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

  async function handleGenerateCaption(projectId: string) {
    setBusyAction(`cap-gen-${projectId}`);
    setError("");
    setMessage("");
    try {
      const res = await fetch(`/api/buchvideo/projects/${projectId}/caption`, {
        method: "POST",
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.error || "Caption-Generierung fehlgeschlagen.");
        return;
      }
      if (data.project) {
        replaceProject(data.project);
        setCaptionDrafts((prev) => ({
          ...prev,
          [projectId]: data.project.caption?.text || "",
        }));
      }
      setMessage("Caption erstellt.");
    } catch {
      setError("Netzwerkfehler.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveCaption(projectId: string) {
    setBusyAction(`cap-save-${projectId}`);
    setError("");
    setMessage("");
    try {
      const res = await fetch(`/api/buchvideo/projects/${projectId}/caption`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: captionDrafts[projectId] || "" }),
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.error || "Speichern fehlgeschlagen.");
        return;
      }
      if (data.project) replaceProject(data.project);
      setMessage("Caption gespeichert.");
    } catch {
      setError("Netzwerkfehler.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAdminAudioUpload(
    projectId: string,
    slide: BuchvideoSlideNumber,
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
        `/api/buchvideo/sprecher/${projectId}/audio/${slide}`,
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

  async function handleSetStatus(
    projectId: string,
    status: BuchvideoProjectStatus,
  ) {
    setBusyAction(`status-${projectId}`);
    setError("");
    try {
      const res = await fetch(`/api/buchvideo/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (data.success && data.project) {
        replaceProject(data.project);
        setMessage("Status aktualisiert.");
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
        "Projekt inklusive aller Audios und gerenderter Videos endgültig löschen?",
      )
    ) {
      return;
    }
    setBusyAction(`del-${projectId}`);
    setError("");
    try {
      const res = await fetch(`/api/buchvideo/projects/${projectId}`, {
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

  async function copyCaption(projectId: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(projectId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore
    }
  }

  function toggleCustomSlide(num: BuchvideoSlideNumber) {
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
              <span className="text-xs rounded-full bg-arena-bg text-arena-blue border border-arena-border-light px-2.5 py-0.5 font-semibold">
                Buchvideo-Studio
              </span>
            </div>
            <h1 className="page-title mt-1 flex items-center gap-2">
              <FilmIcon className="size-7 text-arena-blue" />
              Buchvideos Studio
            </h1>
            <p className="text-sm text-arena-muted mt-0.5 m-0">
              Automatisch erstellte Videos in 16:9 und 9:16 verwalten und eigene
              Folien-Kombinationen rendern.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Link href="/social-media/buchvideo" className="btn text-sm">
              + Neues Projekt
            </Link>
            <button
              type="button"
              onClick={() => loadProjects()}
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
            Lade Projekte…
          </div>
        ) : projects.length === 0 ? (
          <div className="card-base text-center py-10 text-arena-muted">
            Keine Buchvideo-Projekte gefunden.
          </div>
        ) : (
          <div className="grid gap-4">
            {projects.map((proj) => {
              const isExpanded = expandedId === proj.id;
              const tab = activeTab[proj.id] || "videos";
              const draft = contentDrafts[proj.id];
              const canEdit = canEditBuchvideoInStudio(proj.status);
              const canRender = canEdit && !draft;
              const changed = Boolean(draft && (getChangedBuchvideoSlides(proj.slides, draft.slides).length > 0
                || draft.speakerTexts.some((text, index) => text !== proj.speakerTexts[index])));
              const needsRender = proj.renderedVideos.some((video) => video.status === "outdated");
              const meta =
                PROJECT_STATUS_META[proj.status] ?? PROJECT_STATUS_META.draft;
              const missingAudio = getMissingBuchvideoAudioSlides(BUCHVIDEO_SPOKEN_SLIDES, proj.slideAudios);
              const audioCount = BUCHVIDEO_SPOKEN_SLIDES.length - missingAudio.length;
              const readyCount = proj.renderedVideos.filter(
                (v) => v.status === "ready",
              ).length;

              return (
                <section
                  key={proj.id}
                  className="card-base grid gap-4 border border-arena-border-light"
                >
                  {/* Summary Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 grid gap-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="font-sans text-lg font-bold text-arena-blue">
                          {proj.slides.buchtitel}
                        </h2>
                        <span
                          className={`text-xs rounded-full px-2.5 py-0.5 font-semibold ${meta.badgeClass}`}
                        >
                          {proj.status === "rendered" && needsRender ? "Inhalte geändert" : meta.label}
                        </span>
                        <span className="text-xs rounded-full bg-arena-bg text-arena-blue px-2.5 py-0.5 font-semibold">
                          {audioCount}/{BUCHVIDEO_SPOKEN_SLIDES.length} Audios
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
                      <p className="text-xs text-arena-muted">
                        Autor: <strong>{proj.slides.autorName}</strong> ·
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
                        <p className="text-xs text-red-600 font-medium">
                          Fehler: {proj.renderError}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {hasReviewableBuchvideo(proj) && proj.arenaReleasedAt && (
                        <button
                          type="button"
                          disabled={busyAction === `status-${proj.id}`}
                          onClick={() => handleSetStatus(proj.id, "published")}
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
                        onClick={() => handleDeleteProject(proj.id)}
                        className="p-2 rounded-lg text-red-600 hover:bg-red-50"
                        title="Projekt löschen"
                      >
                        <TrashIcon className="size-4" />
                      </button>
                    </div>
                  </div>

                  {/* Expanded Studio */}
                  {isExpanded && (
                    <div className="border-t border-arena-border-light pt-4 grid gap-4">
                      {/* Tabs */}
                      <div className="flex flex-wrap gap-2">
                        {(
                          [
                            ["videos", "Videos (5 Versionen + Eigene)"],
                            ["caption", "KI-Caption"],
                            ["details", "Folien, Sprechertexte & Audios"],
                          ] as const
                        ).filter(([key]) => key !== "caption" || BUCHVIDEO_AI_CAPTIONS_ENABLED).map(([tKey, tLabel]) => (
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
                        {canEdit && !draft && (
                          <button type="button" className="btn btn-primary text-xs" disabled={Boolean(busyAction)} onClick={() => startContentEdit(proj)}>
                            <PencilSquareIcon className="size-4" aria-hidden="true" /> Inhalte bearbeiten
                          </button>
                        )}
                      </div>

                      {/* TAB 1: VIDEOS */}
                      {tab === "videos" && (
                        <div className="grid gap-4">
                          {draft && <p className="text-sm text-arena-muted">Speichere oder verwirf deine Inhaltsänderungen unter „Folien, Sprechertexte &amp; Audios“, bevor du neu renderst.</p>}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm text-arena-muted">
                              Standardmäßig werden automatisch 1× 16:9 und 4×
                              9:16-Versionen gerendert, sobald alle 4 Audios
                              vorliegen.
                            </p>
                            <button
                              type="button"
                              disabled={
                                !canRender || missingAudio.length > 0 ||
                                busyAction === `render-${proj.id}-all`
                              }
                              onClick={() => handleRenderStandard(proj.id)}
                              className="btn text-xs flex items-center gap-1.5 disabled:opacity-40"
                            >
                              <ArrowPathIcon className="size-4" />
                              Alle 5 Standard-Videos neu rendern
                            </button>
                          </div>

                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {STANDARD_VIDEO_VARIANTS.map((spec) => {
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
                                  canRender={canRender && getMissingBuchvideoAudioSlides(spec.slides, proj.slideAudios).length === 0}
                                  busy={
                                    busyAction ===
                                    `render-${proj.id}-${spec.key}`
                                  }
                                  onRender={() =>
                                    handleRenderStandard(proj.id, spec.key)
                                  }
                                  onPlay={(vid) =>
                                    setPlayingVideo({
                                      title: proj.slides.buchtitel,
                                      video: vid,
                                    })
                                  }
                                />
                              );
                            })}

                            {/* Any custom variants already rendered */}
                            {proj.renderedVideos
                              .filter(
                                (v) =>
                                  !STANDARD_VIDEO_VARIANTS.some(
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
                                  canRender={canRender && getMissingBuchvideoAudioSlides(customVid.slides, proj.slideAudios).length === 0}
                                  busy={busyAction === `custom-${proj.id}`}
                                  onRender={() =>
                                    handleRenderCustom(proj.id, customVid)
                                  }
                                  onPlay={(vid) =>
                                    setPlayingVideo({
                                      title: proj.slides.buchtitel,
                                      video: vid,
                                    })
                                  }
                                />
                              ))}
                          </div>

                          {/* Custom slide-subset render box */}
                          <div className="rounded-xl border border-arena-border bg-arena-bg/50 p-4 grid gap-3">
                            <h3 className="font-sans text-sm font-bold text-arena-blue">
                              Eigene Folien-Kombination rendern
                            </h3>
                            <div className="flex flex-wrap items-center gap-4">
                              <div className="flex items-center gap-2 text-xs">
                                <span className="font-semibold text-arena-blue">
                                  Format:
                                </span>
                                {(["9:16", "16:9"] as const).map((a) => (
                                  <button
                                    key={a}
                                    type="button"
                                    onClick={() => setCustomAspect(a)}
                                    className={`px-2.5 py-1 rounded border cursor-pointer font-semibold ${
                                      customAspect === a
                                        ? "bg-arena-blue text-white border-arena-blue"
                                        : "bg-white text-arena-blue border-arena-border"
                                    }`}
                                  >
                                    {a}
                                  </button>
                                ))}
                              </div>

                              <div className="flex items-center gap-2 flex-wrap text-xs">
                                <span className="font-semibold text-arena-blue">
                                  Folien:
                                </span>
                                {SLIDE_NUMBERS.map((n) => (
                                  <label
                                    key={n}
                                    className="inline-flex items-center gap-1 cursor-pointer bg-white border border-arena-border rounded px-2 py-1"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={customSlides.includes(n)}
                                      onChange={() => toggleCustomSlide(n)}
                                    />
                                    <span>Folie {n}</span>
                                  </label>
                                ))}
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                className="input-base text-xs flex-1 min-w-[200px]"
                                placeholder="Optionaler Name (z. B. 9:16 Teaser Kurz)"
                                value={customLabel}
                                onChange={(e) => setCustomLabel(e.target.value)}
                              />
                              <button
                                type="button"
                                disabled={
                                  !canRender || busyAction === `custom-${proj.id}` ||
                                  customSlides.length === 0 ||
                                  getMissingBuchvideoAudioSlides(customSlides, proj.slideAudios).length > 0
                                }
                                onClick={() => handleRenderCustom(proj.id)}
                                className="btn btn-primary text-xs"
                              >
                                {busyAction === `custom-${proj.id}`
                                  ? "Startet…"
                                  : "Eigene Version rendern"}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* TAB 2: AI CAPTION */}
                      {BUCHVIDEO_AI_CAPTIONS_ENABLED && tab === "caption" && (
                        <div className="grid gap-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="font-sans text-sm font-bold text-arena-blue flex items-center gap-1.5">
                                <SparklesIcon className="size-4" />
                                Social-Media-Caption
                              </h3>
                              {proj.caption && (
                                <span
                                  className={`text-[11px] rounded-full px-2 py-0.5 font-semibold ${
                                    proj.caption.aiConnected
                                      ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                      : "bg-arena-bg text-arena-blue border border-arena-border-light"
                                  }`}
                                >
                                  {proj.caption.aiConnected
                                    ? `KI aktiv (${proj.caption.provider})`
                                    : "Vorlagen-Entwurf (KI-Anbindung vorbereitet)"}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 flex-wrap">
                              <button
                                type="button"
                                disabled={busyAction === `cap-gen-${proj.id}`}
                                onClick={() => handleGenerateCaption(proj.id)}
                                className="btn btn-primary text-xs flex items-center gap-1.5"
                              >
                                <SparklesIcon className="size-4" />
                                {busyAction === `cap-gen-${proj.id}`
                                  ? "Erstellt…"
                                  : "Caption mit KI erstellen"}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  copyCaption(
                                    proj.id,
                                    captionDrafts[proj.id] ||
                                      proj.caption?.text ||
                                      "",
                                  )
                                }
                                className="btn text-xs flex items-center gap-1"
                              >
                                <ClipboardDocumentIcon className="size-4" />
                                {copiedId === proj.id
                                  ? "Kopiert!"
                                  : "Kopieren"}
                              </button>
                              <button
                                type="button"
                                disabled={busyAction === `cap-save-${proj.id}`}
                                onClick={() => handleSaveCaption(proj.id)}
                                className="btn text-xs"
                              >
                                Speichern
                              </button>
                            </div>
                          </div>

                          <textarea
                            rows={10}
                            className="input-base w-full text-sm"
                            placeholder="Hier entsteht die Social-Media-Caption..."
                            value={
                              captionDrafts[proj.id] ??
                              proj.caption?.text ??
                              ""
                            }
                            onChange={(e) =>
                              setCaptionDrafts((prev) => ({
                                ...prev,
                                [proj.id]: e.target.value,
                              }))
                            }
                          />

                          {proj.caption?.promptPreview && (
                            <div>
                              <button
                                type="button"
                                className="text-xs text-arena-link hover:underline"
                                onClick={() =>
                                  setShowPrompt((prev) => ({
                                    ...prev,
                                    [proj.id]: !prev[proj.id],
                                  }))
                                }
                              >
                                {showPrompt[proj.id]
                                  ? "Vorbereiteten KI-Prompt ausblenden"
                                  : "Vorbereiteten KI-Prompt anzeigen"}
                              </button>
                              {showPrompt[proj.id] && (
                                <pre className="mt-2 rounded-lg bg-gray-900 text-gray-100 p-3 text-xs whitespace-pre-wrap overflow-x-auto">
                                  {proj.caption.promptPreview}
                                </pre>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {/* TAB 3: SLIDES, TEXTS & AUDIOS */}
                      {tab === "details" && (
                        <div className="grid gap-5 lg:grid-cols-2 items-start">
                          <div className="grid gap-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex gap-1">
                                {SLIDE_NUMBERS.map((n) => (
                                  <button
                                    key={n}
                                    type="button"
                                    onClick={() => setPreviewSlide(n)}
                                    className={`px-2.5 py-1 rounded text-xs font-semibold border cursor-pointer ${
                                      previewSlide === n
                                        ? "bg-arena-blue text-white border-arena-blue"
                                        : "bg-white text-arena-blue border-arena-border"
                                    }`}
                                  >
                                    F{n}
                                  </button>
                                ))}
                              </div>
                              <div className="flex gap-1">
                                {(["16:9", "9:16"] as const).map((a) => (
                                  <button
                                    key={a}
                                    type="button"
                                    onClick={() => setPreviewAspect(a)}
                                    className={`px-2 py-1 rounded text-xs font-semibold border cursor-pointer ${
                                      previewAspect === a
                                        ? "bg-arena-blue text-white border-arena-blue"
                                        : "bg-white text-arena-blue border-arena-border"
                                    }`}
                                  >
                                    {a}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <div
                              className={
                                previewAspect === "9:16"
                                  ? "max-w-[280px] mx-auto w-full"
                                  : "w-full"
                              }
                            >
                              <SlideCanvasPreview
                                data={draft?.slides ?? proj.slides}
                                slideNumber={previewSlide}
                                aspect={previewAspect}
                                showTextFitNote={Boolean(draft)}
                              />
                            </div>
                          </div>

                          <div className="grid gap-3">
                            {draft ? (
                              <form className="grid gap-4" onSubmit={(event) => {
                                event.preventDefault();
                                if (changed && canEdit && !busyAction) void saveContent(proj, draft);
                              }}>
                                <BuchvideoContentFields draft={draft} project={proj} slide={previewSlide}
                                  disabled={!canEdit || Boolean(busyAction)}
                                  onChange={(patch) => updateContentDraft(proj.id, patch)}
                                  onImage={(field, file) => void handleContentImage(proj.id, field, file)} />
                                {proj.arenaReleasedAt && (
                                  <p className="text-xs text-arena-muted">Wenn du bereits freigegebene Folien änderst, müssen die neuen Videos erneut freigegeben werden.</p>
                                )}
                                {contentError && <p role="alert" className="text-sm text-red-700">{contentError}</p>}
                                <div className="flex flex-wrap gap-2">
                                  <button type="submit" className="btn btn-primary text-sm" disabled={!changed || !canEdit || Boolean(busyAction)}>
                                    {busyAction === `content-save-${proj.id}` ? "Speichert…" : "Änderungen speichern"}
                                  </button>
                                  <button type="button" className="btn text-sm" disabled={Boolean(busyAction)} onClick={() => closeContentEdit(proj.id)}>
                                    Abbrechen
                                  </button>
                                </div>
                              </form>
                            ) : <>
                            {BUCHVIDEO_SPOKEN_SLIDES.map((n) => {
                              const audio = proj.slideAudios[n - 1];
                              const text = proj.speakerTexts[n - 1] || "";
                              return (
                                <div
                                  key={n}
                                  className="rounded-lg border border-arena-border-light bg-white p-3 grid gap-2"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <strong className="text-xs text-arena-blue flex items-center gap-1.5">
                                      <MicrophoneIcon className="size-3.5" />
                                      Folie {n}: {SLIDE_TITLES[n]}
                                    </strong>
                                    <label className="text-xs text-arena-link hover:underline cursor-pointer flex items-center gap-1">
                                      <CloudArrowUpIcon className="size-3.5" />
                                      {busyAction === `audio-${proj.id}-${n}`
                                        ? "Lädt…"
                                        : audio
                                          ? "Ersetzen"
                                          : "Audio hochladen"}
                                      <input
                                        type="file"
                                        accept=".mp3,.wav,.m4a,.ogg,.aac,audio/*"
                                        className="hidden"
                                        onChange={(e) => {
                                          const f = e.target.files?.[0];
                                          e.target.value = "";
                                          void handleAdminAudioUpload(
                                            proj.id,
                                            n,
                                            f,
                                          );
                                        }}
                                      />
                                    </label>
                                  </div>
                                  <p className="text-xs text-arena-text whitespace-pre-wrap bg-arena-bg/60 rounded p-2">
                                    {text || "–"}
                                  </p>
                                  {audio ? (
                                    <div className="flex items-center gap-2">
                                      <audio
                                        controls
                                        preload="none"
                                        className="h-8 flex-1"
                                        src={`/api/buchvideo/media?key=${encodeURIComponent(audio.storageKey)}`}
                                      />
                                      <span className="text-[11px] text-arena-muted shrink-0">
                                        {fmtDur(audio.durationSec)}
                                      </span>
                                    </div>
                                  ) : (
                                    <span className="text-[11px] text-red-600">
                                      Audio fehlt noch
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                            <p className="text-xs text-arena-muted">Folie 5 bleibt stumm.</p>
                            </>}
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

      {/* Video Player Modal */}
      {playingVideo && playingVideo.video.storageKey && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-3xl rounded-xl bg-white p-4 grid gap-3 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-sans font-bold text-arena-blue">
                  {playingVideo.title} – {playingVideo.video.label}
                </h3>
                <p className="text-xs text-arena-muted">
                  {fmtDur(playingVideo.video.durationSec)} ·{" "}
                  {fmtBytes(playingVideo.video.sizeBytes)}
                </p>
              </div>
              <button
                type="button"
                className="p-1.5 rounded-lg hover:bg-arena-bg"
                onClick={() => setPlayingVideo(null)}
              >
                <XMarkIcon className="size-5" />
              </button>
            </div>

            <video
              controls
              autoPlay
              className="w-full max-h-[70vh] rounded-lg bg-black"
              src={`/api/buchvideo/media?key=${encodeURIComponent(playingVideo.video.storageKey)}`}
            />

            <div className="flex justify-end">
              <a
                href={`/api/buchvideo/media?key=${encodeURIComponent(playingVideo.video.storageKey)}&download=1&name=${encodeURIComponent(playingVideo.video.fileName || "buchvideo.mp4")}`}
                className="btn btn-primary text-sm flex items-center gap-1.5"
              >
                <ArrowDownTrayIcon className="size-4" />
                MP4 herunterladen
              </a>
            </div>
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
  aspect: BuchvideoAspect;
  slides: BuchvideoSlideNumber[];
  rendered?: BuchvideoRenderedVideo;
  canRender: boolean;
  busy: boolean;
  onRender: () => void;
  onPlay: (v: BuchvideoRenderedVideo) => void;
}) {
  const status = rendered?.status;
  const badgeMap: Record<string, { text: string; cls: string }> = {
    pending: { text: "Warteschlange", cls: "bg-arena-bg text-arena-blue border border-arena-border-light" },
    rendering: { text: "Rendert…", cls: "bg-arena-bg text-arena-blue border border-arena-border" },
    ready: { text: "Fertig", cls: "bg-emerald-50 text-emerald-800 border border-emerald-200" },
    failed: { text: "Fehler", cls: "bg-red-50 text-red-700 border border-red-200" },
    outdated: { text: "Neu rendern nötig", cls: "bg-arena-bg text-arena-blue border border-arena-border" },
  };
  const badge = status ? badgeMap[status] : null;

  return (
    <div className="rounded-xl border border-arena-border-light bg-white p-3.5 grid gap-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-bold text-sm text-arena-blue">{label}</p>
          <p className="text-xs text-arena-muted">
            Format {aspect} · Folien {slides.join(", ")}
          </p>
        </div>
        {badge ? (
          <span
            className={`text-[11px] rounded-full px-2 py-0.5 font-semibold shrink-0 ${badge.cls}`}
          >
            {badge.text}
          </span>
        ) : (
          <span className="text-[11px] rounded-full px-2 py-0.5 font-semibold bg-gray-100 text-gray-600 shrink-0">
            Offen
          </span>
        )}
      </div>

      {rendered?.status === "ready" && rendered.storageKey && (
        <p className="text-xs text-arena-muted">
          Dauer: {fmtDur(rendered.durationSec)} · Größe:{" "}
          {fmtBytes(rendered.sizeBytes)}
        </p>
      )}
      {rendered?.error && (
        <p className="text-xs text-red-600 line-clamp-2">{rendered.error}</p>
      )}

      <div className="flex items-center gap-1.5 flex-wrap pt-1">
        {rendered?.status === "ready" && rendered.storageKey && (
          <>
            <button
              type="button"
              onClick={() => onPlay(rendered)}
              className="btn btn-primary text-xs py-1 px-2.5 flex items-center gap-1"
            >
              <PlayIcon className="size-3.5" />
              Abspielen
            </button>
            <a
              href={`/api/buchvideo/media?key=${encodeURIComponent(rendered.storageKey)}&download=1&name=${encodeURIComponent(rendered.fileName || "buchvideo.mp4")}`}
              className="btn text-xs py-1 px-2.5 flex items-center gap-1"
            >
              <ArrowDownTrayIcon className="size-3.5" />
              MP4
            </a>
          </>
        )}
        <button
          type="button"
          disabled={!canRender || busy}
          onClick={onRender}
          className="btn text-xs py-1 px-2.5 flex items-center gap-1 disabled:opacity-40"
        >
          <ArrowPathIcon className="size-3.5" />
          {rendered ? "Neu rendern" : "Rendern"}
        </button>
      </div>
    </div>
  );
}
