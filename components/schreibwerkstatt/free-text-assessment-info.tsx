"use client";

import { useId } from "react";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";

export function FreeTextAssessmentInfo({ mode, labels }: {
  mode: "author" | "preview" | "ai" | "manual";
  labels: Dictionary["workshop"]["quiz"];
}) {
  const id = useId();
  const t = labels.assessment;
  const title = mode === "preview" ? t.previewTitle : mode === "manual" ? t.manualTitle : t.title;
  return <div className="free-text-assessment-info">
    <span className="small-label">{title}</span>
    <button type="button" className="quiz-info-button" popoverTarget={id} aria-label={t.details} title={t.details}>i</button>
    <div className="quiz-info-popover" id={id} popover="auto" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>{title}</h3>
      <p>{mode === "author" ? t.authorIntro : mode === "preview" ? t.previewIntro : mode === "manual" ? t.manualIntro : t.learnerIntro}</p>
      {(mode === "ai" || mode === "author") && <><p>{t.method}</p><p>{t.data}</p><p>{t.media}</p>
      {mode === "author" && <p>{t.authorHint}</p>}
      <p>{t.limits}</p><p>{t.fallback}</p></>}
      <button type="button" className="button button-secondary" popoverTarget={id} popoverTargetAction="hide">{t.close}</button>
    </div>
  </div>;
}
