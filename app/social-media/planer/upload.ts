export interface VideoConversionInfo {
  action: "keep" | "remux" | "transcode";
  reasons: string[];
}

export function sendUpload<T>(
  body: FormData,
  signal: AbortSignal,
  onProgress: (fraction: number) => void,
  chunked = false,
  options?: {
    isVideo?: boolean;
    onConversion?: (conversion: VideoConversionInfo) => void;
  },
): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/social-media/publisher/media/" + (chunked ? "upload-chunk" : "upload"));
    xhr.responseType = "json";
    // The last video chunk and direct video uploads may also transcode for Instagram.
    xhr.timeout = chunked || options?.isVideo ? 600_000 : 180_000;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total) onProgress(event.loaded / event.total);
    };
    xhr.upload.onload = () => onProgress(1);
    const abort = () => xhr.abort();
    signal.addEventListener("abort", abort, { once: true });
    xhr.onloadend = () => signal.removeEventListener("abort", abort);
    xhr.onabort = () => reject(signal.reason);
    xhr.onerror = () => reject(new Error("Verbindung beim Upload unterbrochen."));
    xhr.ontimeout = () => reject(new Error(
      "Der Server antwortet nicht rechtzeitig. Prüfe vor einem erneuten Upload die WebDAV-Mediathek.",
    ));
    xhr.onload = () => {
      const data = xhr.response;
      if (xhr.status < 200 || xhr.status >= 300 || (!data?.media && !(chunked && data?.received))) {
        reject(new Error(data?.message || `Upload fehlgeschlagen (HTTP ${xhr.status}).`));
        return;
      }
      if (data?.videoConversion) {
        options?.onConversion?.(data.videoConversion as VideoConversionInfo);
      }
      resolve(data.media);
    };
    xhr.send(body);
  });
}
