"use client";

import type { ReactNode } from "react";

/** Keep the lesson and question mounted so unfinished answers and feedback survive. */
export function StudyJump({ targetId, children }: { targetId: string; children: ReactNode }) {
  return <a className="button button-secondary study-jump" href={`#${targetId}`} onClick={(event) => {
    const scope = event.currentTarget.closest(".study-session");
    const target = scope?.querySelector<HTMLElement>(`#${CSS.escape(targetId)}`);
    if (!target) return;
    event.preventDefault();
    const destination = target.querySelector<HTMLElement>(".quiz-attempt") ?? target;
    destination.focus({ preventScroll: true });
    destination.scrollIntoView({ block: "start", behavior: "instant" });
  }}>{children}</a>;
}
