import { formatLocale, type Locale } from "@/lib/schreibwerkstatt/i18n/config";

export const messageDate = (value: string, locale: Locale = "de") =>
  new Date(value).toLocaleString(formatLocale(locale), { dateStyle: "medium", timeStyle: "short" });

export async function messageRequest<T>(
  path: string,
  init?: RequestInit,
  messages: { authRequired?: string; requestFailed?: string } = {},
): Promise<T> {
  const response = await fetch(path, { cache: "no-store", ...init });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(
      response.status === 401
        ? (messages.authRequired ?? "Bitte melde dich erneut an.")
        : data.error || (messages.requestFailed ?? "Die Nachrichten konnten nicht geladen werden. Bitte versuche es erneut."),
    );
  }
  return data as T;
}

export const messageJson = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
