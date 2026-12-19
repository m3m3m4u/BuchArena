import type { ReactNode } from "react";

export function CoverPlaceholder({ label, children }: { label: string; children?: ReactNode }) {
  return <div className={`course-artwork cover-placeholder${children ? " cover-load-error" : ""}`}>
    <div className="cover-placeholder-content" role="img" aria-label={label}>
      <svg viewBox="0 0 80 60" fill="none" aria-hidden="true">
        <rect x="5" y="5" width="70" height="50" rx="3" stroke="currentColor" strokeWidth="2" />
        <circle cx="56" cy="20" r="6" className="cover-placeholder-sun" />
        <path d="m6 45 20-21 18 18 9-9 21 20" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      </svg>
      <span aria-hidden="true">{label}</span>
    </div>
    {children}
  </div>;
}
