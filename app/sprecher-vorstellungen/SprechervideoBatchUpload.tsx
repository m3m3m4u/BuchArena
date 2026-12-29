"use client";

import { useState } from "react";
import {
  SPRECHERVIDEO_SLIDE_TITLES,
  SPRECHERVIDEO_SPOKEN_SLIDES,
} from "@/lib/sprechervideo-types";

export const SPRECHERVIDEO_AUDIO_ACCEPT = ".mp3,.wav,.m4a,.ogg,.aac,audio/*";

export default function SprechervideoBatchUpload({
  busy,
  upload,
}: {
  busy: boolean;
  upload: (form: FormData) => Promise<boolean>;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [order, setOrder] = useState<number[]>([]);
  const [zip, setZip] = useState<File | null>(null);
  const [error, setError] = useState("");

  function chooseRecordings(picked: File[]) {
    setError("");
    setZip(null);
    if (picked.length !== SPRECHERVIDEO_SPOKEN_SLIDES.length) {
      setFiles([]);
      setError("Bitte wähle genau fünf Audiodateien aus.");
      return;
    }
    setFiles(picked);
    const numbered = SPRECHERVIDEO_SPOKEN_SLIDES.map((slide) =>
      picked.findIndex(({ name }) =>
        new RegExp(`^${slide}(?:[ ._-]|$)`).test(name),
      ),
    );
    setOrder(numbered.every((index) => index >= 0) ? numbered : [0, 1, 2, 3, 4]);
  }

  async function submit() {
    const form = new FormData();
    if (zip) form.set("zip", zip);
    else {
      SPRECHERVIDEO_SPOKEN_SLIDES.forEach((slide, index) =>
        form.set(`slide-${slide}`, files[order[index]]),
      );
    }
    if (await upload(form)) {
      setFiles([]);
      setZip(null);
    }
  }

  return (
    <div className="rounded-xl border border-arena-border bg-arena-bg/60 p-4 grid gap-3">
      <h3 className="font-bold text-sm text-arena-blue">
        Alle fünf Aufnahmen auf einmal hochladen
      </h3>
      <div className="flex flex-wrap gap-2">
        <label className="btn text-xs focus-within:ring-2 cursor-pointer">
          Fünf Audiodateien wählen
          <input
            type="file"
            multiple
            accept={SPRECHERVIDEO_AUDIO_ACCEPT}
            disabled={busy}
            className="sr-only"
            onChange={(event) => {
              chooseRecordings(Array.from(event.target.files ?? []));
              event.target.value = "";
            }}
          />
        </label>
        <label className="btn text-xs focus-within:ring-2 cursor-pointer">
          ZIP-Datei wählen
          <input
            type="file"
            accept=".zip,application/zip"
            disabled={busy}
            className="sr-only"
            onChange={(event) => {
              setZip(event.target.files?.[0] ?? null);
              setFiles([]);
              setError("");
              event.target.value = "";
            }}
          />
        </label>
      </div>
      <p className="m-0 text-xs text-arena-muted">
        Im ZIP: 1.mp3, 2.mp3, 3.mp3, 4.mp3 und 5.mp3 (auch WAV/M4A/OGG/AAC).
        Höchstens 30 MB pro Aufnahme.
      </p>
      {error && (
        <p role="alert" className="m-0 text-sm text-red-700">
          {error}
        </p>
      )}
      {zip && <p className="m-0 text-sm break-all">{zip.name}</p>}
      {files.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {SPRECHERVIDEO_SPOKEN_SLIDES.map((slide, index) => (
            <label
              key={slide}
              className="grid gap-1 min-w-0 text-xs font-semibold text-arena-blue"
            >
              Folie {slide}: {SPRECHERVIDEO_SLIDE_TITLES[slide]}
              <select
                className="input-base w-full"
                disabled={busy}
                value={order[index]}
                onChange={(event) => {
                  const newFile = Number(event.target.value);
                  setOrder((current) =>
                    current.map((file, row) =>
                      row === index
                        ? newFile
                        : file === newFile
                          ? current[index]
                          : file,
                    ),
                  );
                }}
              >
                {files.map((file, fileIndex) => (
                  <option key={fileIndex} value={fileIndex}>
                    {file.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}
      {(zip || files.length > 0) && (
        <button
          type="button"
          className="btn btn-primary text-sm justify-self-start"
          disabled={busy}
          onClick={() => void submit()}
        >
          {busy ? "Lädt hoch…" : "Fünf Aufnahmen hochladen"}
        </button>
      )}
    </div>
  );
}
