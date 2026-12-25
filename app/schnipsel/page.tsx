"use client";

import { useState } from "react";
import Link from "next/link";
import { MusicalNoteIcon } from "@heroicons/react/24/outline";

export default function BucharenaSnippetsPage() {
  const [bookTitle, setBookTitle] = useState("");
  const [text, setText] = useState("");
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.name.toLowerCase().endsWith(".mp3")) {
        setMessage({ type: "error", text: "Nur MP3-Dateien sind erlaubt" });
        e.target.value = "";
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        setMessage({ type: "error", text: "Die Audio-Datei darf maximal 10MB groß sein" });
        e.target.value = "";
        return;
      }
      setAudioFile(file);
      setMessage(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (!bookTitle.trim() || !text.trim()) {
      setMessage({ type: "error", text: "Bitte fülle beide Felder aus" });
      return;
    }
    setSubmitting(true);
    try {
      let audioFileName: string | undefined;
      let audioFilePath: string | undefined;
      let audioFileSize: number | undefined;

      // Large files: upload via server proxy (no credentials on client)
      if (audioFile && audioFile.size > 4 * 1024 * 1024) {
        const uploadForm = new FormData();
        uploadForm.append("bookTitle", bookTitle.trim());
        uploadForm.append("file", audioFile);

        const uploadRes = await fetch("/api/bucharena/snippets/upload-url", {
          method: "POST",
          body: uploadForm,
        });
        const uploadData = await uploadRes.json();
        if (!uploadData.success) throw new Error(uploadData.error || "Fehler beim Hochladen der Audio-Datei");

        audioFileName = uploadData.fileName;
        audioFilePath = uploadData.filePath;
        audioFileSize = audioFile.size;
      }

      const formData = new FormData();
      formData.append("bookTitle", bookTitle.trim());
      formData.append("text", text.trim());

      if (audioFileName && audioFilePath && audioFileSize) {
        formData.append("audioFileName", audioFileName);
        formData.append("audioFilePath", audioFilePath);
        formData.append("audioFileSize", audioFileSize.toString());
      } else if (audioFile && audioFile.size <= 4 * 1024 * 1024) {
        formData.append("audio", audioFile);
      }

      const res = await fetch("/api/bucharena/snippets", { method: "POST", body: formData });
      const data = await res.json();

      if (data.success) {
        setMessage({ type: "success", text: "Schnipsel erfolgreich eingereicht! Vielen Dank." });
        setBookTitle("");
        setText("");
        setAudioFile(null);
        const fi = document.getElementById("audioFile") as HTMLInputElement;
        if (fi) fi.value = "";
      } else {
        setMessage({ type: "error", text: data.error || "Fehler beim Einreichen" });
      }
    } catch (err) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Ein unerwarteter Fehler ist aufgetreten" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="top-centered-main">
      <section className="card gap-4">
        <div className="text-center">
          <h1 className="font-sans text-3xl font-extrabold text-arena-blue max-sm:text-2xl tracking-tight m-0">Schnipsel einreichen</h1>
          <p className="font-sans text-arena-muted mt-1.5 text-sm">Teile einen Text-Schnipsel aus einem Buch – optional mit Audio-Aufnahme!</p>
        </div>

        <p className="font-sans rounded-lg px-3 py-2.5 border border-amber-200 bg-amber-50 text-amber-900 text-sm m-0">
          Du kannst Schnipsel gerne einreichen. Bitte beachte aber: Einreichungen werden derzeit nicht regelmäßig bearbeitet oder veröffentlicht.
        </p>

        {message && (
          <p className={`font-sans rounded-lg px-3 py-2.5 border ${message.type === "success" ? "bg-green-50 border-green-300 text-green-800" : "bg-red-50 border-red-300 text-red-700"}`}>
            {message.text}
          </p>
        )}

        <form onSubmit={handleSubmit} className="grid gap-3.5">
          <label className="font-sans grid gap-1 text-sm font-bold text-arena-blue mt-2">
            Buchtitel <span className="text-red-600">*</span>
            <input type="text" value={bookTitle} onChange={e => setBookTitle(e.target.value)} className="input-base font-normal" placeholder="z.B. Harry Potter und der Stein der Weisen" required maxLength={200} disabled={submitting} />
            <span className="font-sans text-xs text-[#888]">{bookTitle.length}/200 Zeichen</span>
          </label>

          <label className="font-sans grid gap-1 text-sm font-bold text-arena-blue mt-2">
            Text-Schnipsel <span className="text-red-600">*</span>
            <textarea value={text} onChange={e => setText(e.target.value)} className="input-base font-normal min-h-[150px] resize-y" placeholder="Schreibe hier deinen Lieblings-Schnipsel aus dem Buch..." required maxLength={3000} disabled={submitting} />
            <span className="font-sans text-xs text-[#888]">{text.length}/3000 Zeichen</span>
          </label>

          <div>
            <label className="font-sans text-sm font-bold text-arena-blue block mb-1.5">Audio-Aufnahme (optional)</label>
            <div className="flex items-center gap-2.5">
              <label className="btn font-sans cursor-pointer flex items-center gap-1.5">
                <MusicalNoteIcon className="w-4 h-4" />
                {audioFile ? "Andere Datei wählen" : "MP3 auswählen"}
                <input type="file" id="audioFile" accept=".mp3,audio/mpeg" onChange={handleFileChange} className="hidden" disabled={submitting} />
              </label>
              {audioFile && (
                <span className="font-sans text-sm">
                  <strong className="font-sans">{audioFile.name}</strong>
                  <span className="font-sans text-[#888] ml-1.5">({(audioFile.size / 1024 / 1024).toFixed(2)} MB)</span>
                </span>
              )}
            </div>
            <p className="font-sans text-xs text-[#888] mt-1">Maximal 10MB, nur MP3-Format</p>
          </div>

          <button
            type="submit"
            disabled={submitting || !bookTitle.trim() || !text.trim() || text.trim().length < 10}
            className={`btn btn-primary py-2.5 px-4 font-sans ${submitting ? "opacity-60" : ""}`}
          >
            {submitting ? "Wird eingereicht..." : "Schnipsel einreichen"}
          </button>
        </form>

        <div className="card-info p-4">
          <p className="font-sans m-0 text-sm text-blue-800 leading-relaxed">
            <strong className="font-sans">Tipp:</strong> Du kannst deinen Lieblings-Textabschnitt auch selbst vorlesen und als MP3 hochladen. Das macht deinen Schnipsel noch persönlicher!
          </p>
        </div>

        <div className="text-center">
          <Link href="/social-media" className="font-sans text-arena-link text-sm no-underline hover:underline">← Zurück zur Übersicht</Link>
        </div>
      </section>
    </main>
  );
}
