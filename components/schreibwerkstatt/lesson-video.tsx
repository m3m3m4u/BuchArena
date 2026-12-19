"use client";

import { useCallback, useEffect, useRef } from "react";

export function LessonVideo({ id, src, label, fallback, position = 0, onPosition, onDuration }: {
  id: string; src: string; label: string; fallback: string; position?: number; onPosition?: (id: string, seconds: number) => void; onDuration?: (seconds: number) => void;
}) {
  const lastReport = useRef(0);
  const restored = useRef(false);
  const restoring = useRef(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const initialPosition = useRef(position);
  const reportDuration = useRef(onDuration);
  useEffect(() => { reportDuration.current = onDuration; }, [onDuration]);
  const durationReady = useCallback((video: HTMLVideoElement) => {
    if (Number.isFinite(video.duration) && video.duration > 0 && video.duration <= 604800) reportDuration.current?.(video.duration);
  }, []);
  const restore = useCallback((video: HTMLVideoElement) => {
    if (restored.current) return;
    restored.current = true;
    if (initialPosition.current > 0 && Number.isFinite(video.duration)) {
      restoring.current = true;
      video.currentTime = Math.min(initialPosition.current, Math.max(0, video.duration - 0.1));
    }
  }, []);
  // Metadata can arrive before hydration attaches the event handlers.
  useEffect(() => { const video = videoRef.current; if (video && video.readyState >= 1) { restore(video); durationReady(video); } }, [restore, durationReady]);
  return <video ref={videoRef} className="lesson-video" controls preload="metadata" aria-label={label} src={src}
    onLoadedMetadata={(event) => { restore(event.currentTarget); durationReady(event.currentTarget); }}
    onDurationChange={(event) => durationReady(event.currentTarget)}
    onTimeUpdate={(event) => {
      if (!onPosition || !restored.current || restoring.current || event.currentTarget.paused || Date.now() - lastReport.current < 10000) return;
      lastReport.current = Date.now(); onPosition(id, event.currentTarget.currentTime);
    }}
    onPause={(event) => { if (onPosition && restored.current && !restoring.current) onPosition(id, event.currentTarget.currentTime); }}
    onSeeked={(event) => { if (restoring.current) { restoring.current = false; return; } if (onPosition && restored.current) onPosition(id, event.currentTarget.currentTime); }}
    onEnded={(event) => onPosition?.(id, event.currentTarget.currentTime)}>{fallback}</video>;
}
