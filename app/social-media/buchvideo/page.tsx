"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  ACCOUNT_CHANGED_EVENT,
  getStoredAccount,
  type LoggedInAccount,
} from "@/lib/client-account";
import GenrePicker from "@/app/components/genre-picker";
import SlideCanvasPreview from "./components/SlideCanvasPreview";
import {
  createEmptySlideData,
  PROJECT_STATUS_META,
  SLIDE_TITLES,
  type BuchvideoAspect,
  type BuchvideoProjectDTO,
  type BuchvideoSlideData,
  type BuchvideoSlideNumber,
} from "@/lib/buchvideo-types";
import {
  PhotoIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloudArrowUpIcon,
  FolderOpenIcon,
  PaperAirplaneIcon,
  CheckCircleIcon,
  PlusIcon,
  TrashIcon,
  FilmIcon,
  MicrophoneIcon,
  SparklesIcon,
} from "@heroicons/react/24/outline";

function compressImage(
  file: File,
  maxDim = 1200,
  quality = 0.85,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas nicht verfügbar"));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Bild konnte nicht geladen werden"));
    };
    img.src = url;
  });
}

function wordCount(text: string): number {
  const clean = text.trim();
  return clean ? clean.split(/\s+/).length : 0;
}

const SLIDE_NUMBERS: BuchvideoSlideNumber[] = [1, 2, 3, 4, 5];

export default function BuchvideoEditorPage() {
  const [account, setAccount] = useState<LoggedInAccount | null>(null);
  const [accountLoaded, setAccountLoaded] = useState(false);

  const [slides, setSlides] = useState<BuchvideoSlideData>(
    createEmptySlideData,
  );
  const [speakerTexts, setSpeakerTexts] = useState<
    [string, string, string, string, string]
  >(["", "", "", "", ""]);
  const [authorInstagram, setAuthorInstagram] = useState("");
  const [notes, setNotes] = useState("");

  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectStatus, setProjectStatus] = useState<string>("draft");
  const [myProjects, setMyProjects] = useState<BuchvideoProjectDTO[]>([]);
  const [showProjects, setShowProjects] = useState(false);

  const [step, setStep] = useState<BuchvideoSlideNumber>(1);
  const [previewAspect, setPreviewAspect] = useState<BuchvideoAspect>("16:9");

  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [generatingCaption, setGeneratingCaption] = useState(false);
  const [captionText, setCaptionText] = useState("");
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [submittedBanner, setSubmittedBanner] = useState(false);

  const coverRef = useRef<HTMLInputElement>(null);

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
      const res = await fetch("/api/buchvideo/projects");
      const data = await res.json();
      if (data.success) setMyProjects(data.projects);
    } catch {
      // ignore
    }
  }, []);

  const isAdmin =
    account?.role === "ADMIN" || account?.role === "SUPERADMIN";

  useEffect(() => {
    if (isAdmin) loadProjects();
  }, [isAdmin, loadProjects]);

  function setField<K extends keyof BuchvideoSlideData>(
    key: K,
    val: BuchvideoSlideData[K],
  ) {
    setSlides((prev) => ({ ...prev, [key]: val }));
  }

  function setBullet(idx: number, val: string) {
    setSlides((prev) => {
      const next: [string, string, string, string] = [...prev.zusammenfassung];
      next[idx] = val;
      return { ...prev, zusammenfassung: next };
    });
  }

  function setSpeakerText(slideIdx: number, val: string) {
    setSpeakerTexts((prev) => {
      const next: [string, string, string, string, string] = [...prev];
      next[slideIdx] = val;
      return next;
    });
  }

  function handleResetNew() {
    setProjectId(null);
    setProjectStatus("draft");
    setSlides(createEmptySlideData());
    setSpeakerTexts(["", "", "", "", ""]);
    setAuthorInstagram("");
    setNotes("");
    setCaptionText("");
    setSubmittedBanner(false);
    setError("");
    setSuccessMsg("");
    setStep(1);
  }

  function loadProjectIntoForm(p: BuchvideoProjectDTO) {
    setProjectId(p.id);
    setProjectStatus(p.status);
    setSlides(p.slides);
    setSpeakerTexts(p.speakerTexts);
    setAuthorInstagram(p.authorInstagram || "");
    setNotes(p.notes || "");
    setCaptionText(p.caption?.text || "");
    setSubmittedBanner(p.status !== "draft");
    setShowProjects(false);
    setError("");
    setSuccessMsg(`Projekt „${p.slides.buchtitel}“ geladen.`);
  }

  async function handleCoverUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImage(file, 1200, 0.85);
      setField("coverImg", compressed);
      setError("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Cover konnte nicht geladen werden.",
      );
    }
  }

  async function saveProject(submitForSpeaker: boolean) {
    setError("");
    setSuccessMsg("");

    if (!slides.buchtitel.trim()) {
      setError("Bitte gib zuerst einen Buchtitel auf Folie 1 an.");
      setStep(1);
      return;
    }

    if (submitForSpeaker) {
      if (!slides.autorName.trim()) {
        setError("Bitte gib den Autor auf Folie 1 an.");
        setStep(1);
        return;
      }
      for (let i = 0; i < 5; i++) {
        if (!speakerTexts[i]?.trim()) {
          setError(`Bitte fülle den Sprechertext für Folie ${i + 1} aus.`);
          setStep((i + 1) as BuchvideoSlideNumber);
          return;
        }
      }
    }

    if (submitForSpeaker) setSubmitting(true);
    else setSaving(true);

    try {
      const payload = {
        slides,
        speakerTexts,
        authorInstagram,
        notes,
        submit: submitForSpeaker,
      };

      const res = projectId
        ? await fetch(`/api/buchvideo/projects/${projectId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await fetch("/api/buchvideo/projects", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });

      const data = await res.json();
      if (!data.success) {
        setError(data.error || "Speichern fehlgeschlagen.");
        return;
      }

      if (data.project) {
        setProjectId(data.project.id);
        setProjectStatus(data.project.status);
      }

      await loadProjects();

      if (submitForSpeaker) {
        setSubmittedBanner(true);
        setSuccessMsg(
          "Eingereicht! Dein Projekt ist jetzt sofort im neuen Sprecher-Bereich sichtbar.",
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
    if (!confirm("Dieses Buchvideo-Projekt wirklich löschen?")) return;
    try {
      const res = await fetch(`/api/buchvideo/projects/${id}`, {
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

  async function handleGenerateCaption() {
    if (!projectId) {
      setError("Bitte speichere das Projekt zuerst, um eine Caption zu erzeugen.");
      return;
    }
    setGeneratingCaption(true);
    setError("");
    try {
      const res = await fetch(`/api/buchvideo/projects/${projectId}/caption`, {
        method: "POST",
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.error || "Caption konnte nicht erzeugt werden.");
        return;
      }
      setCaptionText(data.caption?.text || "");
      setSuccessMsg("Caption-Vorschlag erstellt.");
      await loadProjects();
    } catch {
      setError("Netzwerkfehler bei der Caption-Erstellung.");
    } finally {
      setGeneratingCaption(false);
    }
  }

  const canEdit =
    projectStatus === "draft" || projectStatus === "open_for_speaker";
  const statusMeta =
    PROJECT_STATUS_META[projectStatus as keyof typeof PROJECT_STATUS_META] ??
    PROJECT_STATUS_META.draft;

  if (!accountLoaded) {
    return (
      <main className="top-centered-main">
        <p className="text-arena-muted">Lade…</p>
      </main>
    );
  }

  if (!account) {
    return (
      <main className="top-centered-main">
        <section className="card-base max-w-lg text-center grid gap-3">
          <h1 className="text-2xl font-bold text-arena-blue">
            Buchvideo-Editor (Neu)
          </h1>
          <p className="text-sm text-arena-muted">
            Bitte melde dich an, um ein neues 5-Folien-Buchvideo anzulegen.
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

  if (!isAdmin) {
    return (
      <main className="top-centered-main">
        <section className="card-base max-w-lg text-center grid gap-3">
          <h1 className="text-2xl font-bold text-arena-blue">
            Buchvideo-Editor (Neu)
          </h1>
          <p className="text-sm text-arena-muted">
            Diese Funktion ist aktuell nur für Administratoren verfügbar.
          </p>
          <div className="flex justify-center gap-3">
            <Link href="/social-media" className="btn btn-primary">
              Zurück zu Social Media
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="top-centered-main">
      <div className="w-full max-w-[1200px] grid gap-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <Link
                href="/social-media"
                className="text-sm text-arena-link hover:underline"
              >
                ← Social Media
              </Link>
              <span className="text-xs rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 font-semibold">
                Neues Buchvideo-System (ohne PowerPoint)
              </span>
              {projectId && (
                <span
                  className={`text-xs rounded-full px-2.5 py-0.5 font-semibold ${statusMeta.badgeClass}`}
                >
                  {statusMeta.label}
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-arena-blue mt-1">
              Buchvideo erstellen (5 Folien + Sprechertexte)
            </h1>
            <p className="text-sm text-arena-muted mt-0.5">
              Fülle alle 5 Folien und die 5 Sprechertexte aus. Nach dem Einreichen
              erscheint dein Buch sofort im{" "}
              <Link
                href="/sprecher-videos"
                className="text-arena-link hover:underline font-semibold"
              >
                neuen Sprecher-Bereich
              </Link>
              . Sobald die 5 Aufnahmen hochgeladen sind, rendert der Server
              automatisch 1× 16:9 + 4× 9:16 Videos.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              className="btn flex items-center gap-1.5 text-sm"
              onClick={() => setShowProjects((v) => !v)}
            >
              <FolderOpenIcon className="size-4" />
              Meine Projekte ({myProjects.length})
            </button>
            <button
              type="button"
              className="btn flex items-center gap-1.5 text-sm"
              onClick={handleResetNew}
            >
              <PlusIcon className="size-4" />
              Neues Projekt
            </button>
          </div>
        </div>

        {/* Saved projects drawer */}
        {showProjects && (
          <section className="card-base grid gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-sans text-base font-bold text-arena-blue">
                Meine gespeicherten Buchvideo-Projekte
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
              <p className="text-sm text-arena-muted">
                Noch keine Projekte vorhanden.
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {myProjects.map((p) => {
                  const meta =
                    PROJECT_STATUS_META[p.status] ?? PROJECT_STATUS_META.draft;
                  const audioCount = p.slideAudios.filter(Boolean).length;
                  const readyVideos = p.renderedVideos.filter(
                    (v) => v.status === "ready",
                  ).length;
                  return (
                    <div
                      key={p.id}
                      className="rounded-lg border border-arena-border-light bg-white p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-arena-blue truncate">
                          {p.slides.buchtitel || "Ohne Titel"}
                        </p>
                        <p className="text-xs text-arena-muted truncate">
                          {p.slides.autorName || "Autor unbekannt"} ·{" "}
                          {audioCount}/5 Audios · {readyVideos} Videos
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
        {submittedBanner && (
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <MicrophoneIcon className="size-5 text-arena-blue mt-0.5 shrink-0" />
              <div className="text-sm text-arena-blue">
                <strong>Für Sprecher freigegeben!</strong> Sprecher finden die 5
                Texte jetzt direkt unter{" "}
                <Link
                  href="/sprecher-videos"
                  className="underline font-semibold"
                >
                  /sprecher-videos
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

        {/* Stepper */}
        <div className="flex flex-wrap gap-2">
          {SLIDE_NUMBERS.map((num) => {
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
                      ? "bg-arena-yellow text-arena-blue"
                      : "bg-arena-bg text-arena-blue"
                  }`}
                >
                  {num}
                </span>
                <span>{SLIDE_TITLES[num]}</span>
                {hasSpeakerText && (
                  <span
                    className={`size-2 rounded-full ${
                      active ? "bg-emerald-300" : "bg-emerald-500"
                    }`}
                    title="Sprechertext ausgefüllt"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Main 2-column workspace: Form left, Live Preview right */}
        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr] items-start">
          {/* Left: Form fields + Speaker text for current slide */}
          <section className="card-base grid gap-5">
            <div className="flex items-center justify-between border-b border-arena-border-light pb-3">
              <h2 className="font-sans text-lg font-bold text-arena-blue">
                Folie {step}: {SLIDE_TITLES[step]}
              </h2>
              <span className="text-xs text-arena-muted">
                Schritt {step} von 5
              </span>
            </div>

            {step === 1 && (
              <div className="grid gap-4">
                <div>
                  <label className="block text-sm font-semibold text-arena-blue mb-1">
                    Buchtitel *
                  </label>
                  <input
                    type="text"
                    className="input-base w-full"
                    disabled={!canEdit}
                    placeholder="z. B. Hüter in Ausbildung"
                    value={slides.buchtitel}
                    onChange={(e) => setField("buchtitel", e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-arena-blue mb-1">
                    Untertitel (optional)
                  </label>
                  <input
                    type="text"
                    className="input-base w-full"
                    disabled={!canEdit}
                    placeholder="z. B. Eine Episode endet. Eine neue beginnt."
                    value={slides.untertitel}
                    onChange={(e) => setField("untertitel", e.target.value)}
                  />
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-semibold text-arena-blue mb-1">
                      Autor *
                    </label>
                    <input
                      type="text"
                      className="input-base w-full"
                      disabled={!canEdit}
                      placeholder="Vor- und Nachname"
                      value={slides.autorName}
                      onChange={(e) => setField("autorName", e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-arena-blue mb-1">
                      Instagram-Handle (optional, für Caption)
                    </label>
                    <input
                      type="text"
                      className="input-base w-full"
                      disabled={!canEdit}
                      placeholder="@autorname"
                      value={authorInstagram}
                      onChange={(e) => setAuthorInstagram(e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-arena-blue mb-1.5">
                    Buchcover
                  </label>
                  <input
                    ref={coverRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={!canEdit}
                    onChange={handleCoverUpload}
                  />
                  <div className="flex items-center gap-3 flex-wrap">
                    <button
                      type="button"
                      disabled={!canEdit}
                      className="btn flex items-center gap-1.5 text-sm"
                      onClick={() => coverRef.current?.click()}
                    >
                      <PhotoIcon className="size-4" />
                      {slides.coverImg ? "Cover ändern" : "Cover hochladen"}
                    </button>
                    {slides.coverImg && canEdit && (
                      <button
                        type="button"
                        className="text-xs text-red-600 hover:underline"
                        onClick={() => setField("coverImg", undefined)}
                      >
                        Entfernen
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="grid gap-4">
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-semibold text-arena-blue mb-1">
                      Erscheinungsjahr
                    </label>
                    <input
                      type="text"
                      className="input-base w-full"
                      disabled={!canEdit}
                      value={slides.erscheinungsjahr}
                      onChange={(e) =>
                        setField("erscheinungsjahr", e.target.value)
                      }
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-arena-blue mb-1">
                      Verlag / Selfpublishing
                    </label>
                    <input
                      type="text"
                      className="input-base w-full"
                      disabled={!canEdit}
                      placeholder="z. B. Selfpublishing / Musterverlag"
                      value={slides.verlag}
                      onChange={(e) => setField("verlag", e.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-arena-blue mb-1">
                    Genre
                  </label>
                  <GenrePicker
                    value={slides.genre}
                    onChange={(val) => setField("genre", val)}
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-arena-blue mb-1">
                    Cover (Cover-Design / Besonderheit)
                  </label>
                  <input
                    type="text"
                    className="input-base w-full"
                    disabled={!canEdit}
                    placeholder="z. B. Illustriert von …, stimmungsvolle Gestaltung"
                    value={slides.coverInfo}
                    onChange={(e) => setField("coverInfo", e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-arena-blue mb-1">
                    Besonderheit
                  </label>
                  <textarea
                    rows={3}
                    className="input-base w-full"
                    disabled={!canEdit}
                    placeholder="Was macht das Buch besonders?"
                    value={slides.besonderheit}
                    onChange={(e) => setField("besonderheit", e.target.value)}
                  />
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="grid gap-4">
                <div>
                  <label className="block text-sm font-semibold text-arena-blue mb-1">
                    Hauptfigur
                  </label>
                  <textarea
                    rows={2}
                    className="input-base w-full"
                    disabled={!canEdit}
                    placeholder="Wer steht im Mittelpunkt?"
                    value={slides.hauptfigur}
                    onChange={(e) => setField("hauptfigur", e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-arena-blue mb-1">
                    Thema
                  </label>
                  <textarea
                    rows={2}
                    className="input-base w-full"
                    disabled={!canEdit}
                    placeholder="Worum geht es thematisch?"
                    value={slides.thema}
                    onChange={(e) => setField("thema", e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-arena-blue mb-1">
                    Inhalt
                  </label>
                  <textarea
                    rows={3}
                    className="input-base w-full"
                    disabled={!canEdit}
                    placeholder="Kurze Beschreibung ohne Spoiler"
                    value={slides.inhalt}
                    onChange={(e) => setField("inhalt", e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-arena-blue mb-1">
                    Schwerpunkt
                  </label>
                  <textarea
                    rows={2}
                    className="input-base w-full"
                    disabled={!canEdit}
                    placeholder="Worauf liegt der Fokus?"
                    value={slides.schwerpunkt}
                    onChange={(e) => setField("schwerpunkt", e.target.value)}
                  />
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="grid gap-4">
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-semibold text-arena-blue mb-1">
                      Überschrift
                    </label>
                    <select
                      className="input-base w-full"
                      disabled={!canEdit}
                      value={
                        [
                          "Die Autorin",
                          "Der Autor",
                          "Der/die Autor/in",
                        ].includes(slides.autorHeading)
                          ? slides.autorHeading
                          : "custom"
                      }
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v !== "custom") setField("autorHeading", v);
                      }}
                    >
                      <option value="Die Autorin">Die Autorin</option>
                      <option value="Der Autor">Der Autor</option>
                      <option value="Der/die Autor/in">Der/die Autor/in</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-arena-blue mb-1">
                      Name (auf Folie 4)
                    </label>
                    <input
                      type="text"
                      className="input-base w-full"
                      disabled={!canEdit}
                      placeholder={slides.autorName || "Name des Autors"}
                      value={slides.autorDisplayName}
                      onChange={(e) =>
                        setField("autorDisplayName", e.target.value)
                      }
                    />
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-semibold text-arena-blue mb-1">
                      Herkunft
                    </label>
                    <input
                      type="text"
                      className="input-base w-full"
                      disabled={!canEdit}
                      placeholder="z. B. Österreich / Hamburg"
                      value={slides.autorHerkunft}
                      onChange={(e) =>
                        setField("autorHerkunft", e.target.value)
                      }
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-arena-blue mb-1">
                      Beruf
                    </label>
                    <input
                      type="text"
                      className="input-base w-full"
                      disabled={!canEdit}
                      placeholder="z. B. Lehrerin & Autorin"
                      value={slides.autorBeruf}
                      onChange={(e) => setField("autorBeruf", e.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-arena-blue mb-1">
                    Schreibstil
                  </label>
                  <input
                    type="text"
                    className="input-base w-full"
                    disabled={!canEdit}
                    placeholder="z. B. Bildhaft, emotional und tiefgründig"
                    value={slides.autorStil}
                    onChange={(e) => setField("autorStil", e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-arena-blue mb-1">
                    Motivation
                  </label>
                  <textarea
                    rows={3}
                    className="input-base w-full"
                    disabled={!canEdit}
                    placeholder="Warum hast du dieses Buch geschrieben?"
                    value={slides.autorMotivation}
                    onChange={(e) =>
                      setField("autorMotivation", e.target.value)
                    }
                  />
                </div>
              </div>
            )}

            {step === 5 && (
              <div className="grid gap-4">
                <p className="text-sm text-arena-muted">
                  Die 4 wichtigsten Punkte zum Mitnehmen auf der Schlussfolie:
                </p>
                {[0, 1, 2, 3].map((idx) => (
                  <div key={idx}>
                    <label className="block text-sm font-semibold text-arena-blue mb-1">
                      Punkt {idx + 1}
                    </label>
                    <input
                      type="text"
                      className="input-base w-full"
                      disabled={!canEdit}
                      placeholder={`Zusammenfassung Punkt ${idx + 1}`}
                      value={slides.zusammenfassung[idx] || ""}
                      onChange={(e) => setBullet(idx, e.target.value)}
                    />
                  </div>
                ))}
                <div>
                  <label className="block text-sm font-semibold text-arena-blue mb-1">
                    Interne Notiz (optional, erscheint nicht im Video)
                  </label>
                  <textarea
                    rows={2}
                    className="input-base w-full"
                    disabled={!canEdit}
                    placeholder="z. B. Hinweise zur Aussprache von Namen"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>
              </div>
            )}

            {/* Speaker text box for the active slide */}
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 grid gap-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="font-sans text-sm font-bold text-arena-blue flex items-center gap-1.5">
                  <MicrophoneIcon className="size-4 text-amber-700" />
                  Sprechertext für Folie {step} *
                </label>
                <span className="text-xs text-arena-muted">
                  {wordCount(speakerTexts[step - 1])} Wörter (~
                  {Math.max(
                    1,
                    Math.round((wordCount(speakerTexts[step - 1]) / 130) * 60),
                  )}
                  s Sprechzeit)
                </span>
              </div>
              <textarea
                rows={4}
                className="input-base w-full bg-white"
                disabled={!canEdit}
                placeholder={`Was soll der Sprecher / die Sprecherin bei Folie ${step} vorlesen?`}
                value={speakerTexts[step - 1]}
                onChange={(e) => setSpeakerText(step - 1, e.target.value)}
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
                    setStep((s) => Math.max(1, s - 1) as BuchvideoSlideNumber)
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
                    setStep((s) => Math.min(5, s + 1) as BuchvideoSlideNumber)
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
                    disabled={saving || submitting}
                    className="btn flex items-center gap-1.5 text-sm"
                    onClick={() => saveProject(false)}
                  >
                    <CloudArrowUpIcon className="size-4" />
                    {saving ? "Speichert…" : "Als Entwurf speichern"}
                  </button>
                  <button
                    type="button"
                    disabled={saving || submitting}
                    className="btn btn-primary flex items-center gap-1.5 text-sm"
                    onClick={() => saveProject(true)}
                  >
                    <PaperAirplaneIcon className="size-4" />
                    {submitting
                      ? "Wird eingereicht…"
                      : "Einreichen & für Sprecher freigeben"}
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Right: Live Preview & Caption Preview */}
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

              <div
                className={
                  previewAspect === "9:16"
                    ? "max-w-[320px] w-full mx-auto"
                    : "w-full"
                }
              >
                <SlideCanvasPreview
                  data={slides}
                  slideNumber={step}
                  aspect={previewAspect}
                />
              </div>

              <p className="text-xs text-arena-muted text-center">
                Die Video-Dateien werden exakt in diesem Design ohne PowerPoint
                direkt auf dem Server gerendert.
              </p>
            </section>

            {projectId && (
              <section className="card-base grid gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-sans text-sm font-bold text-arena-blue flex items-center gap-1.5">
                    <SparklesIcon className="size-4" />
                    Social-Media-Caption (KI-Entwurf)
                  </h3>
                  <button
                    type="button"
                    disabled={generatingCaption}
                    className="btn text-xs py-1 px-2.5"
                    onClick={handleGenerateCaption}
                  >
                    {generatingCaption ? "Erstellt…" : "Caption generieren"}
                  </button>
                </div>
                {captionText ? (
                  <textarea
                    rows={5}
                    readOnly
                    className="input-base w-full text-xs"
                    value={captionText}
                  />
                ) : (
                  <p className="text-xs text-arena-muted">
                    Klicke auf „Caption generieren“, um einen passenden
                    Textvorschlag aus deinen Buchdaten & Sprechertexten zu
                    erstellen.
                  </p>
                )}
              </section>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
