"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ACCOUNT_CHANGED_EVENT,
  getStoredAccount,
  type LoggedInAccount,
} from "@/lib/client-account";
import {
  ArrowDownTrayIcon,
  ClockIcon,
  CheckIcon,
  XMarkIcon,
  ArrowPathIcon,
  FilmIcon,
  DocumentDuplicateIcon,
  DocumentTextIcon,
  SparklesIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ArchiveBoxIcon,
  TableCellsIcon,
  PlayIcon,
} from "@heroicons/react/24/outline";
import {
  buildInstagramCaption,
  cleanInstagramHandle,
  buildReelVideoFileName,
  buildReelTxtFileName,
  type ReelExportItem,
} from "@/lib/reel-export-utils";
import type { ReelRenderedVideoDTO } from "@/lib/reel-types";

interface ReelEntry extends ReelExportItem {
  _id: string;
  vorlageId?: string;
  isUnsubmittedVorlage?: boolean;
  hasVorlage?: boolean;
  bookTitle: string;
  author: string;
  genre?: string;
  geschlecht?: string;
  fileName: string;
  fileSize: number;
  filePath: string;
  notes?: string;
  beschreibung?: string;
  instagram?: string;
  authorInstagram?: string | null;
  submittedBy?: string;
  status: "pending" | "approved" | "rejected" | "done" | "generated";
  renderedVideo?: ReelRenderedVideoDTO | null;
  createdAt: string;
  updatedAt: string;
}

export default function AdminReelsNeuPage() {
  const router = useRouter();
  const [account, setAccount] = useState<LoggedInAccount | null>(null);
  const [submissions, setSubmissions] = useState<ReelEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<
    "all" | "pending" | "approved" | "done" | "rejected"
  >("all");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [renderingId, setRenderingId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedCaptions, setExpandedCaptions] = useState<Set<string>>(new Set());

  useEffect(() => {
    const s = () => setAccount(getStoredAccount());
    s();
    window.addEventListener(ACCOUNT_CHANGED_EVENT, s);
    window.addEventListener("storage", s);
    return () => {
      window.removeEventListener(ACCOUNT_CHANGED_EVENT, s);
      window.removeEventListener("storage", s);
    };
  }, []);

  useEffect(() => {
    if (account !== null && account.role !== "SUPERADMIN" && account.role !== "ADMIN") {
      router.push("/");
    }
  }, [account, router]);

  const loadReels = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ type: "reel-neu" });
      if (filter !== "all") params.set("status", filter);
      const res = await fetch(`/api/bucharena/submissions/admin?${params}`);
      const data = await res.json();
      if (data.success) {
        setSubmissions(data.submissions);
      } else {
        setError(data.error || "Laden fehlgeschlagen.");
      }
    } catch {
      setError("Laden fehlgeschlagen.");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    if (account?.role === "SUPERADMIN" || account?.role === "ADMIN") {
      void loadReels();
    }
  }, [account, loadReels]);

  const counts = useMemo(
    () => ({
      all: submissions.length,
      pending: submissions.filter((s) => s.status === "pending").length,
      approved: submissions.filter((s) => s.status === "approved").length,
      done: submissions.filter((s) => s.status === "done").length,
      rejected: submissions.filter((s) => s.status === "rejected").length,
    }),
    [submissions],
  );

  const fmtSize = (b?: number) => {
    if (!b) return "–";
    return b < 1024 * 1024
      ? `${(b / 1024).toFixed(1)} KB`
      : `${(b / (1024 * 1024)).toFixed(1)} MB`;
  };

  const fmtDate = (d: string) =>
    new Date(d).toLocaleDateString("de-DE", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

  const triggerDownload = async (url: string, fallbackName: string) => {
    const res = await fetch(url);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `Download fehlgeschlagen (${res.status})`);
    }
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = fallbackName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
  };

  const handleDownloadVideo = async (sub: ReelEntry) => {
    setError("");
    setRenderingId(sub._id);
    try {
      const name =
        sub.renderedVideo?.fileName ||
        buildReelVideoFileName(sub.bookTitle, sub.author);
      await triggerDownload(
        `/api/bucharena/submissions/admin/${sub._id}/video?download=1`,
        name,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "MP4-Download fehlgeschlagen.");
    } finally {
      setRenderingId(null);
    }
  };

  const handleDownloadTxt = async (sub: ReelEntry) => {
    setError("");
    try {
      const name = buildReelTxtFileName(sub.bookTitle, sub.author);
      await triggerDownload(
        `/api/bucharena/submissions/admin/${sub._id}/txt`,
        name,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "TXT-Download fehlgeschlagen.");
    }
  };

  const handleDownloadVideoAndTxt = async (sub: ReelEntry) => {
    await handleDownloadTxt(sub);
    await handleDownloadVideo(sub);
  };

  const handleRerenderVideo = async (sub: ReelEntry) => {
    setRenderingId(sub._id);
    setError("");
    setSuccessMsg("");
    try {
      const res = await fetch(`/api/bucharena/submissions/admin/${sub._id}/video`, {
        method: "POST",
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.error || "Rendern fehlgeschlagen.");
        return;
      }
      setSubmissions((prev) =>
        prev.map((x) =>
          x._id === sub._id ? { ...x, renderedVideo: data.renderedVideo } : x,
        ),
      );
      setSuccessMsg(`Video für „${sub.bookTitle}“ wurde neu generiert.`);
      setTimeout(() => setSuccessMsg(""), 3500);
    } catch {
      setError("Netzwerkfehler beim Rendern.");
    } finally {
      setRenderingId(null);
    }
  };

  const handleDownloadZipMp4Txt = async () => {
    setDownloadingZip(true);
    setError("");
    try {
      const targetIds = selected.size > 0 ? Array.from(selected) : [];
      const res = await fetch("/api/bucharena/submissions/admin/batch-v2", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids: targetIds.length > 0 ? targetIds : undefined,
          status: targetIds.length > 0 ? undefined : filter,
          scope: "neu",
          format: "mp4-txt",
          includeExcel: false,
          maxCount: 40,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "ZIP-Erstellung fehlgeschlagen.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Reels_Neu_Videos_TXT_${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 2500);
      setSuccessMsg("ZIP-Paket (MP4 + TXT) erfolgreich heruntergeladen!");
      setTimeout(() => setSuccessMsg(""), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Fehler beim Erstellen des ZIP-Pakets.");
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleExportExcel = async () => {
    const toExport =
      selected.size > 0 ? submissions.filter((s) => selected.has(s._id)) : submissions;
    if (toExport.length === 0) {
      setError("Keine Einträge zum Exportieren vorhanden.");
      return;
    }
    const { utils, writeFile } = await import("xlsx");
    const rows = toExport.map((s) => ({
      Title: s.bookTitle,
      Autor: s.author,
      Insta: cleanInstagramHandle(s.instagram || s.authorInstagram),
      Caption: buildInstagramCaption(s),
      Beschreibung: (s.beschreibung || "").trim(),
      Dateiname:
        s.renderedVideo?.fileName || buildReelVideoFileName(s.bookTitle, s.author),
      Genre: s.genre || "",
      Status: s.status,
    }));
    const ws = utils.json_to_sheet(rows);
    ws["!cols"] = [
      { wch: 35 },
      { wch: 25 },
      { wch: 25 },
      { wch: 90 },
      { wch: 90 },
      { wch: 45 },
      { wch: 25 },
      { wch: 15 },
    ];
    const wb = utils.book_new();
    utils.book_append_sheet(wb, ws, "Reels Neu");
    writeFile(wb, `Reels_Neu_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const copyCaptionToClipboard = (sub: ReelEntry) => {
    void navigator.clipboard.writeText(buildInstagramCaption(sub));
    setCopiedId(sub._id);
    setTimeout(() => setCopiedId(null), 2500);
  };

  const toggleCaptionExpand = (id: string) => {
    setExpandedCaptions((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelect = (id: string) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const toggleSelectAll = () =>
    setSelected((prev) =>
      prev.size === submissions.length ? new Set() : new Set(submissions.map((s) => s._id)),
    );

  const updateStatus = async (id: string, status: ReelEntry["status"]) => {
    setUpdatingId(id);
    try {
      const res = await fetch(`/api/bucharena/submissions/admin/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (json.success) {
        setSubmissions((s) => s.map((x) => (x._id === id ? { ...x, status } : x)));
      } else {
        setError(json.error || "Fehler beim Aktualisieren.");
      }
    } catch {
      setError("Fehler beim Aktualisieren.");
    } finally {
      setUpdatingId(null);
    }
  };

  const statusBadge = (s: string) => {
    switch (s) {
      case "generated":
        return (
          <span className="text-xs rounded-full px-2 py-0.5 font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
            Video erstellt
          </span>
        );
      case "pending":
        return (
          <span className="badge badge-warning gap-1">
            <ClockIcon className="h-3 w-3" /> Ausstehend
          </span>
        );
      case "approved":
        return (
          <span className="badge badge-success gap-1">
            <CheckIcon className="h-3 w-3" /> Genehmigt
          </span>
        );
      case "done":
        return (
          <span className="badge badge-info gap-1 bg-arena-bg text-arena-blue border-arena-border-light">
            <CheckIcon className="h-3 w-3" /> Erledigt
          </span>
        );
      case "rejected":
        return (
          <span className="badge badge-error gap-1">
            <XMarkIcon className="h-3 w-3" /> Abgelehnt
          </span>
        );
      default:
        return <span className="badge">{s}</span>;
    }
  };

  if (!account || (account.role !== "SUPERADMIN" && account.role !== "ADMIN")) return null;

  return (
    <main className="top-centered-main">
      <section className="card">
        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <FilmIcon className="h-8 w-8 text-arena-blue shrink-0" />
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="page-title">Reels Studio (Neu)</h1>
                <span className="bg-emerald-50 text-emerald-800 text-xs font-semibold px-2.5 py-0.5 rounded-full border border-emerald-200 flex items-center gap-1">
                  <SparklesIcon className="w-3.5 h-3.5" /> MP4 + TXT
                </span>
              </div>
              <p className="text-sm text-arena-muted m-0">
                Nur direkt generierte MP4-Reels (1080×1920) samt Begleit-<strong>.txt</strong> (Titel, Autor, Instagram, Beschreibung).
              </p>
            </div>
          </div>
          <div className="flex gap-2 flex-wrap items-center">
            <Link href="/admin/reel-einreichungen" className="btn btn-sm">
              Alte PPTX-Reels →
            </Link>
            <Link href="/admin" className="btn btn-sm">
              ← Admin
            </Link>
            <Link href="/social-media" className="btn btn-sm">
              ← Social Media
            </Link>
            <button onClick={() => void loadReels()} className="btn btn-sm gap-1">
              <ArrowPathIcon className="h-4 w-4" /> Aktualisieren
            </button>
          </div>
        </div>

        {/* Batch Action Bar */}
        <div className="card-info my-4 p-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <div className="font-bold text-arena-blue text-sm flex items-center gap-2">
                <ArchiveBoxIcon className="w-5 h-5" />
                Videos &amp; Beschreibungen (TXT) herunterladen
              </div>
              <p className="text-xs text-arena-muted m-0 mt-1">
                Alte PowerPoint-Einreichungen liegen getrennt unter{" "}
                <Link href="/admin/reel-einreichungen" className="text-arena-link underline">
                  Reel-Einreichungen (Alt)
                </Link>
                .
              </p>
            </div>
            <div className="flex gap-2 flex-wrap items-center">
              <button onClick={() => void handleExportExcel()} className="btn btn-sm gap-1.5">
                <TableCellsIcon className="h-4 w-4" />
                Excel {selected.size > 0 ? `(${selected.size})` : `(${submissions.length})`}
              </button>
              <button
                onClick={() => void handleDownloadZipMp4Txt()}
                disabled={downloadingZip || submissions.length === 0}
                className="btn btn-sm btn-primary gap-1.5"
              >
                {downloadingZip ? (
                  <ArrowPathIcon className="h-4 w-4 animate-spin" />
                ) : (
                  <ArchiveBoxIcon className="h-4 w-4" />
                )}
                {downloadingZip
                  ? "Erstelle ZIP…"
                  : selected.size > 0
                    ? `ZIP MP4 + TXT (${selected.size})`
                    : "ZIP MP4 + TXT laden"}
              </button>
            </div>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
            {error}
          </div>
        )}
        {successMsg && (
          <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-sm font-medium flex items-center gap-2">
            <CheckIcon className="w-4 h-4" /> {successMsg}
          </div>
        )}

        {/* Filter */}
        <div className="flex gap-2 mb-4 flex-wrap">
          {(
            [
              ["all", `Alle (${counts.all})`],
              ["pending", "Ausstehend"],
              ["approved", "Genehmigt"],
              ["done", "Erledigt"],
              ["rejected", "Abgelehnt"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`btn btn-sm ${filter === key ? "btn-primary" : ""}`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Select all */}
        {!loading && submissions.length > 0 && (
          <div className="flex items-center gap-2 mb-3">
            <input
              type="checkbox"
              id="select-all-neu"
              className="checkbox checkbox-sm"
              checked={selected.size === submissions.length && submissions.length > 0}
              onChange={toggleSelectAll}
            />
            <label htmlFor="select-all-neu" className="text-sm text-gray-600 cursor-pointer">
              Alle auswählen ({submissions.length})
              {selected.size > 0 && ` · ${selected.size} ausgewählt`}
            </label>
          </div>
        )}

        {/* List */}
        {loading ? (
          <div className="text-center py-16 text-arena-muted">Lade neue Reels…</div>
        ) : submissions.length === 0 ? (
          <div className="text-center py-16 text-arena-muted">
            <FilmIcon className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p className="m-0">Noch keine neuen MP4-Reels vorhanden.</p>
            <p className="text-xs mt-1 m-0">
              Sobald ein Autor unter{" "}
              <Link href="/social-media/reel-erstellen" className="text-arena-link underline">
                /social-media/reel-erstellen
              </Link>{" "}
              ein Video generiert, erscheint es hier automatisch.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {submissions.map((sub) => {
              const instaHandle = cleanInstagramHandle(sub.instagram || sub.authorInstagram);
              const captionExpanded = expandedCaptions.has(sub._id);
              const isCopied = copiedId === sub._id;
              const isReady = sub.renderedVideo?.status === "ready";
              const isPlaying = playingId === sub._id;
              const isBusyRender = renderingId === sub._id;

              return (
                <div
                  key={sub._id}
                  className={`bg-white rounded-xl border p-4 shadow-xs transition-all ${
                    selected.has(sub._id)
                      ? "border-arena-blue bg-arena-bg/30 ring-1 ring-arena-blue/30"
                      : "border-gray-200 hover:border-gray-300"
                  }`}
                >
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="flex items-start gap-3 flex-1 min-w-[280px]">
                      <input
                        type="checkbox"
                        className="checkbox checkbox-sm mt-1 shrink-0"
                        checked={selected.has(sub._id)}
                        onChange={() => toggleSelect(sub._id)}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <h3 className="font-bold text-gray-900 text-base m-0">
                            {sub.bookTitle}
                          </h3>
                          {statusBadge(sub.status)}
                          {isReady && (
                            <span className="text-[0.7rem] bg-emerald-50 text-emerald-800 font-semibold px-2 py-0.5 rounded-full border border-emerald-200">
                              MP4 bereit
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 text-sm text-gray-600 flex-wrap">
                          <span>
                            von <span className="font-semibold text-gray-800">{sub.author}</span>
                          </span>
                          {sub.submittedBy && (
                            <span className="text-arena-muted text-xs">(@{sub.submittedBy})</span>
                          )}
                          {instaHandle ? (
                            <a
                              href={`https://instagram.com/${instaHandle.replace(/^@/, "")}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs font-semibold text-arena-blue bg-arena-bg px-2 py-0.5 rounded-md border border-arena-border-light no-underline"
                            >
                              {instaHandle}
                            </a>
                          ) : (
                            <span className="text-xs text-arena-muted italic">
                              Kein Instagram angegeben
                            </span>
                          )}
                        </div>

                        {sub.beschreibung && (
                          <div className="mt-2 text-xs text-gray-700 bg-gray-50 border border-gray-100 rounded-lg p-2.5 line-clamp-3">
                            <span className="font-semibold">Beschreibung: </span>
                            {sub.beschreibung}
                          </div>
                        )}

                        <div className="flex items-center gap-2 text-xs text-arena-muted mt-2 flex-wrap">
                          <span>{fmtDate(sub.createdAt)}</span>
                          <span>·</span>
                          <span>
                            {fmtSize(sub.renderedVideo?.sizeBytes || sub.fileSize)}
                          </span>
                          {sub.renderedVideo?.durationSec && (
                            <>
                              <span>·</span>
                              <span>{sub.renderedVideo.durationSec.toFixed(1)} s</span>
                            </>
                          )}
                        </div>

                        {isPlaying && (
                          <div className="mt-3">
                            <video
                              controls
                              autoPlay
                              playsInline
                              className="max-h-[420px] rounded-lg bg-black shadow-xs"
                              src={`/api/bucharena/submissions/admin/${sub._id}/video`}
                            />
                          </div>
                        )}

                        {captionExpanded && (
                          <div className="mt-3 p-3 bg-arena-bg border border-arena-border-light rounded-xl text-xs space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-arena-blue">
                                Social-Media-Caption
                              </span>
                              <button
                                onClick={() => copyCaptionToClipboard(sub)}
                                className="btn btn-xs gap-1"
                              >
                                <DocumentDuplicateIcon className="w-3.5 h-3.5" />
                                {isCopied ? "Kopiert!" : "Kopieren"}
                              </button>
                            </div>
                            <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-gray-700 bg-white p-3 rounded-lg border border-arena-border-light max-h-48 overflow-y-auto m-0">
                              {buildInstagramCaption(sub)}
                            </pre>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex flex-col gap-2 shrink-0 items-end min-w-[190px]">
                      <button
                        onClick={() => void handleDownloadVideoAndTxt(sub)}
                        disabled={isBusyRender}
                        className="btn btn-sm btn-primary gap-1.5 w-full justify-center"
                      >
                        {isBusyRender ? (
                          <ArrowPathIcon className="h-4 w-4 animate-spin" />
                        ) : (
                          <ArrowDownTrayIcon className="h-4 w-4" />
                        )}
                        {isBusyRender ? "Erstelle MP4…" : "Video + TXT"}
                      </button>

                      <div className="flex gap-1.5 w-full">
                        <button
                          onClick={() => void handleDownloadVideo(sub)}
                          disabled={isBusyRender}
                          className="btn btn-xs gap-1 flex-1 justify-center"
                          title="Nur MP4-Video herunterladen"
                        >
                          <FilmIcon className="h-3.5 w-3.5" />
                          MP4
                        </button>
                        <button
                          onClick={() => void handleDownloadTxt(sub)}
                          className="btn btn-xs gap-1 flex-1 justify-center"
                          title="Nur TXT mit Titel, Autor, Insta & Beschreibung"
                        >
                          <DocumentTextIcon className="h-3.5 w-3.5" />
                          TXT
                        </button>
                      </div>

                      <div className="flex gap-1 w-full justify-end flex-wrap">
                        {isReady && (
                          <button
                            onClick={() => setPlayingId(isPlaying ? null : sub._id)}
                            className="btn btn-xs gap-1"
                          >
                            <PlayIcon className="h-3.5 w-3.5" />
                            {isPlaying ? "Schließen" : "Ansehen"}
                          </button>
                        )}
                        {sub.hasVorlage && (
                          <button
                            onClick={() => void handleRerenderVideo(sub)}
                            disabled={isBusyRender}
                            className="btn btn-xs gap-1"
                            title="MP4 aus der Vorlage neu generieren"
                          >
                            <ArrowPathIcon
                              className={`h-3.5 w-3.5 ${isBusyRender ? "animate-spin" : ""}`}
                            />
                            Neu rendern
                          </button>
                        )}
                        <button
                          onClick={() => toggleCaptionExpand(sub._id)}
                          className="btn btn-xs gap-0.5"
                        >
                          {captionExpanded ? (
                            <ChevronUpIcon className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDownIcon className="h-3.5 w-3.5" />
                          )}
                          Caption
                        </button>
                      </div>

                      {!sub.isUnsubmittedVorlage && (
                        <div className="flex gap-1 flex-wrap mt-1 justify-end">
                          {sub.status === "pending" && (
                            <>
                              <button
                                onClick={() => void updateStatus(sub._id, "approved")}
                                disabled={updatingId === sub._id}
                                className="btn btn-xs bg-emerald-600 text-white border-none gap-1"
                              >
                                <CheckIcon className="h-3 w-3" /> Genehmigen
                              </button>
                              <button
                                onClick={() => void updateStatus(sub._id, "rejected")}
                                disabled={updatingId === sub._id}
                                className="btn btn-xs bg-red-600 text-white border-none gap-1"
                              >
                                <XMarkIcon className="h-3 w-3" /> Ablehnen
                              </button>
                            </>
                          )}
                          {sub.status === "approved" && (
                            <button
                              onClick={() => void updateStatus(sub._id, "done")}
                              disabled={updatingId === sub._id}
                              className="btn btn-xs bg-arena-blue text-white border-none gap-1"
                            >
                              <CheckIcon className="h-3 w-3" /> Erledigt
                            </button>
                          )}
                          {(sub.status === "rejected" || sub.status === "done") && (
                            <button
                              onClick={() => void updateStatus(sub._id, "pending")}
                              disabled={updatingId === sub._id}
                              className="btn btn-xs gap-1"
                            >
                              <ArrowPathIcon className="h-3 w-3" /> Zurücksetzen
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
