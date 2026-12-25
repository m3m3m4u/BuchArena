"use client";

import { useState, useRef, useEffect, useCallback, useId } from "react";
import Link from "next/link";
import {
  ACCOUNT_CHANGED_EVENT,
  getStoredAccount,
  type LoggedInAccount,
} from "@/lib/client-account";
import GenrePicker from "@/app/components/genre-picker";
import type { BookDocument } from "@/lib/books";
import SlideCanvasPreview from "./components/SlideCanvasPreview";
import BuchvideoReview from "./components/BuchvideoReview";
import { compressBuchvideoImage as compressImage } from "@/lib/buchvideo-client-image";
import {
  BUCHVIDEO_AUTHOR_HEADINGS,
  BUCHVIDEO_SPEAKER_TEXT_LIMITS,
  BUCHVIDEO_SPOKEN_SLIDES,
  BUCHVIDEO_TEXT_LIMITS as limits,
  createEmptySlideData,
  getMissingBuchvideoAudioSlides,
  hasBuchvideoNarration,
  PROJECT_STATUS_META,
  SLIDE_TITLES,
  type BuchvideoAspect,
  type BuchvideoProjectDTO,
  type BuchvideoSlideData,
  type BuchvideoSlideNumber,
  type BuchvideoSpokenSlide,
} from "@/lib/buchvideo-types";
import {
  applyBuchvideoAuthorSlide,
  BUCHVIDEO_SLIDE_TEXT_LIMIT,
  findOverlongSlide,
  findOverlongSpeakerText,
  getSlideTextLengths,
  hasBuchvideoAuthorSlideData,
  slideTextLimitMessage,
  speakerTextLimitMessage,
} from "@/lib/buchvideo-validation";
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
} from "@heroicons/react/24/outline";

type OwnBook = Pick<
  BookDocument,
  | "title"
  | "subtitle"
  | "ownerUsername"
  | "publicationYear"
  | "genre"
  | "publisher"
  | "description"
  | "coverImageUrl"
  | "coAuthors"
> & { id: string };

type BookAuthor = { name: string; username: string; imageUrl?: string };

async function loadBookCover(src: string): Promise<string> {
  const url = new URL(src, window.location.origin);
  if (url.origin === "https://bucharena.org" && url.pathname === "/api/profile/image") {
    return compressImage(new URL(url.pathname + url.search, window.location.origin));
  }
  try {
    return await compressImage(url);
  } catch (error) {
    if (url.protocol !== "https:" || url.origin === window.location.origin) throw error;
    const proxyUrl = new URL("/api/social-media/proxy-image", window.location.origin);
    proxyUrl.searchParams.set("url", url.href);
    return compressImage(proxyUrl);
  }
}

async function loadBookAuthorData(book: OwnBook): Promise<{ names: string; imageUrl: string }> {
  const response = await fetch(`/api/books/get?id=${encodeURIComponent(book.id)}`, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("Autorennamen konnten nicht geladen werden.");
  const { author, coAuthors } = (await response.json()) as {
    author: BookAuthor;
    coAuthors: BookAuthor[];
  };
  const names = [author, ...coAuthors].map(({ name, username }) => name.trim() || username);
  return {
    names: [...new Set(names)].join(", "),
    imageUrl: author.imageUrl?.trim() ?? "",
  };
}

function wordCount(text: string): number {
  const clean = text.trim();
  return clean ? clean.split(/\s+/).length : 0;
}

function CharacterCount({ count, limit, id }: { count: number; limit: number; id?: string }) {
  return (
    <span id={id} className={`text-xs tabular-nums ${count > limit ? "text-amber-800" : "text-arena-muted"}`}>
      {count}/{limit} Zeichen
    </span>
  );
}

function TextField({
  label, value, onChange, limit, placeholder, rows, disabled,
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
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value),
  };
  return (
    <div className="min-w-0">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3">
        <label htmlFor={id} className="text-sm font-semibold text-arena-blue">{label}</label>
        <CharacterCount count={value.length} limit={limit} id={countId} />
      </div>
      {rows ? <textarea {...fieldProps} rows={rows} /> : <input {...fieldProps} type="text" />}
    </div>
  );
}

function shortenCatalogText(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const prefix = text.slice(0, limit - 1).toWellFormed();
  const lastSpace = prefix.lastIndexOf(" ");
  return (lastSpace >= prefix.length - 16 ? prefix.slice(0, lastSpace) : prefix).trimEnd() + "…";
}

const SLIDE_NUMBERS: BuchvideoSlideNumber[] = [1, 2, 3, 4, 5];

const SPEAKER_TEXT_IDEAS: Record<BuchvideoSpokenSlide, string> = {
  1: "Nenne Buchtitel und Autor:in. Wecke Neugier mit einer Frage oder einem Satz darüber, was das Buch besonders macht.",
  2: "Erzähle etwa vom Genre, von der Idee hinter dem Cover oder von einer Besonderheit. Du musst nicht alle Fakten vorlesen.",
  3: "Wer ist die Hauptfigur, was will sie, und was steht ihr im Weg? Verrate noch nicht, wie es ausgeht.",
  4: "Erzähle, wer das Buch geschrieben hat und was die Person dazu inspiriert hat – oder was ihren Schreibstil ausmacht.",
};

export default function BuchvideoEditorPage() {
  const [account, setAccount] = useState<LoggedInAccount | null>(null);
  const [accountLoaded, setAccountLoaded] = useState(false);

  const [slides, setSlides] = useState<BuchvideoSlideData>(
    createEmptySlideData,
  );
  const [speakerTexts, setSpeakerTexts] = useState<
    [string, string, string, string, string]
  >(["", "", "", "", ""]);
  const [notes, setNotes] = useState("");

  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectStatus, setProjectStatus] = useState<string>("draft");
  const [myProjects, setMyProjects] = useState<BuchvideoProjectDTO[]>([]);
  const [showProjects, setShowProjects] = useState(false);
  const [bookList, setBookList] = useState<
    { username: string; books: OwnBook[] } | { username: string; error: true } | null
  >(null);
  const [selectedBookId, setSelectedBookId] = useState("");
  const [importingBook, setImportingBook] = useState(false);
  const [uploadingImage, setUploadingImage] = useState<"coverImg" | "autorImg" | null>(null);
  const [bookImportMessage, setBookImportMessage] = useState("");
  const [selectedAuthorProjectId, setSelectedAuthorProjectId] = useState("");
  const [includeAuthorSpeakerText, setIncludeAuthorSpeakerText] = useState(true);
  const [authorImportMessage, setAuthorImportMessage] = useState("");
  const [genreLimitReached, setGenreLimitReached] = useState(false);

  const [step, setStep] = useState<BuchvideoSlideNumber>(1);
  const [previewAspect, setPreviewAspect] = useState<BuchvideoAspect>("16:9");

  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [submittedBanner, setSubmittedBanner] = useState(false);

  const coverRef = useRef<HTMLInputElement>(null);
  const authorImageRef = useRef<HTMLInputElement>(null);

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

  const username = account?.username;

  useEffect(() => {
    if (username) void loadProjects();
  }, [username, loadProjects]);

  useEffect(() => {
    if (!username) return;
    const controller = new AbortController();
    async function loadOwnBooks(accountUsername: string) {
      try {
        const response = await fetch("/api/books/list", {
          method: "POST",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
        });
        if (!response.ok) throw new Error("Bücher konnten nicht geladen werden.");
        const { books } = (await response.json()) as { books: OwnBook[] };
        if (!controller.signal.aborted) setBookList({ username: accountUsername, books });
      } catch {
        if (!controller.signal.aborted) setBookList({ username: accountUsername, error: true });
      }
    }
    void loadOwnBooks(username);
    return () => controller.abort();
  }, [username]);

  const currentBookList = bookList?.username === username ? bookList : null;
  const ownBooks = currentBookList && "books" in currentBookList ? currentBookList.books : [];
  const authorSourceProjects = myProjects.filter(
    (p) => p.id !== projectId && hasBuchvideoAuthorSlideData(p),
  );
  const normalizedAuthor = slides.autorName.trim().toLowerCase();
  const effectiveAuthorSourceId = authorSourceProjects.some(
    (p) => p.id === selectedAuthorProjectId,
  )
    ? selectedAuthorProjectId
    : (authorSourceProjects.find(
        (p) =>
          normalizedAuthor &&
          (p.slides.autorDisplayName.trim() || p.slides.autorName.trim()).toLowerCase() ===
            normalizedAuthor,
      )?.id ??
      authorSourceProjects[0]?.id ??
      "");
  const selectedAuthorSource = authorSourceProjects.find(
    (p) => p.id === effectiveAuthorSourceId,
  );
  const busy = saving || submitting || importingBook || uploadingImage !== null;
  const activeSpokenSlide = hasBuchvideoNarration(step) ? step : null;
  const speakerTextLimit = activeSpokenSlide ? BUCHVIDEO_SPEAKER_TEXT_LIMITS[activeSpokenSlide] : 0;
  const activeSpeakerText = speakerTexts[step - 1];
  const speakerWordCount = wordCount(activeSpeakerText);
  const authorHeading = slides.autorHeading || BUCHVIDEO_AUTHOR_HEADINGS[0];
  const slideTextLengths = getSlideTextLengths(slides);
  const slideTextLength = slideTextLengths[step];
  const remainingSlideText = Math.max(0, BUCHVIDEO_SLIDE_TEXT_LIMIT - slideTextLength);

  function slideFieldLimit(field: keyof typeof limits, currentLength: number) {
    let remaining = remainingSlideText;
    if (field === "autorName" && !slides.autorDisplayName.trim()) {
      remaining = Math.min(remaining, Math.max(0, BUCHVIDEO_SLIDE_TEXT_LIMIT - slideTextLengths[4]));
    }
    return Math.min(limits[field], currentLength + remaining);
  }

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
    setSelectedBookId("");
    setBookImportMessage("");
    setSelectedAuthorProjectId("");
    setAuthorImportMessage("");
    setGenreLimitReached(false);
    setProjectId(null);
    setProjectStatus("draft");
    setSlides(createEmptySlideData());
    setSpeakerTexts(["", "", "", "", ""]);
    setNotes("");
    setSubmittedBanner(false);
    setError("");
    setSuccessMsg("");
    setStep(1);
  }

  const loadProjectIntoForm = useCallback((p: BuchvideoProjectDTO) => {
    setSelectedBookId("");
    setBookImportMessage("");
    setSelectedAuthorProjectId("");
    setAuthorImportMessage("");
    setGenreLimitReached(false);
    setProjectId(p.id);
    setProjectStatus(p.status);
    setSlides(p.slides);
    setSpeakerTexts(p.speakerTexts);
    setNotes(p.notes || "");
    setSubmittedBanner(p.status !== "draft");
    setShowProjects(false);
    setError("");
    setSuccessMsg(`Projekt „${p.slides.buchtitel}“ geladen.`);
  }, []);

  useEffect(() => {
    if (!username) return;
    const id = new URLSearchParams(window.location.search).get("projekt");
    if (!id || !/^[a-f0-9]{24}$/.test(id)) return;
    const controller = new AbortController();
    void fetch(`/api/buchvideo/projects/${id}`, { signal: controller.signal }).then(async (response) => {
      const { project } = await response.json();
      if (!controller.signal.aborted && project) {
        loadProjectIntoForm(project);
        setMyProjects((current) => [project, ...current.filter((item) => item.id !== id)]);
      }
    }).catch(() => { /* The project list is still available. */ });
    return () => controller.abort();
  }, [loadProjectIntoForm, username]);

  const selectedProject = myProjects.find(({ id }) => id === projectId);
  const activeStatus = selectedProject?.status ?? projectStatus;

  useEffect(() => {
    if (!username || !projectId || !["open_for_speaker", "speaker_claimed", "audio_ready", "rendering"].includes(activeStatus)) return;
    const controller = new AbortController();
    const timer = window.setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch(`/api/buchvideo/projects/${projectId}`, { signal: controller.signal });
        const { project } = await response.json();
        if (!controller.signal.aborted && project) {
          setMyProjects((current) => [project, ...current.filter(({ id }) => id !== projectId)]);
        }
      } catch { /* Retry at the next interval. */ }
    }, 8000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [activeStatus, projectId, username]);

  async function importOwnBook() {
    const book = ownBooks.find(({ id }) => id === selectedBookId);
    if (!book || busy) return;
    setImportingBook(true);
    setBookImportMessage("");
    setError("");
    setSuccessMsg("");
    try {
      const coverUrl = book.coverImageUrl?.trim();
      const [authors, cover] = await Promise.allSettled([
        loadBookAuthorData(book),
        coverUrl ? loadBookCover(coverUrl) : Promise.resolve(undefined),
      ]);
      const fallbackAuthors = [
        book.ownerUsername,
        ...(book.coAuthors ?? [])
          .filter(({ status }) => status === "confirmed")
          .map(({ username }) => username),
      ].join(", ");
      const authorData = authors.status === "fulfilled" ? authors.value : undefined;
      const authorName = authorData?.names || fallbackAuthors;
      let authorImg: string | undefined;
      if (authorData?.imageUrl) {
        try {
          authorImg = await loadBookCover(authorData.imageUrl);
        } catch {
          // A missing/unavailable profile image must not block importing the book.
        }
      }
      const fields = {
        buchtitel: book.title,
        untertitel: book.subtitle ?? "",
        autorName: authorName,
        autorDisplayName: authorName,
        genre: book.genre ?? "",
        verlag: book.publisher ?? "",
        inhalt: book.description ?? "",
      };
      const importedText = { ...fields };
      let shortened = false;
      for (const field of Object.keys(fields) as (keyof typeof fields)[]) {
        const value = fields[field].trim();
        importedText[field] = shortenCatalogText(value, limits[field]);
        shortened ||= importedText[field] !== value;
      }
      setGenreLimitReached(false);
      const coverImg = cover.status === "fulfilled" ? cover.value : undefined;
      const importedSlides = {
        ...slides,
        ...importedText,
        erscheinungsjahr: book.publicationYear > 0 ? String(book.publicationYear) : "",
        coverImg,
        autorImg: authorImg,
      };
      setSlides(importedSlides);
      const textNote = shortened ? " Lange Angaben wurden für die Folien gekürzt." : "";
      const overlongSlide = findOverlongSlide(importedSlides);
      setStep(overlongSlide ?? 1);
      if (overlongSlide) setError(slideTextLimitMessage(overlongSlide));
      if (cover.status === "rejected") {
        setBookImportMessage("Buchdaten übernommen. Das gespeicherte Cover konnte nicht geladen werden. Du kannst es manuell hochladen." + textNote);
      } else if (!coverImg) {
        setBookImportMessage("Buchdaten übernommen. Für dieses Buch ist kein Cover hinterlegt." + textNote);
      } else {
        setBookImportMessage("Buchdaten und Cover übernommen." + textNote);
      }
    } finally {
      setImportingBook(false);
    }
  }

  function importAuthorFromProject() {
    if (!selectedAuthorSource || busy) return;
    const next = applyBuchvideoAuthorSlide(slides, speakerTexts, selectedAuthorSource, {
      includeSpeakerText: includeAuthorSpeakerText,
    });
    setSlides(next.slides);
    setSpeakerTexts(next.speakerTexts);
    setError("");
    setSuccessMsg("");

    const overlongSlide = findOverlongSlide(next.slides);
    const overlongSpeaker = findOverlongSpeakerText(next.speakerTexts);
    if (overlongSlide) {
      setError(slideTextLimitMessage(overlongSlide));
    } else if (overlongSpeaker) {
      setError(speakerTextLimitMessage(overlongSpeaker));
    }

    const copiedSpeaker =
      includeAuthorSpeakerText && Boolean(selectedAuthorSource.speakerTexts[3]?.trim());
    setAuthorImportMessage(
      `Autorendaten aus „${selectedAuthorSource.slides.buchtitel || "Ohne Titel"}“ übernommen${
        copiedSpeaker ? " (inkl. Sprechertext)" : ""
      }.`,
    );
  }

  async function handleImageUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    field: "coverImg" | "autorImg",
  ) {
    const file = e.target.files?.[0];
    if (!file || busy) return;
    e.target.value = "";
    setUploadingImage(field);
    try {
      const compressed = await compressImage(file);
      setField(field, compressed);
      if (field === "coverImg") setBookImportMessage("");
      setError("");
    } catch {
      setError(
        field === "coverImg"
          ? "Cover konnte nicht geladen werden."
          : "Autorenbild konnte nicht geladen werden.",
      );
    } finally {
      setUploadingImage(null);
    }
  }

  async function saveProject(submitForSpeaker: boolean) {
    if (busy) return;
    setError("");
    setSuccessMsg("");

    if (!slides.buchtitel.trim()) {
      setError("Bitte gib zuerst einen Buchtitel auf Folie 1 an.");
      setStep(1);
      return;
    }

    const overlongSlide = findOverlongSlide(slides);
    if (overlongSlide) {
      setError(slideTextLimitMessage(overlongSlide));
      setStep(overlongSlide);
      return;
    }

    const overlongSpeakerSlide = findOverlongSpeakerText(speakerTexts);
    if (overlongSpeakerSlide) {
      setError(speakerTextLimitMessage(overlongSpeakerSlide));
      setStep(overlongSpeakerSlide);
      return;
    }

    if (submitForSpeaker) {
      if (!slides.autorName.trim()) {
        setError("Bitte gib den Autor auf Folie 1 an.");
        setStep(1);
        return;
      }
      for (const slide of BUCHVIDEO_SPOKEN_SLIDES) {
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
          coverImg: slides.coverImg ?? null,
          autorImg: slides.autorImg ?? null,
        },
        speakerTexts,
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

  async function releaseForBuchArena(id: string) {
    setError("");
    setSuccessMsg("");
    try {
      const response = await fetch(`/api/buchvideo/projects/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ releaseForBuchArena: true }),
      });
      const { project, error: detail } = await response.json();
      if (!response.ok || !project) {
        setError(detail || "Die Videos konnten nicht freigegeben werden.");
        return;
      }
      setMyProjects((current) => current.map((item) => item.id === id ? project : item));
      setSuccessMsg("Deine Videos sind jetzt für das BuchArena-Team freigegeben.");
    } catch {
      setError("Netzwerkfehler bei der Freigabe.");
    }
  }

  const canEdit =
    activeStatus === "draft" || activeStatus === "open_for_speaker";
  const statusMeta =
    PROJECT_STATUS_META[activeStatus as keyof typeof PROJECT_STATUS_META] ??
    PROJECT_STATUS_META.draft;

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

  return (
    <main className="top-centered-main">
      <div className="w-full grid gap-4">
        {/* Header */}
        <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <Link
                href="/social-media"
                className="text-sm text-arena-link hover:underline"
              >
                ← Social Media
              </Link>
              <span className="text-xs rounded-full bg-arena-bg text-arena-blue border border-arena-border-light px-2.5 py-0.5 font-semibold">
                Neu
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
              Buchvideo erstellen (5 Folien + Sprechertexte)
            </h1>
            <p className="text-sm text-arena-muted mt-0.5 m-0">
              Gestalte 5 Folien und schreibe Sprechertexte für Folien 1–4. Die Schlussfolie bleibt stumm. Nach dem Einreichen
              erscheint dein Buch sofort im{" "}
              <Link
                href="/sprecher-videos"
                className="text-arena-link hover:underline font-semibold"
              >
                neuen Sprecher-Bereich
              </Link>
              . Sobald alle vier Aufnahmen da sind, wirst du informiert. Die MP4-Dateien kannst du hier prüfen, herunterladen und für BuchArena freigeben.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              className="btn flex items-center gap-1.5 text-sm"
              onClick={() => { if (!showProjects) void loadProjects(); setShowProjects(!showProjects); }}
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

        <div className="rounded-lg border border-arena-border-light bg-arena-bg/70 px-4 py-3 text-sm text-arena-muted">
          <strong className="text-arena-blue">Neu:</strong> Dieses Buchvideo-System löst die bisherige 5-Folien-Vorlage ab. Wir bitten um Rückmeldungen – melde dich bei Fragen, Fehlern oder Wünschen gerne über den{" "}
          <Link href="/support" className="text-arena-link hover:underline font-medium">
            Support
          </Link>
          .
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
                  const audioCount = BUCHVIDEO_SPOKEN_SLIDES.length - getMissingBuchvideoAudioSlides(BUCHVIDEO_SPOKEN_SLIDES, p.slideAudios).length;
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
                          {audioCount}/{BUCHVIDEO_SPOKEN_SLIDES.length} Audios · {readyVideos} Videos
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
        {submittedBanner && (activeStatus === "open_for_speaker" || activeStatus === "speaker_claimed") && (
          <div className="rounded-xl border border-arena-border-light bg-arena-bg/70 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <MicrophoneIcon className="size-5 text-arena-blue mt-0.5 shrink-0" />
              <div className="text-sm text-arena-blue">
                <strong>{activeStatus === "speaker_claimed" ? "Das Projekt wurde übernommen." : "Für Sprecher freigegeben."}</strong>{" "}
                Die vier Sprechertexte stehen im <Link href="/sprecher-videos" className="underline font-semibold">Sprecher-Bereich</Link>.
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

        {selectedProject && <BuchvideoReview key={selectedProject.id} project={selectedProject} onRelease={() => releaseForBuchArena(selectedProject.id)} />}

        {canEdit && (
          <div className="grid gap-2 rounded-lg border border-arena-border-light bg-arena-bg p-3">
            <label htmlFor="buchvideo-own-book" className="text-sm font-semibold text-arena-blue">
              Eigenes Buch auswählen (optional)
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                id="buchvideo-own-book"
                className="input-base w-full min-w-0"
                value={selectedBookId}
                onChange={(e) => setSelectedBookId(e.target.value)}
                disabled={busy || ownBooks.length === 0}
              >
                <option value="">
                  {!currentBookList ? "Bücher werden geladen …" : "– Buch auswählen –"}
                </option>
                {ownBooks.map((book) => (
                  <option key={book.id} value={book.id}>
                    {book.title}{book.subtitle ? ` – ${book.subtitle}` : ""}
                    {book.publicationYear > 0 ? ` (${book.publicationYear})` : ""}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn shrink-0"
                onClick={importOwnBook}
                disabled={busy || !selectedBookId}
              >
                Übernehmen
              </button>
            </div>
            {currentBookList && "error" in currentBookList ? (
              <p role="status" className="text-xs text-arena-muted m-0">
                Deine Bücher konnten nicht geladen werden. Du kannst die Daten weiterhin von Hand eingeben.
              </p>
            ) : currentBookList && ownBooks.length === 0 ? (
              <p className="text-xs text-arena-muted m-0">
                Noch kein eigenes Buch vorhanden. <Link href="/meine-buecher" className="text-arena-link underline">Zu meinen Büchern</Link>
              </p>
            ) : (
              <p role="status" className="text-xs text-arena-muted m-0">
                {importingBook
                  ? "Buchdaten und Cover werden übernommen …"
                  : bookImportMessage || "Übernimmt die vorhandenen Buchdaten und ersetzt das Cover dieses Entwurfs."}
              </p>
            )}
          </div>
        )}

        {/* Stepper */}
        <div className="flex flex-wrap gap-2">
          {SLIDE_NUMBERS.map((num) => {
            const active = step === num;
            const hasSpeakerText = hasBuchvideoNarration(num) && Boolean(speakerTexts[num - 1]?.trim());
            return (
              <button
                key={num}
                type="button"
                disabled={importingBook}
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
                <span>{SLIDE_TITLES[num]}</span>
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

        {/* Main 2-column workspace: Form left, Live Preview right */}
        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr] items-start">
          {/* Left: Form fields + Speaker text for current slide */}
          <fieldset
            className="card-base grid gap-5 min-w-0"
            disabled={importingBook}
            aria-labelledby="buchvideo-step-heading"
            aria-describedby="buchvideo-slide-text-count"
          >
            <div className="flex items-center justify-between border-b border-arena-border-light pb-3">
              <h2 id="buchvideo-step-heading" className="font-sans text-lg font-bold text-arena-blue">
                Folie {step}: {SLIDE_TITLES[step]}
              </h2>
              <div id="buchvideo-slide-text-count" className="text-right">
                <span className="mr-1 text-xs text-arena-muted">Folientext:</span>
                <CharacterCount count={slideTextLength} limit={BUCHVIDEO_SLIDE_TEXT_LIMIT} />
              </div>
            </div>
            {slideTextLength > BUCHVIDEO_SLIDE_TEXT_LIMIT && (
              <p role="status" className="m-0 text-sm text-red-700">
                Kürze den Folientext vor dem Speichern um mindestens {slideTextLength - BUCHVIDEO_SLIDE_TEXT_LIMIT} Zeichen.
              </p>
            )}

            {step === 1 && (
              <div className="grid gap-4">
                <TextField
                  label="Buchtitel *"
                  value={slides.buchtitel}
                  limit={slideFieldLimit("buchtitel", slides.buchtitel.length)}
                  disabled={!canEdit}
                  placeholder="z. B. Hüter in Ausbildung"
                  onChange={(value) => setField("buchtitel", value)}
                />
                <TextField
                  label="Untertitel (optional)"
                  value={slides.untertitel}
                  limit={slideFieldLimit("untertitel", slides.untertitel.length)}
                  disabled={!canEdit}
                  placeholder="z. B. Eine Episode endet. Eine neue beginnt."
                  onChange={(value) => setField("untertitel", value)}
                />
                <TextField
                  label="Autor *"
                  value={slides.autorName}
                  limit={slideFieldLimit("autorName", slides.autorName.length)}
                  disabled={!canEdit}
                  placeholder="Vor- und Nachname"
                  onChange={(value) => setField("autorName", value)}
                />

                <div>
                  <label className="block text-sm font-semibold text-arena-blue mb-1.5">
                    Buchcover
                  </label>
                  <input
                    ref={coverRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={!canEdit || busy}
                    onChange={(e) => handleImageUpload(e, "coverImg")}
                  />
                  <div className="flex items-center gap-3 flex-wrap">
                    <button
                      type="button"
                      disabled={!canEdit || busy}
                      className="btn flex items-center gap-1.5 text-sm"
                      onClick={() => coverRef.current?.click()}
                    >
                      <PhotoIcon className="size-4" />
                      {uploadingImage === "coverImg" ? "Cover wird geladen …" : slides.coverImg ? "Cover ändern" : "Cover hochladen"}
                    </button>
                    {slides.coverImg && canEdit && (
                      <button
                        type="button"
                        className="text-xs text-red-600 hover:underline"
                        disabled={busy}
                        onClick={() => {
                          setField("coverImg", undefined);
                          setBookImportMessage("");
                        }}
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
                  <TextField
                    label="Erscheinungsjahr"
                    value={slides.erscheinungsjahr}
                    limit={slideFieldLimit("erscheinungsjahr", slides.erscheinungsjahr.length)}
                    disabled={!canEdit}
                    onChange={(value) => setField("erscheinungsjahr", value)}
                  />
                  <TextField
                    label="Verlag / Selfpublishing"
                    value={slides.verlag}
                    limit={slideFieldLimit("verlag", slides.verlag.length)}
                    disabled={!canEdit}
                    placeholder="z. B. Selfpublishing / Musterverlag"
                    onChange={(value) => setField("verlag", value)}
                  />
                </div>
                <fieldset disabled={!canEdit} className="min-w-0">
                  <legend className="text-sm font-semibold text-arena-blue">Genre</legend>
                  <div className="mb-1 text-right">
                    <CharacterCount count={slides.genre.length} limit={slideFieldLimit("genre", slides.genre.length)} />
                  </div>
                  <GenrePicker
                    compact
                    value={slides.genre}
                    onChange={(value) => {
                      if (!canEdit) return;
                      const tooLong = value.length > Math.max(slides.genre.length, slideFieldLimit("genre", slides.genre.length));
                      setGenreLimitReached(tooLong);
                      if (!tooLong) setField("genre", value);
                    }}
                  />
                  {genreLimitReached && (
                    <p role="status" className="mt-1 text-xs text-arena-muted">
                      Kürze den Folientext oder entferne ein Genre, bevor du ein weiteres hinzufügst.
                    </p>
                  )}
                </fieldset>
                <TextField
                  label="Cover (Cover-Design / Besonderheit)"
                  value={slides.coverInfo}
                  limit={slideFieldLimit("coverInfo", slides.coverInfo.length)}
                  disabled={!canEdit}
                  rows={2}
                  placeholder="z. B. Illustriert von …, stimmungsvolle Gestaltung"
                  onChange={(value) => setField("coverInfo", value)}
                />
                <TextField
                  label="Besonderheit"
                  value={slides.besonderheit}
                  limit={slideFieldLimit("besonderheit", slides.besonderheit.length)}
                  disabled={!canEdit}
                  rows={3}
                  placeholder="Was macht das Buch besonders?"
                  onChange={(value) => setField("besonderheit", value)}
                />
              </div>
            )}

            {step === 3 && (
              <div className="grid gap-4">
                <TextField
                  label="Hauptfigur"
                  value={slides.hauptfigur}
                  limit={slideFieldLimit("hauptfigur", slides.hauptfigur.length)}
                  disabled={!canEdit}
                  rows={2}
                  placeholder="Wer steht im Mittelpunkt?"
                  onChange={(value) => setField("hauptfigur", value)}
                />
                <TextField
                  label="Thema"
                  value={slides.thema}
                  limit={slideFieldLimit("thema", slides.thema.length)}
                  disabled={!canEdit}
                  rows={2}
                  placeholder="Worum geht es thematisch?"
                  onChange={(value) => setField("thema", value)}
                />
                <TextField
                  label="Inhalt"
                  value={slides.inhalt}
                  limit={slideFieldLimit("inhalt", slides.inhalt.length)}
                  disabled={!canEdit}
                  rows={3}
                  placeholder="Kurze Beschreibung ohne Spoiler"
                  onChange={(value) => setField("inhalt", value)}
                />
                <TextField
                  label="Schwerpunkt"
                  value={slides.schwerpunkt}
                  limit={slideFieldLimit("schwerpunkt", slides.schwerpunkt.length)}
                  disabled={!canEdit}
                  rows={2}
                  placeholder="Worauf liegt der Fokus?"
                  onChange={(value) => setField("schwerpunkt", value)}
                />
              </div>
            )}

            {step === 4 && (
              <div className="grid gap-4">
                {canEdit && authorSourceProjects.length > 0 && (
                  <div className="grid gap-2 rounded-lg border border-arena-border-light bg-arena-bg p-3">
                    <label htmlFor="buchvideo-author-source" className="text-sm font-semibold text-arena-blue">
                      Autorendaten aus einem anderen Buch übernehmen (optional)
                    </label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <select
                        id="buchvideo-author-source"
                        className="input-base w-full min-w-0"
                        value={effectiveAuthorSourceId}
                        onChange={(e) => {
                          setSelectedAuthorProjectId(e.target.value);
                          setAuthorImportMessage("");
                        }}
                        disabled={busy}
                      >
                        {authorSourceProjects.map((proj) => (
                          <option key={proj.id} value={proj.id}>
                            {proj.slides.buchtitel || "Ohne Titel"} –{" "}
                            {proj.slides.autorDisplayName.trim() ||
                              proj.slides.autorName.trim() ||
                              "Autor/in"}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn shrink-0"
                        onClick={importAuthorFromProject}
                        disabled={busy || !effectiveAuthorSourceId}
                      >
                        Übernehmen
                      </button>
                    </div>
                    {selectedAuthorSource?.speakerTexts[3]?.trim() && (
                      <label className="inline-flex items-center gap-2 text-xs text-arena-blue cursor-pointer w-fit">
                        <input
                          type="checkbox"
                          checked={includeAuthorSpeakerText}
                          disabled={busy}
                          onChange={(e) => setIncludeAuthorSpeakerText(e.target.checked)}
                        />
                        <span>Sprechertext für Folie 4 mit übernehmen</span>
                      </label>
                    )}
                    <p role="status" className="text-xs text-arena-muted m-0">
                      {authorImportMessage ||
                        "Übernimmt Überschrift, Name, Bild, Herkunft, Beruf, Schreibstil und Motivation für Folie 4."}
                    </p>
                  </div>
                )}

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="buchvideo-author-heading" className="block text-sm font-semibold text-arena-blue mb-1">
                      Überschrift
                    </label>
                    <select
                      id="buchvideo-author-heading"
                      className="input-base w-full"
                      disabled={!canEdit}
                      value={authorHeading}
                      onChange={(e) => setField("autorHeading", e.target.value)}
                    >
                      {BUCHVIDEO_AUTHOR_HEADINGS.map((heading) => (
                        <option
                          key={heading}
                          value={heading}
                          disabled={heading.length > authorHeading.length + remainingSlideText}
                        >
                          {heading}
                        </option>
                      ))}
                      {!BUCHVIDEO_AUTHOR_HEADINGS.includes(authorHeading) && (
                        <option value={authorHeading}>{authorHeading}</option>
                      )}
                    </select>
                  </div>
                  <TextField
                    label="Name(n) auf Folie 4"
                    value={slides.autorDisplayName}
                    limit={slideFieldLimit("autorDisplayName", (slides.autorDisplayName.trim() ? slides.autorDisplayName : slides.autorName).length)}
                    disabled={!canEdit}
                    placeholder={slides.autorName || "Name des Autors"}
                    onChange={(value) => setField("autorDisplayName", value)}
                  />
                </div>
                <div className="grid gap-2">
                  <p className="m-0 text-sm font-semibold text-arena-blue">
                    Autorenbild (optional)
                  </p>
                  <input
                    ref={authorImageRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={!canEdit || busy}
                    onChange={(e) => handleImageUpload(e, "autorImg")}
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    {!slides.autorImg && (
                      <span className="text-sm text-arena-muted">Ohne Autorenbild</span>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        disabled={busy}
                        className="btn flex items-center gap-1.5 text-sm"
                        onClick={() => authorImageRef.current?.click()}
                      >
                        <PhotoIcon className="size-4" />
                        {uploadingImage === "autorImg"
                          ? "Autorenbild wird geladen …"
                          : slides.autorImg ? "Autorenbild ändern" : "Autorenbild hinzufügen"}
                      </button>
                    )}
                    {slides.autorImg && canEdit && (
                      <button
                        type="button"
                        disabled={busy}
                        className="btn text-sm"
                        onClick={() => setField("autorImg", undefined)}
                      >
                        Ohne Autorenbild
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <TextField
                    label="Herkunft"
                    value={slides.autorHerkunft}
                    limit={slideFieldLimit("autorHerkunft", slides.autorHerkunft.length)}
                    disabled={!canEdit}
                    placeholder="z. B. Österreich / Hamburg"
                    onChange={(value) => setField("autorHerkunft", value)}
                  />
                  <TextField
                    label="Beruf"
                    value={slides.autorBeruf}
                    limit={slideFieldLimit("autorBeruf", slides.autorBeruf.length)}
                    disabled={!canEdit}
                    placeholder="z. B. Lehrerin & Autorin"
                    onChange={(value) => setField("autorBeruf", value)}
                  />
                </div>
                <TextField
                  label="Schreibstil"
                  value={slides.autorStil}
                  limit={slideFieldLimit("autorStil", slides.autorStil.length)}
                  disabled={!canEdit}
                  rows={2}
                  placeholder="z. B. Bildhaft, emotional und tiefgründig"
                  onChange={(value) => setField("autorStil", value)}
                />
                <TextField
                  label="Motivation"
                  value={slides.autorMotivation}
                  limit={slideFieldLimit("autorMotivation", slides.autorMotivation.length)}
                  disabled={!canEdit}
                  rows={3}
                  placeholder="Warum hast du dieses Buch geschrieben?"
                  onChange={(value) => setField("autorMotivation", value)}
                />
              </div>
            )}

            {step === 5 && (
              <div className="grid gap-4">
                <p className="text-sm text-arena-muted">
                  Die 4 wichtigsten Punkte zum Mitnehmen auf der Schlussfolie:
                </p>
                {[0, 1, 2, 3].map((idx) => (
                  <TextField
                    key={idx}
                    label={`Punkt ${idx + 1}`}
                    value={slides.zusammenfassung[idx] || ""}
                    limit={slideFieldLimit("zusammenfassung", slides.zusammenfassung[idx]?.length ?? 0)}
                    disabled={!canEdit}
                    rows={2}
                    placeholder={`Zusammenfassung Punkt ${idx + 1}`}
                    onChange={(value) => setBullet(idx, value)}
                  />
                ))}
                <TextField
                  label="Interne Notiz (optional, erscheint nicht im Video)"
                  value={notes}
                  limit={limits.notes}
                  disabled={!canEdit}
                  rows={2}
                  placeholder="z. B. Hinweise zur Aussprache von Namen"
                  onChange={setNotes}
                />
              </div>
            )}

            {activeSpokenSlide ? (
              <div className="rounded-xl border border-arena-border-light bg-arena-bg/70 p-4 grid gap-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label htmlFor="buchvideo-speaker-text" className="font-sans text-sm font-bold text-arena-blue flex items-center gap-1.5">
                    <MicrophoneIcon className="size-4 text-arena-blue" />
                    Sprechertext für Folie {activeSpokenSlide} *
                  </label>
                  <span className="text-xs text-arena-muted">
                    {speakerWordCount} Wörter (~{Math.round((speakerWordCount / 130) * 60)} s Sprechzeit)
                  </span>
                </div>
                <p id="buchvideo-speaker-text-idea" className="text-sm text-arena-text">
                  <strong>Sprechidee:</strong> {SPEAKER_TEXT_IDEAS[activeSpokenSlide]}
                </p>
                <p id="buchvideo-speaker-text-tip" className="text-sm text-arena-muted">
                  Sich kurz zu halten ist nicht immer leicht. Konzentriere dich auf das Wichtigste.
                </p>
                <textarea
                  id="buchvideo-speaker-text"
                  rows={4}
                  className="input-base w-full bg-white"
                  disabled={!canEdit}
                  placeholder="Schreibe hier, was vorgelesen werden soll."
                  value={activeSpeakerText}
                  maxLength={speakerTextLimit}
                  aria-invalid={activeSpeakerText.length > speakerTextLimit}
                  aria-describedby="buchvideo-speaker-text-idea buchvideo-speaker-text-tip buchvideo-speaker-text-count"
                  onChange={(e) => setSpeakerText(activeSpokenSlide - 1, e.target.value)}
                />
                <CharacterCount count={activeSpeakerText.length} limit={speakerTextLimit} id="buchvideo-speaker-text-count" />
              </div>
            ) : (
              <p className="text-sm text-arena-muted">Die Schlussfolie bleibt stumm.</p>
            )}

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
                    disabled={busy}
                    className="btn flex items-center gap-1.5 text-sm"
                    onClick={() => saveProject(false)}
                  >
                    <CloudArrowUpIcon className="size-4" />
                    {saving ? "Speichert…" : "Als Entwurf speichern"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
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
                  showTextFitNote
                />
              </div>

              <p className="text-xs text-arena-muted text-center">
                Die Video-Dateien werden exakt in diesem Design direkt auf dem
                Server gerendert.
              </p>
            </section>

          </div>
        </div>
      </div>
    </main>
  );
}
