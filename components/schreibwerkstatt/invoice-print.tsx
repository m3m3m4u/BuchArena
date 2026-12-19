"use client";

export function InvoicePrint() {
  return <button className="button button-secondary" onClick={() => window.print()}>Drucken / als PDF speichern</button>;
}
