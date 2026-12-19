"use client";

import { useState } from "react";
import { MediaImage } from "./media-image";
import Link from "next/link";
import { coverImageStyle, type CoverCrop } from "@/lib/schreibwerkstatt/domain/course-cover";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { CoverPlaceholder } from "./cover-placeholder";

export function CourseCoverImage({ src, alt, crop, href, labels }: {
  src: string; alt: string; crop?: CoverCrop; href?: string; labels: Dictionary["artwork"];
}) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  if (failed) return <CoverPlaceholder label={labels.unavailable}>
    <button type="button" className="text-button" onClick={() => { setAttempt(value => value + 1); setFailed(false); }}>{labels.retry}</button>
  </CoverPlaceholder>;
  const image = <div className="course-artwork course-cover"><MediaImage key={attempt} src={attempt ? `${src}${src.includes("?") ? "&" : "?"}retry=${attempt}` : src} alt={alt} fill sizes={href ? "(max-width: 38.5rem) calc(100vw - 2.5rem), (max-width: 58rem) 46vw, 400px" : "(max-width: 58rem) calc(100vw - 2.5rem), 800px"} style={coverImageStyle(crop)} onError={() => setFailed(true)} /></div>;
  return href ? <Link href={href} tabIndex={-1} aria-hidden="true">{image}</Link> : image;
}
