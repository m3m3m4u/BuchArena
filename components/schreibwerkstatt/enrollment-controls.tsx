"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { LearningCourse } from "@/lib/schreibwerkstatt/domain/learning";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { CourseFeedback } from "./course-feedback";
import { CheckoutButton } from "./checkout-button";

export function EnrollmentControls({ id, slug, labels, paid = false, paymentNote = "", checkoutAvailable = false }: { id: string; slug: string; labels: Dictionary["learning"]; paid?: boolean; paymentNote?: string; checkoutAvailable?: boolean }) {
  const [course, setCourse] = useState<LearningCourse | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState("");
  const [actionVisible, setActionVisible] = useState(true);
  const action = useRef<HTMLDivElement>(null);
  const router = useRouter();
  useEffect(() => {
    if (!action.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setActionVisible(entry.isIntersecting));
    observer.observe(action.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/schreibwerkstatt/enrollments/${id}`, { cache: "no-store", signal: controller.signal }).then(async (response) => {
      if (response.status === 401) return;
      if (!response.ok) throw new Error();
      const result = await response.json(); setSignedIn(true); setCourse(result.enrollment);
    }).catch(() => { if (!controller.signal.aborted) setError(labels.unavailable); }).finally(() => { if (!controller.signal.aborted) setPending(false); });
    return () => controller.abort();
  }, [id, labels.unavailable]);
  async function enroll() {
    if (pending || paid) return;
    setPending(true); setError("");
    try {
      const response = await fetch(`/api/schreibwerkstatt/enrollments/${id}`, { method: "POST" });
      if (!response.ok) throw new Error();
      const result = await response.json(); setCourse(result.enrollment);
      router.push(`/schreibwerkstatt/lernen/${slug}`);
    } catch { setError(labels.unavailable); }
    finally { setPending(false); }
  }
  function primaryAction(quick = false) {
    const label = course ? labels.continue : signedIn ? labels.enroll : labels.signIn;
    const ariaLabel = quick ? labels.quickActionAria.replace("{label}", label) : undefined;
    if (course) return <Link className="button button-primary" aria-label={ariaLabel} prefetch={false} href={`/schreibwerkstatt/lernen/${slug}`}>{label}</Link>;
    if (signedIn) return <button className="button button-primary" aria-label={ariaLabel} type="button" onClick={() => void enroll()}>{label}</button>;
    return <Link className="button button-primary" aria-label={ariaLabel} href={`/auth?redirect=${encodeURIComponent(`/schreibwerkstatt/kurse/${slug}`)}`}>{label}</Link>;
  }
  return <div className="enrollment-controls">
    <div ref={action}>{pending ? <button className="button button-secondary" type="button" disabled>{labels.loading}</button> : course ? <>{primaryAction()}<p className="purchase-notice">{labels.progress.replace("{done}", String(course.completedLessonIds.length)).replace("{total}", String(course.totalLessons))}</p></> : paid ? checkoutAvailable ? <CheckoutButton kind="course" productId={id} returnPath={`/schreibwerkstatt/kurse/${slug}`} /> : <p className="purchase-notice">{paymentNote}</p> : primaryAction()}</div>
    {!actionVisible && !pending && !error && (!paid || course) && <div className="course-mobile-action" role="region" aria-label={labels.quickRegionAria}>{primaryAction(true)}</div>}
    {course && <CourseFeedback courseId={id} title={course.title} />}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}
