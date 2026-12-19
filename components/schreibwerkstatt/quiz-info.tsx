"use client";
import { useId, type ReactNode } from "react";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";

export function QuizInfo({ children }: { children: ReactNode }) {
  const id = useId();
  const locale = ("de" as const);
  const labels = getDictionary(locale).workshop.quiz;
  return <><button type="button" className="quiz-info-button" popoverTarget={id} aria-label={labels.infoTitle} title={labels.infoTitle}>i</button><div className="quiz-info-popover" id={id} popover="auto"><h3>{labels.infoTitle}</h3>{children}<button type="button" className="button button-secondary" popoverTarget={id} popoverTargetAction="hide">{labels.closeHelp}</button></div></>;
}
