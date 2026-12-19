"use client";

import { MediaImage } from "./media-image";
import { useLayoutEffect, useRef, useState } from "react";
import type { PublicCreator } from "@/lib/schreibwerkstatt/domain/catalog";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import type { SupportedLocale } from "@/lib/schreibwerkstatt/i18n/config";

export type CoverAuthor = Pick<PublicCreator, "name" | "logoMediaId">;

/** A cover built from live course metadata; no generated file or stored duplicate. */
export function GeneratedCourseCover({ title, language, author }: { title: string; language: SupportedLocale; author?: CoverAuthor }) {

  const badge = getDictionary(language).catalog.coverBadge;
  const titleArea = useRef<HTMLDivElement>(null);
  const titleText = useRef<HTMLSpanElement>(null);
  const [failedLogo, setFailedLogo] = useState<string | null>(null);
  const logo = author?.logoMediaId && failedLogo !== author.logoMediaId ? author.logoMediaId : undefined;

  useLayoutEffect(() => {
    const area = titleArea.current;
    const text = titleText.current;
    if (!area || !text) return;
    let active = true;
    let frame = 0;
    function fit() {
      if (!active || !area || !text || !area.clientWidth || !area.clientHeight) return;
      // Measure the actual font and available space so long titles stay complete.
      const height = area.getBoundingClientRect().height - 1;
      let low = 1, high = area.clientWidth * .105;
      while (high - low > .25) {
        const size = (low + high) / 2;
        text.style.fontSize = `${size}px`;
        if (text.getBoundingClientRect().height <= height && text.scrollWidth <= area.clientWidth) low = size;
        else high = size;
      }
      text.style.fontSize = `${Math.floor(low * 2) / 2}px`;
    }
    function scheduleFit() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    }
    fit();
    const observer = new ResizeObserver(scheduleFit);
    observer.observe(area);
    // Font changes can alter line breaks without resizing the fixed title area.
    observer.observe(text);
    void document.fonts.ready.then(() => { if (active) scheduleFit(); });
    return () => { active = false; cancelAnimationFrame(frame); observer.disconnect(); };
  }, [title, author?.name, logo]);

  return <div className="course-artwork generated-cover" data-generated-cover lang={language} role="img" aria-label={author?.name ? `${title} – ${author.name}` : title}>
    <div className="generated-cover-design" aria-hidden="true">
      <div className="generated-cover-topline"><span>{badge}</span><span className="generated-cover-rule" /></div>
      <div className="generated-cover-title-area" ref={titleArea}><span className="generated-cover-title" ref={titleText}>{title}</span></div>
      <div className="generated-cover-byline">
        {logo && <span className="generated-cover-logo"><MediaImage key={logo} src={`/api/schreibwerkstatt/media/${logo}`} alt="" width={128} height={128} sizes="(max-width: 58rem) 10vw, 80px" onError={() => setFailedLogo(logo)} /></span>}
        {author?.name && <span className="generated-cover-author">{author.name}</span>}
      </div>
    </div>
  </div>;
}
