"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpTrayIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  PlayIcon,
  TrashIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import {
  ACCOUNT_CHANGED_EVENT,
  getStoredAccount,
  type LoggedInAccount,
} from "@/lib/client-account";

type ReviewVideo = {
  fileName: string;
  originalName?: string;
  reviewStatus?: "pending" | "approved" | "rejected";
  reviewNote?: string;
  reviewedAt?: string;
  size: number;
  uploadedAt: string;
};

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  pending: { label: "Offen", cls: "bg-yellow-100 text-yellow-800" },
  approved: { label: "OK", cls: "bg-green-100 text-green-800" },
  rejected: { label: "Fehler", cls: "bg-red-100 text-red-800" },
};

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function ReviewVideosPage() {
  const [account, setAccount] = useState<LoggedInAccount | null>(null);
  const [accountLoaded, setAccountLoaded] = useState(false);
  const [videos, setVideos] = useState<ReviewVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadCurrent, setUploadCurrent] = useState(0);
  const [uploadTotal, setUploadTotal] = useState(0);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [activeVideo, setActiveVideo] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [feedbackTarget, setFeedbackTarget] = useState<ReviewVideo | null>(null);
  const [feedbackNote, setFeedbackNote] = useState("");
  const [reviewBusy, setReviewBusy] = useState<string | null>(null);
  const [quickNotes, setQuickNotes] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Vordefinierte Fehlertexte laden
    setQuickNotes([
      "Audio fehlt",
      "Audio asynchron",
      "Bildqualität zu niedrig",
      "Falscher Inhalt",
      "Schnittfehler",
      "Dateiformat problematisch",
    ]);
  }, []);

  useEffect(() => {
    function sync() {
      setAccount(getStoredAccount());
      setAccountLoaded(true);
    }
    sync();
    window.addEventListener(ACCOUNT_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(ACCOUNT_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const loadVideos = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/bucharena/videos");
      if (res.status === 401) {
        setVideos([]);
        setMessage("Bitte melde dich an, um die Kontroll-Videos zu sehen.");
        setIsError(true);
        return;
      }
      const data = (await res.json()) as { videos?: ReviewVideo[] };
      setVideos(data.videos ?? []);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (accountLoaded) {
      if (account) void loadVideos();
      else setLoading(false);
    }
  }, [accountLoaded, account, loadVideos]);

  const isAdmin = account?.role === "ADMIN" || account?.role === "SUPERADMIN";

  const CHUNK_SIZE = 4 * 1024 * 1024; // 4 MB pro Chunk

  async function uploadSingleFile(file: File): Promise<string | null> {
    const uploadId = crypto.randomUUID();
    const totalChunks = Math.ceil(file.size / CHUNK_SIZE);

    for (let i = 0; i < totalChunks; i++) {
      const start = i * CHUNK_SIZE;
      const end = Math.min(start + CHUNK_SIZE, file.size);
      const chunk = file.slice(start, end);

      const formData = new FormData();
      formData.append("uploadId", uploadId);
      formData.append("chunkIndex", String(i));
      formData.append("totalChunks", String(totalChunks));
      formData.append("chunk", chunk, `chunk_${i}`);
      formData.append("fileSize", String(file.size));
      if (i === 0) formData.append("originalName", file.name);

      const err: string | null = await new Promise((resolve) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/bucharena/videos/upload-chunk");

        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            const chunkProgress = e.loaded / e.total;
            const overallProgress = (i + chunkProgress) / totalChunks;
            setUploadProgress(Math.round(overallProgress * 100));
          }
        };

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(null);
          } else {
            try {
              const data = JSON.parse(xhr.responseText);
              resolve(data.message || `${file.name}: Upload fehlgeschlagen.`);
            } catch {
              resolve(`${file.name}: Upload fehlgeschlagen.`);
            }
          }
        };
        xhr.onerror = () => resolve(`${file.name}: Netzwerkfehler.`);
        xhr.send(formData);
      });

      if (err) return err;
    }

    return null;
  }

  async function handleUpload(files: FileList) {
    const videoFiles = Array.from(files).filter((f) => f.type.startsWith("video/"));
    if (videoFiles.length === 0) {
      setMessage("Nur Videodateien sind erlaubt.");
      setIsError(true);
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    setUploadCurrent(0);
    setUploadTotal(videoFiles.length);
    setMessage("");
    setIsError(false);

    const errors: string[] = [];

    for (let i = 0; i < videoFiles.length; i++) {
      setUploadCurrent(i + 1);
      setUploadProgress(0);
      const err = await uploadSingleFile(videoFiles[i]);
      if (err) errors.push(err);
    }

    if (errors.length > 0) {
      setMessage(`${videoFiles.length - errors.length} von ${videoFiles.length} hochgeladen. Fehler: ${errors.join("; ")}`);
      setIsError(true);
    } else {
      setMessage(`${videoFiles.length} Video${videoFiles.length > 1 ? "s" : ""} erfolgreich hochgeladen.`);
      setIsError(false);
    }

    setUploading(false);
    setUploadProgress(0);
    setUploadCurrent(0);
    setUploadTotal(0);
    if (inputRef.current) inputRef.current.value = "";
    void loadVideos();
  }

  async function handleDelete(fileName: string) {
    setDeleting(true);
    setMessage("");
    try {
      const res = await fetch("/api/bucharena/videos", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName }),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) throw new Error(data.message ?? "Löschen fehlgeschlagen.");

      setMessage(data.message ?? "Video gelöscht.");
      setIsError(false);
      setDeleteTarget(null);
      if (activeVideo === fileName) setActiveVideo(null);
      setVideos((prev) => prev.filter((v) => v.fileName !== fileName));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Löschen fehlgeschlagen.");
      setIsError(true);
    } finally {
      setDeleting(false);
    }
  }

  async function handleReview(fileName: string, status: "approved" | "rejected", note?: string) {
    setReviewBusy(fileName);
    setMessage("");
    try {
      const res = await fetch("/api/bucharena/videos", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName, status, note }),
      });
      const data = (await res.json()) as {
        message?: string;
        reviewStatus?: string;
        reviewNote?: string;
        reviewedAt?: string;
      };
      if (!res.ok) throw new Error(data.message ?? "Aktion fehlgeschlagen.");

      setMessage(data.message ?? "Gespeichert.");
      setIsError(false);
      setVideos((prev) =>
        prev.map((v) =>
          v.fileName === fileName
            ? {
                ...v,
                reviewStatus: data.reviewStatus as ReviewVideo["reviewStatus"],
                reviewNote: data.reviewNote,
                reviewedAt: data.reviewedAt,
              }
            : v,
        ),
      );
      setFeedbackTarget(null);
      setFeedbackNote("");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Aktion fehlgeschlagen.");
      setIsError(true);
    } finally {
      setReviewBusy(null);
    }
  }

  if (!accountLoaded) {
    return (
      <main className="centered-main">
        <section className="card"><p>Lade …</p></section>
      </main>
    );
  }

  if (!account) {
    return (
      <main className="centered-main">
        <section className="card gap-3 text-center">
          <h1 className="page-title">Videos zur Kontrolle</h1>
          <p className="text-sm text-arena-muted">Bitte melde dich an, um die Videos anzusehen.</p>
          <Link href="/auth" className="btn btn-primary mx-auto">Zur Anmeldung</Link>
        </section>
      </main>
    );
  }

  return (
    <main className="top-centered-main">
      <section className="card">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h1 className="page-title">Videos zur Kontrolle</h1>
          <Link href="/social-media" className="btn btn-sm">← Zurück</Link>
        </div>

        {/* Upload-Bereich – nur für Admin */}
        {isAdmin && <div className="mt-4 p-4 border border-dashed border-arena-border rounded-xl text-center">
          <input
            ref={inputRef}
            type="file"
            accept="video/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const fl = e.target.files;
              if (fl && fl.length > 0) void handleUpload(fl);
            }}
          />
          {uploading ? (
            <div className="grid gap-2">
              <p className="text-sm font-medium">
                Video {uploadCurrent} / {uploadTotal} … {uploadProgress}%
              </p>
              <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-arena-blue transition-all"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-primary inline-flex items-center gap-2"
              onClick={() => inputRef.current?.click()}
            >
              <ArrowUpTrayIcon className="w-5 h-5" />
              Video hochladen
            </button>
          )}
          <p className="text-xs text-arena-muted mt-2">Max. 500 MB · MP4, WebM, MOV etc.</p>
        </div>}

        {/* Status-Nachricht */}
        {message && (
          <p className={`mt-3 text-sm ${isError ? "text-red-700" : "text-green-700"}`}>
            {message}
          </p>
        )}

        {/* Video-Player Overlay */}
        {activeVideo && (
          <div className="overlay-backdrop" onClick={() => setActiveVideo(null)}>
            <div
              className="bg-black rounded-xl overflow-hidden w-full max-w-4xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-4 py-2 bg-arena-blue text-white">
                <span className="text-sm truncate">{videos.find((v) => v.fileName === activeVideo)?.originalName ?? activeVideo}</span>
                <button
                  type="button"
                  className="text-white bg-transparent border-none cursor-pointer p-1"
                  onClick={() => setActiveVideo(null)}
                >
                  <XMarkIcon className="w-5 h-5" />
                </button>
              </div>
              <video
                className="w-full"
                controls
                autoPlay
                controlsList="nodownload"
                disablePictureInPicture
                onContextMenu={(e) => e.preventDefault()}
                style={{ maxHeight: "80vh" }}
              >
                <source
                  src={`/api/bucharena/videos/stream?file=${encodeURIComponent(activeVideo)}`}
                  type="video/mp4"
                />
                Dein Browser unterstützt dieses Videoformat nicht.
              </video>
            </div>
          </div>
        )}

        {/* Löschen-Bestätigung */}
        {deleteTarget && (
          <div className="overlay-backdrop" onClick={() => setDeleteTarget(null)}>
            <div
              className="bg-white rounded-xl p-5 w-full max-w-sm"
              onClick={(e) => e.stopPropagation()}
            >
              <h2 className="text-lg m-0 mb-3">Video löschen?</h2>
              <p className="text-sm text-arena-muted mb-4 break-all">{deleteTarget}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn btn-danger flex-1"
                  disabled={deleting}
                  onClick={() => void handleDelete(deleteTarget)}
                >
                  {deleting ? "Lösche …" : "Ja, löschen"}
                </button>
                <button
                  type="button"
                  className="btn flex-1"
                  onClick={() => setDeleteTarget(null)}
                >
                  Abbrechen
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Video-Liste */}
        <div className="mt-5">
          {loading ? (
            <p className="text-sm text-arena-muted">Lade Videos …</p>
          ) : videos.length === 0 ? (
            <p className="text-sm text-arena-muted">Noch keine Videos hochgeladen.</p>
          ) : (
            <div className="grid gap-2">
              {videos.map((v) => {
                const badge = STATUS_BADGE[v.reviewStatus ?? "pending"] ?? STATUS_BADGE.pending;
                const isBusy = reviewBusy === v.fileName;

                return (
                <div
                  key={v.fileName}
                  className="rounded-lg border border-arena-border hover:border-gray-400 transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-3">
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <PlayIcon className="w-6 h-6 text-arena-blue shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-medium truncate shrink min-w-0">{v.originalName ?? v.fileName}</p>
                          <span className={`inline-block text-[0.7rem] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap shrink-0 ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </div>
                        <p className="text-xs text-arena-muted">
                          {formatSize(v.size)} · {formatDate(v.uploadedAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      <button
                        type="button"
                        className="btn btn-sm inline-flex items-center gap-1"
                        onClick={() => setActiveVideo(v.fileName)}
                      >
                        <PlayIcon className="w-3.5 h-3.5" />
                        Ansehen
                      </button>
                      {isAdmin && (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm inline-flex items-center gap-1 !border-green-400 !text-green-700 hover:!bg-green-50"
                            disabled={isBusy}
                            onClick={() => void handleReview(v.fileName, "approved")}
                            title="Alles passt"
                          >
                            <CheckCircleIcon className="w-3.5 h-3.5" />
                            OK
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm inline-flex items-center gap-1 border-amber-300 text-amber-800 hover:bg-amber-50"
                            disabled={isBusy}
                            onClick={() => { setFeedbackTarget(v); setFeedbackNote(v.reviewNote ?? ""); }}
                            title="Fehler melden"
                          >
                            <ExclamationTriangleIcon className="w-3.5 h-3.5" />
                            Fehler
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger inline-flex items-center gap-1"
                            onClick={() => setDeleteTarget(v.fileName)}
                          >
                            <TrashIcon className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {/* Vorhandenes Feedback anzeigen */}
                  {v.reviewNote && (
                    <div className="px-3 pb-3 -mt-1">
                      <p className="text-xs rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-amber-900">
                        <strong>Feedback:</strong> {v.reviewNote}
                        {v.reviewedAt && (
                          <span className="text-amber-700 ml-1">({formatDate(v.reviewedAt)})</span>
                        )}
                      </p>
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Feedback-Overlay */}
        {feedbackTarget && (
          <div className="overlay-backdrop" onClick={() => setFeedbackTarget(null)}>
            <div
              className="bg-white rounded-xl p-5 w-full max-w-md"
              onClick={(e) => e.stopPropagation()}
            >
              <h2 className="text-lg m-0 mb-1">Fehler melden</h2>
              <p className="text-sm text-arena-muted mb-3 break-all">
                {feedbackTarget.originalName ?? feedbackTarget.fileName}
              </p>
              <label className="block">
                <span className="text-sm font-semibold">Was muss korrigiert werden?</span>
                <div className="flex flex-wrap gap-1 mt-2 mb-2">
                  {quickNotes.map((note) => (
                    <button
                      key={note}
                      type="button"
                      className="text-[0.7rem] px-2 py-1 rounded bg-gray-100 hover:bg-gray-200 border border-gray-300 transition-colors"
                      onClick={() => setFeedbackNote(prev => prev ? `${prev}\n${note}` : note)}
                    >
                      + {note}
                    </button>
                  ))}
                </div>
                <textarea
                  className="input-base w-full mt-1 min-h-[100px] resize-y"
                  value={feedbackNote}
                  onChange={(e) => setFeedbackNote(e.target.value)}
                  placeholder="Beschreibe den Fehler möglichst genau …"
                  autoFocus
                />
              </label>
              <div className="flex gap-2 mt-4">
                <button
                  type="button"
                  className="btn btn-primary flex-1"
                  disabled={!feedbackNote.trim() || reviewBusy === feedbackTarget.fileName}
                  onClick={() => void handleReview(feedbackTarget.fileName, "rejected", feedbackNote)}
                >
                  Feedback senden
                </button>
                <button
                  type="button"
                  className="btn btn-success flex-1 !bg-green-600 !text-white hover:!bg-green-700"
                  disabled={reviewBusy === feedbackTarget.fileName}
                  onClick={() => void handleReview(feedbackTarget.fileName, "approved", feedbackNote || undefined)}
                >
                  OK (Bestätigen)
                </button>
              </div>
              <button
                type="button"
                className="btn w-full mt-2"
                onClick={() => setFeedbackTarget(null)}
              >
                Abbrechen
              </button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
