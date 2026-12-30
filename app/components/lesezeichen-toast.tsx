"use client";

import { useEffect, useRef, useState } from "react";
import { BookmarkIcon } from "@heroicons/react/24/solid";

export const LESEZEICHEN_EVENT = "bucharena:lesezeichen";

type ToastItem = { id: number; amount: number };

let nextId = 0;

/** Zeigt einen Lesezeichen-Toast an. Kann von überall aufgerufen werden. */
export function showLesezeichenToast(amount: number) {
  if (!amount || amount <= 0) return;
  window.dispatchEvent(
    new CustomEvent(LESEZEICHEN_EVENT, { detail: { amount } }),
  );
}

export default function LesezeichenToast() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  useEffect(() => {
    const timers = timersRef.current;
    function onEvent(e: Event) {
      const { amount } = (e as CustomEvent).detail as { amount: number };
      const id = ++nextId;
      setToasts((prev) => [...prev, { id, amount }]);
      const timer = setTimeout(() => {
        timers.delete(timer);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3000);
      timers.add(timer);
    }

    window.addEventListener(LESEZEICHEN_EVENT, onEvent);
    return () => {
      window.removeEventListener(LESEZEICHEN_EVENT, onEvent);
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div role="status" className="fixed top-4 right-4 z-[9999] flex flex-col gap-2 pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="motion-safe:animate-[slideIn_0.2s_ease-out] rounded-xl border border-arena-border-light bg-white text-arena-blue px-4 py-3 shadow-sm font-semibold text-sm flex items-center gap-2"
        >
          <BookmarkIcon className="h-5 w-5 text-arena-blue flex-shrink-0" />
          <span>+{t.amount} Lesezeichen</span>
        </div>
      ))}
    </div>
  );
}
