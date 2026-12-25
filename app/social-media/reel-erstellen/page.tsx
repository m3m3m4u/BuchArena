"use client";

import { useState, useRef, useEffect, useCallback, useId, useMemo } from "react";
import Link from "next/link";
import {
  ACCOUNT_CHANGED_EVENT,
  getStoredAccount,
  type LoggedInAccount,
} from "@/lib/client-account";
import type { BookDocument } from "@/lib/books";
import { compressBuchvideoImage as compressImage } from "@/lib/buchvideo-client-image";
import GenrePicker from "@/app/components/genre-picker";
import ReelCanvasPreview from "./ReelCanvasPreview";
import {
  computeReelContentHash,
  createEmptyReelSlideData,
  getReelAuthorLabel,
  getReelAuthorSlideHeading,
  REEL_GESCHLECHT_OPTIONS,
  REEL_SLIDE_TITLES,
  REEL_TEXT_LIMITS as limits,
  REEL_USAGE_NOTICE,
  type ReelRenderedVideoDTO,
  type ReelSlideData,
  type ReelSlideNumber,
} from "@/lib/reel-types";
import {
  ArrowDownTrayIcon,
  ArrowPathIcon,
  CheckCircleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloudArrowUpIcon,
  ExclamationTriangleIcon,
  FilmIcon,
  FolderOpenIcon,
  MusicalNoteIcon,
  PhotoIcon,
  PlayIcon,
  PlusIcon,
  StopIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";

/* ── types ── */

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

interface SavedReel {
  _id: string;
  buchtitel: string;
  autorName: string;
  submissionId?: string;
  updatedAt: string;
  renderedVideo?: ReelRenderedVideoDTO;
}

interface MusikTrack {
  id: string;
  title: string;
  style: string;
  description: string;
  fileUrl: string;
  fileName: string;
  fileSize: number | null;
}

type EditorStep = 1 | 2 | 3 | 4;

const STEP_LABELS: Record<EditorStep, string> = {
  1: "Allgemeine Infos",
  2: "Worum geht's?",
  3: "Über Autor/in",
  4: "Musik & Video",
};

const DEFAULT_MUSIC_URL = "/reel-v2/default-music.mp3";

/* ── helpers ── */

async function loadRemoteImageAsDataUrl(src: string): Promise<string> {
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

function shortenCatalogText(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const prefix = text.slice(0, limit - 1).toWellFormed();
  const lastSpace = prefix.lastIndexOf(" ");
  return (lastSpace >= prefix.length - 16 ? prefix.slice(0, lastSpace) : prefix).trimEnd() + "…";
}

function fmtBytes(bytes?: number): string {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function CharacterCount({ count, limit, id }: { count: number; limit: number; id?: string }) {
  return (
    <span
      id={id}
      className={`text-xs tabular-nums ${count > limit ? "text-amber-700 font-semibold" : "text-arena-muted"}`}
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
  required,
  hint,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  limit: number;
  placeholder?: string;
  rows?: number;
  required?: boolean;
  hint?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const countId = `${id}-count`;
  const missing = required && !value.trim();
  const props = {
    id,
    disabled,
    placeholder,
    value,
    maxLength: Math.max(limit, value.length),
    className: `input-base w-full${missing ? " !border-amber-400" : ""}`,
    "aria-describedby": countId,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      onChange(e.target.value),
  };

  return (
    <div className="min-w-0 grid gap-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <label htmlFor={id} className="text-sm font-semibold text-arena-blue">
          {label}
          {required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
        <CharacterCount count={value.length} limit={limit} id={countId} />
      </div>
      {rows ? <textarea {...props} rows={rows} /> : <input {...props} type="text" />}
      {hint && <p className="text-xs text-arena-muted m-0">{hint}</p>}
    </div>
  );
}

export default function ReelErstellenPage() {
  const [account, setAccount] = useState<LoggedInAccount | null>(null);
  const [accountLoaded, setAccountLoaded] = useState(false);

  const [slides, setSlides] = useState<ReelSlideData>(createEmptyReelSlideData);
  const [geschlechtMode, setGeschlechtMode] = useState<string>("Autorin");
  const [geschlechtCustom, setGeschlechtCustom] = useState("");
  const [beschreibung, setBeschreibung] = useState("");
  const [instagram, setInstagram] = useState("");
  const [notiz, setNotiz] = useState("");
  const [musikTrackId, setMusikTrackId] = useState<string | null>(null);

  const [savedId, setSavedId] = useState<string | null>(null);
  const [submissionId, setSubmissionId] = useState<string | null>(null);
  const [renderedVideo, setRenderedVideo] = useState<ReelRenderedVideoDTO | null>(null);

  const [savedReels, setSavedReels] = useState<SavedReel[]>([]);
  const [showReels, setShowReels] = useState(false);

  const [step, setStep] = useState<EditorStep>(1);
  const [previewSlide, setPreviewSlide] = useState<ReelSlideNumber>(1);

  const [saving, setSaving] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [uploadingImage, setUploadingImage] = useState<"coverImg" | "autorImg" | null>(null);
  const [importingBook, setImportingBook] = useState(false);
  const [bookImportMessage, setBookImportMessage] = useState("");
  const [bookList, setBookList] = useState<
    { username: string; books: OwnBook[] } | { username: string; error: true } | null
  >(null);
  const [selectedBookId, setSelectedBookId] = useState("");

  const [musikTracks, setMusikTracks] = useState<MusikTrack[]>([]);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const previewCtxRef = useRef<AudioContext | null>(null);
  const previewSrcRef = useRef<AudioBufferSourceNode | null>(null);

  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [dirty, setDirty] = useState(false);
  const [videoBust, setVideoBust] = useState(0);

  const coverRef = useRef<HTMLInputElement>(null);
  const autorRef = useRef<HTMLInputElement>(null);

  const effectiveGeschlecht =
    geschlechtMode === "custom"
      ? getReelAuthorLabel(geschlechtCustom)
      : geschlechtMode;

  const effectiveSlides = useMemo<ReelSlideData>(
    () => ({ ...slides, geschlecht: effectiveGeschlecht }),
    [slides, effectiveGeschlecht],
  );

  const currentHash = useMemo(
    () => computeReelContentHash(effectiveSlides, musikTrackId),
    [effectiveSlides, musikTrackId],
  );

  const isVideoReady =
    renderedVideo?.status === "ready" && Boolean(renderedVideo.storageKey);
  const isVideoUpToDate =
    isVideoReady && renderedVideo?.contentHash === currentHash;
  const isVideoRendering =
    rendering || renderedVideo?.status === "rendering";

  /* ── lifecycle ── */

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

  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  // Keep preview slide synced when moving between steps 1..3
  useEffect(() => {
    if (step === 1 || step === 2 || step === 3) {
      setPreviewSlide(step);
    }
  }, [step]);

  // Load music tracks
  useEffect(() => {
    fetch("/api/musik")
      .then((r) => r.json())
      .then((d) => {
        if (d.tracks) setMusikTracks(d.tracks);
      })
      .catch(() => {});
  }, []);

  const username = account?.username;

  const loadReels = useCallback(async () => {
    try {
      const res = await fetch("/api/bucharena/reel-vorlagen");
      const json = await res.json();
      if (json.success) setSavedReels(json.vorlagen || []);
    } catch {
      // ignore
    }
  }, []);

  // Load saved reels, own catalog books & prefill Instagram handle
  useEffect(() => {
    if (!username) return;
    void loadReels();

    const controller = new AbortController();
    fetch("/api/books/list", {
      method: "POST",
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { books: OwnBook[] }) => {
        if (!controller.signal.aborted) setBookList({ username, books: d.books || [] });
      })
      .catch(() => {
        if (!controller.signal.aborted) setBookList({ username, error: true });
      });

    fetch("/api/profile/get", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username }),
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8_000)]),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const ig = d?.profile?.socialInstagram?.value?.trim();
        if (ig && !controller.signal.aborted) {
          setInstagram((prev) => prev || ig);
        }
      })
      .catch(() => {});

    return () => controller.abort();
  }, [username, loadReels]);

  // Poll when video is still rendering on the server
  useEffect(() => {
    if (!savedId || renderedVideo?.status !== "rendering") return;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/bucharena/reel-vorlagen/${savedId}`);
        const json = await res.json();
        if (json.success && json.vorlage?.renderedVideo) {
          setRenderedVideo(json.vorlage.renderedVideo);
          if (json.vorlage.submissionId) {
            setSubmissionId(json.vorlage.submissionId);
          }
          if (json.vorlage.renderedVideo.status === "ready") {
            setVideoBust(Date.now());
            setSuccessMsg("Dein Reel-Video ist fertig!");
            void loadReels();
          } else if (json.vorlage.renderedVideo.status === "failed") {
            setError(json.vorlage.renderedVideo.error || "Das Video konnte nicht generiert werden.");
          }
        }
      } catch {
        // retry next tick
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [savedId, renderedVideo?.status, loadReels]);

  /* ── audio preview ── */

  function stopPreview() {
    try {
      previewSrcRef.current?.stop();
    } catch {
      // ignore
    }
    previewCtxRef.current?.close().catch(() => {});
    previewSrcRef.current = null;
    previewCtxRef.current = null;
    setPreviewingId(null);
  }

  useEffect(() => () => stopPreview(), []);

  async function playTrimmedPreview(trackId: string, trackUrl: string) {
    stopPreview();
    setPreviewingId(trackId);
    try {
      const resp = await fetch(trackUrl);
      const ab = await resp.arrayBuffer();
      const ctx = new AudioContext();
      previewCtxRef.current = ctx;
      const buf = await ctx.decodeAudioData(ab);
      const targetDur = 12;
      const source = ctx.createBufferSource();
      source.buffer = buf;
      source.loop = buf.duration < targetDur;
      source.loopEnd = buf.duration;
      const gain = ctx.createGain();
      source.connect(gain);
      gain.connect(ctx.destination);
      gain.gain.setValueAtTime(1, 0);
      gain.gain.setValueAtTime(1, ctx.currentTime + 11);
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + targetDur);
      source.start(0);
      source.stop(ctx.currentTime + targetDur);
      previewSrcRef.current = source;
      source.onended = () => {
        ctx.close().catch(() => {});
        setPreviewingId(null);
      };
    } catch {
      setPreviewingId(null);
    }
  }

  /* ── field setters ── */

  function setField<K extends keyof ReelSlideData>(key: K, val: ReelSlideData[K]) {
    setSlides((prev) => ({ ...prev, [key]: val }));
    setDirty(true);
  }

  function handleResetNew() {
    if (dirty && !confirm("Ungespeicherte Änderungen verwerfen?")) return;
    stopPreview();
    setSlides(createEmptyReelSlideData());
    setGeschlechtMode("Autorin");
    setGeschlechtCustom("");
    setBeschreibung("");
    setNotiz("");
    setMusikTrackId(null);
    setSavedId(null);
    setSubmissionId(null);
    setRenderedVideo(null);
    setSelectedBookId("");
    setBookImportMessage("");
    setError("");
    setSuccessMsg("");
    setStep(1);
    setPreviewSlide(1);
    setDirty(false);
  }

  async function loadReel(id: string) {
    setError("");
    setSuccessMsg("");
    stopPreview();
    try {
      const res = await fetch(`/api/bucharena/reel-vorlagen/${id}`);
      const json = await res.json();
      if (!json.success || !json.vorlage) {
        setError("Reel konnte nicht geladen werden.");
        return;
      }
      const v = json.vorlage;
      const rawGeschlecht = getReelAuthorLabel(v.geschlecht);
      const isPreset = (REEL_GESCHLECHT_OPTIONS as readonly string[]).includes(rawGeschlecht);
      setGeschlechtMode(isPreset ? rawGeschlecht : "custom");
      setGeschlechtCustom(isPreset ? "" : rawGeschlecht);

      setSlides({
        buchtitel: v.buchtitel || "",
        untertitel: v.untertitel || "",
        autorName: v.autorName || "",
        geschlecht: rawGeschlecht,
        erscheinungsjahr: v.erscheinungsjahr || "",
        genre: v.genre || "",
        verlag: v.verlag || "",
        coverDesign: v.coverDesign || "",
        hintergrund: v.hintergrund || "",
        coverImg: v.coverImg || undefined,
        thema: v.thema || "",
        hauptfigur: v.hauptfigur || "",
        inhalte: v.inhalte || "",
        autorHerkunft: v.autorHerkunft || "",
        autorBeruf: v.autorBeruf || "",
        autorStil: v.autorStil || "",
        autorImg: v.autorImg || undefined,
      });
      setBeschreibung(v.beschreibung || "");
      setInstagram(v.instagram || "");
      setNotiz(v.notiz || "");
      setMusikTrackId(v.musikTrackId ?? null);
      setSavedId(id);
      setSubmissionId(v.submissionId || null);
      setRenderedVideo(v.renderedVideo || null);
      setVideoBust(Date.now());
      setShowReels(false);
      setDirty(false);
      setSuccessMsg(`Reel „${v.buchtitel || "Ohne Titel"}“ geladen.`);
    } catch {
      setError("Laden fehlgeschlagen.");
    }
  }

  async function deleteReel(id: string) {
    if (!confirm("Dieses Reel wirklich löschen?")) return;
    try {
      const res = await fetch(`/api/bucharena/reel-vorlagen/${id}`, { method: "DELETE" });
      const json = await res.json();
      if (!json.success) {
        setError(json.error || "Löschen fehlgeschlagen.");
        return;
      }
      setSavedReels((prev) => prev.filter((r) => r._id !== id));
      if (savedId === id) {
        setDirty(false);
        handleResetNew();
      }
    } catch {
      setError("Löschen fehlgeschlagen.");
    }
  }

  async function importOwnBook() {
    const currentBooks =
      bookList && bookList.username === username && "books" in bookList
        ? bookList.books
        : [];
    const book = currentBooks.find((b) => b.id === selectedBookId);
    if (!book || importingBook) return;
    setImportingBook(true);
    setBookImportMessage("");
    setError("");
    try {
      const coverUrl = book.coverImageUrl?.trim();
      const [authorsRes, coverRes] = await Promise.allSettled([
        loadBookAuthorData(book),
        coverUrl ? loadRemoteImageAsDataUrl(coverUrl) : Promise.resolve(undefined),
      ]);
      const fallbackAuthors = [
        book.ownerUsername,
        ...(book.coAuthors ?? [])
          .filter((c) => c.status === "confirmed")
          .map((c) => c.username),
      ].join(", ");
      const authorData = authorsRes.status === "fulfilled" ? authorsRes.value : undefined;
      const authorName = authorData?.names || fallbackAuthors;
      const isMultiple = authorName.includes(",");

      let authorImg: string | undefined;
      if (authorData?.imageUrl) {
        try {
          authorImg = await loadRemoteImageAsDataUrl(authorData.imageUrl);
        } catch {
          // optional
        }
      }

      const coverImg = coverRes.status === "fulfilled" ? coverRes.value : undefined;

      if (isMultiple) {
        setGeschlechtMode("Autoren");
        setGeschlechtCustom("");
      }

      setSlides((prev) => ({
        ...prev,
        buchtitel: shortenCatalogText(book.title.trim(), limits.buchtitel),
        untertitel: shortenCatalogText((book.subtitle ?? "").trim(), limits.untertitel),
        autorName: shortenCatalogText(authorName, limits.autorName),
        geschlecht: isMultiple ? "Autoren" : prev.geschlecht,
        erscheinungsjahr: book.publicationYear > 0 ? String(book.publicationYear) : prev.erscheinungsjahr,
        genre: shortenCatalogText((book.genre ?? "").trim(), limits.genre),
        verlag: shortenCatalogText((book.publisher ?? "").trim(), limits.verlag),
        coverImg: coverImg ?? prev.coverImg,
        autorImg: authorImg ?? prev.autorImg,
      }));
      if (book.description?.trim()) {
        setBeschreibung((prev) => prev || book.description.trim().slice(0, limits.beschreibung));
      }
      setDirty(true);
      setBookImportMessage(
        coverRes.status === "rejected"
          ? "Buchdaten übernommen. Das Cover konnte nicht geladen werden – bitte manuell hochladen."
          : coverImg
            ? "Buchdaten und Cover übernommen."
            : "Buchdaten übernommen (kein Cover hinterlegt).",
      );
    } finally {
      setImportingBook(false);
    }
  }

  async function handleImageUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    field: "coverImg" | "autorImg",
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setUploadingImage(field);
    setError("");
    try {
      const compressed = await compressImage(file);
      setField(field, compressed);
      if (field === "coverImg") setBookImportMessage("");
    } catch {
      setError(
        field === "coverImg"
          ? "Cover konnte nicht geladen werden."
          : "Autorfoto konnte nicht geladen werden.",
      );
    } finally {
      setUploadingImage(null);
    }
  }

  /* ── save / render / submit ── */

  const saveReel = useCallback(
    async (silent = false): Promise<string | null> => {
      if (!account) return null;
      if (!slides.buchtitel.trim()) {
        setError("Bitte gib zuerst einen Buchtitel auf Folie 1 an.");
        setStep(1);
        return null;
      }
      setSaving(true);
      setError("");
      if (!silent) setSuccessMsg("");
      try {
        const body = {
          ...slides,
          geschlecht: effectiveGeschlecht,
          beschreibung,
          instagram,
          notiz,
          musikTrackId,
          coverImg: slides.coverImg ?? null,
          autorImg: slides.autorImg ?? null,
        };
        let targetId = savedId;
        if (savedId) {
          const res = await fetch(`/api/bucharena/reel-vorlagen/${savedId}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
          const json = await res.json();
          if (!json.success) {
            setError(json.error || "Speichern fehlgeschlagen.");
            return null;
          }
          if (json.vorlage?.renderedVideo) {
            setRenderedVideo(json.vorlage.renderedVideo);
          }
        } else {
          const res = await fetch("/api/bucharena/reel-vorlagen", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
          const json = await res.json();
          if (!json.success || !json.id) {
            setError(json.error || "Speichern fehlgeschlagen.");
            return null;
          }
          targetId = json.id;
          setSavedId(json.id);
        }
        setDirty(false);
        if (!silent) setSuccessMsg("Entwurf gespeichert.");
        void loadReels();
        return targetId;
      } catch {
        setError("Speichern fehlgeschlagen.");
        return null;
      } finally {
        setSaving(false);
      }
    },
    [account, slides, effectiveGeschlecht, beschreibung, instagram, notiz, musikTrackId, savedId, loadReels],
  );

  async function generateVideo() {
    if (!slides.buchtitel.trim()) {
      setError("Bitte gib zuerst einen Buchtitel auf Folie 1 an.");
      setStep(1);
      return;
    }
    if (!slides.autorName.trim()) {
      setError("Bitte gib zuerst den Namen der Autorin / des Autors / der Autoren an.");
      setStep(1);
      return;
    }

    setError("");
    setSuccessMsg("");
    setRendering(true);
    try {
      const targetId = await saveReel(true);
      if (!targetId) return;

      const res = await fetch(`/api/bucharena/reel-vorlagen/${targetId}/render`, {
        method: "POST",
      });
      const json = await res.json();
      if (!json.success) {
        setError(json.error || "Video konnte nicht generiert werden.");
        return;
      }
      setRenderedVideo(json.renderedVideo || null);
      if (json.submissionId) {
        setSubmissionId(json.submissionId);
      }
      if (json.renderedVideo?.status === "ready") {
        setVideoBust(Date.now());
        setSuccessMsg("Dein Reel-Video (MP4) ist fertig! Du kannst es unten ansehen und herunterladen.");
        void loadReels();
      } else if (json.renderedVideo?.status === "rendering") {
        setSuccessMsg("Dein Video wird erstellt – einen kleinen Moment noch …");
      } else if (json.renderedVideo?.status === "failed") {
        setError(json.renderedVideo.error || "Beim Erstellen des Videos ist ein Fehler aufgetreten.");
      }
    } catch {
      setError("Netzwerkfehler beim Generieren des Videos.");
    } finally {
      setRendering(false);
    }
  }

  const currentBookList = bookList?.username === username ? bookList : null;
  const ownBooks = currentBookList && "books" in currentBookList ? currentBookList.books : [];
  const busy = saving || rendering || importingBook || uploadingImage !== null;

  /* ── render states ── */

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
        <section className="card max-w-lg text-center grid gap-3">
          <h1 className="page-title">Reel erstellen</h1>
          <p className="text-sm text-arena-muted m-0">
            Bitte melde dich an, um ein 9:16-Kurzvideo mit Live-Vorschau direkt im Browser zu erstellen und herunterzuladen.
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

  const isStepDone = (s: EditorStep) => {
    if (s === 1) return Boolean(slides.buchtitel.trim() && slides.autorName.trim());
    if (s === 2) return Boolean(slides.thema.trim() && slides.hauptfigur.trim() && slides.inhalte.trim());
    if (s === 3) return Boolean(slides.autorHerkunft.trim() || slides.autorBeruf.trim() || slides.autorStil.trim());
    return true;
  };

  return (
    <main className="top-centered-main">
      <div className="w-full grid gap-4">
        {/* Header */}
        <section className="card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <Link href="/social-media" className="text-sm text-arena-link hover:underline">
                  ← Social Media
                </Link>
                <span className="text-xs rounded-full bg-arena-bg text-arena-blue border border-arena-border-light px-2.5 py-0.5 font-semibold">
                  9:16 Reel · Direkt-Render
                </span>
                {submissionId && (
                  <span className="text-xs rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-0.5 font-semibold">
                    Bei BuchArena eingereicht
                  </span>
                )}
              </div>
              <h1 className="page-title mt-1">Reel erstellen (Live-Vorschau &amp; sofortiges MP4)</h1>
              <p className="text-sm text-arena-muted mt-0.5 m-0">
                Du siehst sofort auf jeder Folie, wie dein Reel aussieht, und kannst das fertige MP4-Video (1080×1920) direkt generieren und herunterladen.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                className="btn flex items-center gap-1.5 text-sm"
                onClick={() => {
                  if (!showReels) void loadReels();
                  setShowReels((v) => !v);
                }}
              >
                <FolderOpenIcon className="size-4" />
                Meine Reels ({savedReels.length})
              </button>
              <button
                type="button"
                className="btn flex items-center gap-1.5 text-sm"
                disabled={busy}
                onClick={handleResetNew}
              >
                <PlusIcon className="size-4" />
                Neues Reel
              </button>
            </div>
          </div>
        </section>

        {/* Nutzungsbedingung Banner (always prominent) */}
        <div
          role="note"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 flex items-start gap-2.5"
        >
          <ExclamationTriangleIcon className="size-5 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <strong>{REEL_USAGE_NOTICE}</strong>{" "}
            <span className="text-amber-900/80">
              Du darfst das fertige Reel frei auf Instagram, TikTok, YouTube Shorts &amp; Facebook teilen.
            </span>
          </div>
        </div>

        {/* Saved reels drawer */}
        {showReels && (
          <section className="card-base grid gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-sans text-base font-bold text-arena-blue m-0">
                Meine gespeicherten Reels
              </h2>
              <button
                type="button"
                className="text-xs text-arena-muted hover:text-arena-blue cursor-pointer bg-transparent border-none"
                onClick={() => setShowReels(false)}
              >
                Schließen
              </button>
            </div>
            {savedReels.length === 0 ? (
              <p className="text-sm text-arena-muted m-0">Noch keine Reels gespeichert.</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {savedReels.map((r) => (
                  <div
                    key={r._id}
                    className={`rounded-lg border p-3 flex items-center justify-between gap-3 ${
                      r._id === savedId
                        ? "border-arena-blue bg-arena-blue/5"
                        : "border-arena-border-light bg-white"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-arena-blue truncate m-0">
                        {r.buchtitel || "Ohne Titel"}
                      </p>
                      <p className="text-xs text-arena-muted truncate m-0">
                        {r.autorName || "–"} · {new Date(r.updatedAt).toLocaleDateString("de-DE")}
                      </p>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {r.renderedVideo?.status === "ready" && (
                          <span className="text-[11px] rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 font-semibold">
                            MP4 fertig
                          </span>
                        )}
                        {r.submissionId && (
                          <span className="text-[11px] rounded-full bg-arena-bg text-arena-blue border border-arena-border-light px-2 py-0.5 font-semibold">
                            Eingereicht
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        className="btn text-xs py-1 px-2.5"
                        disabled={busy}
                        onClick={() => void loadReel(r._id)}
                      >
                        Öffnen
                      </button>
                      <button
                        type="button"
                        className="p-1.5 rounded text-red-600 hover:bg-red-50 cursor-pointer bg-transparent border-none"
                        title="Löschen"
                        disabled={busy}
                        onClick={() => void deleteReel(r._id)}
                      >
                        <TrashIcon className="size-4" />
                      </button>
                    </div>
                  </div>
                ))}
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

        {/* Book catalog importer */}
        {ownBooks.length > 0 && (
          <div className="grid gap-2 rounded-lg border border-arena-border-light bg-arena-bg p-3">
            <label htmlFor="reel-own-book" className="text-sm font-semibold text-arena-blue">
              Eigenes Buch übernehmen (optional)
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                id="reel-own-book"
                className="input-base w-full min-w-0"
                value={selectedBookId}
                onChange={(e) => setSelectedBookId(e.target.value)}
                disabled={busy}
              >
                <option value="">– Buch auswählen –</option>
                {ownBooks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                    {b.subtitle ? ` – ${b.subtitle}` : ""}
                    {b.publicationYear > 0 ? ` (${b.publicationYear})` : ""}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn shrink-0"
                onClick={() => void importOwnBook()}
                disabled={busy || !selectedBookId}
              >
                Übernehmen
              </button>
            </div>
            {bookImportMessage && (
              <p role="status" className="text-xs text-arena-muted m-0">
                {bookImportMessage}
              </p>
            )}
          </div>
        )}

        {/* Stepper */}
        <div className="flex flex-wrap gap-2">
          {([1, 2, 3, 4] as EditorStep[]).map((num) => {
            const active = step === num;
            const complete = isStepDone(num);
            return (
              <button
                key={num}
                type="button"
                onClick={() => setStep(num)}
                className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold border transition-colors cursor-pointer ${
                  active
                    ? "bg-arena-blue text-white border-arena-blue"
                    : complete && num < 4
                      ? "bg-emerald-50 text-emerald-900 border-emerald-300 hover:bg-emerald-100"
                      : "bg-white text-arena-blue border-arena-border hover:bg-arena-bg"
                }`}
              >
                <span
                  className={`inline-flex size-5 items-center justify-center rounded-full text-xs font-bold ${
                    active ? "bg-white/20 text-white" : "bg-arena-bg text-arena-blue"
                  }`}
                >
                  {num}
                </span>
                <span>{num === 3 ? getReelAuthorSlideHeading(effectiveGeschlecht) : STEP_LABELS[num]}</span>
              </button>
            );
          })}
        </div>

        {/* Main 2-column workspace: Form left, Live Preview right */}
        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr] items-start">
          {/* Left: Form */}
          <fieldset className="card-base grid gap-5 min-w-0" disabled={importingBook}>
            <div className="flex items-center justify-between border-b border-arena-border-light pb-3">
              <h2 className="font-sans text-lg font-bold text-arena-blue m-0">
                {step === 3
                  ? `Folie 3: ${getReelAuthorSlideHeading(effectiveGeschlecht)}`
                  : step === 4
                    ? "Musik auswählen & Video generieren"
                    : `Folie ${step}: ${REEL_SLIDE_TITLES[step]}`}
              </h2>
            </div>

            {step === 1 && (
              <div className="grid gap-4">
                <TextField
                  label="Buchtitel"
                  required
                  value={slides.buchtitel}
                  limit={limits.buchtitel}
                  placeholder="z. B. Hüter – Die Ausbildung beginnt"
                  onChange={(v) => setField("buchtitel", v)}
                />
                <TextField
                  label="Untertitel (optional)"
                  value={slides.untertitel}
                  limit={limits.untertitel}
                  placeholder="Optionaler Untertitel"
                  onChange={(v) => setField("untertitel", v)}
                />

                <div className="grid gap-3 sm:grid-cols-2">
                  <TextField
                    label="Name(n)"
                    required
                    value={slides.autorName}
                    limit={limits.autorName}
                    placeholder="Vor- und Nachname(n)"
                    onChange={(v) => setField("autorName", v)}
                  />

                  <div className="grid gap-1.5 content-start">
                    <span className="text-sm font-semibold text-arena-blue">Bezeichnung *</span>
                    <div className="flex flex-wrap gap-2">
                      {REEL_GESCHLECHT_OPTIONS.map((opt) => (
                        <label
                          key={opt}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm cursor-pointer transition-colors ${
                            geschlechtMode === opt
                              ? "border-arena-blue bg-arena-blue/10 text-arena-blue font-semibold"
                              : "border-arena-border bg-white hover:bg-arena-bg"
                          }`}
                        >
                          <input
                            type="radio"
                            name="reel-geschlecht"
                            checked={geschlechtMode === opt}
                            onChange={() => {
                              setGeschlechtMode(opt);
                              setDirty(true);
                            }}
                            className="accent-arena-blue"
                          />
                          <span>{opt}</span>
                        </label>
                      ))}
                      <label
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm cursor-pointer transition-colors ${
                          geschlechtMode === "custom"
                            ? "border-arena-blue bg-arena-blue/10 text-arena-blue font-semibold"
                            : "border-arena-border bg-white hover:bg-arena-bg"
                        }`}
                      >
                        <input
                          type="radio"
                          name="reel-geschlecht"
                          checked={geschlechtMode === "custom"}
                          onChange={() => {
                            setGeschlechtMode("custom");
                            setDirty(true);
                          }}
                          className="accent-arena-blue"
                        />
                        <span>Eigene</span>
                      </label>
                    </div>
                    {geschlechtMode === "custom" && (
                      <input
                        className="input-base w-full"
                        maxLength={limits.geschlecht}
                        value={geschlechtCustom}
                        onChange={(e) => {
                          setGeschlechtCustom(e.target.value);
                          setDirty(true);
                        }}
                        placeholder="z. B. Herausgeberin, Autorinnen"
                      />
                    )}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <TextField
                    label="Erscheinungsjahr"
                    value={slides.erscheinungsjahr}
                    limit={limits.erscheinungsjahr}
                    placeholder="2026"
                    onChange={(v) => setField("erscheinungsjahr", v)}
                  />
                  <TextField
                    label="Verlag (optional)"
                    value={slides.verlag}
                    limit={limits.verlag}
                    placeholder="z. B. Independently published"
                    onChange={(v) => setField("verlag", v)}
                  />
                </div>

                <div className="grid gap-1">
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm font-semibold text-arena-blue">Genre</span>
                    <CharacterCount count={slides.genre.length} limit={limits.genre} />
                  </div>
                  <GenrePicker
                    compact
                    value={slides.genre}
                    onChange={(val) => setField("genre", val.slice(0, limits.genre))}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <TextField
                    label="Coverdesign (falls abweichend)"
                    value={slides.coverDesign}
                    limit={limits.coverDesign}
                    placeholder="Name des Coverdesigners"
                    onChange={(v) => setField("coverDesign", v)}
                  />
                  <TextField
                    label="Hintergrund (optional)"
                    value={slides.hintergrund}
                    limit={limits.hintergrund}
                    placeholder="z. B. basiert auf einer wahren Begebenheit"
                    onChange={(v) => setField("hintergrund", v)}
                  />
                </div>

                <div className="grid gap-1.5">
                  <span className="text-sm font-semibold text-arena-blue">Buchcover</span>
                  <input
                    ref={coverRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleImageUpload(e, "coverImg")}
                  />
                  <div className="flex items-center gap-3 flex-wrap">
                    {slides.coverImg && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={slides.coverImg}
                        alt="Cover"
                        className="h-20 rounded border border-arena-border shadow-xs object-contain"
                      />
                    )}
                    <button
                      type="button"
                      className="btn text-sm flex items-center gap-1.5"
                      disabled={busy}
                      onClick={() => coverRef.current?.click()}
                    >
                      <PhotoIcon className="size-4" />
                      {uploadingImage === "coverImg"
                        ? "Lädt…"
                        : slides.coverImg
                          ? "Cover ändern"
                          : "Cover hochladen"}
                    </button>
                    {slides.coverImg && (
                      <button
                        type="button"
                        className="text-xs text-red-600 hover:underline bg-transparent border-none cursor-pointer"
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
                <TextField
                  label="Thema"
                  required
                  value={slides.thema}
                  limit={limits.thema}
                  placeholder="z. B. Tod & Jenseits, Selbstfindung"
                  onChange={(v) => setField("thema", v)}
                />
                <TextField
                  label="Hauptfigur"
                  required
                  value={slides.hauptfigur}
                  limit={limits.hauptfigur}
                  placeholder="z. B. ein Verstorbener auf dem Weg zum Hüter"
                  onChange={(v) => setField("hauptfigur", v)}
                />
                <TextField
                  label="Inhalte"
                  required
                  rows={2}
                  value={slides.inhalte}
                  limit={limits.inhalte}
                  placeholder="z. B. Wahrheitssuche, Prüfungen, Freundschaft"
                  onChange={(v) => setField("inhalte", v)}
                />

                <div className="border-t border-arena-border-light pt-4 grid gap-4">
                  <TextField
                    label="Instagram-Account (für die Verlinkung / TXT-Datei)"
                    value={instagram}
                    limit={limits.instagram}
                    placeholder="z. B. @mein.autorenprofil"
                    onChange={(v) => {
                      setInstagram(v);
                      setDirty(true);
                    }}
                  />
                  <TextField
                    label="Buchbeschreibung für Social Media & Admins (TXT-Datei)"
                    rows={4}
                    value={beschreibung}
                    limit={limits.beschreibung}
                    placeholder="2–4 Sätze ohne Spoiler. Diese Beschreibung steht in der Admin-TXT-Datei und im Caption-Vorschlag."
                    onChange={(v) => {
                      setBeschreibung(v);
                      setDirty(true);
                    }}
                  />
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="grid gap-4">
                <TextField
                  label="Herkunft"
                  value={slides.autorHerkunft}
                  limit={limits.autorHerkunft}
                  placeholder="z. B. Österreich, Steiermark"
                  onChange={(v) => setField("autorHerkunft", v)}
                />
                <TextField
                  label="Beruf / Tätigkeit"
                  value={slides.autorBeruf}
                  limit={limits.autorBeruf}
                  placeholder="z. B. Mutter, Medienfachfrau, Mentaltrainerin"
                  onChange={(v) => setField("autorBeruf", v)}
                />
                <TextField
                  label="Schreibstil"
                  rows={2}
                  value={slides.autorStil}
                  limit={limits.autorStil}
                  placeholder="z. B. authentisch, emotional und tiefgründig"
                  onChange={(v) => setField("autorStil", v)}
                />

                <div className="grid gap-1.5">
                  <span className="text-sm font-semibold text-arena-blue">
                    Autorfoto (wird automatisch schwarz-weiß mit weichem Rand)
                  </span>
                  <input
                    ref={autorRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleImageUpload(e, "autorImg")}
                  />
                  <div className="flex items-center gap-3 flex-wrap">
                    {slides.autorImg && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={slides.autorImg}
                        alt="Autorfoto"
                        className="max-h-24 w-auto rounded-lg border border-arena-border object-contain grayscale"
                      />
                    )}
                    <button
                      type="button"
                      className="btn text-sm flex items-center gap-1.5"
                      disabled={busy}
                      onClick={() => autorRef.current?.click()}
                    >
                      <PhotoIcon className="size-4" />
                      {uploadingImage === "autorImg"
                        ? "Lädt…"
                        : slides.autorImg
                          ? "Foto ändern"
                          : "Foto hochladen"}
                    </button>
                    {slides.autorImg && (
                      <button
                        type="button"
                        className="text-xs text-red-600 hover:underline bg-transparent border-none cursor-pointer"
                        onClick={() => setField("autorImg", undefined)}
                      >
                        Ohne Foto
                      </button>
                    )}
                  </div>
                </div>

                <TextField
                  label="Interne Notiz (optional, erscheint nicht im Video)"
                  rows={2}
                  value={notiz}
                  limit={limits.notiz}
                  placeholder="Optionaler Hinweis ans BuchArena-Team"
                  onChange={(v) => {
                    setNotiz(v);
                    setDirty(true);
                  }}
                />
              </div>
            )}

            {step === 4 && (
              <div className="grid gap-4">
                <p className="text-sm text-arena-muted m-0">
                  Wähle die Hintergrundmusik für dein 12-Sekunden-Reel. Die Musik wird am Ende sanft (1&nbsp;s) ausgeblendet.
                </p>

                <div className="grid gap-2 max-h-[360px] overflow-y-auto pr-1">
                  {/* Standard-Musik */}
                  <label
                    className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 cursor-pointer transition-colors ${
                      musikTrackId === null
                        ? "border-arena-blue bg-arena-blue/5"
                        : "border-arena-border bg-white hover:bg-gray-50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="reel-music"
                      checked={musikTrackId === null}
                      onChange={() => {
                        stopPreview();
                        setMusikTrackId(null);
                        setDirty(true);
                      }}
                      className="accent-arena-blue shrink-0"
                    />
                    <MusicalNoteIcon className="size-4 text-arena-blue shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-arena-blue m-0">
                        Standard-Musik (BuchArena Reel)
                      </p>
                      <p className="text-xs text-arena-muted m-0">12 Sekunden, direkt startklar</p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm shrink-0"
                      onClick={(e) => {
                        e.preventDefault();
                        if (previewingId === "default") stopPreview();
                        else void playTrimmedPreview("default", DEFAULT_MUSIC_URL);
                      }}
                    >
                      {previewingId === "default" ? (
                        <StopIcon className="size-4" />
                      ) : (
                        <PlayIcon className="size-4" />
                      )}
                      <span className="hidden sm:inline text-xs">
                        {previewingId === "default" ? "Stopp" : "Anhören"}
                      </span>
                    </button>
                  </label>

                  {musikTracks.map((track) => {
                    const selected = musikTrackId === track.id;
                    const playing = previewingId === track.id;
                    return (
                      <label
                        key={track.id}
                        className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 cursor-pointer transition-colors ${
                          selected
                            ? "border-arena-blue bg-arena-blue/5"
                            : "border-arena-border bg-white hover:bg-gray-50"
                        }`}
                      >
                        <input
                          type="radio"
                          name="reel-music"
                          checked={selected}
                          onChange={() => {
                            stopPreview();
                            setMusikTrackId(track.id);
                            setDirty(true);
                          }}
                          className="accent-arena-blue shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium m-0">{track.title}</p>
                          {track.style && (
                            <p className="text-xs text-arena-muted m-0">{track.style}</p>
                          )}
                        </div>
                        {track.fileUrl && (
                          <button
                            type="button"
                            className="btn btn-sm shrink-0"
                            onClick={(e) => {
                              e.preventDefault();
                              if (playing) stopPreview();
                              else void playTrimmedPreview(track.id, track.fileUrl);
                            }}
                          >
                            {playing ? (
                              <StopIcon className="size-4" />
                            ) : (
                              <PlayIcon className="size-4" />
                            )}
                            <span className="hidden sm:inline text-xs">
                              {playing ? "Stopp" : "Anhören"}
                            </span>
                          </button>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Step navigation & Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-arena-border-light">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={step === 1}
                  className="btn text-sm disabled:opacity-40"
                  onClick={() => setStep((s) => Math.max(1, s - 1) as EditorStep)}
                >
                  <ChevronLeftIcon className="size-4" />
                  Zurück
                </button>
                {step < 4 && (
                  <button
                    type="button"
                    className="btn btn-primary text-sm"
                    onClick={() => setStep((s) => Math.min(4, s + 1) as EditorStep)}
                  >
                    Weiter
                    <ChevronRightIcon className="size-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn text-sm"
                  disabled={busy}
                  onClick={() => void saveReel(false)}
                >
                  {saving ? (
                    <ArrowPathIcon className="size-4 animate-spin" />
                  ) : (
                    <CloudArrowUpIcon className="size-4" />
                  )}
                  {saving ? "Speichert…" : "Speichern"}
                </button>

                <button
                  type="button"
                  className="btn btn-primary text-sm"
                  disabled={busy || isVideoRendering}
                  onClick={() => void generateVideo()}
                >
                  {isVideoRendering ? (
                    <ArrowPathIcon className="size-4 animate-spin" />
                  ) : (
                    <FilmIcon className="size-4" />
                  )}
                  {isVideoRendering
                    ? "Video wird erstellt…"
                    : isVideoReady && !isVideoUpToDate
                      ? "Video neu generieren"
                      : "Video jetzt generieren"}
                </button>
              </div>
            </div>
          </fieldset>

          {/* Right: Live Preview + Direct Video Player */}
          <div className="grid gap-4 sticky top-4">
            <section className="card-base grid gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="font-sans text-sm font-bold text-arena-blue flex items-center gap-1.5 m-0">
                  <FilmIcon className="size-4" />
                  Live-Vorschau (Folie {previewSlide}/3)
                </h2>
                <div className="inline-flex rounded-lg border border-arena-border p-0.5 bg-arena-bg">
                  {([1, 2, 3] as ReelSlideNumber[]).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => {
                        setPreviewSlide(n);
                        setStep(n);
                      }}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer border-none ${
                        previewSlide === n
                          ? "bg-arena-blue text-white"
                          : "text-arena-muted bg-transparent"
                      }`}
                    >
                      Folie {n}
                    </button>
                  ))}
                </div>
              </div>

              <div className="max-w-[300px] w-full mx-auto">
                <ReelCanvasPreview
                  data={effectiveSlides}
                  slideNumber={previewSlide}
                  showTextFitNote
                />
              </div>

              <p className="text-xs text-arena-muted text-center m-0">
                Dein MP4-Video (1080×1920, 12&nbsp;s) wird exakt in diesem Design gerendert.
              </p>
            </section>

            {/* Generated Video Card */}
            <section className="card-base grid gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-sans text-sm font-bold text-arena-blue m-0">
                  Dein fertiges Reel-Video
                </h2>
                {isVideoReady && !isVideoUpToDate && (
                  <span className="text-[11px] rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 font-semibold">
                    Änderungen nicht im Video
                  </span>
                )}
              </div>

              {isVideoRendering ? (
                <div className="rounded-lg border border-arena-border-light bg-arena-bg p-4 text-center text-sm text-arena-blue flex items-center justify-center gap-2">
                  <ArrowPathIcon className="size-5 animate-spin" />
                  <span>Dein MP4-Video wird gerade erstellt …</span>
                </div>
              ) : isVideoReady && savedId ? (
                <div className="grid gap-3">
                  <video
                    key={`${savedId}-${videoBust}`}
                    controls
                    playsInline
                    preload="metadata"
                    className="mx-auto max-h-[420px] w-auto rounded-lg bg-black shadow-xs"
                    src={`/api/bucharena/reel-vorlagen/${savedId}/video?v=${videoBust}`}
                  />
                  <div className="text-xs text-arena-muted text-center">
                    {renderedVideo?.fileName}
                    {renderedVideo?.sizeBytes ? ` · ${fmtBytes(renderedVideo.sizeBytes)}` : ""}
                    {renderedVideo?.durationSec ? ` · ${renderedVideo.durationSec.toFixed(1)} s` : ""}
                  </div>
                  <a
                    href={`/api/bucharena/reel-vorlagen/${savedId}/video?download=1`}
                    className="btn btn-primary text-sm flex items-center justify-center gap-1.5 no-underline"
                  >
                    <ArrowDownTrayIcon className="size-4" />
                    MP4-Video herunterladen
                  </a>
                </div>
              ) : (
                <div className="grid gap-2">
                  <p className="text-xs text-arena-muted m-0">
                    Klicke auf <strong>„Video jetzt generieren“</strong>, um dein MP4 sofort zu erstellen und herunterzuladen.
                  </p>
                  <button
                    type="button"
                    className="btn btn-primary text-sm flex items-center justify-center gap-1.5"
                    disabled={busy}
                    onClick={() => void generateVideo()}
                  >
                    <FilmIcon className="size-4" />
                    Video jetzt generieren
                  </button>
                </div>
              )}

              <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2 m-0">
                <strong>{REEL_USAGE_NOTICE}</strong>
              </p>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}
