"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { LearningCourse } from "@/lib/schreibwerkstatt/domain/learning";
import type { VoucherPreviewDto } from "@/lib/schreibwerkstatt/domain/vouchers";
import { formatMoney } from "@/lib/schreibwerkstatt/i18n/config";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { CourseFeedback } from "./course-feedback";
import { CheckoutButton } from "./checkout-button";

export function EnrollmentControls({
  id,
  slug,
  labels,
  paid = false,
  paymentNote = "",
  checkoutAvailable = false,
  initialVoucherCode,
}: {
  id: string;
  slug: string;
  labels: Dictionary["learning"];
  paid?: boolean;
  paymentNote?: string;
  checkoutAvailable?: boolean;
  initialVoucherCode?: string;
}) {
  const [course, setCourse] = useState<LearningCourse | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState("");
  const [actionVisible, setActionVisible] = useState(true);
  const [voucherOpen, setVoucherOpen] = useState(Boolean(initialVoucherCode));
  const [voucherInput, setVoucherInput] = useState(initialVoucherCode?.toUpperCase() ?? "");
  const [voucherBusy, setVoucherBusy] = useState(false);
  const [voucherError, setVoucherError] = useState("");
  const [appliedVoucher, setAppliedVoucher] = useState<VoucherPreviewDto | null>(null);
  const autoCheckedCode = useRef<string | null>(null);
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
    void fetch(`/api/schreibwerkstatt/enrollments/${id}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (response.status === 401) return;
        if (!response.ok) throw new Error();
        const result = await response.json();
        setSignedIn(true);
        setCourse(result.enrollment);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(labels.unavailable);
      })
      .finally(() => {
        if (!controller.signal.aborted) setPending(false);
      });
    return () => controller.abort();
  }, [id, labels.unavailable]);

  const checkVoucher = useCallback(
    async (rawCode: string) => {
      const trimmed = rawCode.trim();
      if (!trimmed) {
        setVoucherError("Bitte gib einen Geschenk- oder Gutscheincode ein.");
        return;
      }
      setVoucherBusy(true);
      setVoucherError("");
      try {
        const response = await fetch("/api/schreibwerkstatt/vouchers/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ courseId: id, code: trimmed }),
        });
        const result = await response.json().catch(() => null);
        if (!response.ok) {
          setAppliedVoucher(null);
          throw new Error(result?.error || "Dieser Code konnte nicht eingelöst werden.");
        }
        setAppliedVoucher(result.voucher);
        setVoucherInput(result.voucher.code);
      } catch (err) {
        setVoucherError(
          err instanceof Error ? err.message : "Dieser Code konnte nicht eingelöst werden.",
        );
      } finally {
        setVoucherBusy(false);
      }
    },
    [id],
  );

  useEffect(() => {
    if (!paid || pending || course || !initialVoucherCode) return;
    if (autoCheckedCode.current === initialVoucherCode) return;
    autoCheckedCode.current = initialVoucherCode;
    void checkVoucher(initialVoucherCode);
  }, [paid, pending, course, initialVoucherCode, checkVoucher]);

  async function redeemFreeVoucher() {
    if (!appliedVoucher || !appliedVoucher.isFree || voucherBusy) return;
    setVoucherBusy(true);
    setVoucherError("");
    try {
      const response = await fetch("/api/schreibwerkstatt/vouchers/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId: id, code: appliedVoucher.code }),
      });
      const result = await response.json().catch(() => null);
      if (response.status === 401) {
        router.push(
          `/auth?redirect=${encodeURIComponent(`/schreibwerkstatt/kurse/${slug}?code=${appliedVoucher.code}`)}`,
        );
        return;
      }
      if (!response.ok) {
        throw new Error(result?.error || "Der Geschenkcode konnte nicht eingelöst werden.");
      }
      router.push(`/schreibwerkstatt/lernen/${result.slug || slug}`);
    } catch (err) {
      setVoucherError(
        err instanceof Error ? err.message : "Der Geschenkcode konnte nicht eingelöst werden.",
      );
    } finally {
      setVoucherBusy(false);
    }
  }

  async function enroll() {
    if (pending || paid) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/schreibwerkstatt/enrollments/${id}`, { method: "POST" });
      if (!response.ok) throw new Error();
      const result = await response.json();
      setCourse(result.enrollment);
      router.push(`/schreibwerkstatt/lernen/${slug}`);
    } catch {
      setError(labels.unavailable);
    } finally {
      setPending(false);
    }
  }

  function primaryAction(quick = false) {
    const label = course ? labels.continue : signedIn ? labels.enroll : labels.signIn;
    const ariaLabel = quick ? labels.quickActionAria.replace("{label}", label) : undefined;
    if (course) {
      return (
        <Link
          className="button button-primary"
          aria-label={ariaLabel}
          prefetch={false}
          href={`/schreibwerkstatt/lernen/${slug}`}
        >
          {label}
        </Link>
      );
    }
    if (signedIn) {
      return (
        <button
          className="button button-primary"
          aria-label={ariaLabel}
          type="button"
          onClick={() => void enroll()}
        >
          {label}
        </button>
      );
    }
    return (
      <Link
        className="button button-primary"
        aria-label={ariaLabel}
        href={`/auth?redirect=${encodeURIComponent(`/schreibwerkstatt/kurse/${slug}`)}`}
      >
        {label}
      </Link>
    );
  }

  const returnPathWithVoucher = appliedVoucher
    ? `/schreibwerkstatt/kurse/${slug}?code=${encodeURIComponent(appliedVoucher.code)}`
    : `/schreibwerkstatt/kurse/${slug}`;

  return (
    <div className="enrollment-controls">
      <div ref={action}>
        {pending ? (
          <button className="button button-secondary" type="button" disabled>
            {labels.loading}
          </button>
        ) : course ? (
          <>
            {primaryAction()}
            <p className="purchase-notice">
              {labels.progress
                .replace("{done}", String(course.completedLessonIds.length))
                .replace("{total}", String(course.totalLessons))}
            </p>
          </>
        ) : paid ? (
          <>
            {appliedVoucher ? (
              <div className="voucher-applied-box" role="status">
                <div className="voucher-applied-head">
                  <code className="voucher-code-badge">{appliedVoucher.code}</code>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setAppliedVoucher(null);
                      setVoucherError("");
                    }}
                  >
                    Entfernen
                  </button>
                </div>
                <p className="voucher-price-summary">
                  <span className="muted" style={{ textDecoration: "line-through" }}>
                    {formatMoney(appliedVoucher.originalCents, "de")}
                  </span>{" "}
                  <strong>
                    {appliedVoucher.isFree
                      ? "0,00 € (Geschenkcode)"
                      : formatMoney(appliedVoucher.finalCents, "de")}
                  </strong>
                </p>
                <p className="muted">
                  Du sparst {formatMoney(appliedVoucher.discountCents, "de")}
                  {appliedVoucher.kind === "percent" && appliedVoucher.percentOff
                    ? ` (${appliedVoucher.percentOff} %)`
                    : ""}
                  .
                </p>
              </div>
            ) : null}

            {appliedVoucher?.isFree ? (
              signedIn ? (
                <button
                  className="button button-primary"
                  type="button"
                  disabled={voucherBusy}
                  onClick={() => void redeemFreeVoucher()}
                >
                  {voucherBusy ? "Wird freigeschaltet …" : "Kostenlos freischalten & starten"}
                </button>
              ) : (
                <Link
                  className="button button-primary"
                  href={`/auth?redirect=${encodeURIComponent(returnPathWithVoucher)}`}
                >
                  Anmelden &amp; Geschenkcode einlösen
                </Link>
              )
            ) : checkoutAvailable ? (
              <CheckoutButton
                kind="course"
                productId={id}
                voucherCode={appliedVoucher?.code}
                buttonLabel={
                  appliedVoucher
                    ? `Jetzt für ${formatMoney(appliedVoucher.finalCents, "de")} kaufen`
                    : undefined
                }
                returnPath={returnPathWithVoucher}
              />
            ) : (
              <p className="purchase-notice">{paymentNote}</p>
            )}

            {!appliedVoucher && (
              <div className="voucher-redeem-box">
                {!voucherOpen ? (
                  <button
                    type="button"
                    className="text-button underlined-link"
                    onClick={() => setVoucherOpen(true)}
                  >
                    Geschenk- oder Gutscheincode?
                  </button>
                ) : (
                  <form
                    className="voucher-redeem-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void checkVoucher(voucherInput);
                    }}
                  >
                    <label className="field-label">
                      <span>Geschenk- oder Gutscheincode</span>
                      <input
                        type="text"
                        maxLength={40}
                        placeholder="Code eingeben"
                        value={voucherInput}
                        disabled={voucherBusy}
                        onChange={(event) => setVoucherInput(event.target.value.toUpperCase())}
                      />
                    </label>
                    <button
                      type="submit"
                      className="button button-secondary"
                      disabled={voucherBusy}
                    >
                      {voucherBusy ? "Prüft …" : "Code anwenden"}
                    </button>
                  </form>
                )}
              </div>
            )}
            {voucherError && (
              <p className="form-error" role="alert">
                {voucherError}
              </p>
            )}
          </>
        ) : (
          primaryAction()
        )}
      </div>
      {!actionVisible && !pending && !error && (!paid || course) && (
        <div className="course-mobile-action" role="region" aria-label={labels.quickRegionAria}>
          {primaryAction(true)}
        </div>
      )}
      {course && <CourseFeedback courseId={id} title={course.title} />}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
