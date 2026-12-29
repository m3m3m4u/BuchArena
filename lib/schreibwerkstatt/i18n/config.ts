export const defaultLocale = "de" as const;
export const supportedLocales = ["de"] as const;
export const enabledLocales = supportedLocales;
export type SupportedLocale = "de";
export type Locale = "de";
export const localeCookieName = "bucharena_sw_locale";

export function isLocale(value: unknown): value is Locale {
  return value === "de";
}

export function isSupportedLocale(value: unknown): value is SupportedLocale {
  return value === "de";
}

export function resolveLocale<T extends string = Locale>(
  _value?: string | null,
  allowed?: readonly T[],
): T {
  return (allowed?.[0] ?? defaultLocale) as T;
}

export function formatLocale(_locale: SupportedLocale = defaultLocale): string {
  void _locale;
  return "de-AT";
}

export function openGraphLocale(_locale: SupportedLocale = defaultLocale): string {
  void _locale;
  return "de_DE";
}

export function formatMoney(amountInCents: number, _locale: SupportedLocale = defaultLocale) {
  void _locale;
  if (!Number.isSafeInteger(amountInCents) || amountInCents < 0) {
    throw new RangeError("invalid_amount");
  }
  return new Intl.NumberFormat("de-AT", { style: "currency", currency: "EUR" }).format(amountInCents / 100);
}
