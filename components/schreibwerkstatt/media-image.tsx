"use client";

import Image, { type ImageProps } from "next/image";
import { useEffect, useRef, useState } from "react";
import { coverImageLoader } from "@/lib/schreibwerkstatt/domain/image-variant";

type Props = Omit<ImageProps, "src" | "loader" | "unoptimized"> & { src: string };

/** Uploaded images use the protected variant route; external URLs keep their consent flow. */
export function MediaImage({ src, alt, ...props }: Props) {
  return src.startsWith("/api/schreibwerkstatt/media/")
    ? <ProgressiveImage key={src} {...props} src={src} alt={alt} />
    : <Image {...props} src={src} alt={alt} unoptimized />;
}

function ProgressiveImage({ src, alt, style, onLoad, onError, loading, placeholder, ...props }: Props) {
  const image = useRef<HTMLImageElement>(null);
  const [nearby, setNearby] = useState(false);
  const [preview, setPreview] = useState<{ size: string; position: string } | null>(null);
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    const element = image.current;
    if (!element) return;
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setNearby(true);
        observer.disconnect();
      }
    }, { rootMargin: "600px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    // Fast/cached images need no second request. Wait until loading actually starts.
    if (settled || (!nearby && loading !== "eager" && !props.preload && !props.priority)) return;
    const timer = setTimeout(() => {
      const element = image.current;
      if (!element || element.complete) return;
      const computed = getComputedStyle(element);
      setPreview({ size: computed.objectFit === "fill" ? "100% 100%" : computed.objectFit === "contain" ? "contain" : "cover", position: computed.objectPosition });
    }, 180);
    return () => clearTimeout(timer);
  }, [nearby, settled, loading, props.preload, props.priority]);

  const showPreview = preview && !settled && (!placeholder || placeholder === "empty");
  return <Image {...props} ref={image} src={src} alt={alt} loader={coverImageLoader}
    loading={props.preload || props.priority ? undefined : nearby ? "eager" : loading}
    placeholder={placeholder}
    style={showPreview ? {
      ...style,
      backgroundImage: `url(${JSON.stringify(coverImageLoader({ src, width: 64 }))})`,
      backgroundSize: preview.size,
      backgroundPosition: preview.position,
      backgroundRepeat: "no-repeat",
    } : style}
    onLoad={event => { setSettled(true); onLoad?.(event); }}
    onError={event => { setSettled(true); onError?.(event); }} />;
}
