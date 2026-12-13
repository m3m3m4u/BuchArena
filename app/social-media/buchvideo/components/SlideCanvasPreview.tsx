"use client";

import { useEffect, useRef, useState } from "react";
import {
  drawBuchvideoSlide,
  getSlideDimensions,
  type CanvasContextLike,
  type SlideImageAssets,
} from "@/lib/buchvideo-slide-renderer";
import type {
  BuchvideoAspect,
  BuchvideoSlideData,
  BuchvideoSlideNumber,
} from "@/lib/buchvideo-types";

function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function useSlideImage(src?: string) {
  const [asset, setAsset] = useState<{ src: string; image: HTMLImageElement | null }>();

  useEffect(() => {
    if (!src) return;
    let active = true;
    loadHtmlImage(src).then((image) => {
      if (active) setAsset({ src, image });
    });
    return () => {
      active = false;
    };
  }, [src]);

  return asset && asset.src === src ? asset.image : null;
}

interface SlideCanvasPreviewProps {
  data: BuchvideoSlideData;
  slideNumber: BuchvideoSlideNumber;
  aspect: BuchvideoAspect;
  className?: string;
  showTextFitNote?: boolean;
}

export default function SlideCanvasPreview({
  data,
  slideNumber,
  aspect,
  className = "",
  showTextFitNote = false,
}: SlideCanvasPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [baseAssets, setBaseAssets] = useState<{
    bgSlide1: HTMLImageElement | null;
    bgContent: HTMLImageElement | null;
    logo: HTMLImageElement | null;
  } | null>(null);
  const coverImage = useSlideImage(slideNumber === 1 ? data.coverImg : undefined);
  const authorImage = useSlideImage(slideNumber === 4 ? data.autorImg : undefined);
  const [fontsReady, setFontsReady] = useState(false);
  const [shortened, setShortened] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      loadHtmlImage("/buchvideo-v6/bg-slide1.png"),
      loadHtmlImage("/buchvideo-v6/bg-content.png"),
      loadHtmlImage("/buchvideo-v6/logo.png"),
    ]).then(([bgSlide1, bgContent, logo]) => {
      if (active) setBaseAssets({ bgSlide1, bgContent, logo });
    });

    if (document.fonts) {
      Promise.allSettled([
        document.fonts.load('400 32px "Century Gothic"'),
        document.fonts.load('700 32px "Century Gothic"'),
        document.fonts.load('400 32px "BuchvideoJost"'),
        document.fonts.load('700 32px "BuchvideoJost"'),
        document.fonts.ready,
      ]).then(() => {
        if (active) setFontsReady(true);
      });
    }

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { width, height } = getSlideDimensions(aspect);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const assets: SlideImageAssets = {
      bgSlide1: baseAssets?.bgSlide1 ?? null,
      bgContent: baseAssets?.bgContent ?? null,
      logo: baseAssets?.logo ?? null,
      coverImg: coverImage,
      autorImg: authorImage,
    };

    const frame = requestAnimationFrame(() => {
      const needsShortening = drawBuchvideoSlide(
        ctx as unknown as CanvasContextLike,
        data,
        slideNumber,
        aspect,
        assets,
      );
      if (showTextFitNote) setShortened(needsShortening);
    });
    return () => cancelAnimationFrame(frame);
  }, [data, slideNumber, aspect, baseAssets, coverImage, authorImage, fontsReady, showTextFitNote]);

  const { width, height } = getSlideDimensions(aspect);

  return (
    <>
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        className={`block w-full rounded-lg border border-arena-border-light bg-white shadow-sm ${
          aspect === "16:9" ? "aspect-video" : "aspect-[9/16]"
        } ${className}`}
      />
      {showTextFitNote && shortened && (
        <p role="status" className="mt-2 text-sm text-arena-muted">
          In diesem Format passt nicht der ganze Text auf die Folie. Die Vorschau zeigt ihn mit „…“.
        </p>
      )}
    </>
  );
}
