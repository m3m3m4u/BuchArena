"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  createFeatheredColorCanvas,
  drawSprechervideoSlide,
  getSprecherSlideDimensions,
  INSTA_4_5_SAFE_ZONE,
  type SprecherCanvasContextLike,
  type SprecherSlideImageAssets,
} from "@/lib/sprechervideo-slide-renderer";
import type {
  SprechervideoAspect,
  SprechervideoSlideData,
  SprechervideoSlideNumber,
} from "@/lib/sprechervideo-types";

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
  const [asset, setAsset] = useState<{
    src: string;
    image: HTMLImageElement | null;
  }>();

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

interface SprecherSlideCanvasPreviewProps {
  data: SprechervideoSlideData;
  slideNumber: SprechervideoSlideNumber;
  aspect: SprechervideoAspect;
  className?: string;
  showTextFitNote?: boolean;
  showInsta45Guide?: boolean;
  mode?: "preview" | "export";
}

export default function SprecherSlideCanvasPreview({
  data,
  slideNumber,
  aspect,
  className = "",
  showTextFitNote = false,
  showInsta45Guide = false,
  mode = "preview",
}: SprecherSlideCanvasPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [baseAssets, setBaseAssets] = useState<{
    studioDesk: HTMLImageElement | null;
    micWave: HTMLImageElement | null;
    openBooks: HTMLImageElement | null;
    laptopBook: HTMLImageElement | null;
    headphonesBooks: HTMLImageElement | null;
  } | null>(null);
  const rawPortrait = useSlideImage(slideNumber === 1 ? data.portraitImg : undefined);
  const [fontsReady, setFontsReady] = useState(false);
  const [shortened, setShortened] = useState(false);

  const featheredPortrait = useMemo(() => {
    if (!rawPortrait || typeof document === "undefined") return null;
    const maxW = aspect === "16:9" ? 575 : 720;
    const maxH = aspect === "16:9" ? 515 : 585;
    return createFeatheredColorCanvas(
      rawPortrait,
      maxW,
      maxH,
      (w, h) => {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        return c;
      },
      34,
    );
  }, [rawPortrait, aspect]);

  useEffect(() => {
    let active = true;
    Promise.all([
      loadHtmlImage("/sprechervideo-v1/studio-desk.png"),
      loadHtmlImage("/sprechervideo-v1/mic-wave.png"),
      loadHtmlImage("/sprechervideo-v1/open-books.png"),
      loadHtmlImage("/sprechervideo-v1/laptop-book.png"),
      loadHtmlImage("/sprechervideo-v1/headphones-books.png"),
    ]).then(([studioDesk, micWave, openBooks, laptopBook, headphonesBooks]) => {
      if (active) {
        setBaseAssets({
          studioDesk,
          micWave,
          openBooks,
          laptopBook,
          headphonesBooks,
        });
      }
    });

    if (document.fonts) {
      Promise.allSettled([
        document.fonts.load('400 32px "BuchvideoCinzel"'),
        document.fonts.load('400 32px "BuchvideoJost"'),
        document.fonts.load('700 32px "BuchvideoJost"'),
        document.fonts.load('400 32px "Century Gothic"'),
        document.fonts.load('700 32px "Century Gothic"'),
        document.fonts.load('700 32px "Book Antiqua"'),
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
    const { width, height } = getSprecherSlideDimensions(aspect);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const assets: SprecherSlideImageAssets = {
      studioDesk: baseAssets?.studioDesk ?? null,
      micWave: baseAssets?.micWave ?? null,
      openBooks: baseAssets?.openBooks ?? null,
      laptopBook: baseAssets?.laptopBook ?? null,
      headphonesBooks: baseAssets?.headphonesBooks ?? null,
      portraitImg: featheredPortrait,
    };

    const frame = requestAnimationFrame(() => {
      const needsShortening = drawSprechervideoSlide(
        ctx as unknown as SprecherCanvasContextLike,
        data,
        slideNumber,
        aspect,
        assets,
        { mode },
      );
      if (showTextFitNote) setShortened(needsShortening);
    });
    return () => cancelAnimationFrame(frame);
  }, [
    data,
    slideNumber,
    aspect,
    baseAssets,
    featheredPortrait,
    fontsReady,
    showTextFitNote,
    mode,
  ]);

  const { width, height } = getSprecherSlideDimensions(aspect);
  const cropTopPct = (INSTA_4_5_SAFE_ZONE.y / height) * 100;
  const cropHeightPct = (INSTA_4_5_SAFE_ZONE.height / height) * 100;

  return (
    <>
      <div className="relative w-full overflow-hidden rounded-lg border border-arena-border-light bg-white shadow-sm">
        <canvas
          ref={canvasRef}
          width={width}
          height={height}
          className={`block w-full bg-white ${
            aspect === "16:9" ? "aspect-video" : "aspect-[9/16]"
          } ${className}`}
        />

        {aspect === "9:16" && showInsta45Guide && (
          <div
            className="pointer-events-none absolute inset-0"
            aria-hidden="true"
          >
            <div
              className="absolute inset-x-0 top-0 bg-slate-900/20"
              style={{ height: `${cropTopPct}%` }}
            />
            <div
              className="absolute inset-x-0 bottom-0 bg-slate-900/20"
              style={{ height: `${cropTopPct}%` }}
            />
            <div
              className="absolute inset-x-0 border-y-2 border-dashed border-teal-600/90"
              style={{ top: `${cropTopPct}%`, height: `${cropHeightPct}%` }}
            >
              <span className="absolute right-2 top-1.5 rounded bg-teal-700/90 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-white shadow-sm">
                Instagram 4:5 Vorschau
              </span>
            </div>
          </div>
        )}
      </div>

      {showTextFitNote && shortened && (
        <p role="status" className="mt-2 text-sm text-amber-800">
          In diesem Format passt nicht der ganze Text optimal auf die Folie.
          Kürze den Text leicht, damit alles sauber lesbar bleibt.
        </p>
      )}
    </>
  );
}
