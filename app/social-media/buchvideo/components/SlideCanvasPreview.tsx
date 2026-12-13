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

interface SlideCanvasPreviewProps {
  data: BuchvideoSlideData;
  slideNumber: BuchvideoSlideNumber;
  aspect: BuchvideoAspect;
  className?: string;
}

export default function SlideCanvasPreview({
  data,
  slideNumber,
  aspect,
  className = "",
}: SlideCanvasPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [baseAssets, setBaseAssets] = useState<{
    bgSlide1: HTMLImageElement | null;
    bgContent: HTMLImageElement | null;
    logo: HTMLImageElement | null;
  } | null>(null);
  const [coverElement, setCoverElement] = useState<HTMLImageElement | null>(
    null,
  );
  const [fontsReady, setFontsReady] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      loadHtmlImage("/buchvideo-v6/bg-slide1.png"),
      loadHtmlImage("/buchvideo-v6/bg-content.png"),
      loadHtmlImage("/buchvideo-v6/logo.png"),
    ]).then(([bgSlide1, bgContent, logo]) => {
      if (active) setBaseAssets({ bgSlide1, bgContent, logo });
    });

    if (typeof document !== "undefined" && document.fonts) {
      Promise.allSettled([
        document.fonts.load('700 40px "BuchvideoCinzel"'),
        document.fonts.load('400 32px "BuchvideoJost"'),
        document.fonts.load('700 32px "BuchvideoJost"'),
        document.fonts.ready,
      ]).then(() => {
        if (active) setFontsReady(true);
      });
    } else {
      setFontsReady(true);
    }

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!data.coverImg) {
      setCoverElement(null);
      return;
    }
    loadHtmlImage(data.coverImg).then((img) => {
      if (active) setCoverElement(img);
    });
    return () => {
      active = false;
    };
  }, [data.coverImg]);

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
      coverImg: coverElement,
    };

    drawBuchvideoSlide(
      ctx as unknown as CanvasContextLike,
      data,
      slideNumber,
      aspect,
      assets,
    );
  }, [data, slideNumber, aspect, baseAssets, coverElement, fontsReady]);

  const { width, height } = getSlideDimensions(aspect);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className={`block w-full rounded-lg border border-arena-border-light bg-white shadow-sm ${
        aspect === "16:9" ? "aspect-video" : "aspect-[9/16]"
      } ${className}`}
    />
  );
}
