"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="de">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0, padding: "2rem", background: "#f8fafc", color: "#0f172a" }}>
        <main style={{ maxWidth: 480, margin: "4rem auto", background: "#fff", borderRadius: 12, padding: "2rem", boxShadow: "0 1px 4px rgba(0,0,0,0.08)", textAlign: "center" }}>
          <h1 style={{ marginTop: 0, fontSize: "1.5rem" }}>Ein kritischer Fehler ist aufgetreten</h1>
          <p style={{ color: "#475569", fontSize: "0.95rem" }}>
            Die Anwendung konnte nicht korrekt geladen werden. Bitte versuche es erneut.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            style={{ marginTop: "1rem", padding: "0.6rem 1.2rem", borderRadius: 8, border: "none", background: "#1d4ed8", color: "#fff", fontWeight: 600, cursor: "pointer" }}
          >
            Erneut versuchen
          </button>
        </main>
      </body>
    </html>
  );
}
