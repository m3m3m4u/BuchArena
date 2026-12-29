export async function compressSprechervideoImage(
  source: File | URL,
  options?: { preserveAlpha?: boolean },
): Promise<string> {
  const preserveAlpha = Boolean(options?.preserveAlpha);
  const maxDim = preserveAlpha ? 1000 : 1200;
  const fileUrl = source instanceof File ? URL.createObjectURL(source) : null;
  const img = new Image();
  const timeout = setTimeout(() => img.removeAttribute("src"), 12_000);
  try {
    img.crossOrigin = "anonymous";
    img.src = fileUrl ?? source.toString();
    await img.decode();
    const scale = Math.min(
      1,
      maxDim / Math.max(img.naturalWidth, img.naturalHeight),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas nicht verfügbar.");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    if (preserveAlpha) {
      return canvas.toDataURL("image/png");
    }
    return canvas.toDataURL("image/jpeg", 0.88);
  } finally {
    clearTimeout(timeout);
    if (fileUrl) URL.revokeObjectURL(fileUrl);
  }
}
