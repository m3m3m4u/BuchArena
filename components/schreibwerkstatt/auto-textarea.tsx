"use client";

import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from "react";

function fit(element: HTMLTextAreaElement) {
  if (!element.getClientRects().length) return;
  element.style.height = "0px";
  const style = getComputedStyle(element);
  const border = parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
  element.style.height = `${Math.ceil(element.scrollHeight + border)}px`;
}

export function AutoTextarea({ className = "", onInput, value, defaultValue, ...props }: ComponentPropsWithoutRef<"textarea">) {
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { if (field.current) fit(field.current); }, [value, defaultValue]);
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    let frame = 0;
    let disposed = false;
    const resize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fit(element));
    };
    // Styles can change padding and minimum height without changing the field's width.
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    resize();
    void document.fonts.ready.then(() => { if (!disposed) resize(); });
    return () => { disposed = true; observer.disconnect(); cancelAnimationFrame(frame); };
  }, []);
  return <textarea {...props} ref={field} className={`auto-textarea ${className}`} rows={1} value={value} defaultValue={defaultValue} onInput={(event) => { fit(event.currentTarget); onInput?.(event); }} />;
}
