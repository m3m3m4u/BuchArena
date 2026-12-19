"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { QuestionMedia, QuestionPartState } from "@/lib/schreibwerkstatt/domain/quiz";
import type { LearningMediaItem } from "@/lib/schreibwerkstatt/domain/learning-quiz";
import { useConsent } from "@/lib/schreibwerkstatt/consent";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { Icon } from "./icon";
import { LatexText } from "./latex-text";
import { MediaImage } from "./media-image";
import { externalMediaHost, resolveQuestionMediaSrc } from "./question-media";

let activeAudioElement: HTMLAudioElement | null = null;

export function CardFitText({ children, className, measureKey }: { children: ReactNode; className?: string; measureKey?: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState<{ size: number; overflow: boolean }>({ size: 16, overflow: false });
  const fitRef = useRef(fit);

  useLayoutEffect(() => {
    const boxEl = box.current, innerEl = inner.current;
    if (!boxEl || !innerEl) return;
    const measure = () => {
      const maxW = boxEl.clientWidth, maxH = boxEl.clientHeight;
      if (!maxW || !maxH) return;
      const base = parseFloat(getComputedStyle(boxEl).fontSize) || 16;
      const maxFont = Math.min(16, Math.max(12, Math.round(base * 2) / 2));
      let chosen = 9, fits = false;
      for (let size = maxFont; size >= 9; size -= 0.5) {
        innerEl.style.fontSize = `${size}px`;
        innerEl.style.lineHeight = size <= 12 ? "1.18" : "1.32";
        if (innerEl.scrollHeight <= maxH + 1 && innerEl.scrollWidth <= maxW + 1) {
          chosen = size;
          fits = true;
          break;
        }
      }
      innerEl.style.fontSize = `${chosen}px`;
      innerEl.style.lineHeight = chosen <= 12 ? "1.18" : "1.32";
      const next = { size: chosen, overflow: !fits };
      if (next.size !== fitRef.current.size || next.overflow !== fitRef.current.overflow) {
        fitRef.current = next;
        setFit(next);
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(boxEl);
    return () => observer.disconnect();
  }, [measureKey, children]);

  return <span ref={box} className={className ? `quiz-card-fit ${className}` : "quiz-card-fit"} data-overflow={fit.overflow ? "true" : undefined}>
    <span ref={inner} className="quiz-card-fit-inner" style={{ fontSize: `${fit.size}px`, lineHeight: fit.size <= 12 ? 1.18 : 1.32 }}>{children}</span>
  </span>;
}

export function CardAudioControl({ media, allowed, playLabel, pauseLabel }: {
  media: QuestionMedia; allowed: boolean; playLabel: string; pauseLabel: string;
}) {
  const resolved = resolveQuestionMediaSrc(media);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    if (activeAudioElement === audio) activeAudioElement = null;
  }, []);

  if (!allowed || media.type !== "audio" || !resolved) return null;

  function toggle() {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      if (activeAudioElement === audio) activeAudioElement = null;
      return;
    }
    if (activeAudioElement && activeAudioElement !== audio) activeAudioElement.pause();
    activeAudioElement = audio;
    void audio.play().catch(() => { if (activeAudioElement === audio) activeAudioElement = null; setPlaying(false); });
  }

  return <div role="button" tabIndex={0} className={`quiz-item-audio${playing ? " is-playing" : ""}`}
    aria-label={playing ? pauseLabel : playLabel} aria-pressed={playing}
    onPointerDown={(event) => event.stopPropagation()}
    onDragStart={(event) => { event.preventDefault(); event.stopPropagation(); }}
    onClick={(event) => { event.preventDefault(); event.stopPropagation(); toggle(); }}
    onKeyDown={(event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        event.stopPropagation();
        toggle();
      }
    }}>
    <Icon name={playing ? "pause" : "audio"} />
    <audio ref={audioRef} preload="none" src={resolved.src} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); if (activeAudioElement === audioRef.current) activeAudioElement = null; }} />
  </div>;
}

export function useGrantedExternalHosts(medias: (QuestionMedia | undefined)[]) {
  const consent = useConsent();
  const [granted, setGranted] = useState<Record<string, number | undefined>>({});
  const hosts = useMemo(() => [...new Set(medias.map(externalMediaHost).filter((host): host is string => Boolean(host)))], [medias]);
  const pendingHosts = useMemo(() => hosts.filter((host) => !Object.hasOwn(granted, host) || granted[host] !== consent?.savedAt), [hosts, granted, consent?.savedAt]);
  const isAllowed = useCallback((media?: QuestionMedia) => {
    if (!media) return true;
    const host = externalMediaHost(media);
    if (!host) return true;
    return Object.hasOwn(granted, host) && granted[host] === consent?.savedAt;
  }, [granted, consent?.savedAt]);
  const grantHost = useCallback((host: string) => {
    setGranted((current) => ({ ...current, [host]: consent?.savedAt }));
  }, [consent?.savedAt]);
  return { pendingHosts, isAllowed, grantHost };
}

export function ItemExternalMediaGate({ hosts, onGrant }: { hosts: string[]; onGrant: (host: string) => void }) {
  const locale = ("de" as const);
  const t = getDictionary(locale).platformUi.privacyAndMedia;
  if (!hosts.length) return null;
  return <div className="quiz-external-item-gate">
    {hosts.map((host) => <div className="external-media-placeholder" key={host}>
      <p>{t.externalContentFrom} <strong>{host}</strong></p>
      <p>{t.externalMediaNotice}</p>
      <button className="button button-secondary" type="button" onClick={() => onGrant(host)}>{t.loadOnce}</button>
      <p><Link className="underlined-link" href="/datenschutz#externe-medien">{t.privacyLink}</Link></p>
    </div>)}
  </div>;
}

export function CardMediaImage({ media, allowed, altFallback, externalImageLabel }: {
  media: QuestionMedia; allowed: boolean; altFallback: string; externalImageLabel: string;
}) {
  const resolved = resolveQuestionMediaSrc(media);
  if (media.type !== "image" || !resolved) return null;
  if (!allowed) return <span className="quiz-card-media-box quiz-card-media-placeholder">{externalImageLabel}</span>;
  return <span className="quiz-card-media-box">
    <MediaImage className="quiz-card-img" src={resolved.src} alt={media.alt || altFallback} width={400} height={300} sizes="(max-width: 34rem) 45vw, 220px" referrerPolicy="no-referrer" />
  </span>;
}

export function QuestionHint({ hint, showLabel, hideLabel }: { hint?: string; showLabel: string; hideLabel: string }) {
  const [open, setOpen] = useState(false);
  if (!hint?.trim()) return null;
  return <div className="quiz-hint">
    <button type="button" className="text-button quiz-hint-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      <Icon name="lightbulb" />
      <span>{open ? hideLabel : showLabel}</span>
    </button>
    {open && <div className="quiz-hint-content" role="note"><LatexText>{hint}</LatexText></div>}
  </div>;
}

export function ChoiceOptionsList({ options, selected, onChoose, partStates, optionLabelTemplate, itemMediaLabels, isMediaAllowed }: {
  options: LearningMediaItem[];
  selected: string[];
  onChoose: (id: string) => void;
  partStates?: Record<string, QuestionPartState>;
  optionLabelTemplate: string;
  itemMediaLabels: { playAudio: string; pauseAudio: string; externalImage: string; externalAudio: string; audioOnly: string };
  isMediaAllowed: (media?: QuestionMedia) => boolean;
}) {
  return <ol className="quiz-options">{options.map((option, index) => {
    const state = partStates?.[option.id];
    const allowed = isMediaAllowed(option.media);
    const hasAudio = option.media?.type === "audio" && allowed && Boolean(resolveQuestionMediaSrc(option.media));
    const hasText = Boolean(option.text.trim());
    const fallbackLabel = option.media?.alt?.trim() || optionLabelTemplate.replace("{number}", String(index + 1));
    const audioPlaceholder = !hasText && option.media?.type === "audio" ? (allowed ? option.media.alt.trim() || itemMediaLabels.audioOnly : itemMediaLabels.externalAudio) : "";
    return <li key={option.id} className={`quiz-option-item${hasAudio ? " has-audio" : ""}${state ? ` has-state` : ""}`}>
      <button type="button" className={state ? `is-${state}` : undefined} aria-pressed={selected.includes(option.id)} aria-label={!hasText && option.media ? fallbackLabel : undefined} onClick={() => onChoose(option.id)}>
        <span className="quiz-option-number">{index + 1}</span>
        <span className="quiz-option-body">
          {option.media?.type === "image" && <CardMediaImage media={option.media} allowed={allowed} altFallback={fallbackLabel} externalImageLabel={itemMediaLabels.externalImage} />}
          {hasText ? <CardFitText measureKey={option.text}><LatexText>{option.text}</LatexText></CardFitText> : audioPlaceholder ? <CardFitText>{audioPlaceholder}</CardFitText> : null}
        </span>
        {state && <span className="quiz-part-mark" aria-hidden="true">{state === "correct" ? "✓" : "✕"}</span>}
      </button>
      {option.media?.type === "audio" && <CardAudioControl media={option.media} allowed={allowed} playLabel={itemMediaLabels.playAudio} pauseLabel={itemMediaLabels.pauseAudio} />}
    </li>;
  })}</ol>;
}
