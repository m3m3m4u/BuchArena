"use client";

import { useEffect, useRef, useState } from "react";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import Link from "next/link";
import { useConsent } from "@/lib/schreibwerkstatt/consent";

type Player = { getCurrentTime(): number; getPlayerState(): number; getIframe(): HTMLIFrameElement; destroy(): void };
type Api = { Player: new (element: HTMLElement, options: { host: string; videoId: string; playerVars: Record<string, string | number>; events: { onReady(event: { target: Player }): void; onStateChange(event: { target: Player; data: number }): void; onError(): void } }) => Player };
declare global { interface Window { YT?: Api; onYouTubeIframeAPIReady?: () => void } }
let pendingApi: Promise<Api> | null = null;
function loadApi(): Promise<Api> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (pendingApi) return pendingApi;
  pendingApi = new Promise<Api>((resolve, reject) => {
    const script = document.createElement("script");
    const previous = window.onYouTubeIframeAPIReady;
    const fail = () => { clearTimeout(timeout); script.remove(); pendingApi = null; reject(new Error("YOUTUBE_UNAVAILABLE")); };
    const timeout = setTimeout(fail, 15000);
    window.onYouTubeIframeAPIReady = () => { clearTimeout(timeout); previous?.(); if (window.YT?.Player) resolve(window.YT); else fail(); };
    script.src = "https://www.youtube.com/iframe_api"; script.async = true; script.onerror = fail;
    document.head.append(script);
  });
  return pendingApi;
}

export function YouTubeVideo({ id, videoId, start, position, title, labels, onPosition }: {
  id: string; videoId: string; start: number; position?: number; title: string; labels: Dictionary["player"]["youtube"]; onPosition?: (id: string, seconds: number) => void;
}) {
  const locale = ("de" as const);
  const privacy = getDictionary(locale).platformUi.privacyAndMedia;
  const consent = useConsent();
  const [oneTimeConsent, setOneTimeConsent] = useState<{ savedAt: number | undefined } | null>(null);
  // Any changed decision (including a withdrawal in another tab) cancels a one-time grant.
  const active = consent?.youtube === true || Boolean(oneTimeConsent && oneTimeConsent.savedAt === consent?.savedAt);
  const [error, setError] = useState(false);
  const [fallback, setFallback] = useState<{ videoId: string; start: number } | null>(null);
  const fallbackIframe = fallback?.videoId === videoId;
  const container = useRef<HTMLDivElement>(null);
  const initial = useRef(position && position > 0 ? position : start);
  const report = useRef(onPosition);
  useEffect(() => { report.current = onPosition; }, [onPosition]);
  useEffect(() => {
    if (!active || fallbackIframe) return;
    let cancelled = false; let player: Player | undefined; let played = false;
    const send = (target: Player) => { const time = target.getCurrentTime(); if (played && Number.isFinite(time) && time >= 0 && time <= 604800) report.current?.(id, time); };
    const timer = setInterval(() => { if (player?.getPlayerState() === 1) send(player); }, 10000);
    void loadApi().then((api) => {
      if (cancelled || !container.current) return;
      const mount = document.createElement("div"); container.current.replaceChildren(mount);
      player = new api.Player(mount, { host: "https://www.youtube-nocookie.com", videoId, playerVars: { enablejsapi: 1, origin: location.origin, playsinline: 1, start: Math.floor(initial.current), rel: 0 }, events: {
        onReady: ({ target }) => { const iframe = target.getIframe(); iframe.title = title; iframe.referrerPolicy = "strict-origin-when-cross-origin"; },
        onStateChange: ({ target, data }) => { if (data === 1) played = true; if (data === 0 || data === 2) send(target); },
        onError: () => { if (!cancelled) setError(true); },
      } });
    }).catch(() => { if (!cancelled) setFallback({ videoId, start: Math.floor(initial.current) }); });
    return () => { cancelled = true; clearInterval(timer); player?.destroy(); };
  }, [active, fallbackIframe, id, videoId, title]);
  const href = `https://www.youtube.com/watch?v=${videoId}`;
  const embedSrc = fallback ? `https://www.youtube-nocookie.com/embed/${videoId}?start=${fallback.start}&rel=0&playsinline=1` : "";
  return <div className="youtube-video">
    {!active ? <div className="youtube-placeholder"><p>{labels.note} {privacy.youtubeProviderNotice}</p><button className="button button-secondary" type="button" onClick={() => { setError(false); setFallback(null); setOneTimeConsent({ savedAt: consent?.savedAt }); }}>{`${labels.load} ${privacy.youtubeLoadOnceSuffix}`}</button><p><Link className="underlined-link" href="/datenschutz#externe-medien">{privacy.privacyLink}</Link></p></div> : fallbackIframe ? <div className="youtube-player"><iframe src={embedSrc} title={title} referrerPolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen /></div> : <div className="youtube-player" ref={container} />}
    {error && <p className="form-error" role="alert">{labels.unavailable}</p>}
    <a className="underlined-link" href={href} target="_blank" rel="noopener noreferrer">{labels.open}</a>
  </div>;
}
