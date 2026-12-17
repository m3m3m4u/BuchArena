"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  ACCOUNT_CHANGED_EVENT,
  getStoredAccount,
  type LoggedInAccount,
} from "@/lib/client-account";
import {
  DocumentTextIcon,
  CloudArrowUpIcon,
  CheckCircleIcon,
  ClockIcon,
  UserIcon,
  MusicalNoteIcon,
  ArrowDownTrayIcon,
  TrashIcon,
  PlusIcon,
} from "@heroicons/react/24/outline";

interface Mp3File {
  fileName: string;
  path: string;
  url: string;
  uploadedAt: string;
  uploadedBy?: string;
}

/** Erzeugt eine Proxy-Download-URL statt direktem WebDAV-Zugang */
function proxyUrl(path: string, name?: string) {
  let url = `/api/bucharena/sprecher/download?path=${encodeURIComponent(path)}`;
  if (name) url += `&name=${encodeURIComponent(name)}`;
  return url;
}

interface SprecherText {
  _id: string;
  pdfFileName: string;
  pdfPath: string;
  pdfUrl: string;
  title: string;
  sprecherName?: string;
  bookedAt?: string;
  mp3Files: Mp3File[];
  status: "offen" | "gebucht" | "erledigt";
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export default function SprecherTextePage() {
  const [account, setAccount] = useState<LoggedInAccount | null>(null);
  const isAdmin = account?.role === "SUPERADMIN" || account?.role === "ADMIN";

  const [texte, setTexte] = useState<SprecherText[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"alle" | "offen" | "gebucht" | "erledigt">("alle");

  // Admin: PDF Upload
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [uploadFiles, setUploadFiles] = useState<FileList | null>(null);
  const [uploading, setUploading] = useState(false);

  // User: Name eintragen / MP3 Upload
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [mp3UploadId, setMp3UploadId] = useState<string | null>(null);
  const [mp3Files, setMp3Files] = useState<FileList | null>(null);
  const [mp3UploaderName, setMp3UploaderName] = useState("");
  const [mp3Uploading, setMp3Uploading] = useState(false);

  useEffect(() => {
    const s = () => setAccount(getStoredAccount());
    s();
    window.addEventListener(ACCOUNT_CHANGED_EVENT, s);
    window.addEventListener("storage", s);
    return () => { window.removeEventListener(ACCOUNT_CHANGED_EVENT, s); window.removeEventListener("storage", s); };
  }, []);

  const loadTexte = useCallback(async () => {
    try {
      const params = filter !== "alle" ? `?status=${filter}` : "";
      const res = await fetch(`/api/bucharena/sprecher${params}`);
      const data = await res.json();
      if (data.success) setTexte(data.texte);
      else setError(data.error || "Fehler beim Laden");
    } catch { setError("Netzwerkfehler"); }
    finally { setLoading(false); }
  }, [filter]);

  useEffect(() => { loadTexte(); }, [loadTexte]);

  // Admin: PDF hochladen
  const handlePdfUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFiles || uploadFiles.length === 0) return;
    setUploading(true);
    let successCount = 0, failCount = 0;
    for (let i = 0; i < uploadFiles.length; i++) {
      const fd = new FormData();
      fd.append("file", uploadFiles[i]);
      try {
        const res = await fetch("/api/bucharena/sprecher", { method: "POST", body: fd });
        const data = await res.json();
        if (data.success) successCount++;
        else failCount++;
      } catch { failCount++; }
    }
    setShowUploadForm(false);
    setUploadFiles(null);
    loadTexte();
    setUploading(false);
    if (failCount > 0) alert(`${successCount} von ${uploadFiles.length} Dateien erfolgreich. ${failCount} fehlgeschlagen.`);
  };

  // User: Namen eintragen
  const handleSaveName = async (textId: string) => {
    try {
      const res = await fetch(`/api/bucharena/sprecher/${textId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sprecherName: editName.trim() }) });
      const data = await res.json();
      if (data.success) { setEditingId(null); setEditName(""); loadTexte(); }
      else alert(data.error || "Fehler");
    } catch { alert("Netzwerkfehler"); }
  };

  // User: MP3 hochladen
  const handleMp3Upload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mp3Files || !mp3UploadId || mp3Files.length === 0) return;
    setMp3Uploading(true);
    let successCount = 0, failCount = 0;
    for (let i = 0; i < mp3Files.length; i++) {
      const fd = new FormData();
      fd.append("file", mp3Files[i]);
      if (mp3UploaderName.trim()) fd.append("uploaderName", mp3UploaderName.trim());
      try {
        const res = await fetch(`/api/bucharena/sprecher/${mp3UploadId}/mp3`, { method: "POST", body: fd });
        const data = await res.json();
        if (data.success) successCount++;
        else failCount++;
      } catch { failCount++; }
    }
    setMp3UploadId(null); setMp3Files(null); setMp3UploaderName("");
    loadTexte();
    setMp3Uploading(false);
    if (failCount > 0) alert(`${successCount} von ${mp3Files.length} MP3s erfolgreich. ${failCount} fehlgeschlagen.`);
  };

  // Admin: Status ändern
  const handleStatusChange = async (textId: string, status: string) => {
    try {
      const res = await fetch(`/api/bucharena/sprecher/${textId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
      const data = await res.json();
      if (data.success) loadTexte();
      else alert(data.error || "Fehler");
    } catch { alert("Netzwerkfehler"); }
  };

  // Admin: Text löschen
  const handleDelete = async (textId: string) => {
    if (!confirm("Diesen Text wirklich löschen? Alle zugehörigen Dateien werden ebenfalls gelöscht.")) return;
    try {
      const res = await fetch(`/api/bucharena/sprecher?id=${textId}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) loadTexte();
      else alert(data.error || "Fehler");
    } catch { alert("Netzwerkfehler"); }
  };

  // Admin: MP3 löschen
  const handleDeleteMp3 = async (textId: string, mp3Index: number) => {
    if (!confirm("Diese MP3 wirklich löschen?")) return;
    try {
      const res = await fetch(`/api/bucharena/sprecher/${textId}/mp3?mp3Index=${mp3Index}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) loadTexte();
      else alert(data.error || "Fehler");
    } catch { alert("Netzwerkfehler"); }
  };

  const statusBadge = (status: string) => {
    const map: Record<string, { classes: string; icon: typeof ClockIcon; label: string }> = {
      offen: { classes: "bg-green-50 text-green-800", icon: ClockIcon, label: "Offen" },
      gebucht: { classes: "bg-amber-50 text-amber-800", icon: UserIcon, label: "Gebucht" },
      erledigt: { classes: "bg-blue-50 text-blue-800", icon: CheckCircleIcon, label: "Erledigt" },
    };
    const m = map[status];
    if (!m) return null;
    const Icon = m.icon;
    return (
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${m.classes}`}>
        <Icon className="w-3 h-3" />{m.label}
      </span>
    );
  };

  if (loading) return <main className="top-centered-main"><section className="card"><p>Lade Sprecher-Texte...</p></section></main>;

  return (
    <main className="top-centered-main">
      <section className="card gap-4">
        <div className="text-center">
          <h1 className="font-sans text-3xl font-extrabold text-arena-blue max-sm:text-2xl tracking-tight">Sprecher-Texte</h1>
          <p className="font-sans text-arena-muted mt-1.5 text-sm">Wähle einen Text aus, trage deinen Namen ein und lade deine Aufnahme hoch.</p>
        </div>

        <div className="rounded-lg border border-arena-border-light bg-arena-bg/70 px-4 py-2.5 text-sm text-arena-muted text-center">
          <strong className="text-arena-blue">Hinweis:</strong> Für neue 5-Folien-Buchvideos gibt es jetzt den{" "}
          <Link href="/sprecher-videos" className="text-arena-link hover:underline font-medium">
            neuen Sprecher-Bereich
          </Link>
          . Bestehende PDF-Texte bleiben hier weiterhin verfügbar.
        </div>

        {/* Filter */}
        <div className="segmented-control justify-center max-w-md mx-auto mb-4">
          {(["alle", "offen", "gebucht", "erledigt"] as const).map(f => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`segmented-control-btn ${filter === f ? "active" : ""}`}
            >
              {f.charAt(0).toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>

        {/* Admin: PDF Upload Button */}
        {isAdmin && (
          <div className="flex justify-center">
            <button onClick={() => setShowUploadForm(!showUploadForm)} className="btn btn-primary flex items-center gap-1.5">
              <PlusIcon className="w-4 h-4" />Neuen Text hochladen
            </button>
          </div>
        )}

        {/* Admin: Upload Form */}
        {isAdmin && showUploadForm && (
          <form onSubmit={handlePdfUpload} className="card-tip grid gap-2.5">
            <h3 className="font-sans font-bold text-arena-blue text-base m-0">Sprecher-Texte hochladen</h3>
            <p className="font-sans m-0 text-xs text-arena-muted">Der Titel wird automatisch aus dem Dateinamen übernommen (ohne .pdf)</p>
            <label className="font-sans grid gap-1 text-sm font-bold text-arena-blue">
              PDF-Dateien (mehrere möglich)
              <input type="file" accept=".pdf" multiple onChange={e => setUploadFiles(e.target.files)} className="input-base font-normal" required />
              {uploadFiles && uploadFiles.length > 0 && <span className="font-sans text-xs text-arena-muted font-normal">{uploadFiles.length} Datei(en) ausgewählt</span>}
            </label>
            <div className="flex gap-1.5">
              <button type="submit" className="btn btn-primary" disabled={uploading}>{uploading ? "Lädt hoch..." : "Hochladen"}</button>
              <button type="button" onClick={() => setShowUploadForm(false)} className="btn">Abbrechen</button>
            </div>
          </form>
        )}

        {/* Error */}
        {error && <p className="font-sans text-red-700 bg-red-50 px-3 py-2.5 rounded-lg text-sm">{error}</p>}

        {/* List */}
        {texte.length === 0 ? (
          <p className="font-sans text-center text-arena-muted py-8 text-sm">Keine Texte gefunden.</p>
        ) : (
          <div className="grid gap-2.5">
            {texte.map(text => (
              <div key={text._id} className={text.status === "erledigt" ? "card-info" : text.status === "gebucht" ? "card-tip" : "card-base"}>
                {/* Header */}
                <div className="flex gap-2.5 flex-wrap items-start">
                  <div className="p-1.5 bg-arena-bg rounded-lg shrink-0">
                    <DocumentTextIcon className="w-5 h-5 text-arena-blue" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                      <strong className="font-sans font-bold text-arena-blue text-base">{text.title}</strong>
                      {statusBadge(text.status)}
                    </div>
                    <p className="font-sans text-[0.82rem] text-arena-muted">{text.pdfFileName}</p>

                    {text.sprecherName && <p className="font-sans mt-1 text-[0.9rem] text-arena-text"><strong>Sprecher:</strong> {text.sprecherName}</p>}

                    {/* MP3s */}
                    {text.mp3Files.length > 0 && (
                      <div className="mt-2.5 grid gap-1">
                        <p className="font-sans text-[0.85rem] font-bold text-arena-blue mt-2">Hochgeladene MP3s:</p>
                        {text.mp3Files.map((mp3, idx) => (
                          <div key={idx} className="font-sans flex items-center gap-1.5 text-[0.82rem] bg-black/5 px-2.5 py-1.5 rounded-md flex-wrap">
                            <MusicalNoteIcon className="w-3.5 h-3.5 text-green-600 shrink-0" />
                            <span className="flex-1 min-w-0 break-all">{mp3.fileName}</span>
                            {mp3.uploadedBy && <span className="text-gray-400">von {mp3.uploadedBy}</span>}
                            <a href={proxyUrl(mp3.path, mp3.fileName)} download={mp3.fileName} className="text-arena-blue p-1.5 -m-1 inline-flex" title="Herunterladen"><ArrowDownTrayIcon className="w-4 h-4 sm:w-3.5 sm:h-3.5" /></a>
                            {isAdmin && <button onClick={() => handleDeleteMp3(text._id, idx)} className="text-red-600 bg-transparent border-none cursor-pointer p-1.5 -m-1" title="Löschen"><TrashIcon className="w-4 h-4 sm:w-3.5 sm:h-3.5" /></button>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap gap-1 shrink-0 max-[500px]:w-full">
                    <a href={proxyUrl(text.pdfPath, text.pdfFileName)} download={text.pdfFileName} className="btn btn-sm flex items-center gap-1" title="PDF herunterladen">
                      <ArrowDownTrayIcon className="w-3.5 h-3.5" />PDF
                    </a>
                    {account && text.status !== "erledigt" && (
                      <button onClick={() => { setMp3UploadId(text._id); setMp3Files(null); setMp3UploaderName(text.sprecherName || ""); }} className="btn btn-sm flex items-center gap-1 bg-green-50 text-green-800">
                        <CloudArrowUpIcon className="w-3.5 h-3.5" />MP3
                      </button>
                    )}
                    {isAdmin && (
                      <>
                        <select value={text.status} onChange={e => handleStatusChange(text._id, e.target.value)} className="input-base w-auto text-xs px-1.5 py-1">
                          <option value="offen">Offen</option>
                          <option value="gebucht">Gebucht</option>
                          <option value="erledigt">Erledigt</option>
                        </select>
                        <button onClick={() => handleDelete(text._id)} className="btn btn-sm btn-danger" title="Löschen"><TrashIcon className="w-3.5 h-3.5" /></button>
                      </>
                    )}
                  </div>
                </div>

                {/* Name eintragen */}
                {account && text.status !== "erledigt" && editingId !== text._id && !text.sprecherName && (
                  <div className="mt-2.5 pt-2.5 border-t border-arena-border-light">
                    <button onClick={() => { setEditingId(text._id); setEditName(""); }} className="font-sans font-bold text-[0.85rem] text-arena-blue bg-transparent border-none cursor-pointer flex items-center gap-1 min-h-[44px] sm:min-h-0 py-2 sm:py-0">
                      <UserIcon className="w-4 h-4 sm:w-3.5 sm:h-3.5" />Meinen Namen eintragen
                    </button>
                  </div>
                )}

                {editingId === text._id && (
                  <div className="mt-2.5 pt-2.5 border-t border-arena-border-light flex gap-1.5 flex-wrap">
                    <input type="text" value={editName} onChange={e => setEditName(e.target.value)} placeholder="Dein Name" className="input-base flex-1 font-sans" />
                    <button onClick={() => handleSaveName(text._id)} className="btn btn-primary text-[0.85rem]" disabled={!editName.trim()}>Speichern</button>
                    <button onClick={() => setEditingId(null)} className="btn text-[0.85rem]">Abbrechen</button>
                  </div>
                )}

                {/* MP3 Upload Form */}
                {mp3UploadId === text._id && (
                  <form onSubmit={handleMp3Upload} className="mt-2.5 pt-2.5 border-t border-arena-border-light grid gap-1.5">
                    <h4 className="font-sans font-bold text-arena-blue text-[0.9rem] m-0">MP3(s) hochladen</h4>
                    <div className="flex gap-1.5 max-sm:flex-col sm:flex-row flex-wrap">
                      <input type="text" value={mp3UploaderName} onChange={e => setMp3UploaderName(e.target.value)} placeholder="Dein Name (optional)" className="input-base flex-1 font-sans" />
                      <input type="file" accept=".mp3" multiple onChange={e => setMp3Files(e.target.files)} className="input-base flex-1 font-sans" required />
                    </div>
                    {mp3Files && mp3Files.length > 0 && <span className="font-sans text-xs text-arena-muted">{mp3Files.length} Datei(en) ausgewählt</span>}
                    <div className="flex gap-1.5">
                      <button type="submit" className="btn btn-primary text-[0.85rem]" disabled={!mp3Files || mp3Files.length === 0 || mp3Uploading}>{mp3Uploading ? "Lädt hoch..." : "Hochladen"}</button>
                      <button type="button" onClick={() => setMp3UploadId(null)} className="btn text-[0.85rem]">Abbrechen</button>
                    </div>
                  </form>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="mt-6 border-t border-arena-border-light pt-6">
          <Link href="/social-media" className="font-sans font-bold text-arena-blue hover:text-arena-blue-light no-underline">
            ← Zurück zur Autoren-Übersicht
          </Link>
        </div>
      </section>
    </main>
  );
}
