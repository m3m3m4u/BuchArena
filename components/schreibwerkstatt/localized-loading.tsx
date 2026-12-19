export function LocalizedLoading({ className }: { className?: string; kind?: string }) {
  return (
    <main className={className ?? "container"} role="status" style={{ paddingBlock: "2rem" }}>
      <p>Wird geladen …</p>
    </main>
  );
}
