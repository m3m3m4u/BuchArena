"use client";

import { useEffect, useRef, useState } from "react";
import {
  createFeatheredGrayscaleCanvas,
  drawReelSlide,
  REEL_HEIGHT,
  REEL_WIDTH,
  type ReelCanvasContextLike,
  type ReelImageAssets,
} from "@/lib/reel-slide-renderer";
import type { ReelSlideData, ReelSlideNumber } from "@/lib/reel-types";

function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function useReelImage(src?: string) {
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

interface ReelCanvasPreviewProps {
  data: ReelSlideData;
  slideNumber: ReelSlideNumber;
  className?: string;
  showTextFitNote?: boolean;
}

export default function ReelCanvasPreview({
  data,
  slideNumber,
  className = "",
  showTextFitNote = false,
}: ReelCanvasPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [baseAssets, setBaseAssets] = useState<{
    bulletBook: HTMLImageElement | null;
    decorOpenBook: HTMLImageElement | null;
    decorBookStack: HTMLImageElement | null;
    decorBookLaptop: HTMLImageElement | null;
  } | null>(null);
  const [fontsReady, setFontsReady] = useState(false);
  const [shortened, setShortened] = useState(false);

  const coverImage = useReelImage(slideNumber === 1 ? data.coverImg : undefined);
  const rawAutorImage = useReelImage(slideNumber === 3 ? data.autorImg : undefined);
  const [featheredAutor, setFeatheredAutor] = useState<{
    source: HTMLImageElement;
    canvas: HTMLCanvasElement;
  } | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      loadHtmlImage("/reel-v2/bullet-book.png"),
      loadHtmlImage("/reel-v2/decor-openbook.png"),
      loadHtmlImage("/reel-v2/decor-bookstack.png"),
      loadHtmlImage("/reel-v2/decor-booklaptop.png"),
    ]).then(([bulletBook, decorOpenBook, decorBookStack, decorBookLaptop]) => {
      if (active) {
        setBaseAssets({ bulletBook, decorOpenBook, decorBookStack, decorBookLaptop });
      }
    });

    if (document.fonts) {
      Promise.allSettled([
        document.fonts.load('400 36px "Century Gothic"'),
        document.fonts.load('700 46px "Century Gothic"'),
        document.fonts.load('400 36px "BuchvideoJost"'),
        document.fonts.load('700 46px "BuchvideoJost"'),
        document.fonts.load('400 64px "BuchvideoCinzel"'),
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
    if (!rawAutorImage) return;
    const processed = createFeatheredGrayscaleCanvas(
      rawAutorImage,
      680,
      (w, h) => {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        return c;
      },
      28,
    );
    const frame = requestAnimationFrame(() => {
      setFeatheredAutor({ source: rawAutorImage, canvas: processed });
    });
    return () => cancelAnimationFrame(frame);
  }, [rawAutorImage]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (canvas.width !== REEL_WIDTH) canvas.width = REEL_WIDTH;
    if (canvas.height !== REEL_HEIGHT) canvas.height = REEL_HEIGHT;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const autorCanvas =
      rawAutorImage && featheredAutor?.source === rawAutorImage
        ? featheredAutor.canvas
        : null;

    const assets: ReelImageAssets = {
      bulletBook: baseAssets?.bulletBook ?? null,
      decorOpenBook: baseAssets?.decorOpenBook ?? null,
      decorBookStack: baseAssets?.decorBookStack ?? null,
      decorBookLaptop: baseAssets?.decorBookLaptop ?? null,
      coverImg: coverImage,
      autorImg: autorCanvas,
    };

    const frame = requestAnimationFrame(() => {
      const needsShortening = drawReelSlide(
        ctx as unknown as ReelCanvasContextLike,
        data,
        slideNumber,
        assets,
        { mode: "preview" },
      );
      if (showTextFitNote) setShortened(needsShortening);
    });
    return () => cancelAnimationFrame(frame);
  }, [
    data,
    slideNumber,
    baseAssets,
    coverImage,
    rawAutorImage,
    featheredAutor,
    fontsReady,
    showTextFitNote,
  ]);

  return (
    <>
      <canvas
        ref={canvasRef}
        width={REEL_WIDTH}
        height={REEL_HEIGHT}
        className={`block w-full aspect-[9/16] rounded-lg border border-arena-border-light bg-white shadow-sm ${className}`}
      />
      {showTextFitNote && shortened && (
        <p role="status" className="mt-2 text-xs text-amber-800">
          Mancher Text ist sehr lang und wird in der Vorschau mit „…“ abgekürzt.
        </p>
      )}
    </>
  );
}
