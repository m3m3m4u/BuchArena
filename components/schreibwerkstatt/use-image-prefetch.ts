"use client";

import { useEffect } from "react";
import { getImageProps } from "next/image";
import { coverImageLoader } from "@/lib/schreibwerkstatt/domain/image-variant";
import { questionMediaItems, type QuestionMedia } from "@/lib/schreibwerkstatt/domain/quiz";

export function useQuestionImagePrefetch(questions: {
  type: string;
  media?: QuestionMedia;
  options?: readonly { media?: QuestionMedia }[];
  pairs?: readonly { leftMedia?: QuestionMedia; rightMedia?: QuestionMedia }[];
  left?: readonly { media?: QuestionMedia }[];
  right?: readonly { media?: QuestionMedia }[];
}[]) {
  const sources = (marked: boolean) => questions.filter(question => (question.type === "imageLabel" || question.type === "imageHotspot") === marked)
    .flatMap((question) => questionMediaItems(question).map((media) => media.type === "image" && media.mediaId ? `/api/schreibwerkstatt/media/${media.mediaId}` : undefined));
  useImagePrefetch(sources(false), "(max-width: 36rem) calc(100vw - 2.5rem), 512px");
  useImagePrefetch(sources(true), "(max-width: 48rem) 90vw, 800px");
}

/** At most two upcoming uploads, using the same responsive candidates as MediaImage. */
export function useImagePrefetch(sources: (string | undefined)[], sizes: string, width = 1000, height = 700) {
  const key = [...new Set(sources.filter((src): src is string => Boolean(src?.startsWith("/api/schreibwerkstatt/media/"))))].slice(0, 2).join("\n");
  useEffect(() => {
    if (!key) return;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    const images: HTMLImageElement[] = [];
    const load = () => {
      if (document.hidden || connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? "")) return;
      for (const src of key.split("\n")) {
        const { props } = getImageProps({ src, alt: "", width, height, sizes, loader: coverImageLoader });
        const image = new window.Image();
        image.decoding = "async";
        image.fetchPriority = "low";
        image.sizes = props.sizes ?? sizes;
        image.srcset = props.srcSet ?? "";
        image.src = props.src;
        images.push(image);
      }
    };
    const idle = "requestIdleCallback" in window ? window.requestIdleCallback(load, { timeout: 1500 }) : undefined;
    const timer = idle === undefined ? setTimeout(load, 250) : undefined;
    return () => {
      if (idle !== undefined) window.cancelIdleCallback(idle);
      if (timer !== undefined) clearTimeout(timer);
      for (const image of images) { image.removeAttribute("srcset"); image.removeAttribute("src"); }
    };
  }, [key, sizes, width, height]);
}
